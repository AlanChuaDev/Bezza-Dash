package com.bezza.dash;

import android.Manifest;
import android.app.Activity;
import android.content.ComponentName;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.media.AudioManager;
import android.media.MediaMetadata;
import android.media.session.MediaController;
import android.media.session.MediaSessionManager;
import android.media.session.PlaybackState;
import android.net.Uri;
import android.os.Bundle;
import android.provider.Settings;
import android.speech.tts.TextToSpeech;
import android.view.KeyEvent;
import android.view.View;
import android.view.WindowManager;
import android.webkit.GeolocationPermissions;
import android.webkit.JavascriptInterface;
import android.webkit.WebChromeClient;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import org.json.JSONObject;

import android.content.pm.ResolveInfo;
import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.drawable.Drawable;
import android.util.Base64;
import org.json.JSONArray;
import java.io.ByteArrayOutputStream;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.Locale;

public class MainActivity extends Activity {

    private static final int REQ_LOCATION = 77;

    private WebView web;
    private AudioManager audio;
    private TextToSpeech tts;
    private boolean ttsReady = false;

    private GeolocationPermissions.Callback geoCallback;
    private String geoOrigin;

    private MediaSessionManager sessionManager;
    private MediaController controller;
    private boolean watchingMedia = false;

    private final MediaController.Callback controllerCallback = new MediaController.Callback() {
        @Override public void onMetadataChanged(MediaMetadata metadata) { pushMedia(); }
        @Override public void onPlaybackStateChanged(PlaybackState state) { pushMedia(); }
        @Override public void onSessionDestroyed() { controller = null; pushMedia(); }
    };

    private final MediaSessionManager.OnActiveSessionsChangedListener sessionsListener =
            new MediaSessionManager.OnActiveSessionsChangedListener() {
                @Override public void onActiveSessionsChanged(List<MediaController> controllers) { attach(controllers); }
            };

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        audio = (AudioManager) getSystemService(AUDIO_SERVICE);

        tts = new TextToSpeech(this, status -> {
            if (status == TextToSpeech.SUCCESS) {
                int r = tts.setLanguage(Locale.SIMPLIFIED_CHINESE);
                ttsReady = r != TextToSpeech.LANG_MISSING_DATA && r != TextToSpeech.LANG_NOT_SUPPORTED;
            }
        });

        web = new WebView(this);
        web.setBackgroundColor(0xFF06080B);
        setContentView(web);

        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setGeolocationEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setAllowFileAccess(true);
        s.setAllowFileAccessFromFileURLs(true);
        s.setAllowUniversalAccessFromFileURLs(true);
        s.setMixedContentMode(WebSettings.MIXED_CONTENT_ALWAYS_ALLOW);
        s.setTextZoom(100);
        // 让 OpenStreetMap 瓦片 / Nominatim 服务器能识别出是哪个应用在请求（它们的使用条款要求这样做）
        try {
            String ver = getPackageManager().getPackageInfo(getPackageName(), 0).versionName;
            s.setUserAgentString(s.getUserAgentString() + " BezzaDash/" + ver + " (personal car dashboard)");
        } catch (Exception ignored) { }
        WebView.setWebContentsDebuggingEnabled(true);

        web.setWebViewClient(new WebViewClient() {
            @Override public void onPageFinished(WebView view, String url) { pushMedia(); }
        });
        web.setWebChromeClient(new WebChromeClient() {
            @Override
            public void onGeolocationPermissionsShowPrompt(String origin, GeolocationPermissions.Callback callback) {
                if (hasLocationPermission()) {
                    callback.invoke(origin, true, true);
                } else {
                    geoOrigin = origin;
                    geoCallback = callback;
                    requestLocationPermission();
                }
            }
        });
        web.addJavascriptInterface(new Bridge(), "Android");

        if (!hasLocationPermission()) requestLocationPermission();
        web.loadUrl("file:///android_asset/index.html");
    }

    // ---------------- 定位权限 ----------------
    private boolean hasLocationPermission() {
        return checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED;
    }

    private void requestLocationPermission() {
        requestPermissions(new String[]{
                Manifest.permission.ACCESS_FINE_LOCATION,
                Manifest.permission.ACCESS_COARSE_LOCATION}, REQ_LOCATION);
    }

    @Override
    public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] grantResults) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults);
        if (requestCode == REQ_LOCATION && geoCallback != null) {
            geoCallback.invoke(geoOrigin, hasLocationPermission(), true);
            geoCallback = null;
        }
    }

    // ---------------- 正在播放 ----------------
    private boolean hasNotificationAccess() {
        String enabled = Settings.Secure.getString(getContentResolver(), "enabled_notification_listeners");
        return enabled != null && enabled.contains(getPackageName());
    }

    private void startMediaWatch() {
        if (watchingMedia || !hasNotificationAccess()) return;
        try {
            sessionManager = (MediaSessionManager) getSystemService(MEDIA_SESSION_SERVICE);
            ComponentName cn = new ComponentName(this, MediaListener.class);
            sessionManager.addOnActiveSessionsChangedListener(sessionsListener, cn);
            attach(sessionManager.getActiveSessions(cn));
            watchingMedia = true;
        } catch (SecurityException e) {
            watchingMedia = false;
        }
    }

    private void attach(List<MediaController> list) {
        if (controller != null) {
            try { controller.unregisterCallback(controllerCallback); } catch (Exception ignored) { }
        }
        controller = null;
        if (list != null && !list.isEmpty()) {
            MediaController pick = list.get(0);
            for (MediaController c : list) {
                PlaybackState st = c.getPlaybackState();
                if (st != null && st.getState() == PlaybackState.STATE_PLAYING) { pick = c; break; }
            }
            controller = pick;
            controller.registerCallback(controllerCallback);
        }
        pushMedia();
    }

    private void pushMedia() {
        if (web == null) return;
        try {
            JSONObject o = new JSONObject();
            if (controller != null) {
                MediaMetadata m = controller.getMetadata();
                PlaybackState st = controller.getPlaybackState();
                if (m != null) {
                    String title = m.getString(MediaMetadata.METADATA_KEY_TITLE);
                    String artist = m.getString(MediaMetadata.METADATA_KEY_ARTIST);
                    if (artist == null) artist = m.getString(MediaMetadata.METADATA_KEY_ALBUM_ARTIST);
                    o.put("title", title == null ? "" : title);
                    o.put("artist", artist == null ? "" : artist);
                    o.put("duration", m.getLong(MediaMetadata.METADATA_KEY_DURATION) / 1000);
                }
                if (st != null) {
                    o.put("playing", st.getState() == PlaybackState.STATE_PLAYING);
                    o.put("position", st.getPosition() / 1000);
                }
            }
            final String js = "window.setMedia&&window.setMedia(" + o.toString() + ")";
            runOnUiThread(() -> web.evaluateJavascript(js, null));
        } catch (Exception ignored) {
        }
    }

    // ---------------- 全屏沉浸 ----------------
    private void hideSystemUi() {
        getWindow().getDecorView().setSystemUiVisibility(
                View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
                        | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                        | View.SYSTEM_UI_FLAG_FULLSCREEN
                        | View.SYSTEM_UI_FLAG_LAYOUT_STABLE
                        | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION
                        | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN);
    }

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus) hideSystemUi();
    }

    @Override
    protected void onResume() {
        super.onResume();
        hideSystemUi();
        web.onResume();
        startMediaWatch();
        pushMedia();
    }

    @Override
    protected void onPause() {
        web.onPause();
        super.onPause();
    }

    @Override
    @SuppressWarnings("deprecation")
    public void onBackPressed() {
        // 车机界面：返回键不退出
    }

    @Override
    protected void onDestroy() {
        try {
            if (sessionManager != null) sessionManager.removeOnActiveSessionsChangedListener(sessionsListener);
        } catch (Exception ignored) { }
        if (tts != null) { tts.stop(); tts.shutdown(); }
        if (web != null) web.destroy();
        super.onDestroy();
    }

    // ---------------- 网页能调用的功能（window.Android.*） ----------------

    /** 把应用图标缩成 96px 的 PNG（base64），给网页里的应用抽屉用。 */
    static String iconB64(Drawable d) {
        int sz = 96;
        Bitmap bm = Bitmap.createBitmap(sz, sz, Bitmap.Config.ARGB_8888);
        Canvas c = new Canvas(bm);
        d.setBounds(0, 0, sz, sz); d.draw(c);
        ByteArrayOutputStream bo = new ByteArrayOutputStream();
        bm.compress(Bitmap.CompressFormat.PNG, 100, bo);
        return "data:image/png;base64," + Base64.encodeToString(bo.toByteArray(), Base64.NO_WRAP);
    }

    public class Bridge {
        /** 异步列出平板上所有可启动的应用，结果通过 window.onInstalledApps(json) 回传。 */
        @JavascriptInterface
        public void requestInstalledApps() {
            new Thread(() -> {
                String out = "[]";
                try {
                    PackageManager pm = getPackageManager();
                    Intent q = new Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER);
                    List<ResolveInfo> list = pm.queryIntentActivities(q, 0);
                    ArrayList<String[]> rows = new ArrayList<>();
                    java.util.HashSet<String> seen = new java.util.HashSet<>();
                    for (ResolveInfo ri : list) {
                        String pkg = ri.activityInfo.packageName;
                        if (pkg.equals(getPackageName()) || !seen.add(pkg)) continue;
                        rows.add(new String[]{String.valueOf(ri.loadLabel(pm)), pkg});
                    }
                    Collections.sort(rows, (a, b) -> a[0].compareToIgnoreCase(b[0]));
                    JSONArray arr = new JSONArray();
                    for (String[] r : rows) {
                        JSONObject o = new JSONObject();
                        o.put("n", r[0]); o.put("p", r[1]);
                        try { o.put("i", iconB64(pm.getApplicationIcon(r[1]))); } catch (Throwable t) { o.put("i", ""); }
                        arr.put(o);
                    }
                    out = arr.toString();
                } catch (Throwable t) { out = "[]"; }
                final String js = "window.onInstalledApps && window.onInstalledApps(" + JSONObject.quote(out) + ")";
                runOnUiThread(() -> web.evaluateJavascript(js, null));
            }).start();
        }


        @JavascriptInterface
        public String version() { return "4.0"; }

        @JavascriptInterface
        public void openApp(final String pkg) {
            runOnUiThread(() -> {
                try {
                    Intent i = getPackageManager().getLaunchIntentForPackage(pkg);
                    if (i == null) {
                        i = new Intent(Intent.ACTION_VIEW, Uri.parse("market://details?id=" + pkg));
                    }
                    i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                    startActivity(i);
                } catch (Exception ignored) { }
            });
        }

        @JavascriptInterface
        public boolean navigateExternal(String app, double lat, double lng) {
            try {
                Intent i;
                if ("waze".equals(app)) {
                    i = new Intent(Intent.ACTION_VIEW,
                            Uri.parse(String.format(Locale.US, "waze://?ll=%.6f,%.6f&navigate=yes", lat, lng)));
                    i.setPackage("com.waze");
                } else {
                    i = new Intent(Intent.ACTION_VIEW,
                            Uri.parse(String.format(Locale.US, "google.navigation:q=%.6f,%.6f&mode=d", lat, lng)));
                    i.setPackage("com.google.android.apps.maps");
                }
                i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                startActivity(i);
                return true;
            } catch (Exception e) {
                return false;
            }
        }

        @JavascriptInterface
        public void setVolume(int level) {
            int max = audio.getStreamMaxVolume(AudioManager.STREAM_MUSIC);
            int v = Math.max(0, Math.min(max, Math.round(level / 100f * max)));
            audio.setStreamVolume(AudioManager.STREAM_MUSIC, v, 0);
        }

        @JavascriptInterface
        public int getVolume() {
            int max = audio.getStreamMaxVolume(AudioManager.STREAM_MUSIC);
            return max == 0 ? 0 : Math.round(audio.getStreamVolume(AudioManager.STREAM_MUSIC) * 100f / max);
        }

        @JavascriptInterface
        public void mediaCommand(String cmd) {
            int key;
            switch (cmd) {
                case "play": key = KeyEvent.KEYCODE_MEDIA_PLAY; break;
                case "pause": key = KeyEvent.KEYCODE_MEDIA_PAUSE; break;
                case "next": key = KeyEvent.KEYCODE_MEDIA_NEXT; break;
                case "prev": key = KeyEvent.KEYCODE_MEDIA_PREVIOUS; break;
                default: return;
            }
            audio.dispatchMediaKeyEvent(new KeyEvent(KeyEvent.ACTION_DOWN, key));
            audio.dispatchMediaKeyEvent(new KeyEvent(KeyEvent.ACTION_UP, key));
        }

        @JavascriptInterface
        public void speak(String text) {
            if (ttsReady && text != null) tts.speak(text, TextToSpeech.QUEUE_FLUSH, null, "nav");
        }

        @JavascriptInterface
        public void keepScreenOn(final boolean on) {
            runOnUiThread(() -> {
                if (on) getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
                else getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
            });
        }

        @JavascriptInterface
        public boolean hasNotificationAccess() { return MainActivity.this.hasNotificationAccess(); }

        @JavascriptInterface
        public void openNotificationAccess() {
            runOnUiThread(() -> {
                try {
                    startActivity(new Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS));
                } catch (Exception ignored) { }
            });
        }
    }
}
