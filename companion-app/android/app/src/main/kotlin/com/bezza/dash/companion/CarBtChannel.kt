package com.bezza.dash.companion

import android.Manifest
import android.app.Activity
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.PowerManager
import android.provider.Settings
import io.flutter.plugin.common.BinaryMessenger
import io.flutter.plugin.common.MethodCall
import io.flutter.plugin.common.MethodChannel

/** Dart 的 lib/services/car_bt.dart 这边的另一头。 */
class CarBtChannel(private val activity: Activity, messenger: BinaryMessenger) {
    companion object {
        const val PERMISSION_REQ = 4503
    }

    private var pending: MethodChannel.Result? = null

    init {
        MethodChannel(messenger, "com.bezza.dash.companion/carbt").setMethodCallHandler { call, result ->
            try {
                handle(call, result)
            } catch (e: Throwable) {
                result.error("carbt_failed", e.message, null)
            }
        }
        CarBt.refresh(activity) // app 关着的时候可能已经连上了
    }

    private fun handle(call: MethodCall, result: MethodChannel.Result) {
        when (call.method) {
            "state" -> result.success(CarBt.state(activity))
            "set" -> {
                CarBt.set(
                    activity,
                    call.argument<String>("addr"),
                    call.argument<String>("name"),
                    call.argument<Number>("graceMs")?.toLong(),
                    call.argument<String>("title"),
                    call.argument<String>("body"),
                )
                result.success(null)
            }
            "hasPermission" -> result.success(CarBt.hasPermission(activity))
            "requestPermission" -> requestPermission(result)
            "btOn" -> result.success(
                try {
                    CarBt.adapter(activity)?.isEnabled == true
                } catch (_: Throwable) {
                    false
                })
            "devices" -> result.success(CarBt.bonded(activity))
            "batteryUnrestricted" -> {
                val pm = activity.getSystemService(Context.POWER_SERVICE) as PowerManager
                result.success(Build.VERSION.SDK_INT < 23 || pm.isIgnoringBatteryOptimizations(activity.packageName))
            }
            "openBattery" -> {
                // 本 app 的「应用信息」页，里面有「电池 → 不限制」
                open(Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:${activity.packageName}")))
                result.success(null)
            }
            "openBluetooth" -> {
                open(Intent(Settings.ACTION_BLUETOOTH_SETTINGS))
                result.success(null)
            }
            "canFullScreen" -> result.success(CarBt.canFullScreen(activity))
            "openFullScreen" -> {
                if (Build.VERSION.SDK_INT >= 34) {
                    open(Intent(Settings.ACTION_MANAGE_APP_USE_FULL_SCREEN_INTENT, Uri.parse("package:${activity.packageName}")))
                } else {
                    open(Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:${activity.packageName}")))
                }
                result.success(null)
            }
            "canOverlay" -> result.success(CarBt.canOverlay(activity))
            "openOverlay" -> {
                open(Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION, Uri.parse("package:${activity.packageName}")))
                result.success(null)
            }
            "testNotify" -> {
                // delayMs > 0：过几秒再弹（先去锁屏，才能试全屏弹窗；app 在前台亮屏时系统只给顶部横幅）
                val delay = (call.argument<Number>("delayMs")?.toLong() ?: 0L).coerceIn(0L, 60_000L)
                if (delay > 0L) {
                    android.os.Handler(android.os.Looper.getMainLooper())
                        .postDelayed({ CarBt.notifyParked(activity.applicationContext) }, delay)
                    result.success(true)
                } else {
                    result.success(CarBt.notifyParked(activity))
                }
            }
            else -> result.notImplemented()
        }
    }

    private fun open(i: Intent) {
        try {
            activity.startActivity(i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
        } catch (_: Throwable) {
        }
    }

    private fun requestPermission(result: MethodChannel.Result) {
        // Android 11 及以下不用问；hasPermission 是 false 说明一定是 Android 12 以上
        if (Build.VERSION.SDK_INT < 31 || CarBt.hasPermission(activity)) {
            result.success(true)
            return
        }
        pending?.success(false)
        pending = result
        activity.requestPermissions(arrayOf(Manifest.permission.BLUETOOTH_CONNECT), PERMISSION_REQ)
    }

    /** MainActivity 把系统权限框的结果转过来。 */
    fun onPermissionResult(requestCode: Int) {
        if (requestCode != PERMISSION_REQ) return
        val r = pending ?: return
        pending = null
        val ok = CarBt.hasPermission(activity)
        if (ok) CarBt.refresh(activity)
        r.success(ok)
    }
}
