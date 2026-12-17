package com.bezza.dash.companion

import android.content.Context
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.widget.LinearLayout
import android.widget.TextView
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

/** 「已停好车？」弹窗的画面（纯原生画的）。全屏弹窗 [ParkPopupActivity] 和盖在别的 app 上的 [ParkOverlay] 共用。 */
object ParkPopupView {
    private fun dp(c: Context, v: Int): Int = (v * c.resources.displayMetrics.density + 0.5f).toInt()

    private fun roundRect(c: Context, color: Int, radiusDp: Int): GradientDrawable = GradientDrawable().apply {
        setColor(color)
        cornerRadius = dp(c, radiusDp).toFloat()
    }

    private fun text(c: Context, s: String, sp: Float, color: Int, bold: Boolean = false): TextView = TextView(c).apply {
        text = s
        textSize = sp
        setTextColor(color)
        gravity = Gravity.CENTER
        if (bold) setTypeface(typeface, Typeface.BOLD)
    }

    private fun button(c: Context, label: String, primary: Boolean, onClick: () -> Unit): TextView =
        text(c, label, 18f, if (primary) Color.parseColor("#10101E") else Color.WHITE, primary).apply {
            background = if (primary) {
                GradientDrawable(
                    GradientDrawable.Orientation.LEFT_RIGHT,
                    intArrayOf(Color.parseColor("#8B6BFF"), Color.parseColor("#4FD1FF")),
                ).apply { cornerRadius = dp(c, 16).toFloat() }
            } else {
                roundRect(c, Color.parseColor("#26FFFFFF"), 16)
            }
            setPadding(0, dp(c, 15), 0, dp(c, 15))
            setOnClickListener { onClick() }
            layoutParams = LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT)
                .apply { topMargin = dp(c, 10) }
        }

    fun build(c: Context, offAt: Long, onOpen: () -> Unit, onDismiss: () -> Unit): View {
        val root = LinearLayout(c).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.CENTER
            background = GradientDrawable(
                GradientDrawable.Orientation.TL_BR,
                intArrayOf(Color.parseColor("#1B1240"), Color.parseColor("#0D0E1C"), Color.parseColor("#0F3A5A")),
            )
            setPadding(dp(c, 18), dp(c, 24), dp(c, 18), dp(c, 24))
        }
        val card = LinearLayout(c).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.CENTER_HORIZONTAL
            background = roundRect(c, Color.parseColor("#EB1E1F34"), 28)
            setPadding(dp(c, 22), dp(c, 28), dp(c, 22), dp(c, 22))
        }
        val pin = text(c, "P", 34f, Color.WHITE, true).apply {
            background = GradientDrawable(
                GradientDrawable.Orientation.TL_BR,
                intArrayOf(Color.parseColor("#8B6BFF"), Color.parseColor("#4FD1FF")),
            ).apply { shape = GradientDrawable.OVAL }
            layoutParams = LinearLayout.LayoutParams(dp(c, 76), dp(c, 76)).apply { bottomMargin = dp(c, 14) }
        }
        card.addView(pin)
        card.addView(text(c, CarBtLogic.TITLE, 26f, Color.WHITE, true))
        val at = if (offAt > 0) SimpleDateFormat("HH:mm", Locale.getDefault()).format(Date(offAt)) else ""
        card.addView(text(c, if (at.isEmpty()) "车上的蓝牙断开了" else "$at 车上的蓝牙断开了", 16f, Color.parseColor("#C8C9E4")).apply {
            setPadding(0, dp(c, 8), 0, dp(c, 14))
        })
        card.addView(button(c, "拍照 / 记楼层", true, onOpen))
        card.addView(button(c, "不用了", false, onDismiss))
        root.addView(card, LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT))
        return root
    }
}
