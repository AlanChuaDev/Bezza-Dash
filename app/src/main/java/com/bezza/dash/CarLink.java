package com.bezza.dash;

import android.annotation.SuppressLint;
import android.bluetooth.BluetoothAdapter;
import android.bluetooth.BluetoothDevice;
import android.bluetooth.BluetoothGatt;
import android.bluetooth.BluetoothGattCallback;
import android.bluetooth.BluetoothGattCharacteristic;
import android.bluetooth.BluetoothGattDescriptor;
import android.bluetooth.BluetoothGattService;
import android.bluetooth.BluetoothManager;
import android.bluetooth.BluetoothProfile;
import android.bluetooth.BluetoothSocket;
import android.bluetooth.le.BluetoothLeScanner;
import android.bluetooth.le.ScanCallback;
import android.bluetooth.le.ScanFilter;
import android.bluetooth.le.ScanRecord;
import android.bluetooth.le.ScanResult;
import android.bluetooth.le.ScanSettings;
import android.content.Context;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ConcurrentLinkedQueue;

/**
 * 车子的蓝牙连接（都不用 ESP32）：
 * 1. OBD 插头（ELM327 指令，例如 Vgate iCar 2 / vLinker / iCar Pro BLE / OBDLink）：经典蓝牙串口或 BLE 都支持
 *    连上后一直问转速、车速、水温…，结果交给网页 window.onObd(...)
 * 2. 蓝牙胎压传感器（气嘴帽式）：只听它们的广播，不用配对，原始资料交给网页 window.onTpms(...) 解读
 * 3. 选插头用的设备列表：已配对的 + 附近扫到的，交给 window.onBtScan(...)
 */
@SuppressLint("MissingPermission")
public class CarLink {
    interface Out { void js(String fn, String json); }

    private static final UUID SPP = UUID.fromString("00001101-0000-1000-8000-00805F9B34FB");
    private static final UUID CCCD = UUID.fromString("00002902-0000-1000-8000-00805f9b34fb");

    private final Context ctx;
    private final Out out;
    private final Handler ui = new Handler(Looper.getMainLooper());
    private final BluetoothAdapter ad;

    CarLink(Context c, Out o) {
        ctx = c.getApplicationContext(); out = o;
        BluetoothManager bm = (BluetoothManager) ctx.getSystemService(Context.BLUETOOTH_SERVICE);
        ad = bm == null ? null : bm.getAdapter();
    }

    boolean available() { return ad != null; }
    boolean enabled() { try { return ad != null && ad.isEnabled(); } catch (Throwable t) { return false; } }

    // =====================================================================
    // 设备列表（选 OBD 插头）
    // =====================================================================
    String bonded() {
        JSONArray a = new JSONArray();
        try {
            for (BluetoothDevice d : ad.getBondedDevices()) {
                JSONObject o = new JSONObject();
                o.put("name", d.getName() == null ? "" : d.getName()); o.put("addr", d.getAddress()); o.put("bonded", true);
                o.put("ble", d.getType() == BluetoothDevice.DEVICE_TYPE_LE);
                a.put(o);
            }
        } catch (Throwable ignored) { }
        return a.toString();
    }

    private ScanCallback listCb;
    void scanDevices(int ms) {
        try {
            BluetoothLeScanner sc = ad.getBluetoothLeScanner(); if (sc == null) return;
            if (listCb != null) try { sc.stopScan(listCb); } catch (Throwable ignored) { }
            final Map<String, Boolean> seen = new HashMap<>();
            listCb = new ScanCallback() {
                @Override public void onScanResult(int type, ScanResult r) {
                    try {
                        String name = r.getScanRecord() != null ? r.getScanRecord().getDeviceName() : null;
                        if (name == null) name = r.getDevice().getName();
                        if (name == null || name.isEmpty() || seen.containsKey(r.getDevice().getAddress())) return;
                        seen.put(r.getDevice().getAddress(), true);
                        JSONObject o = new JSONObject(); o.put("name", name); o.put("addr", r.getDevice().getAddress()); o.put("ble", true); o.put("rssi", r.getRssi());
                        out.js("onBtScan", o.toString());
                    } catch (Throwable ignored) { }
                }
            };
            final ScanCallback cb = listCb;
            sc.startScan(null, new ScanSettings.Builder().setScanMode(ScanSettings.SCAN_MODE_LOW_LATENCY).build(), cb);
            ui.postDelayed(() -> { try { sc.stopScan(cb); } catch (Throwable ignored) { } out.js("onBtScan", "{\"done\":true}"); }, ms);
        } catch (Throwable t) { out.js("onBtScan", "{\"done\":true,\"err\":" + JSONObject.quote(String.valueOf(t.getMessage())) + "}"); }
    }

    // =====================================================================
    // OBD（ELM327）
    // =====================================================================
    private interface Pipe { void write(String s) throws IOException; String read(long ms) throws IOException; void close(); }

    /** 经典蓝牙串口（iCar 2 蓝牙版、vLinker、OBDLink） */
    private static class SppPipe implements Pipe {
        final BluetoothSocket s; final InputStream in; final OutputStream os;
        SppPipe(BluetoothDevice d) throws IOException {
            BluetoothSocket k;
            try { k = d.createRfcommSocketToServiceRecord(SPP); k.connect(); }
            catch (IOException e) {
                k = d.createInsecureRfcommSocketToServiceRecord(SPP);       // 有些翻版只接受这种
                k.connect();
            }
            s = k; in = s.getInputStream(); os = s.getOutputStream();
        }
        public void write(String c) throws IOException { os.write((c + "\r").getBytes(StandardCharsets.US_ASCII)); os.flush(); }
        public String read(long ms) throws IOException {
            StringBuilder b = new StringBuilder(); long end = System.currentTimeMillis() + ms;
            while (System.currentTimeMillis() < end) {
                if (in.available() > 0) { int ch = in.read(); if (ch < 0) throw new IOException("closed"); if (ch == '>') return b.toString(); b.append((char) ch); }
                else try { Thread.sleep(8); } catch (InterruptedException e) { throw new IOException("stop"); }
            }
            throw new IOException("timeout");
        }
        public void close() { try { s.close(); } catch (IOException ignored) { } }
    }

    /** BLE（iCar Pro BLE 等）：找一个能「通知」的特征收资料、一个能「写」的特征送指令 */
    private class BlePipe implements Pipe {
        BluetoothGatt g; BluetoothGattCharacteristic wr; final StringBuilder buf = new StringBuilder(); final Object lock = new Object();
        volatile int stage = 0;   // 0 连接中 1 找服务 2 好了 -1 失败
        BlePipe(BluetoothDevice d) throws IOException {
            BluetoothGattCallback cb = new BluetoothGattCallback() {
                @Override public void onConnectionStateChange(BluetoothGatt gatt, int st, int ns) {
                    if (ns == BluetoothProfile.STATE_CONNECTED) { stage = 1; gatt.discoverServices(); }
                    else { stage = -1; synchronized (lock) { lock.notifyAll(); } }
                }
                @Override public void onServicesDiscovered(BluetoothGatt gatt, int st) {
                    BluetoothGattCharacteristic nt = null, w = null;
                    for (BluetoothGattService sv : gatt.getServices()) {
                        BluetoothGattCharacteristic n2 = null, w2 = null;
                        for (BluetoothGattCharacteristic c : sv.getCharacteristics()) {
                            int p = c.getProperties();
                            if (n2 == null && (p & (BluetoothGattCharacteristic.PROPERTY_NOTIFY | BluetoothGattCharacteristic.PROPERTY_INDICATE)) != 0) n2 = c;
                            if (w2 == null && (p & (BluetoothGattCharacteristic.PROPERTY_WRITE | BluetoothGattCharacteristic.PROPERTY_WRITE_NO_RESPONSE)) != 0) w2 = c;
                        }
                        String u = sv.getUuid().toString().toLowerCase(Locale.US);
                        if (n2 != null && w2 != null && !u.startsWith("00001800") && !u.startsWith("00001801") && !u.startsWith("0000180a")) { nt = n2; w = w2; if (u.startsWith("0000fff0") || u.startsWith("0000ffe0") || u.startsWith("e7810a71")) break; }
                    }
                    if (nt == null || w == null) { stage = -1; synchronized (lock) { lock.notifyAll(); } return; }
                    wr = w; gatt.setCharacteristicNotification(nt, true);
                    BluetoothGattDescriptor ds = nt.getDescriptor(CCCD);
                    if (ds != null) {
                        ds.setValue((nt.getProperties() & BluetoothGattCharacteristic.PROPERTY_NOTIFY) != 0 ? BluetoothGattDescriptor.ENABLE_NOTIFICATION_VALUE : BluetoothGattDescriptor.ENABLE_INDICATION_VALUE);
                        gatt.writeDescriptor(ds);
                    }
                    stage = 2; synchronized (lock) { lock.notifyAll(); }
                }
                @Override public void onCharacteristicChanged(BluetoothGatt gatt, BluetoothGattCharacteristic c) {
                    byte[] v = c.getValue(); if (v == null) return;
                    synchronized (lock) { buf.append(new String(v, StandardCharsets.US_ASCII)); lock.notifyAll(); }
                }
            };
            g = Build.VERSION.SDK_INT >= 23 ? d.connectGatt(ctx, false, cb, BluetoothDevice.TRANSPORT_LE) : d.connectGatt(ctx, false, cb);
            long end = System.currentTimeMillis() + 12000;
            synchronized (lock) { while (stage >= 0 && stage < 2 && System.currentTimeMillis() < end) try { lock.wait(300); } catch (InterruptedException e) { break; } }
            if (stage != 2) { close(); throw new IOException("ble"); }
            try { Thread.sleep(300); } catch (InterruptedException ignored) { }
        }
        public void write(String c) throws IOException {
            if (stage != 2) throw new IOException("closed");
            byte[] all = (c + "\r").getBytes(StandardCharsets.US_ASCII);
            for (int i = 0; i < all.length; i += 20) {                    // 一次最多 20 字节
                byte[] part = java.util.Arrays.copyOfRange(all, i, Math.min(all.length, i + 20));
                wr.setValue(part); wr.setWriteType((wr.getProperties() & BluetoothGattCharacteristic.PROPERTY_WRITE_NO_RESPONSE) != 0 ? BluetoothGattCharacteristic.WRITE_TYPE_NO_RESPONSE : BluetoothGattCharacteristic.WRITE_TYPE_DEFAULT);
                if (!g.writeCharacteristic(wr)) { try { Thread.sleep(30); } catch (InterruptedException ignored) { } g.writeCharacteristic(wr); }
                try { Thread.sleep(15); } catch (InterruptedException ignored) { }
            }
        }
        public String read(long ms) throws IOException {
            long end = System.currentTimeMillis() + ms;
            synchronized (lock) {
                while (true) {
                    int k = buf.indexOf(">");
                    if (k >= 0) { String r = buf.substring(0, k); buf.delete(0, k + 1); return r; }
                    if (stage != 2) throw new IOException("closed");
                    long left = end - System.currentTimeMillis(); if (left <= 0) throw new IOException("timeout");
                    try { lock.wait(Math.min(left, 200)); } catch (InterruptedException e) { throw new IOException("stop"); }
                }
            }
        }
        public void close() { stage = -1; try { g.disconnect(); g.close(); } catch (Throwable ignored) { } }
    }

    private volatile boolean obdWant = false;
    private volatile String obdAddr = "";
    private Thread obdT;
    private Pipe pipe;
    private final ConcurrentLinkedQueue<String> jobs = new ConcurrentLinkedQueue<>();
    private int[] supported = new int[0];

    void obdStart(String addr) {
        obdStop();
        if (addr == null || addr.isEmpty() || ad == null) return;
        obdAddr = addr; obdWant = true;
        obdT = new Thread(this::obdLoop, "obd"); obdT.start();
    }
    void obdStop() {
        obdWant = false;
        Thread t = obdT; obdT = null;
        if (t != null) t.interrupt();
        Pipe p = pipe; pipe = null; if (p != null) p.close();
    }
    void obdJob(String what) { jobs.add(what); }

    private void state(String s, String why) {
        try { JSONObject o = new JSONObject(); o.put("state", s); if (why != null) o.put("why", why); out.js("onObd", o.toString()); } catch (Throwable ignored) { }
    }

    private String cmd(String c, long ms) throws IOException {
        Pipe p = pipe; if (p == null) throw new IOException("closed");
        p.write(c);
        String r = p.read(ms);
        return r.replace("\r", "\n").replace("SEARCHING...", "").trim();
    }

    private void obdLoop() {
        while (obdWant) {
            state("connecting", null);
            try {
                BluetoothDevice d = ad.getRemoteDevice(obdAddr);
                try { ad.cancelDiscovery(); } catch (Throwable ignored) { }
                pipe = d.getType() == BluetoothDevice.DEVICE_TYPE_LE ? new BlePipe(d) : new SppPipe(d);
                init();
                pollLoop();
            } catch (Throwable t) {
                if (obdWant) state("err", String.valueOf(t.getMessage()));
            }
            Pipe p = pipe; pipe = null; if (p != null) p.close();
            for (int i = 0; i < 50 && obdWant; i++) try { Thread.sleep(100); } catch (InterruptedException e) { return; }   // 5 秒后再试
        }
        state("off", null);
    }

    private void init() throws IOException {
        String id = "";
        try { id = cmd("ATZ", 3000); } catch (IOException e) { cmd("ATZ", 3000); }
        for (String c : new String[]{"ATE0", "ATL0", "ATS0", "ATH0", "ATAT1", "ATSP0"}) cmd(c, 1500);
        List<Integer> sup = new ArrayList<>();
        int base = 0;
        while (base <= 0x40) {
            String r = cmd(String.format(Locale.US, "01%02X", base), base == 0 ? 10000 : 3000);
            int[] b = bytesFor(r, 0x41, base, 4);
            if (b == null) { if (base == 0) { state("noecu", r.replace("\n", " ")); throw new IOException("noecu"); } break; }
            long mask = ((long) b[0] << 24) | (b[1] << 16) | (b[2] << 8) | b[3];
            for (int i = 0; i < 32; i++) if ((mask & (1L << (31 - i))) != 0) sup.add(base + i + 1);
            if ((mask & 1) == 0) break;
            base += 0x20;
        }
        supported = new int[sup.size()]; for (int i = 0; i < sup.size(); i++) supported[i] = sup.get(i);
        String proto = ""; try { proto = cmd("ATDPN", 1500); } catch (IOException ignored) { }
        try {
            JSONObject o = new JSONObject(); o.put("state", "on"); o.put("id", id.replace("\n", " ").trim()); o.put("proto", proto);
            JSONArray a = new JSONArray(); for (int p : supported) a.put(p); o.put("pids", a);
            out.js("onObd", o.toString());
        } catch (Throwable ignored) { }
    }

    private boolean has(int pid) { for (int p : supported) if (p == pid) return true; return false; }

    /** 在回应里找「41 XX …」，返回后面 n 个数据字节 */
    private static int[] bytesFor(String r, int mode, int pid, int n) {
        String h = r.replaceAll("[^0-9A-Fa-f\n]", "").toUpperCase(Locale.US);
        String key = String.format(Locale.US, "%02X%02X", mode, pid);
        for (String line : h.split("\n")) {
            int k = line.indexOf(key);
            if (k < 0 || line.length() < k + 4 + n * 2) continue;
            int[] b = new int[n];
            for (int i = 0; i < n; i++) b[i] = Integer.parseInt(line.substring(k + 4 + i * 2, k + 6 + i * 2), 16);
            return b;
        }
        return null;
    }

    private static final int[] SLOW = {0x05, 0x0F, 0x11, 0x04, 0x10, 0x0B, 0x42, 0x2F, 0x0E, 0x06, 0x07, 0x1F};

    private void pollLoop() throws IOException {
        int slow = 0, cycle = 0, quiet = 0;
        JSONObject d = new JSONObject();
        while (obdWant) {
            String job; while ((job = jobs.poll()) != null) runJob(job);
            try {
                boolean any = false;
                any |= read(0x0C, d); any |= read(0x0D, d);
                for (int k = 0; k < SLOW.length; k++) {                  // 每轮多问一项比较慢变化的
                    int pid = SLOW[(slow++) % SLOW.length];
                    if (has(pid)) { any |= read(pid, d); break; }
                }
                if (cycle++ % 12 == 0 && !has(0x42)) {                     // ECU 没给电压：用插头自己量的
                    String rv = cmd("ATRV", 1500).replaceAll("[^0-9.]", "");
                    try { if (!rv.isEmpty()) d.put("volt", Double.parseDouble(rv)); } catch (Throwable ignored) { }
                }
                quiet = any ? 0 : quiet + 1;
                if (quiet > 6) { state("idle", "引擎没开（插头连着，但车子电脑没回应）"); try { Thread.sleep(3000); } catch (InterruptedException e) { return; } cmd("0100", 8000); quiet = 0; continue; }
                d.put("t", System.currentTimeMillis()); d.put("state", "on");
                out.js("onObd", d.toString());
            } catch (org.json.JSONException ignored) { }
        }
    }

    private boolean read(int pid, JSONObject d) throws IOException, org.json.JSONException {
        int n = (pid == 0x0C || pid == 0x10 || pid == 0x42 || pid == 0x1F) ? 2 : 1;
        int[] b = bytesFor(cmd(String.format(Locale.US, "01%02X", pid), 1500), 0x41, pid, n);
        if (b == null) return false;
        switch (pid) {
            case 0x0C: d.put("rpm", ((b[0] << 8) + b[1]) / 4); break;
            case 0x0D: d.put("speed", b[0]); break;
            case 0x05: d.put("coolant", b[0] - 40); break;
            case 0x0F: d.put("iat", b[0] - 40); break;
            case 0x11: d.put("throttle", Math.round(b[0] * 1000 / 255.0) / 10.0); break;
            case 0x04: d.put("load", Math.round(b[0] * 1000 / 255.0) / 10.0); break;
            case 0x10: d.put("maf", ((b[0] << 8) + b[1]) / 100.0); break;
            case 0x0B: d.put("map", b[0]); break;
            case 0x42: d.put("volt", ((b[0] << 8) + b[1]) / 1000.0); break;
            case 0x2F: d.put("fuel", Math.round(b[0] * 1000 / 255.0) / 10.0); break;
            case 0x0E: d.put("timing", b[0] / 2.0 - 64); break;
            case 0x06: d.put("stft", Math.round((b[0] - 128) * 1000 / 128.0) / 10.0); break;
            case 0x07: d.put("ltft", Math.round((b[0] - 128) * 1000 / 128.0) / 10.0); break;
            case 0x1F: d.put("runtime", (b[0] << 8) + b[1]); break;
        }
        return true;
    }

    /** 读 / 清故障码 */
    private void runJob(String job) {
        try {
            JSONObject o = new JSONObject();
            if ("dtc".equals(job)) {
                String r = cmd("03", 6000);
                JSONArray codes = new JSONArray();
                String h = r.replaceAll("[^0-9A-Fa-f\n]", "").toUpperCase(Locale.US);
                for (String line : h.split("\n")) {
                    int k = line.indexOf("43"); if (k < 0) continue;
                    String p = line.substring(k + 2);
                    // CAN：43 后面第一个字节是故障码数目
                    if (p.length() >= 2) { int cnt = Integer.parseInt(p.substring(0, 2), 16); if (p.length() - 2 == cnt * 4) p = p.substring(2); }
                    for (int i = 0; i + 4 <= p.length(); i += 4) {
                        int a = Integer.parseInt(p.substring(i, i + 2), 16), b = Integer.parseInt(p.substring(i + 2, i + 4), 16);
                        if (a == 0 && b == 0) continue;
                        String code = "PCBU".charAt(a >> 6) + "" + ((a >> 4) & 3) + Integer.toHexString(a & 0xF).toUpperCase(Locale.US) + String.format(Locale.US, "%02X", b);
                        boolean dup = false; for (int j = 0; j < codes.length(); j++) if (codes.getString(j).equals(code)) dup = true;
                        if (!dup) codes.put(code);
                    }
                }
                o.put("dtc", codes); o.put("raw", r.replace("\n", " "));
            } else if ("clear".equals(job)) {
                String r = cmd("04", 6000);
                o.put("cleared", r.replace(" ", "").contains("44"));
            }
            out.js("onObdJob", o.toString());
        } catch (Throwable t) {
            out.js("onObdJob", "{\"err\":" + JSONObject.quote(String.valueOf(t.getMessage())) + "}");
        }
    }

    // =====================================================================
    // 蓝牙胎压传感器：只听广播
    // =====================================================================
    private ScanCallback tpmsCb;
    private volatile boolean tpmsDiag = false;
    private final Map<String, Long> lastSent = new HashMap<>();
    private final Runnable tpmsRestart = () -> { if (tpmsCb != null) { boolean dg = tpmsDiag; tpmsStop(); tpmsStart(dg); } };

    void tpmsStart(boolean diag) {
        tpmsStop();
        tpmsDiag = diag;
        try {
            BluetoothLeScanner sc = ad.getBluetoothLeScanner(); if (sc == null) return;
            tpmsCb = new ScanCallback() {
                @Override public void onScanResult(int type, ScanResult r) { onAdv(r); }
                @Override public void onBatchScanResults(List<ScanResult> rs) { for (ScanResult r : rs) onAdv(r); }
            };
            List<ScanFilter> f = null;
            if (!diag) {                              // 平常只听已知的两种，省电（萤幕关了系统也照样送）
                f = new ArrayList<>();
                f.add(new ScanFilter.Builder().setManufacturerData(0x0100, new byte[0]).build());   // TPMSII / ZEEPIN / TP630
                f.add(new ScanFilter.Builder().setDeviceName("BR").build());                        // SYTPMS
            }
            sc.startScan(f, new ScanSettings.Builder().setScanMode(diag ? ScanSettings.SCAN_MODE_LOW_LATENCY : ScanSettings.SCAN_MODE_BALANCED).build(), tpmsCb);
            ui.removeCallbacks(tpmsRestart); ui.postDelayed(tpmsRestart, 25 * 60_000L);   // 系统 30 分钟后会降级，先重开
        } catch (Throwable t) { out.js("onTpms", "{\"err\":" + JSONObject.quote(String.valueOf(t.getMessage())) + "}"); }
    }
    void tpmsStop() {
        ui.removeCallbacks(tpmsRestart);
        ScanCallback cb = tpmsCb; tpmsCb = null;
        if (cb != null) try { BluetoothLeScanner sc = ad.getBluetoothLeScanner(); if (sc != null) sc.stopScan(cb); } catch (Throwable ignored) { }
    }

    private static String hex(byte[] b) { StringBuilder s = new StringBuilder(); for (byte x : b) s.append(String.format(Locale.US, "%02X", x & 0xFF)); return s.toString(); }

    private void onAdv(ScanResult r) {
        try {
            ScanRecord rec = r.getScanRecord(); if (rec == null) return;
            String addr = r.getDevice().getAddress();
            long now = System.currentTimeMillis();
            synchronized (lastSent) { Long t = lastSent.get(addr); if (t != null && now - t < 1500) return; lastSent.put(addr, now); }
            byte[] raw = rec.getBytes(); if (raw == null) return;
            JSONArray mfr = new JSONArray(), svc = new JSONArray();
            for (int i = 0; i < raw.length; ) {                       // 一段一段拆广播资料
                int len = raw[i] & 0xFF; if (len == 0 || i + 1 + len > raw.length) break;
                int type = raw[i + 1] & 0xFF;
                byte[] v = java.util.Arrays.copyOfRange(raw, i + 2, i + 1 + len);
                if (type == 0xFF) mfr.put(hex(v)); else if (type == 0x16) svc.put(hex(v));
                i += 1 + len;
            }
            String name = rec.getDeviceName();
            if (!tpmsDiag && mfr.length() == 0) return;
            if (tpmsDiag && mfr.length() == 0 && svc.length() == 0 && name == null) return;
            JSONObject o = new JSONObject();
            o.put("a", addr); o.put("n", name == null ? "" : name); o.put("r", r.getRssi()); o.put("m", mfr); o.put("s", svc); o.put("raw", hex(raw));
            out.js("onTpms", o.toString());
        } catch (Throwable ignored) { }
    }

    void shutdown() { obdStop(); tpmsStop(); }
}
