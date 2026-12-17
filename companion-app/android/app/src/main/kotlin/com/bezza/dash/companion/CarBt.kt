package com.bezza.dash.companion

import android.Manifest
import android.app.AlarmManager
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.bluetooth.BluetoothAdapter
import android.bluetooth.BluetoothDevice
import android.bluetooth.BluetoothManager
import android.bluetooth.BluetoothProfile
import android.content.Context
import android.content.Intent
import android.content.SharedPreferences
import android.content.pm.PackageManager
import android.os.Build

/**
 * 「上车蓝牙」：照车机 CarBt.java 的做法，用户选一个每次上车都会连上的蓝牙。
 * 连上 / 断开由清单里登记的 [CarBtReceiver] 记下（app 关着也收得到）。
 * 手机这边多做一件事：断开后排一个 3 秒的闹钟（[CarBtAlarmReceiver]），
 * 到点还没连回来就弹「已停好车？」；期间连回来就把闹钟取消。
 *
 * 新系统（Android 12–16）上的限制，都不是代码绕得过去的：
 * · 「附近的设备」权限要一直开着，不然系统不把蓝牙广播给我们。
 * · Android 13 以上要允许通知。
 * · 在系统设置里「强行停止」过，直到下次手动打开 app 之前，广播和闹钟都收不到。
 * · 电池是「受限」、或者 app 很久没开被系统排到后面时，闹钟会被系统延后甚至不给。
 *   所以设置页请用户把电池设成「不限制」。
 * · 没有「精确闹钟」权限（Android 14 起默认不给），3 秒到点后可能再晚几十秒；
 *   手机已经进入休眠时可能晚几分钟。
 * · 手机刚重启、还没解锁过，收不到。
 */
object CarBt {
    private const val PREF = "carbt"
    private const val CHANNEL = "bezza_parking"
    const val NOTIFY_ID = 4501
    private const val ALARM_REQ = 4501
    private const val OPEN_REQ = 4502
    private const val POPUP_REQ = 4503

    const val ACTION_CHECK = "com.bezza.dash.companion.CARBT_CHECK"
    const val ACTION_OPEN_PARKING = "com.bezza.dash.companion.OPEN_PARKING"
    const val EXTRA_OFF_AT = "offAt"

    private fun prefs(c: Context): SharedPreferences =
        c.getSharedPreferences(PREF, Context.MODE_PRIVATE)

    private fun immutable(): Int =
        if (Build.VERSION.SDK_INT >= 23) PendingIntent.FLAG_IMMUTABLE else 0

    /** 选 / 清掉（addr 空 = 清掉）。选了以后马上问系统现在连没连着。 */
    fun set(c: Context, addr: String?, name: String?, graceMs: Long?, title: String?, body: String?) {
        cancelAlarm(c)
        cancelNotification(c)
        prefs(c).edit()
            .putString("addr", addr ?: "")
            .putString("name", name ?: "")
            .putBoolean("on", false).putLong("onAt", 0L).putLong("offAt", 0L)
            .putBoolean("known", false).putLong("handled", 0L)
            .putLong("grace", CarBtLogic.cleanGrace(graceMs))
            .putString("title", if (title.isNullOrBlank()) CarBtLogic.TITLE else title)
            .putString("body", if (body.isNullOrBlank()) CarBtLogic.BODY else body)
            .apply()
        refresh(c)
    }

    fun state(c: Context): Map<String, Any> {
        val sp = prefs(c)
        return mapOf(
            "addr" to (sp.getString("addr", "") ?: ""),
            "name" to (sp.getString("name", "") ?: ""),
            "on" to sp.getBoolean("on", false),
            "onAt" to sp.getLong("onAt", 0L),
            "offAt" to sp.getLong("offAt", 0L),
            "known" to sp.getBoolean("known", false),
        )
    }

    /** 系统广播：某个蓝牙连上 / 断开了。只管用户选的那一个。 */
    fun onAcl(c: Context, connected: Boolean, addr: String?, now: Long) {
        val sp = prefs(c)
        if (!CarBtLogic.sameAddress(sp.getString("addr", ""), addr)) return
        val e = sp.edit().putBoolean("on", connected).putBoolean("known", true)
        if (connected) e.putLong("onAt", now) else e.putLong("offAt", now)
        e.apply()
        if (connected) {
            // 又上车了：闹钟不用响了，还挂着的「已停好车？」也收掉
            cancelAlarm(c)
            cancelNotification(c)
        } else {
            scheduleAlarm(c, now, sp.getLong("grace", CarBtLogic.GRACE_MS))
        }
    }

    /** 3 秒的闹钟到了。 */
    fun onAlarm(c: Context, alarmOffAt: Long, now: Long) {
        val sp = prefs(c)
        val offAt = sp.getLong("offAt", 0L)
        val ok = CarBtLogic.shouldNotify(
            sp.getString("addr", ""),
            sp.getBoolean("on", false),
            offAt,
            alarmOffAt,
            sp.getLong("handled", 0L),
            now,
            sp.getLong("grace", CarBtLogic.GRACE_MS),
        )
        if (!ok) return
        sp.edit().putLong("handled", offAt).apply()
        if (notifyParked(c)) markForDart(c, offAt)
    }

    /**
     * 告诉 Dart 的后台兜底检查「这次停车手机已经提醒过了」，免得再补一条。
     * 写进 shared_preferences 插件用的文件（键要加 flutter. 前缀，整数存 Long），Dart 里读 park_bt_at。
     */
    private fun markForDart(c: Context, offAt: Long) {
        try {
            c.getSharedPreferences("FlutterSharedPreferences", Context.MODE_PRIVATE)
                .edit().putLong("flutter.park_bt_at", offAt).apply()
        } catch (_: Throwable) {
        }
    }

    private fun alarmIntent(c: Context, offAt: Long): PendingIntent {
        val i = Intent(c, CarBtAlarmReceiver::class.java)
            .setAction(ACTION_CHECK)
            .putExtra(EXTRA_OFF_AT, offAt)
        return PendingIntent.getBroadcast(
            c, ALARM_REQ, i, PendingIntent.FLAG_UPDATE_CURRENT or immutable())
    }

    /**
     * 用系统闹钟而不是 app 里的计时器：广播收完进程随时会被收掉，闹钟还在。
     * 优先用精确闹钟（清单里要了 USE_EXACT_ALARM / SCHEDULE_EXACT_ALARM）；万一系统没给，退而用 setAlarmClock，
     * 它也是准时的。不用「不精确闹钟」：熄屏打盹时它可能晚好几分钟，响的时候你已亮屏，通知就只剩横幅。
     */
    private fun scheduleAlarm(c: Context, offAt: Long, graceMs: Long) {
        try {
            val am = c.getSystemService(Context.ALARM_SERVICE) as AlarmManager
            val pi = alarmIntent(c, offAt)
            val at = offAt + graceMs
            val exact = Build.VERSION.SDK_INT < 31 || am.canScheduleExactAlarms()
            when {
                Build.VERSION.SDK_INT < 23 -> am.set(AlarmManager.RTC_WAKEUP, at, pi)
                exact -> am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pi)
                // 没有精确闹钟权限：用「闹钟类」的，也是准时的，熄屏打盹时也照响（只会在状态栏闪一下闹钟图标）
                else -> {
                    val show = PendingIntent.getActivity(
                        c, OPEN_REQ, Intent(c, MainActivity::class.java), PendingIntent.FLAG_UPDATE_CURRENT or immutable())
                    am.setAlarmClock(AlarmManager.AlarmClockInfo(at, show), pi)
                }
            }
        } catch (_: Throwable) {
        }
    }

    private fun cancelAlarm(c: Context) {
        try {
            val am = c.getSystemService(Context.ALARM_SERVICE) as AlarmManager
            am.cancel(alarmIntent(c, 0L))
        } catch (_: Throwable) {
        }
    }

    private fun cancelNotification(c: Context) {
        try {
            (c.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager).cancel(NOTIFY_ID)
        } catch (_: Throwable) {
        }
    }

    /** 弹「已停好车？点这里记录停车位置」。点了打开 app 直接到停车记录页。回有没有弹出来。 */
    fun notifyParked(c: Context): Boolean {
        try {
            val nm = c.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
            if (Build.VERSION.SDK_INT >= 26) {
                val ch = NotificationChannel(CHANNEL, "停车提醒", NotificationManager.IMPORTANCE_HIGH)
                ch.description = "车上的蓝牙断开后，提醒你记下停车位置"
                nm.createNotificationChannel(ch)
            }
            if (Build.VERSION.SDK_INT >= 33 &&
                c.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED
            ) return false
            if (Build.VERSION.SDK_INT >= 24 && !nm.areNotificationsEnabled()) return false

            val open = Intent(c, MainActivity::class.java)
                .setAction(ACTION_OPEN_PARKING)
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP)
            val pi = PendingIntent.getActivity(
                c, OPEN_REQ, open, PendingIntent.FLAG_UPDATE_CURRENT or immutable())

            val sp = prefs(c)
            // 全屏弹窗（锁屏 / 熄屏时像来电一样弹出）；亮屏时系统自动改成顶部横幅。Android 14 起要用户在系统里允许「全屏通知」
            val pop = Intent(c, ParkPopupActivity::class.java)
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP)
                .putExtra(ParkPopupActivity.EXTRA_OFF_AT, sp.getLong("offAt", 0L))
            val popPi = PendingIntent.getActivity(
                c, POPUP_REQ, pop, PendingIntent.FLAG_UPDATE_CURRENT or immutable())
            val title = sp.getString("title", null) ?: CarBtLogic.TITLE
            val body = sp.getString("body", null) ?: CarBtLogic.BODY
            @Suppress("DEPRECATION")
            val b = if (Build.VERSION.SDK_INT >= 26) Notification.Builder(c, CHANNEL) else Notification.Builder(c)
            b.setSmallIcon(R.mipmap.ic_launcher)
                .setContentTitle(title)
                .setContentText(body)
                .setContentIntent(pi)
                .setAutoCancel(true)
                .setWhen(System.currentTimeMillis())
                .setShowWhen(true)
                .setFullScreenIntent(popPi, true)
            if (Build.VERSION.SDK_INT < 26) {
                @Suppress("DEPRECATION")
                b.setPriority(Notification.PRIORITY_HIGH).setDefaults(Notification.DEFAULT_ALL)
            }
            nm.notify(NOTIFY_ID, b.build())
            // 亮着屏在用别的 app（Grab）时系统只给横幅：有「显示在其他应用上层」权限就自己盖一个全屏的上去
            if (ParkOverlay.wanted(c)) ParkOverlay.show(c, sp.getLong("offAt", 0L))
            return true
        } catch (_: Throwable) {
            return false
        }
    }

    /** 能不能全屏弹出（Android 14 起要用户允许）。旧系统一直可以。 */
    fun canFullScreen(c: Context): Boolean = try {
        Build.VERSION.SDK_INT < 34 ||
            (c.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager).canUseFullScreenIntent()
    } catch (_: Throwable) {
        true
    }

    /** 能不能在别的 app 上层弹（「显示在其他应用上层」）。 */
    fun canOverlay(c: Context): Boolean = ParkOverlay.canDraw(c)

    fun adapter(c: Context): BluetoothAdapter? = try {
        (c.getSystemService(Context.BLUETOOTH_SERVICE) as? BluetoothManager)?.adapter
    } catch (_: Throwable) {
        null
    }

    fun hasPermission(c: Context): Boolean =
        Build.VERSION.SDK_INT < 31 ||
            c.checkSelfPermission(Manifest.permission.BLUETOOTH_CONNECT) == PackageManager.PERMISSION_GRANTED

    /** 已配对的蓝牙（不要纯 BLE 的手环之类）。没权限 / 蓝牙关着回空的。 */
    fun bonded(c: Context): List<Map<String, String>> {
        val out = ArrayList<Map<String, String>>()
        try {
            if (!hasPermission(c)) return out
            val ad = adapter(c) ?: return out
            for (d in ad.bondedDevices ?: emptySet<BluetoothDevice>()) {
                if (d.type == BluetoothDevice.DEVICE_TYPE_LE) continue
                out.add(mapOf("name" to (d.name ?: ""), "addr" to (d.address ?: "")))
            }
        } catch (_: Throwable) {
        }
        return out
    }

    /**
     * 问系统「这个设备现在连着吗」（免提和音乐两种连接都看）。
     * 只在选设备时和 app 启动时问一次，用来对齐「选的时候人已经在车上」「app 关着的时候连上了」。
     */
    fun refresh(c: Context) {
        try {
            val app = c.applicationContext
            val sp = prefs(app)
            val want = sp.getString("addr", "") ?: ""
            val ad = adapter(app)
            if (want.isEmpty() || ad == null || !hasPermission(app) || !ad.isEnabled) return
            var seen = false
            var left = 2
            val done = {
                left -= 1
                if (left == 0) {
                    val was = sp.getBoolean("on", false)
                    val now = System.currentTimeMillis()
                    val e = sp.edit().putBoolean("known", true)
                    if (seen && !was) {
                        e.putBoolean("on", true).putLong("onAt", now)
                        cancelAlarm(app)
                    }
                    // 这里发现「其实没连着」不弹通知：只有真的收到断开广播才算下车
                    if (!seen && was) e.putBoolean("on", false).putLong("offAt", now).putLong("handled", now)
                    e.apply()
                }
            }
            for (p in intArrayOf(BluetoothProfile.A2DP, BluetoothProfile.HEADSET)) {
                val ok = ad.getProfileProxy(app, object : BluetoothProfile.ServiceListener {
                    override fun onServiceConnected(profile: Int, proxy: BluetoothProfile) {
                        try {
                            for (d in proxy.connectedDevices) {
                                if (CarBtLogic.sameAddress(want, d.address)) seen = true
                            }
                        } catch (_: Throwable) {
                        }
                        try {
                            ad.closeProfileProxy(profile, proxy)
                        } catch (_: Throwable) {
                        }
                        done()
                    }

                    override fun onServiceDisconnected(profile: Int) {}
                }, p)
                if (!ok) done()
            }
        } catch (_: Throwable) {
        }
    }
}
