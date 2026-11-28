package com.bezza.dash;

import android.content.Context;
import android.net.Uri;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.security.MessageDigest;
import java.util.Arrays;
import java.util.HashMap;
import java.util.Map;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.atomic.AtomicLong;

/**
 * 地图离线缓存（像 Google 地图那样）：
 * · 看过的地图图块、样式、字体存在平板里（app 自己的资料夹，不会被系统随便清掉），满了丢最旧的
 * · 有网：图块直接用存着的（够新的话），没有就上网拿再存起来
 * · 没网：用存着的，旧一点也照用
 * · 开始导航时，网页会把整条路线沿途的图块网址交过来，先在后台抓好
 * 只缓存地图底图；路况、搜索、路线这些会变的东西一律不碰
 */
class TileCache {
    private final File dir;
    volatile long limit = 500L * 1024 * 1024;
    private final AtomicLong total = new AtomicLong(-1);
    private final AtomicInteger writes = new AtomicInteger();
    private final ExecutorService bg = Executors.newSingleThreadExecutor();
    private final ExecutorService fetchPool = Executors.newFixedThreadPool(3);
    final AtomicInteger prefetchLeft = new AtomicInteger();
    volatile int hits = 0, misses = 0, offline = 0;

    TileCache(Context ctx) {
        dir = new File(ctx.getFilesDir(), "tiles");
        //noinspection ResultOfMethodCallIgnored
        dir.mkdirs();
        bg.execute(this::recount);
    }

    /** 哪些网址要缓存：只有地图底图 */
    static boolean cacheable(String url) {
        if (url == null || !url.startsWith("https://")) return false;
        Uri u = Uri.parse(url);
        String h = u.getHost(), p = u.getPath() == null ? "" : u.getPath();
        if (h == null) return false;
        if (h.equals("tiles.openfreemap.org") || h.equals("tile.openstreetmap.org")) return true;
        if (h.equals("api.tomtom.com")) {
            String lp = p.toLowerCase();
            if (lp.contains("traffic") || lp.contains("incident") || lp.contains("search") || lp.contains("routing") || lp.contains("flow")) return false;
            return lp.startsWith("/map/") || lp.startsWith("/maps/orbis/map") || lp.startsWith("/maps/orbis/assets") || lp.startsWith("/style/");
        }
        return false;
    }

    /** 样式 / 清单这种会改的文件：1 天就算旧；图块、字体：30 天 */
    private static long maxAge(String url) {
        return isMeta(url) ? 86_400_000L : 30L * 86_400_000L;
    }

    /** 样式、TileJSON（里面有图块版本号）这类会改的文件 */
    private static boolean isMeta(String url) {
        String p = Uri.parse(url).getPath();
        if (p == null) return true;
        String last = p.substring(p.lastIndexOf('/') + 1);
        return p.endsWith(".json") || !last.contains(".");
    }

    /** 图块 / 字体常被用到的话，超过 7 天就在后台悄悄更新一次（顺便把写入时间刷新，清理空间时就不会先删掉常用的） */
    private static final long REFRESH_AGE = 7L * 86_400_000L;
    private final java.util.Set<String> refreshing = java.util.Collections.newSetFromMap(new java.util.concurrent.ConcurrentHashMap<String, Boolean>());

    private void refreshBg(final String url, final File f) {
        final String k = f.getName();
        if (!refreshing.add(k)) return;
        fetchPool.execute(() -> {
            try {
                Object[] r = fetch(url, null, 5000, 8000);
                if (r != null && (Integer) r[0] == 200) store(f, (byte[]) r[2]);
            } catch (Exception ignored) {
            } finally { refreshing.remove(k); }
        });
    }

    private final ExecutorService savePool = Executors.newFixedThreadPool(2);
    private final AtomicInteger savePending = new AtomicInteger();

    private void saveBg(final String url, final File f) {
        final String k = f.getName();
        if (savePending.get() > 80 || !refreshing.add(k)) return;
        savePending.incrementAndGet();
        savePool.execute(() -> {
            try {
                Thread.sleep(400);                                   // 先让画面要的图块走在前面
                if (f.exists() && f.length() > 0) return;
                Object[] r = fetch(url, null, 6000, 10000);
                if (r != null && (Integer) r[0] == 200) { misses++; store(f, (byte[]) r[2]); }
            } catch (Exception ignored) {
            } finally { refreshing.remove(k); savePending.decrementAndGet(); }
        });
    }

    /** 缓存键：去掉密钥参数，换密钥也不用重抓 */
    private static String key(String url) {
        String k = url.replaceAll("([?&])key=[^&]*&?", "$1").replaceAll("[?&]$", "");
        try {
            MessageDigest md = MessageDigest.getInstance("SHA-1");
            byte[] d = md.digest(k.getBytes("UTF-8"));
            StringBuilder sb = new StringBuilder();
            for (byte b : d) sb.append(String.format("%02x", b));
            return sb.toString();
        } catch (Exception e) { return Integer.toHexString(k.hashCode()); }
    }

    private static String mime(String url, String fromNet) {
        if (fromNet != null && !fromNet.isEmpty()) return fromNet.split(";")[0].trim();
        String p = Uri.parse(url).getPath();
        if (p == null) return "application/octet-stream";
        if (p.endsWith(".pbf") || p.endsWith(".mvt")) return "application/x-protobuf";
        if (p.endsWith(".png")) return "image/png";
        if (p.endsWith(".webp")) return "image/webp";
        if (p.endsWith(".jpg") || p.endsWith(".jpeg")) return "image/jpeg";
        if (p.endsWith(".json") || p.contains("/styles/") || p.contains("/style/")) return "application/json";
        return "application/octet-stream";
    }

    private File file(String url) { String k = key(url); return new File(dir, k.substring(0, 2) + "/" + k); }

    private static WebResourceResponse resp(String mime, byte[] data) {
        Map<String, String> hd = new HashMap<>();
        hd.put("Access-Control-Allow-Origin", "*");
        hd.put("Cache-Control", "no-cache");
        return new WebResourceResponse(mime, null, 200, "OK", hd, new ByteArrayInputStream(data));
    }

    private static byte[] read(InputStream in) throws Exception {
        ByteArrayOutputStream bo = new ByteArrayOutputStream();
        byte[] buf = new byte[16384];
        int n;
        while ((n = in.read(buf)) > 0) bo.write(buf, 0, n);
        in.close();
        return bo.toByteArray();
    }

    /** WebView 每个请求都会问这里；返回 null = 照平常自己上网 */
    WebResourceResponse intercept(WebResourceRequest req) {
        try {
            if (!"GET".equalsIgnoreCase(req.getMethod())) return null;
            String url = req.getUrl().toString();
            if (!cacheable(url)) return null;
            File f = file(url);
            boolean have = f.exists() && f.length() > 0;
            long age = have ? System.currentTimeMillis() - f.lastModified() : Long.MAX_VALUE;
            boolean meta = isMeta(url);
            if (have && age < maxAge(url)) {
                hits++;
                if (!meta && age > REFRESH_AGE) refreshBg(url, f);
                return resp(mime(url, null), read(new FileInputStream(f)));
            }
            // 过期的图块 / 字体：先用旧的马上显示（热点信号差时不用干等），后台再更新
            if (have && !meta) {
                hits++;
                refreshBg(url, f);
                return resp(mime(url, null), read(new FileInputStream(f)));
            }
            // 没存过的图块 / 字体：直接交还给 WebView 用它自己的网络去拿（比我们这里快很多：同时多块、连线重用），
            // 我们在后台另外抓一份存起来，下次没网也有（同时排队的太多就先不存，免得抢网速）
            if (!have && !meta) { saveBg(url, f); return null; }
            try {
                // 有旧的可以顶替时，网络只等几秒；完全没有才等久一点
                Object[] r = have ? fetch(url, req.getRequestHeaders(), 3000, 5000) : fetch(url, req.getRequestHeaders(), 7000, 12000);
                if (r != null) {
                    int code = (Integer) r[0];
                    byte[] data = (byte[]) r[2];
                    if (code == 200) { misses++; store(f, data); return resp(mime(url, (String) r[1]), data); }
                    if (have && code >= 500) { offline++; return resp(mime(url, null), read(new FileInputStream(f))); }   // 服务器出错：旧的照用
                    Map<String, String> hd = new HashMap<>();
                    hd.put("Access-Control-Allow-Origin", "*");
                    return new WebResourceResponse(mime(url, (String) r[1]), null, code, code == 204 ? "No Content" : "Error", hd, new ByteArrayInputStream(data));
                }
            } catch (Exception netErr) {
                if (have) { offline++; return resp(mime(url, null), read(new FileInputStream(f))); }   // 没网：旧的也照用
                throw netErr;
            }
        } catch (Exception ignored) { }
        return null;
    }

    private Object[] fetch(String url, Map<String, String> headers) throws Exception {
        return fetch(url, headers, 7000, 12000);
    }

    private Object[] fetch(String url, Map<String, String> headers, int connectMs, int readMs) throws Exception {
        HttpURLConnection c = (HttpURLConnection) new URL(url).openConnection();
        c.setConnectTimeout(connectMs);
        c.setReadTimeout(readMs);
        if (headers != null) for (Map.Entry<String, String> e : headers.entrySet()) {
            String k = e.getKey();
            if (k == null || k.equalsIgnoreCase("Accept-Encoding") || k.equalsIgnoreCase("Range")) continue;
            c.setRequestProperty(k, e.getValue());
        }
        int code = c.getResponseCode();
        InputStream in = code >= 400 ? c.getErrorStream() : c.getInputStream();
        byte[] data = in == null ? new byte[0] : read(in);
        String type = c.getContentType();
        c.disconnect();
        return new Object[]{code, type, data};
    }

    private void store(File f, byte[] data) {
        if (data.length == 0 || data.length > 8 * 1024 * 1024) return;
        try {
            File d = f.getParentFile();
            //noinspection ResultOfMethodCallIgnored
            if (d != null) d.mkdirs();
            long old = f.exists() ? f.length() : 0;
            File tmp = new File(f.getPath() + ".tmp");
            FileOutputStream o = new FileOutputStream(tmp);
            o.write(data);
            o.close();
            //noinspection ResultOfMethodCallIgnored
            tmp.renameTo(f);
            if (total.get() >= 0) total.addAndGet(data.length - old);
            if (writes.incrementAndGet() % 50 == 0 || (total.get() > limit)) bg.execute(this::trim);
        } catch (Exception ignored) { }
    }

    private File[] all() {
        java.util.ArrayList<File> out = new java.util.ArrayList<>();
        File[] subs = dir.listFiles();
        if (subs != null) for (File s : subs) {
            File[] fs = s.listFiles();
            if (fs != null) out.addAll(Arrays.asList(fs));
        }
        return out.toArray(new File[0]);
    }

    private void recount() {
        long t = 0;
        for (File f : all()) t += f.length();
        total.set(t);
        trim();
    }

    /** 超过上限：从最旧的开始删，删到上限的 85% */
    private synchronized void trim() {
        if (total.get() < 0 || total.get() <= limit) return;
        File[] fs = all();
        Arrays.sort(fs, (a, b) -> Long.compare(a.lastModified(), b.lastModified()));
        long t = total.get();
        for (File f : fs) {
            if (t <= limit * 85 / 100) break;
            long n = f.length();
            if (f.delete()) t -= n;
        }
        total.set(t);
    }

    long size() { return Math.max(0, total.get()); }

    void setLimitMb(int mb) { limit = Math.max(50, mb) * 1024L * 1024L; bg.execute(this::trim); }

    void clear() {
        bg.execute(() -> {
            for (File f : all()) //noinspection ResultOfMethodCallIgnored
                f.delete();
            total.set(0);
        });
    }

    /** 导航开始：路线沿途的图块先抓下来（已经有、够新的跳过） */
    void prefetch(String[] urls) {
        for (final String u : urls) {
            if (!cacheable(u) || u.contains("tile.openstreetmap.org")) continue;   // OSM 官方图块不准批量预抓（使用条款），只缓存看过的
            prefetchLeft.incrementAndGet();
            fetchPool.execute(() -> {
                try {
                    File f = file(u);
                    if (f.exists() && System.currentTimeMillis() - f.lastModified() < maxAge(u)) return;
                    Object[] r = fetch(u, null);
                    if (r != null && (Integer) r[0] == 200) store(f, (byte[]) r[2]);
                } catch (Exception ignored) {
                } finally { prefetchLeft.decrementAndGet(); }
            });
        }
    }
}
