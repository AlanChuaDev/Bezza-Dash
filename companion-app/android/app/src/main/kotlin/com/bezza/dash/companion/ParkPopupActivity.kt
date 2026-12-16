package com.bezza.dash.companion

import android.app.Activity
import android.app.KeyguardManager
import android.app.NotificationManager
import android.content.Context
import android.content.Intent
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.os.Build
import android.os.Bundle
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.view.WindowManager
import android.widget.LinearLayout
import android.widget.TextView
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

/**
 * 「已停好车？」的全屏弹窗：车上的蓝牙一断开，通知带着全屏意图（full-screen intent）把它弹出来，
 * 像来电一样亮屏、盖在锁屏上。纯原生画的（不起 Flutter，几十毫秒就出来）。
 * · 「拍照 / 记楼层」→ 打开 app 的停车页（和点通知一样）
 * · 「不用了」→ 关掉，通知也收掉
 * 系统只在「手机锁着 / 熄屏」时才真的全屏弹；亮着屏用手机时系统会改成顶部横幅，这是安卓的规矩。
 */
class ParkPopupActivity : Activity() {
    private fun dp(v: Int): Int = (v * resources.displayMetrics.density + 0.5f).toInt()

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
        setContentView(build(intent.getLongExtra(EXTRA_OFF_AT, 0L)))
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        setContentView(build(intent.getLongExtra(EXTRA_OFF_AT, 0L)))
    }

    private fun roundRect(color: Int, radiusDp: Int): GradientDrawable = GradientDrawable().apply {
        setColor(color)
        cornerRadius = dp(radiusDp).toFloat()
    }

    private fun text(s: String, sp: Float, color: Int, bold: Boolean = false): TextView = TextView(this).apply {
        text = s
        textSize = sp
        setTextColor(color)
        gravity = Gravity.CENTER
        if (bold) setTypeface(typeface, Typeface.BOLD)
    }

    private fun button(label: String, primary: Boolean, onClick: () -> Unit): TextView =
        text(label, 18f, if (primary) Color.parseColor("#10101E") else Color.WHITE, primary).apply {
            background = if (primary) {
                GradientDrawable(
                    GradientDrawable.Orientation.LEFT_RIGHT,
                    intArrayOf(Color.parseColor("#8B6BFF"), Color.parseColor("#4FD1FF")),
                ).apply { cornerRadius = dp(16).toFloat() }
            } else {
                roundRect(Color.parseColor("#26FFFFFF"), 16)
            }
            setPadding(0, dp(15), 0, dp(15))
            setOnClickListener { onClick() }
            layoutParams = LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT)
                .apply { topMargin = dp(10) }
        }

    private fun build(offAt: Long): View {
        val root = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.CENTER
            background = GradientDrawable(
                GradientDrawable.Orientation.TL_BR,
                intArrayOf(Color.parseColor("#1B1240"), Color.parseColor("#0D0E1C"), Color.parseColor("#0F3A5A")),
            )
            setPadding(dp(18), dp(24), dp(18), dp(24))
        }
        val card = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.CENTER_HORIZONTAL
            background = roundRect(Color.parseColor("#EB1E1F34"), 28)
            setPadding(dp(22), dp(28), dp(22), dp(22))
        }
        val pin = text("P", 34f, Color.WHITE, true).apply {
            background = GradientDrawable(
                GradientDrawable.Orientation.TL_BR,
                intArrayOf(Color.parseColor("#8B6BFF"), Color.parseColor("#4FD1FF")),
            ).apply { shape = GradientDrawable.OVAL }
            layoutParams = LinearLayout.LayoutParams(dp(76), dp(76)).apply { bottomMargin = dp(14) }
        }
        card.addView(pin)
        card.addView(text(CarBtLogic.TITLE, 26f, Color.WHITE, true))
        val at = if (offAt > 0) SimpleDateFormat("HH:mm", Locale.getDefault()).format(Date(offAt)) else ""
        card.addView(text(if (at.isEmpty()) "车上的蓝牙断开了" else "$at 车上的蓝牙断开了", 16f, Color.parseColor("#C8C9E4")).apply {
            setPadding(0, dp(8), 0, dp(14))
        })
        card.addView(button("拍照 / 记楼层", true) { openParking() })
        card.addView(button("不用了", false) { dismiss() })
        root.addView(card, LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT))
        return root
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
