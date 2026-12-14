package com.bezza.dash.companion

import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.provider.Settings
import androidx.core.content.FileProvider
import io.flutter.embedding.android.FlutterActivity
import io.flutter.embedding.engine.FlutterEngine
import io.flutter.plugin.common.MethodChannel
import java.io.File

class MainActivity : FlutterActivity() {
    companion object {
        /** flutter_local_notifications 点通知时用的 action（插件里写死的）。 */
        private const val SELECT_NOTIFICATION = "SELECT_NOTIFICATION"
    }

    private var launchChannel: MethodChannel? = null
    private var carBt: CarBtChannel? = null

    // 还没被 Dart 取走的：别的 app 分享进来的文字 / 点通知要打开的页面
    private var pendingShared: String? = null
    private var pendingRoute: String? = null
    // 深链接原文（bezza://parking?at=…），Dart 那边解析
    private var pendingLink: String? = null

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        // 系统重建页面时 intent 还是原来那个，不要把同一次分享再处理一遍
        if (savedInstanceState == null) readIntent(intent)
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        if (readIntent(intent)) launchChannel?.invokeMethod("changed", null)
    }

    /** 分享（ACTION_SEND 文字）或停车通知。回有没有新的东西要处理。 */
    private fun readIntent(i: Intent?): Boolean {
        if (i == null) return false
        // 从「最近任务」重新打开时带的是旧 intent，不算
        if (i.flags and Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY != 0) return false
        when (i.action) {
            Intent.ACTION_SEND -> {
                if (i.type?.startsWith("text/") != true) return false
                val text = (i.getCharSequenceExtra(Intent.EXTRA_TEXT)?.toString() ?: "").trim()
                val subject = (i.getStringExtra(Intent.EXTRA_SUBJECT) ?: "").trim()
                // Google 地图：标题是地点名，正文是「地点名 + 短链」或只有短链
                val all = if (subject.isNotEmpty() && !text.contains(subject)) "$subject\n$text" else text
                if (all.isBlank()) return false
                pendingShared = all.take(2000)
                return true
            }
            CarBt.ACTION_OPEN_PARKING -> {
                pendingRoute = "parking"
                return true
            }
            // 车机经 ntfy 推来的「已停好车？」：点了打开 bezza://parking?at=…
            Intent.ACTION_VIEW -> {
                val link = i.dataString ?: return false
                if (!isOurLink(link)) return false
                pendingLink = link.take(500)
                return true
            }
            // flutter_local_notifications 的通知被点了：payload 是我们的深链接才管（后台兜底的停车提醒）
            SELECT_NOTIFICATION -> {
                val link = i.getStringExtra("payload") ?: return false
                if (!isOurLink(link)) return false
                pendingLink = link.take(500)
                return true
            }
        }
        return false
    }

    private fun isOurLink(link: String): Boolean = link.trim().lowercase().startsWith("bezza://")

    override fun configureFlutterEngine(flutterEngine: FlutterEngine) {
        super.configureFlutterEngine(flutterEngine)
        val messenger = flutterEngine.dartExecutor.binaryMessenger
        // In-app update: Dart downloads the APK into cacheDir/update, this installs it.
        MethodChannel(messenger, "com.bezza.dash.companion/installer")
            .setMethodCallHandler { call, result ->
                when (call.method) {
                    "cacheDir" -> result.success(cacheDir.absolutePath)
                    "install" -> installApk(call.argument<String>("path"), result)
                    else -> result.notImplemented()
                }
            }
        // 分享进来的地点 / 停车通知：Dart 准备好了（已登录）才来取，取一次就清掉
        launchChannel = MethodChannel(messenger, "com.bezza.dash.companion/launch").also {
            it.setMethodCallHandler { call, result ->
                when (call.method) {
                    "take" -> {
                        result.success(mapOf("shared" to pendingShared, "route" to pendingRoute, "link" to pendingLink))
                        pendingShared = null
                        pendingRoute = null
                        pendingLink = null
                    }
                    "filesDir" -> result.success(filesDir.absolutePath)
                    else -> result.notImplemented()
                }
            }
        }
        carBt = CarBtChannel(this, messenger)
    }

    override fun onRequestPermissionsResult(requestCode: Int, permissions: Array<out String>, grantResults: IntArray) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults)
        carBt?.onPermissionResult(requestCode)
    }

    private fun installApk(path: String?, result: MethodChannel.Result) {
        try {
            val file = File(path ?: "")
            val updateDir = File(cacheDir, "update")
            if (!file.exists() || file.canonicalFile.parentFile != updateDir.canonicalFile) {
                result.error("bad_path", "APK not found in the update folder", null)
                return
            }
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && !packageManager.canRequestPackageInstalls()) {
                // Android 8+: the user must allow installs from this app first.
                val settings = Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:$packageName"))
                settings.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                startActivity(settings)
                result.success("needs_permission")
                return
            }
            val uri = FileProvider.getUriForFile(this, "$packageName.updateprovider", file)
            val intent = Intent(Intent.ACTION_VIEW)
            intent.setDataAndType(uri, "application/vnd.android.package-archive")
            intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_ACTIVITY_NEW_TASK)
            startActivity(intent)
            result.success("started")
        } catch (e: Exception) {
            result.error("install_failed", e.message, null)
        }
    }
}
