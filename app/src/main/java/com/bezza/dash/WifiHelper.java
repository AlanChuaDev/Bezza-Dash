package com.bezza.dash;

import android.annotation.SuppressLint;
import android.content.Context;
import android.net.ConnectivityManager;
import android.net.Network;
import android.net.NetworkCapabilities;
import android.net.NetworkRequest;
import android.net.wifi.ScanResult;
import android.net.wifi.WifiInfo;
import android.net.wifi.WifiManager;
import android.net.wifi.WifiNetworkSpecifier;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.ArrayList;
import java.util.Collections;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

/** 车机自己的 WiFi 列表：扫描附近的 WiFi、输入密码连接（不用系统设置页）。
 *  连接用 WifiNetworkSpecifier（安卓 10+ 唯一允许 app 自己连的办法）：系统可能弹一次「允许连接」，
 *  连上后把整个 app 的网络绑到这个 WiFi（WebView 也走它）。 */
final class WifiHelper {
    interface Sink { void send(String fn, String json); }

    private final Context ctx;
    private final Sink sink;
    private final WifiManager wm;
    private final ConnectivityManager cm;
    private final Handler main = new Handler(Looper.getMainLooper());
    private ConnectivityManager.NetworkCallback cb;
    private Network bound;
    private String boundSsid = "";
    private boolean connecting = false;

    WifiHelper(Context c, Sink s) {
        ctx = c.getApplicationContext(); sink = s;
        wm = (WifiManager) ctx.getSystemService(Context.WIFI_SERVICE);
        cm = (ConnectivityManager) ctx.getSystemService(Context.CONNECTIVITY_SERVICE);
    }

    /** {"hw":true,"on":true,"connected":true,"ssid":"xxx","connecting":false} —— connected = 现在走的是 WiFi（系统连的 / 本 app 连的） */
    @SuppressLint("MissingPermission")
    String state() {
        JSONObject o = new JSONObject();
        try {
            o.put("hw", wm != null);
            o.put("on", wm != null && wm.isWifiEnabled());
            boolean conn = false; String ssid = "";
            if (cm != null) {
                Network n = cm.getActiveNetwork();
                NetworkCapabilities c = n == null ? null : cm.getNetworkCapabilities(n);
                if (c != null && c.hasTransport(NetworkCapabilities.TRANSPORT_WIFI)) conn = true;
                if (!conn && bound != null) {                       // 我们自己绑的 WiFi（不一定是系统默认网络）
                    NetworkCapabilities b = cm.getNetworkCapabilities(bound);
                    if (b != null && b.hasTransport(NetworkCapabilities.TRANSPORT_WIFI)) { conn = true; ssid = boundSsid; }
                }
            }
            if (conn && ssid.isEmpty() && wm != null) {
                try { WifiInfo wi = wm.getConnectionInfo(); if (wi != null && wi.getSSID() != null && !"<unknown ssid>".equals(wi.getSSID())) ssid = wi.getSSID().replace("\"", ""); } catch (Throwable ignored) { }
            }
            o.put("connected", conn); o.put("ssid", ssid); o.put("connecting", connecting);
        } catch (Exception ignored) { }
        return o.toString();
    }

    /** 附近的 WiFi：[{ssid, level(0-4), secure}]，信号强的在前，同名只留最强的。要定位权限（已有）。 */
    @SuppressLint("MissingPermission")
    String scan() {
        JSONArray arr = new JSONArray();
        try {
            if (wm == null) return "[]";
            try { wm.startScan(); } catch (Throwable ignored) { }     // 系统会限频，失败就用上一次的结果
            List<ScanResult> rs = wm.getScanResults();
            Map<String, ScanResult> best = new HashMap<>();
            if (rs != null) for (ScanResult r : rs) {
                String s = r.SSID == null ? "" : r.SSID;
                if (s.isEmpty()) continue;
                ScanResult o = best.get(s);
                if (o == null || r.level > o.level) best.put(s, r);
            }
            List<ScanResult> list = new ArrayList<>(best.values());
            Collections.sort(list, (a, b) -> b.level - a.level);
            for (ScanResult r : list) {
                JSONObject j = new JSONObject();
                j.put("ssid", r.SSID);
                j.put("level", Math.max(0, Math.min(4, WifiManager.calculateSignalLevel(r.level, 5))));
                String cap = r.capabilities == null ? "" : r.capabilities;
                j.put("secure", cap.contains("WPA") || cap.contains("WEP") || cap.contains("SAE") || cap.contains("PSK") || cap.contains("EAP"));
                arr.put(j);
                if (arr.length() >= 20) break;
            }
        } catch (Throwable ignored) { }
        return arr.toString();
    }

    /** 连接；结果送 window.onWifiResult({ok, ssid, err}) */
    void connect(final String ssid, final String pwd) {
        if (cm == null || Build.VERSION.SDK_INT < 29) { result(false, ssid, "unsupported"); return; }
        release();
        connecting = true;
        try {
            WifiNetworkSpecifier.Builder b = new WifiNetworkSpecifier.Builder().setSsid(ssid);
            if (pwd != null && !pwd.isEmpty()) b.setWpa2Passphrase(pwd);
            NetworkRequest req = new NetworkRequest.Builder()
                    .addTransportType(NetworkCapabilities.TRANSPORT_WIFI)
                    .removeCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET)   // 本地指定网络没有「已验证上网」标记
                    .setNetworkSpecifier(b.build()).build();
            cb = new ConnectivityManager.NetworkCallback() {
                @Override public void onAvailable(Network n) {
                    try { cm.bindProcessToNetwork(n); } catch (Throwable ignored) { }
                    bound = n; boundSsid = ssid; connecting = false;
                    result(true, ssid, "");
                }
                @Override public void onUnavailable() { connecting = false; result(false, ssid, "unavailable"); }
                @Override public void onLost(Network n) {
                    if (n.equals(bound)) { try { cm.bindProcessToNetwork(null); } catch (Throwable ignored) { } bound = null; boundSsid = ""; }
                }
            };
            cm.requestNetwork(req, cb, 30000);
        } catch (Throwable t) { connecting = false; result(false, ssid, String.valueOf(t.getMessage())); }
    }

    void release() {
        try { if (cb != null) cm.unregisterNetworkCallback(cb); } catch (Throwable ignored) { }
        cb = null;
        try { if (cm != null) cm.bindProcessToNetwork(null); } catch (Throwable ignored) { }
        bound = null; boundSsid = ""; connecting = false;
    }

    private void result(boolean ok, String ssid, String err) {
        try {
            JSONObject o = new JSONObject(); o.put("ok", ok); o.put("ssid", ssid); o.put("err", err);
            final String js = o.toString();
            main.post(() -> sink.send("onWifiResult", js));
        } catch (Exception ignored) { }
    }
}
