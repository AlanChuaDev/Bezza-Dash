package com.bezza.dash.companion

import android.app.Activity
import android.app.KeyguardManager
import android.app.NotificationManager
import android.content.Context
import android.content.Intent
import android.os.Build
import android.os.Bundle
import android.view.View
import android.view.WindowManager

/**
 * 「已停好车？」的全屏弹窗：车上的蓝牙一断开，通知带着全屏意图（full-screen intent）把它弹出来，
 * 像来电一样亮屏、盖在锁屏上。纯原生画的（不起 Flutter，几十毫秒就出来）。
 * · 「拍照 / 记楼层」→ 打开 app 的停车页（和点通知一样）
 * · 「不用了」→ 关掉，通知也收掉
 * 系统只在「手机锁着 / 熄屏」时才真的全屏弹；亮着屏用手机时系统会改成顶部横幅，这是安卓的规矩。
 */
class ParkPopupActivity : Activity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        if (Build.VERSION.SDK_INT >= 27) {
            setShowWhenLocked(true)
            setTurnScreenOn(true)
        } else {
            @Suppress("DEPRECATION")
            window.addFlags(
                WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED or
                    WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON or
                    WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON,
            )
        }
        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        setContentView(view())
    }

    private fun view(): View =
        ParkPopupView.build(this, intent.getLongExtra(EXTRA_OFF_AT, 0L), { openParking() }, { dismiss() })

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        setContentView(view())
    }

    private fun clearNotification() {
        try {
            (getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager).cancel(CarBt.NOTIFY_ID)
        } catch (_: Throwable) {
        }
    }

    private fun dismiss() {
        clearNotification()
        finish()
    }

    /** 锁屏上先请求解锁，再打开 app 的停车页。 */
    private fun openParking() {
        val go = {
            clearNotification()
            try {
                startActivity(
                    Intent(this, MainActivity::class.java)
                        .setAction(CarBt.ACTION_OPEN_PARKING)
                        .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP),
                )
            } catch (_: Throwable) {
            }
            finish()
        }
        val km = getSystemService(Context.KEYGUARD_SERVICE) as? KeyguardManager
        if (Build.VERSION.SDK_INT >= 26 && km != null && km.isKeyguardLocked) {
            km.requestDismissKeyguard(this, object : KeyguardManager.KeyguardDismissCallback() {
                override fun onDismissSucceeded() = go()
            })
        } else {
            go()
        }
    }

    companion object {
        const val EXTRA_OFF_AT = "offAt"
    }
}
