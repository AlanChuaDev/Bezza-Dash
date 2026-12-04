package com.bezza.dash;

import android.content.Context;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.media.AudioAttributes;
import android.media.AudioFocusRequest;
import android.media.AudioManager;
import android.media.MediaPlayer;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.util.Base64;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Set;
import java.util.regex.Pattern;

/**
 * WhatsApp 消息里的语音 / 图片：
 * · 图片：先用通知自带的预览（有的话），没有就到 WhatsApp 存照片的资料夹找「这条消息时间之后」最新的一张
 * · 语音：WhatsApp 一定会自动下载语音，到「Voice Notes」资料夹找这条消息时间之后最新的一个 .opus，用 MediaPlayer 播
 * 读资料夹要「所有文件访问权限」；只读，不改不删
 */
final class ChatMedia {
    private ChatMedia() { }

    static final class Item { String pkg, kind, uri; long time; File file; }

    private static final Map<String, Item> ITEMS = new LinkedHashMap<String, Item>(32, 0.75f, true) {
        @Override protected boolean removeEldestEntry(Map.Entry<String, Item> e) { return size() > 40; }
    };
    private static final Set<String> USED = new HashSet<>();                 // 已经对上别的消息的文件，不再给第二条

    private static final Pattern VOICE = Pattern.compile("🎤|🎙|语音消息|語音訊息|voice message|mesej suara|pesan suara|audio", Pattern.CASE_INSENSITIVE);
    private static final Pattern PHOTO = Pattern.compile("📷|🖼|照片|相片|图片|圖片|photo|image|gambar|foto", Pattern.CASE_INSENSITIVE);

    static String kind(String text, String dataType) {
        if (dataType != null && dataType.startsWith("image/")) return "image";
        if (text == null) return "";
        if (VOICE.matcher(text).find()) return "voice";
        if (PHOTO.matcher(text).find() && text.length() < 60) return "image";
        return "";
    }

    static void remember(Context ctx, String id, String pkg, String kind, long time, String uri) {
        Item it = new Item(); it.pkg = pkg; it.kind = kind; it.time = time; it.uri = uri == null ? "" : uri;
        synchronized (ITEMS) { ITEMS.put(id, it); }
        if (!it.uri.isEmpty()) {                                             // 通知给的预览：马上复制一份（之后可能就读不到了）
            final Context app = ctx.getApplicationContext();
            new Thread(() -> {
                try (InputStream in = app.getContentResolver().openInputStream(Uri.parse(it.uri))) {
                    if (in == null) return;
                    File f = new File(app.getCacheDir(), "chat_" + id.replaceAll("[^A-Za-z0-9_-]", "_") + ".img");
                    try (FileOutputStream out = new FileOutputStream(f)) { byte[] b = new byte[16384]; int n; while ((n = in.read(b)) > 0) out.write(b, 0, n); }
                    if (f.length() > 0) it.file = f;
                } catch (Throwable ignored) { }
            }).start();
        }
    }

    static boolean hasFiles(Context ctx) {
        if (Build.VERSION.SDK_INT >= 30) return Environment.isExternalStorageManager();
        return ctx.checkSelfPermission(android.Manifest.permission.READ_EXTERNAL_STORAGE) == android.content.pm.PackageManager.PERMISSION_GRANTED;
    }

    /** WhatsApp 存媒体的地方：新版在 Android/media/包名 里，旧版在根目录 */
    private static File[] roots(String pkg) {
        String name = "com.whatsapp.w4b".equals(pkg) ? "WhatsApp Business" : "WhatsApp";
        File ext = Environment.getExternalStorageDirectory();
        return new File[]{ new File(ext, "Android/media/" + pkg + "/" + name + "/Media"), new File(ext, name + "/Media") };
    }

    /** 找这条消息的文件：消息时间前 20 秒之后、最新、还没被别的消息用掉的 */
    private static File find(Item it) {
        if (it.file != null && it.file.exists()) return it.file;
        String app = "com.whatsapp.w4b".equals(it.pkg) ? "WhatsApp Business" : "WhatsApp";
        String sub = "voice".equals(it.kind) ? app + " Voice Notes" : app + " Images";
        File best = null;
        for (File root : roots(it.pkg)) {
            File d = new File(root, sub);
            File[] list = d.listFiles(); if (list == null) continue;
            for (File f : list) {
                if (f.isDirectory()) {                                       // 语音按星期分资料夹；图片的 Sent / Private 跳过
                    if (!"voice".equals(it.kind)) continue;
                    if (System.currentTimeMillis() - f.lastModified() > 10L * 86_400_000L) continue;
                    File[] l2 = f.listFiles(); if (l2 == null) continue;
                    for (File g : l2) best = pick(best, g, it);
                } else best = pick(best, f, it);
            }
        }
        if (best != null) { synchronized (USED) { USED.add(best.getAbsolutePath()); } it.file = best; }
        return best;
    }

    private static File pick(File best, File f, Item it) {
        String n = f.getName().toLowerCase();
        if (n.startsWith(".") || f.length() == 0) return best;
        if ("voice".equals(it.kind) ? !(n.endsWith(".opus") || n.endsWith(".ogg") || n.endsWith(".m4a") || n.endsWith(".aac")) : !(n.endsWith(".jpg") || n.endsWith(".jpeg") || n.endsWith(".png") || n.endsWith(".webp"))) return best;
        if (f.lastModified() < it.time - 20_000L) return best;
        synchronized (USED) { if (USED.contains(f.getAbsolutePath())) return best; }
        return best == null || f.lastModified() > best.lastModified() ? f : best;
    }

    /** 给网页：{kind, ready, img(data:)?, perm} */
    static String info(Context ctx, String id) {
        Item it; synchronized (ITEMS) { it = ITEMS.get(id); }
        try {
            org.json.JSONObject o = new org.json.JSONObject();
            boolean perm = hasFiles(ctx);
            o.put("perm", perm);
            if (it == null) { o.put("kind", ""); o.put("ready", false); return o.toString(); }
            o.put("kind", it.kind);
            File f = (it.file != null && it.file.exists()) ? it.file : (perm ? find(it) : null);
            o.put("ready", f != null);
            if (f != null && "image".equals(it.kind)) o.put("img", thumb(f, 1280));
            return o.toString();
        } catch (Throwable e) { return "{\"kind\":\"\",\"ready\":false}"; }
    }

    private static String thumb(File f, int max) {
        BitmapFactory.Options b = new BitmapFactory.Options(); b.inJustDecodeBounds = true;
        BitmapFactory.decodeFile(f.getAbsolutePath(), b);
        int s = 1; while (Math.max(b.outWidth, b.outHeight) / (s * 2) >= max) s *= 2;
        BitmapFactory.Options o = new BitmapFactory.Options(); o.inSampleSize = s;
        Bitmap bm = BitmapFactory.decodeFile(f.getAbsolutePath(), o);
        if (bm == null) return "";
        ByteArrayOutputStream bo = new ByteArrayOutputStream();
        bm.compress(Bitmap.CompressFormat.JPEG, 82, bo); bm.recycle();
        return "data:image/jpeg;base64," + Base64.encodeToString(bo.toByteArray(), Base64.NO_WRAP);
    }

    /* ---------- 播语音 ---------- */
    private static MediaPlayer player; private static String playing = "";
    private static AudioFocusRequest focus;

    interface Done { void done(String id, String state); }

    static boolean play(Context ctx, String id, Done cb) {
        stop(ctx);
        Item it; synchronized (ITEMS) { it = ITEMS.get(id); }
        if (it == null || !"voice".equals(it.kind)) return false;
        File f = it.file != null && it.file.exists() ? it.file : (hasFiles(ctx) ? find(it) : null);
        if (f == null) return false;
        try {
            AudioAttributes aa = new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_MEDIA).setContentType(AudioAttributes.CONTENT_TYPE_SPEECH).build();
            AudioManager am = (AudioManager) ctx.getSystemService(Context.AUDIO_SERVICE);
            focus = new AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN_TRANSIENT).setAudioAttributes(aa).build();   // 音乐先暂停，听完再继续
            if (am != null) am.requestAudioFocus(focus);
            MediaPlayer mp = new MediaPlayer();
            mp.setAudioAttributes(aa);
            mp.setDataSource(f.getAbsolutePath());
            mp.setOnCompletionListener(x -> { stop(ctx); cb.done(id, "end"); });
            mp.setOnErrorListener((x, w, e) -> { stop(ctx); cb.done(id, "error"); return true; });
            mp.prepare(); mp.start();
            player = mp; playing = id;
            cb.done(id, "play:" + mp.getDuration());
            return true;
        } catch (Throwable e) { stop(ctx); return false; }
    }

    static void stop(Context ctx) {
        MediaPlayer mp = player; player = null; playing = "";
        if (mp != null) { try { mp.stop(); } catch (Throwable ignored) { } try { mp.release(); } catch (Throwable ignored) { } }
        if (focus != null) { try { AudioManager am = (AudioManager) ctx.getSystemService(Context.AUDIO_SERVICE); if (am != null) am.abandonAudioFocusRequest(focus); } catch (Throwable ignored) { } focus = null; }
    }
}
