package com.bezza.dash.companion

/**
 * 「上车蓝牙」的纯逻辑，不碰任何 Android 的东西（所以能直接单测）。
 * 和 Dart 那边 lib/services/car_bt.dart 里的 sameBtAddress / shouldNotifyParked 是同一套规矩，
 * 改一边要记得改另一边。
 */
object CarBtLogic {
    /** 断开多久还没连回来才算「停好车」。和车机一样 3 秒（蓝牙几乎不会抖）。 */
    const val GRACE_MS = 3_000L

    /** 闹钟可能早到一点点，差这么多以内都算到点。 */
    const val SLACK_MS = 1_000L

    const val TITLE = "已停好车？"
    const val BODY = "点这里记录停车位置"

    /** 蓝牙地址比较：不分大小写，空的永远不相等。 */
    fun sameAddress(a: String?, b: String?): Boolean {
        val x = (a ?: "").trim().uppercase()
        val y = (b ?: "").trim().uppercase()
        return x.isNotEmpty() && x == y
    }

    /**
     * 闹钟到了（now），要不要弹通知。
     * · 没选设备、又连上了：不弹。
     * · alarmOffAt（排这个闹钟的那次断开）不是最后一次断开：中间抖过，等新的闹钟。
     * · 这次断开已经弹过（handledOffAt）：不重复。
     * · 还没到防抖时间：不弹。
     */
    fun shouldNotify(
        chosen: String?,
        on: Boolean,
        offAt: Long,
        alarmOffAt: Long,
        handledOffAt: Long,
        now: Long,
        graceMs: Long = GRACE_MS,
        slackMs: Long = SLACK_MS,
    ): Boolean {
        if (chosen.isNullOrBlank() || on) return false
        if (offAt <= 0L || offAt != alarmOffAt) return false
        if (offAt <= handledOffAt) return false
        return now - offAt >= graceMs - slackMs
    }

    /** Dart 交过来的防抖时间：不合理的（太短 / 太长）就用默认的。 */
    fun cleanGrace(ms: Long?): Long =
        if (ms == null || ms < 1_000L || ms > 600_000L) GRACE_MS else ms
}
