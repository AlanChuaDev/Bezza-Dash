package com.bezza.dash;

import android.bluetooth.BluetoothAdapter;
import android.bluetooth.BluetoothDevice;
import android.bluetooth.BluetoothProfile;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;

import org.json.JSONObject;

import java.util.List;

/**
 * 「上车蓝牙」：用户选一个每次上车都会连上的蓝牙（车上音响 / 主机）。
 * 连上 = 在车上；断开 = 下车。系统的蓝牙连接广播由清单里登记的接收器收，
 * 所以网页不在运行、app 被关掉的时候，连上 / 断开的时间也会被记下来；网页下次起来或每隔几秒问一次就知道。
 */
public class CarBt extends BroadcastReceiver {
    private static final String PREF = "carbt";

    @Override
    public void onReceive(Context c, Intent i) {
        try {
            String a = i.getAction();
            if (a == null) return;
            boolean on = BluetoothDevice.ACTION_ACL_CONNECTED.equals(a);
            if (!on && !BluetoothDevice.ACTION_ACL_DISCONNECTED.equals(a)) return;
            BluetoothDevice d = i.getParcelableExtra(BluetoothDevice.EXTRA_DEVICE);
            if (d == null) return;
            SharedPreferences sp = c.getSharedPreferences(PREF, Context.MODE_PRIVATE);
            String want = sp.getString("addr", "");
            if (want.isEmpty() || !want.equalsIgnoreCase(d.getAddress())) return;
            long now = System.currentTimeMillis();
            SharedPreferences.Editor e = sp.edit().putBoolean("on", on);
            if (on) e.putLong("onAt", now); else e.putLong("offAt", now);
            e.apply();
        } catch (Throwable ignored) { }
    }

    /** 选 / 清掉上车蓝牙。选了以后马上问系统现在连没连着。 */
    static void set(Context c, String addr, String name) {
        SharedPreferences sp = c.getSharedPreferences(PREF, Context.MODE_PRIVATE);
        sp.edit().putString("addr", addr == null ? "" : addr).putString("name", name == null ? "" : name)
                .putBoolean("on", false).putLong("onAt", 0).putLong("offAt", 0).putBoolean("known", false).apply();
        refresh(c);
    }

    /** {"addr":"..","name":"..","on":true,"onAt":ms,"offAt":ms,"known":true} */
    static String state(Context c) {
        SharedPreferences sp = c.getSharedPreferences(PREF, Context.MODE_PRIVATE);
        try {
            JSONObject o = new JSONObject();
            o.put("addr", sp.getString("addr", ""));
            o.put("name", sp.getString("name", ""));
            o.put("on", sp.getBoolean("on", false));
            o.put("onAt", sp.getLong("onAt", 0));
            o.put("offAt", sp.getLong("offAt", 0));
            o.put("known", sp.getBoolean("known", false));
            return o.toString();
        } catch (Exception e) { return "{}"; }
    }

    /**
     * 问系统「这个设备现在连着吗」（耳机 / 免提 和 音乐两种连接都看）。
     * 只在选设备时和 app 启动时问一次，用来对齐「选的时候人已经在车上」「app 关着的时候连上了」这两种情况。
     */
    static void refresh(final Context c) {
        try {
            final SharedPreferences sp = c.getSharedPreferences(PREF, Context.MODE_PRIVATE);
            final String want = sp.getString("addr", "");
            final BluetoothAdapter ad = BluetoothAdapter.getDefaultAdapter();
            if (want.isEmpty() || ad == null || !ad.isEnabled()) return;
            final boolean[] seen = { false };
            final int[] left = { 2 };
            final Runnable done = () -> {
                if (--left[0] > 0) return;
                boolean was = sp.getBoolean("on", false);
                long now = System.currentTimeMillis();
                SharedPreferences.Editor e = sp.edit().putBoolean("known", true);
                if (seen[0] && !was) e.putBoolean("on", true).putLong("onAt", now);
                if (!seen[0] && was) e.putBoolean("on", false).putLong("offAt", now);
                e.apply();
            };
            final int[] profiles = { BluetoothProfile.A2DP, BluetoothProfile.HEADSET };
            for (final int p : profiles) {
                boolean ok = ad.getProfileProxy(c, new BluetoothProfile.ServiceListener() {
                    @Override public void onServiceConnected(int profile, BluetoothProfile proxy) {
                        try {
                            List<BluetoothDevice> l = proxy.getConnectedDevices();
                            for (BluetoothDevice d : l) if (want.equalsIgnoreCase(d.getAddress())) seen[0] = true;
                        } catch (Throwable ignored) { }
                        try { ad.closeProfileProxy(profile, proxy); } catch (Throwable ignored) { }
                        done.run();
                    }
                    @Override public void onServiceDisconnected(int profile) { }
                }, p);
                if (!ok) done.run();
            }
        } catch (Throwable ignored) { }
    }
}
