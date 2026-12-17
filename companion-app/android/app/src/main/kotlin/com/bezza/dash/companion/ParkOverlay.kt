package com.bezza.dash.companion

import android.app.KeyguardManager
import android.app.NotificationManager
import android.content.Context
import android.content.Intent
import android.graphics.PixelFormat
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.os.PowerManager
import android.provider.Settings
import android.view.View
import android.view.WindowManager

/**
 * 手机亮着屏、正在用别的 app（例如 Grab）时，系统只肯给顶部横幅，不给全屏弹窗。
 * 用户在系统里允许了「显示在其他应用上层」的话，就自己把「已停好车？」盖在当前画面上。
 * 锁屏 / 熄屏时不用这个，交给通知的全屏意图（[ParkPopupActivity]）。
 */
object ParkOverlay {
    private const val AUTO_CLOSE_MS = 90_000L
    private var view: View? = null
    private val ui = Handler(Looper.getMainLooper())
    private var closer: Runnable? = null

    fun canDraw(c: Context): Boolean = Build.VERSION.SDK_INT < 23 || Settings.canDrawOverlays(c)

    /** 屏幕亮着、没锁屏、有权限才用得上。 */
    fun wanted(c: Context): Boolean = try {
        val pm = c.getSystemService(Context.POWER_SERVICE) as PowerManager
        val km = c.getSystemService(Context.KEYGUARD_SERVICE) as KeyguardManager
        canDraw(c) && pm.isInteractive && !km.isKeyguardLocked
    } catch (_: Throwable) {
        false
    }

    /** 盖上去。成功回 true。 */
    fun show(c: Context, offAt: Long): Boolean {
        val app = c.applicationContext
        try {
            if (!canDraw(app)) return false
            hide(app)
            val wm = app.getSystemService(Context.WINDOW_SERVICE) as WindowManager
            val v = ParkPopupView.build(app, offAt, { open(app) }, { hide(app); clearNotification(app) })
            @Suppress("DEPRECATION")
            val type = if (Build.VERSION.SDK_INT >= 26) WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY
            else WindowManager.LayoutParams.TYPE_PHONE
            val lp = WindowManager.LayoutParams(
                WindowManager.LayoutParams.MATCH_PARENT,
                WindowManager.LayoutParams.MATCH_PARENT,
                type,
                WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN or WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON,
                PixelFormat.TRANSLUCENT,
            )
            wm.addView(v, lp)
            view = v
            val r = Runnable { hide(app) }
            closer = r
            ui.postDelayed(r, AUTO_CLOSE_MS)
            return true
        } catch (_: Throwable) {
            view = null
            return false
        }
    }

    fun hide(c: Context) {
        try {
            closer?.let { ui.removeCallbacks(it) }
            closer = null
            val v = view ?: return
            view = null
            (c.applicationContext.getSystemService(Context.WINDOW_SERVICE) as WindowManager).removeView(v)
        } catch (_: Throwable) {
        }
    }

    private fun clearNotification(c: Context) {
        try {
            (c.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager).cancel(CarBt.NOTIFY_ID)
        } catch (_: Throwable) {
        }
    }

    private fun open(c: Context) {
        hide(c)
        clearNotification(c)
        try {
            c.startActivity(
                Intent(c, MainActivity::class.java)
                    .setAction(CarBt.ACTION_OPEN_PARKING)
                    .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP),
            )
        } catch (_: Throwable) {
        }
    }
}
