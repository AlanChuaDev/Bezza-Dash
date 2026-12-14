package com.bezza.dash.companion

import android.bluetooth.BluetoothDevice
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent

/**
 * 系统的蓝牙连上 / 断开广播（清单里登记，app 被划掉也收得到）。
 * 这两个广播只有系统发得出来，所以 exported 也不怕别的 app 假冒。
 */
class CarBtReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        try {
            val a = intent.action ?: return
            val on = a == BluetoothDevice.ACTION_ACL_CONNECTED
            if (!on && a != BluetoothDevice.ACTION_ACL_DISCONNECTED) return
            @Suppress("DEPRECATION")
            val d: BluetoothDevice = intent.getParcelableExtra(BluetoothDevice.EXTRA_DEVICE) ?: return
            CarBt.onAcl(context, on, d.address, System.currentTimeMillis())
        } catch (_: Throwable) {
        }
    }
}

/** 断开 45 秒后的闹钟：还没连回来就弹通知。只有自己的 PendingIntent 进得来。 */
class CarBtAlarmReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        try {
            if (intent.action != CarBt.ACTION_CHECK) return
            CarBt.onAlarm(context, intent.getLongExtra(CarBt.EXTRA_OFF_AT, 0L), System.currentTimeMillis())
        } catch (_: Throwable) {
        }
    }
}
