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
import java.io.File;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.HashSet;
import java.util.Set;

import android.os.Build;
import androidx.core.util.Consumer;
import androidx.window.embedding.RuleController;
import androidx.window.embedding.SplitAttributes;
import androidx.window.embedding.SplitAttributesCalculatorParams;
import kotlin.jvm.functions.Function1;
import androidx.window.embedding.SplitController;
import androidx.window.embedding.SplitInfo;
import androidx.window.embedding.SplitPairFilter;
import androidx.window.embedding.SplitPairRule;
import androidx.window.embedding.SplitRule;
import androidx.window.java.embedding.SplitControllerCallbackAdapter;
import androidx.window.WindowSdkExtensions;
import androidx.window.embedding.ActivityEmbeddingController;
import androidx.window.embedding.ActivityEmbeddingOptions;
import androidx.window.embedding.ActivityStack;
import androidx.window.embedding.EmbeddingBounds;
import androidx.window.embedding.OverlayAttributes;
import androidx.window.embedding.OverlayController;
import androidx.window.embedding.OverlayCreateParams;
import androidx.window.embedding.OverlayInfo;
import androidx.window.embedding.EmbeddingConfiguration;
import android.app.ActivityOptions;
import android.app.ActivityManager;
import android.os.Handler;
import android.location.Location;
import android.location.LocationListener;
import android.location.LocationManager;
import android.os.Looper;
import kotlinx.coroutines.BuildersKt;
import kotlinx.coroutines.CoroutineStart;
import kotlinx.coroutines.Dispatchers;
import kotlinx.coroutines.GlobalScope;
import kotlinx.coroutines.Job;
import kotlinx.coroutines.flow.FlowCollector;

public class MainActivity extends Activity {

    private static final int REQ_LOCATION = 77;
    private static final int REQ_BT = 88;
    private static final int REQ_ALL = 89;
    /* 蓝牙：OBD 插头、胎压传感器 */
    private CarLink car;
    private WifiHelper wifi;
    private boolean btHasPerm() {
        if (Build.VERSION.SDK_INT < 31) return hasLocationPermission();
        return checkSelfPermission(Manifest.permission.BLUETOOTH_CONNECT) == PackageManager.PERMISSION_GRANTED
                && checkSelfPermission(Manifest.permission.BLUETOOTH_SCAN) == PackageManager.PERMISSION_GRANTED;
    }
    /* 歌词自动对拍：听正在放的声音（只算人声频段的响度），交给网页对齐歌词时间。不录音、不存档 */
    private static final int REQ_VIZ = 91;
    private android.media.audiofx.Visualizer viz;
    private boolean vizWant = false;
    private final StringBuilder vizTs = new StringBuilder(), vizE = new StringBuilder();
    private long vizBatch = 0, vizBase = 0;
    private void vizStart() {
        if (viz != null) return;
        if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
            vizWant = true; requestPermissions(new String[]{ Manifest.permission.RECORD_AUDIO }, REQ_VIZ); return;
        }
        try {
            android.media.audiofx.Visualizer v = new android.media.audiofx.Visualizer(0);
            int[] rng = android.media.audiofx.Visualizer.getCaptureSizeRange();
            v.setCaptureSize(Math.max(rng[0], Math.min(1024, rng[1])));
            int rate = Math.min(android.media.audiofx.Visualizer.getMaxCaptureRate(), 20000);   // 每秒 20 次
            v.setDataCaptureListener(new android.media.audiofx.Visualizer.OnDataCaptureListener() {
                @Override public void onWaveFormDataCapture(android.media.audiofx.Visualizer x, byte[] w, int sr) { }
                @Override public void onFftDataCapture(android.media.audiofx.Visualizer x, byte[] fft, int sr) { vizSample(fft, sr); }
            }, rate, false, true);
            v.setEnabled(true);
            viz = v; vizTs.setLength(0); vizE.setLength(0); vizBatch = 0;
            jsCall("onAudioEnv", "{\"st\":\"on\"}");
        } catch (Throwable e) {
            viz = null;
            jsCall("onAudioEnv", "{\"st\":\"fail\",\"err\":" + JSONObject.quote(String.valueOf(e.getMessage())) + "}");
        }
    }
    private void vizStop() {
        try { if (viz != null) { viz.setEnabled(false); viz.release(); } } catch (Throwable ignored) { }
        viz = null; vizTs.setLength(0); vizE.setLength(0);
    }
    private void vizSample(byte[] fft, int sr) {
        if (fft == null || fft.length < 8) return;
        int n = fft.length; double hz = sr / 1000.0 / n, sum = 0;          // 第 k 格 = k × 采样率 / 点数
        int k0 = Math.max(1, (int) Math.ceil(300 / hz)), k1 = Math.min(n / 2 - 1, (int) Math.floor(3400 / hz));
        for (int k = k0; k <= k1; k++) { double re = fft[2 * k], im = fft[2 * k + 1]; sum += re * re + im * im; }
        long now = System.currentTimeMillis();
        if (vizBatch == 0) { vizBatch = now; vizBase = now; }
        if (vizTs.length() > 0) { vizTs.append(','); vizE.append(','); }
        vizTs.append(now - vizBase); vizE.append(Math.round(Math.log10(1 + sum) * 1000) / 1000.0);
        if (now - vizBatch >= 1000) {
            String js = "{\"t0\":" + vizBase + ",\"ts\":[" + vizTs + "],\"e\":[" + vizE + "]}";
            vizTs.setLength(0); vizE.setLength(0); vizBatch = 0;
            jsCall("onAudioEnv", js);
        }
    }

    private void jsCall(String fn, String json) {
        final String js = "window." + fn + "&&window." + fn + "(" + json + ")";
        runOnUiThread(() -> { if (web != null && pageReady) web.evaluateJavascript(js, null); });
    }

    private WebView web;
    private AudioManager audio;
    private TextToSpeech tts;
    private boolean ttsReady = false;

    private GeolocationPermissions.Callback geoCallback;
    private String geoOrigin;

    private MediaSessionManager sessionManager;
    private MediaController controller;
    private String lastArtKey = null;
    // ---- 提示声 / 语音播报时把别的 app 的音乐调小（音频焦点：系统会自己渐小、播完渐回） ----
    private volatile boolean duckMusic = true;
    private Object duckReq = null;
    private final Runnable unduck = () -> {
        try { if (Build.VERSION.SDK_INT >= 26 && duckReq != null) audio.abandonAudioFocusRequest((android.media.AudioFocusRequest) duckReq); } catch (Exception ignored) { }
    };
    private void duckFor(final long ms) {
        if (!duckMusic) return;
        ui.post(() -> {
            try {
                if (Build.VERSION.SDK_INT >= 26) {
                    if (duckReq == null) duckReq = new android.media.AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN_TRANSIENT_MAY_DUCK)
                            .setAudioAttributes(new android.media.AudioAttributes.Builder()
                                    .setUsage(android.media.AudioAttributes.USAGE_ASSISTANCE_NAVIGATION_GUIDANCE)
                                    .setContentType(android.media.AudioAttributes.CONTENT_TYPE_SONIFICATION).build())
                            .setOnAudioFocusChangeListener(fc -> { }).build();
                    audio.requestAudioFocus((android.media.AudioFocusRequest) duckReq);
                }
                ui.removeCallbacks(unduck);
                ui.postDelayed(unduck, Math.max(300, ms));
            } catch (Exception ignored) { }
        });
    }
    private long lastRmsAt = 0;
    private volatile String lastArtData = "";  // 现在这首歌的封面（网页重新载入后可以再要）
    // ---- 语音指令：按一下麦克风说话（安卓自带语音识别，免费） ----
    private android.speech.SpeechRecognizer recog;
    private boolean voiceWant = false;
    private static final int REQ_MIC = 77;
    private void voiceJs(String json) { final String js = "window.onVoice&&window.onVoice(" + json + ")"; runOnUiThread(() -> { if (web != null) web.evaluateJavascript(js, null); }); }
    // 开车噪音大：系统一直以为你还在说话。识别出的文字超过这么久没有变化，就主动叫它结束
    private static final long VOICE_SILENCE_MS = 1500;
    private String lastPartial = "";
    // 识别偏向词（热门歌星名、用户自学过的名字、歌单名）：网页用 voiceBias(json) 交过来；API 33+ 才有用，旧系统忽略
    private volatile ArrayList<String> voiceBiasList = new ArrayList<>();
    private final Runnable silenceStop = () -> { try { if (recog != null) recog.stopListening(); } catch (Exception ignored) { } };
    private void watchSilence(Bundle b) {
        try {
            java.util.ArrayList<String> r = b.getStringArrayList(android.speech.SpeechRecognizer.RESULTS_RECOGNITION);
            String t = (r == null || r.isEmpty() || r.get(0) == null) ? "" : r.get(0).trim();
            if (t.isEmpty() || t.equals(lastPartial)) return;       // 没文字、或文字没变：不重新计时
            lastPartial = t;
            ui.removeCallbacks(silenceStop);
            ui.postDelayed(silenceStop, VOICE_SILENCE_MS);
        } catch (Exception ignored) { }
    }
    private void voiceStart() {
        if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
            voiceWant = true; requestPermissions(new String[]{ Manifest.permission.RECORD_AUDIO }, REQ_MIC); return;
        }
        if (!android.speech.SpeechRecognizer.isRecognitionAvailable(this)) { voiceJs("{\"error\":\"unavailable\"}"); return; }
        try {
            if (recog == null) {
                recog = android.speech.SpeechRecognizer.createSpeechRecognizer(this);
                recog.setRecognitionListener(new android.speech.RecognitionListener() {
                    @Override public void onReadyForSpeech(Bundle b) { voiceJs("{\"state\":\"ready\"}"); }
                    @Override public void onBeginningOfSpeech() { }
                    @Override public void onRmsChanged(float db) {
                        long now = System.currentTimeMillis(); if (now - lastRmsAt < 70) return; lastRmsAt = now;   // 说话音量 → 语音框里的波形
                        voiceJs("{\"rms\":" + Math.round(db * 10) / 10f + "}");
                    }
                    @Override public void onBufferReceived(byte[] buf) { }
                    @Override public void onEndOfSpeech() { ui.removeCallbacks(silenceStop); voiceJs("{\"state\":\"end\"}"); }
                    @Override public void onError(int err) { ui.removeCallbacks(silenceStop); voiceJs("{\"error\":" + err + "}"); }
                    @Override public void onResults(Bundle b) { ui.removeCallbacks(silenceStop); sendTexts(b, true); }
                    @Override public void onPartialResults(Bundle b) { sendTexts(b, false); watchSilence(b); }
                    @Override public void onEvent(int type, Bundle b) { }
                });
            }
            lastPartial = ""; ui.removeCallbacks(silenceStop);
            Intent i = new Intent(android.speech.RecognizerIntent.ACTION_RECOGNIZE_SPEECH);
            i.putExtra(android.speech.RecognizerIntent.EXTRA_LANGUAGE_MODEL, android.speech.RecognizerIntent.LANGUAGE_MODEL_FREE_FORM);
            i.putExtra(android.speech.RecognizerIntent.EXTRA_LANGUAGE, "zh-CN");
            i.putExtra(android.speech.RecognizerIntent.EXTRA_PARTIAL_RESULTS, true);
            i.putExtra(android.speech.RecognizerIntent.EXTRA_MAX_RESULTS, 3);
            i.putExtra(android.speech.RecognizerIntent.EXTRA_CALLING_PACKAGE, getPackageName());
            if (Build.VERSION.SDK_INT >= 33) {
                ArrayList<String> bias = voiceBiasList;
                if (bias != null && !bias.isEmpty()) i.putStringArrayListExtra(android.speech.RecognizerIntent.EXTRA_BIASING_STRINGS, new ArrayList<>(bias));
            }
            recog.startListening(i);
        } catch (Exception e) { voiceJs("{\"error\":\"start\"}"); }
    }
    private void sendTexts(Bundle b, boolean fin) {
        try {
            java.util.ArrayList<String> r = b.getStringArrayList(android.speech.SpeechRecognizer.RESULTS_RECOGNITION);
            JSONObject o = new JSONObject(); JSONArray a = new JSONArray();
            if (r != null) for (String s : r) a.put(s);
            o.put("texts", a); o.put("final", fin);
            voiceJs(o.toString());
        } catch (Exception ignored) { }
    }
    // ---- 自适应亮度：环境光传感器 → 本应用窗口亮度（不需要系统权限） ----
    private android.hardware.SensorManager sensorMgr;
    private boolean autoBright = false, lightOn = false;
    private float lightEma = -1f, lastBright = -1f, brightBias = 0f;
    private long lastBrightAt = 0;
    private final android.hardware.SensorEventListener lightListener = new android.hardware.SensorEventListener() {
        @Override public void onSensorChanged(android.hardware.SensorEvent e) {
            float lux = Math.max(0f, e.values[0]);
            lightEma = lightEma < 0 ? lux : lightEma * 0.8f + lux * 0.2f;                 // 平滑，路灯一闪不会跟着跳
            // 0 lux → 6%，10 → 30%，100 → 54%，1000 → 78%，1 万以上 → 100%；再加上设置里的偏亮/偏暗
            float b = (float) (0.06 + Math.log10(lightEma + 1) / 4.0 * 0.94) + brightBias;
            b = Math.max(0.04f, Math.min(1f, b));
            long now = System.currentTimeMillis();
            if (Math.abs(b - lastBright) > 0.025f && now - lastBrightAt > 350) { lastBright = b; lastBrightAt = now; applyWindowBrightness(b); }
        }
        @Override public void onAccuracyChanged(android.hardware.Sensor s, int a) { }
    };
    private void applyWindowBrightness(float v) {
        WindowManager.LayoutParams lp = getWindow().getAttributes();
        lp.screenBrightness = v < 0 ? WindowManager.LayoutParams.BRIGHTNESS_OVERRIDE_NONE : v;
        getWindow().setAttributes(lp);
    }
    private void startLight() {
        if (!autoBright || lightOn) return;
        try {
            if (sensorMgr == null) sensorMgr = (android.hardware.SensorManager) getSystemService(SENSOR_SERVICE);
            android.hardware.Sensor s = sensorMgr == null ? null : sensorMgr.getDefaultSensor(android.hardware.Sensor.TYPE_LIGHT);
            if (s != null) { sensorMgr.registerListener(lightListener, s, android.hardware.SensorManager.SENSOR_DELAY_NORMAL); lightOn = true; }
        } catch (Exception ignored) { }
    }
    private void stopLight() {
        if (!lightOn) return;
        try { sensorMgr.unregisterListener(lightListener); } catch (Exception ignored) { }
        lightOn = false;
    }          // 上次传过封面的歌（标题|歌手）
    private boolean watchingMedia = false;
    // 音乐卡只连接这一个应用（修改版 YT Music）；网页设置里改了会通过 setMusicPackage() 同步过来
    private static final String DEFAULT_MUSIC_PKG = "anddea.youtube.music";
    private String musicPkg = DEFAULT_MUSIC_PKG;

    // 嵌入其他应用（Activity Embedding）
    private final Set<String> embedRules = new HashSet<>();
    private float embedLeftShare = 0.5f;                 // 左侧嵌入应用占屏幕宽度的比例
    private SplitControllerCallbackAdapter splitAdapter;
    private Consumer<List<SplitInfo>> splitListener;
    private boolean embedActive = false;
    // 覆盖层（Android 15/16 + 窗口扩展 8 级以上）：YT Music 盖在地图上，从下往上弹出，顶部露出一条地图
    private static final String OVERLAY_TAG = "bezza-panel";
    private float overlayW = 0.55f, overlayH = 0.74f;    // 占屏幕宽 / 高的比例；左对齐、上下居中
    private ActivityStack overlayStack = null;
    private Job overlayWatch = null;
    private boolean overlayOn = false, splitOn = false;

    // 覆盖层有没有关掉（包括在 YT Music 里按返回）：数一下本任务里还有几个界面。只剩自己 = 已关闭。
    private final Handler ui = new Handler(Looper.getMainLooper());
    private final Runnable overlayCheck = new Runnable() {
        @Override public void run() {
            if (!overlayOn) return;
            if (taskActivityCount() <= 1) { overlayOn = false; overlayStack = null; updateEmbedActive(); return; }
            ui.postDelayed(this, System.currentTimeMillis() < closingUntil ? 120 : 600);   // 正在收起：查得勤一点，网页才能马上恢复操作
        }
    };
    private long closingUntil = 0;

    private int taskActivityCount() {
        if (Build.VERSION.SDK_INT < 29) return 99;
        try {
            ActivityManager am = getSystemService(ActivityManager.class);
            for (ActivityManager.AppTask t : am.getAppTasks()) {
                ActivityManager.RecentTaskInfo info = t.getTaskInfo();
                if (info != null && info.taskId == getTaskId()) return info.numActivities;
            }
        } catch (Throwable ignored) { }
        return 99;                                        // 查不到就当还开着，不误关
    }

    private void updateEmbedActive() {
        boolean on = overlayOn || splitOn;
        if (on != embedActive) { embedActive = on; pushEmbedState(); }
    }
    private boolean calculatorOn = false;               // 已装上动态比例计算器（宽度可以跟着分隔线实时变）
    private boolean liveResizeOk = true;                 // 系统是否支持「立刻重新计算比例」

    // 分享进来的地点：网页还没加载完时先存着
    private boolean pageReady = false;
    private String pendingShareJs = null;

    /* ---- WhatsApp / 微信 发来的地点（MediaListener 读到通知后叫这里） ---- */
    private static volatile MainActivity live = null;

    /** 彻底退出：关界面、停后台记录、结束进程（通知上的「退出」按钮用；平板「清理后台」没真的关掉时也靠它） */
    static void quit(android.content.Context c) {
        final android.content.Context app = c.getApplicationContext();
        try { app.stopService(new Intent(app, TrackService.class)); } catch (Throwable ignored) { }
        MainActivity a = live;
        if (a != null) { try { a.runOnUiThread(a::finishAndRemoveTask); } catch (Throwable ignored) { } }
        new android.os.Handler(android.os.Looper.getMainLooper()).postDelayed(
                () -> android.os.Process.killProcess(android.os.Process.myPid()), 800);
    }
    private static volatile String pendingChat = null;
    private static volatile long pendingChatAt = 0;
    /* ---- 聊天消息卡片：WhatsApp / 微信 收到消息（不是地点）交给网页弹卡片，先问要不要念 ---- */
    static boolean chatMsg(final String json) {
        MainActivity a = live;
        if (a != null && a.pageReady && a.web != null) {
            a.runOnUiThread(() -> { if (a.web != null) a.web.evaluateJavascript("window.onChatMsg&&window.onChatMsg(" + JSONObject.quote(json) + ")", null); });
            return true;
        }
        return false;                                                    // app 没开着：不弹，也不存
    }

    /* ---- 地图离线缓存 ---- */
    TileCache tiles;
    volatile boolean tileCacheOn = true;

    /* ---- 错误记录：app 当掉时把原因写进文件，下次打开在设置「错误记录」里看得到 ---- */
    private File crashFile() { return new File(getFilesDir(), "errors.txt"); }
    private void installCrashLog() {
        final Thread.UncaughtExceptionHandler prev = Thread.getDefaultUncaughtExceptionHandler();
        Thread.setDefaultUncaughtExceptionHandler((th, ex) -> {
            try { logJavaError("当掉 [" + th.getName() + "]", ex); } catch (Throwable ignored) { }
            if (prev != null) prev.uncaughtException(th, ex);
        });
    }
    void logJavaError(String where, Throwable ex) {
        try {
            StringBuilder sb = new StringBuilder();
            sb.append(new java.text.SimpleDateFormat("MM-dd HH:mm:ss", Locale.US).format(new java.util.Date())).append(" ").append(where).append("：").append(ex).append('\n');
            StackTraceElement[] st = ex.getStackTrace();
            for (int i = 0; i < Math.min(8, st.length); i++) sb.append("    at ").append(st[i]).append('\n');
            File f = crashFile();
            if (f.length() > 64 * 1024) {                                // 太大：只留后半段
                byte[] all = java.nio.file.Files.readAllBytes(f.toPath());
                java.nio.file.Files.write(f.toPath(), java.util.Arrays.copyOfRange(all, all.length / 2, all.length));
            }
            java.io.FileWriter w = new java.io.FileWriter(f, true);
            w.write(sb.toString());
            w.close();
        } catch (Throwable ignored) { }
    }

    /* ---- 设置备份：存到「下载」资料夹；还原时让你选文件 ---- */
    private static final int REQ_BACKUP = 7311;
    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode != REQ_BACKUP) return;
        String json = null, err = null;
        if (resultCode == RESULT_OK && data != null && data.getData() != null) {
            try (InputStream in = getContentResolver().openInputStream(data.getData())) {
                ByteArrayOutputStream bo = new ByteArrayOutputStream();
                byte[] buf = new byte[8192]; int n;
                while (in != null && (n = in.read(buf)) > 0) { bo.write(buf, 0, n); if (bo.size() > 8 * 1024 * 1024) break; }
                json = bo.toString("UTF-8");
            } catch (Exception e) { err = e.toString(); }
        } else err = "没有选文件";
        final String js = "window.onBackupPicked&&window.onBackupPicked(" + JSONObject.quote(json == null ? "" : json) + "," + JSONObject.quote(err == null ? "" : err) + ")";
        if (web != null) web.evaluateJavascript(js, null);
    }

    static boolean chatPlace(final String json) {
        MainActivity a = live;
        if (a != null && a.pageReady && a.web != null) {
            a.runOnUiThread(() -> { if (a.web != null) a.web.evaluateJavascript("window.onChatPlace&&window.onChatPlace(" + JSONObject.quote(json) + ")", null); });
            return true;
        }
        pendingChat = json; pendingChatAt = System.currentTimeMillis();   // app 没开：等打开后再弹（15 分钟内）
        return false;
    }
    private void flushChat() {
        String j = pendingChat; pendingChat = null;
        if (j != null && System.currentTimeMillis() - pendingChatAt < 15 * 60_000L && web != null) {
            final String js = "window.onChatPlace&&window.onChatPlace(" + JSONObject.quote(j) + ")";
            web.postDelayed(() -> { if (web != null) web.evaluateJavascript(js, null); }, 2500);
        }
    }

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
        BackGuardService.hostPkg = getPackageName();
        live = this;
        audio = (AudioManager) getSystemService(AUDIO_SERVICE);
        installCrashLog();
        tiles = new TileCache(this);

        tts = new TextToSpeech(this, status -> {
            if (status == TextToSpeech.SUCCESS) {
                int r = tts.setLanguage(Locale.SIMPLIFIED_CHINESE);
                ttsReady = r != TextToSpeech.LANG_MISSING_DATA && r != TextToSpeech.LANG_NOT_SUPPORTED;
                try {
                    tts.setAudioAttributes(new android.media.AudioAttributes.Builder()
                            .setUsage(android.media.AudioAttributes.USAGE_ASSISTANCE_NAVIGATION_GUIDANCE)
                            .setContentType(android.media.AudioAttributes.CONTENT_TYPE_SPEECH).build());
                    // 念的时候把音乐调小，念完 0.4 秒后恢复
                    tts.setOnUtteranceProgressListener(new android.speech.tts.UtteranceProgressListener() {
                        @Override public void onStart(String id) { duckFor(60000); }
                        @Override public void onDone(String id) {
                            ui.removeCallbacks(unduck); ui.postDelayed(unduck, 400);
                            ui.post(() -> { if (web != null) web.evaluateJavascript("window.onTtsDone&&window.onTtsDone()", null); });   // 每一句念完都告诉网页（顶部光效用）
                            if ("msg".equals(id)) ui.post(() -> { if (web != null) web.evaluateJavascript("window.onSpeakDone&&window.onSpeakDone('msg')", null); });   // 消息念完：网页接着问要不要回复
                        }
                        @Override public void onError(String id) { ui.removeCallbacks(unduck); ui.postDelayed(unduck, 200); ui.post(() -> { if (web != null) web.evaluateJavascript("window.onTtsDone&&window.onTtsDone()", null); }); }
                    });
                } catch (Exception ignored) { }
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
            @Override public void onPageFinished(WebView view, String url) {
                pageReady = true;
                pushMedia(); pushEmbedState(); pushSystemTheme();
                if (pendingShareJs != null) { final String js = pendingShareJs; pendingShareJs = null; web.postDelayed(() -> web.evaluateJavascript(js, null), 1500); }
                flushChat();
            }
            @Override public android.webkit.WebResourceResponse shouldInterceptRequest(WebView view, android.webkit.WebResourceRequest req) {
                TileCache t = tiles;                              // 地图图块：先看平板里存的（没网也能用）
                return t != null && tileCacheOn ? t.intercept(req) : null;
            }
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
        // 以前（系统定位还没开时）网页被告知「拒绝」并记住了，之后开了权限也一直拒绝 → 有权限时先清掉旧记录
        else { try { GeolocationPermissions.getInstance().clearAll(); } catch (Exception ignored) { } }
        web.loadUrl("file:///android_asset/index.html");
        handleShareIntent(getIntent());
        ui.postDelayed(this::prewarmProbe, 4000);      // 启动稳定后，提前建好找坐标用的隐形窗口
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        handleShareIntent(intent);
    }

    // ---------------- 接收分享的地点 ----------------
    private void handleShareIntent(Intent intent) {
        if (intent == null) return;
        String text = null;
        try {
            if (Intent.ACTION_SEND.equals(intent.getAction())) {
                CharSequence t = intent.getCharSequenceExtra(Intent.EXTRA_TEXT);
                String subj = intent.getStringExtra(Intent.EXTRA_SUBJECT);
                text = (subj != null && t != null && !t.toString().contains(subj) ? subj + "\n" : "") + (t == null ? "" : t.toString());
            } else if (Intent.ACTION_VIEW.equals(intent.getAction()) && intent.getData() != null) {
                text = intent.getData().toString();
            }
        } catch (Exception ignored) { }
        if (text == null || text.trim().isEmpty()) return;
        intent.setAction(null);                           // 避免转屏/回到前台时重复处理
        resolveShared(text);
    }

    private static final Pattern URL_RE = Pattern.compile("https?://[^\\s]+");
    private static final Pattern NEXT_MAP = Pattern.compile(
            "https?://(?:www\\.)?(?:google\\.[a-z.]+/maps[/?][^\"'<>\\s]*|maps\\.google\\.[a-z.]+/[^\"'<>\\s]*|maps\\.app\\.goo\\.gl/[^\"'<>\\s]*|google\\.[a-z.]+/search\\?[^\"'<>\\s]*)");

    /** 中转页里找下一个地图网址（已经在 /maps/place/ 或带 @坐标 的页面就不用再找） */
    private static String nextMapUrl(String body, String cur) {
        if (body == null || body.isEmpty() || cur.contains("/maps/place/") || cur.matches(".*@-?\\d+\\.\\d+,-?\\d+\\.\\d+.*")) return null;
        String b = body.replace("\\/", "/").replace("\\u0026", "&").replace("\\u003d", "=").replace("\\x26", "&").replace("\\x3d", "=").replace("&amp;", "&");
        Matcher m = NEXT_MAP.matcher(b);
        String search = null;
        while (m.find()) {
            String n = m.group();
            if (n.equals(cur) || n.contains("/maps/vt") || n.contains("/maps/api/") || n.contains("/maps/preview")) continue;
            if (n.contains("/search?")) { if (search == null && n.contains("q=")) search = n; continue; }   // 搜索页只有地名，最后才用
            return n;
        }
        return search;
    }

    /** 后台跟随 Google 地图短链接的跳转，收集每一步的地址；最后一页是网页时读前 256KB 给网页端找坐标。 */
    private void resolveShared(final String text) {
        new Thread(() -> {
            JSONArray urls = new JSONArray();
            String body = "";
            try {
                Matcher m = URL_RE.matcher(text);
                if (m.find()) {
                    String u = m.group();
                    String host = Uri.parse(u).getHost();
                    if (host != null && (host.contains("goo.gl") || host.contains("google.") || host.equals("g.co") || host.endsWith("share.google") || host.equals("goo.gle") || host.equals("g.page")
                            || host.endsWith("waze.com") || host.equals("maps.apple.com") || host.equals("maps.apple") || host.equals("apple.co")
                            || host.endsWith("here.com") || host.endsWith("petalmaps.com") || host.equals("osm.org") || host.endsWith("openstreetmap.org") || host.endsWith("bing.com"))) {   // 只跟地图网站的跳转
                        // 电脑版浏览器标识：Google 会直接跳到带坐标的 /maps/place/…@纬度,经度 网址（手机版有时停在「用 app 打开」的中转页）
                        String ua = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";
                        for (int hop = 0; hop < 10 && u != null; hop++) {
                            urls.put(u);
                            HttpURLConnection c = (HttpURLConnection) new URL(u).openConnection();
                            c.setInstanceFollowRedirects(false);
                            c.setConnectTimeout(8000);
                            c.setReadTimeout(8000);
                            c.setRequestProperty("User-Agent", ua);
                            c.setRequestProperty("Accept-Language", "zh-CN,zh;q=0.9,en;q=0.8");   // 中文地名（卡片显示用）；查的时候网页会换成英文名
                            int code = c.getResponseCode();
                            String loc = c.getHeaderField("Location");
                            if (code >= 300 && code < 400 && loc != null) {
                                u = new URL(new URL(u), loc).toString();
                                c.disconnect();
                                continue;
                            }
                            if (code == 200) {
                                try (InputStream in = c.getInputStream()) {
                                    ByteArrayOutputStream bo = new ByteArrayOutputStream();
                                    byte[] buf = new byte[16384];
                                    int n, total = 0;
                                    while ((n = in.read(buf)) > 0 && total < 262144) { bo.write(buf, 0, n); total += n; }
                                    body = new String(bo.toByteArray(), StandardCharsets.UTF_8);
                                }
                            }
                            c.disconnect();
                            // share.google 等中转页：真正的地图网址藏在网页里（meta 跳转 / 脚本），找出来再跟一次
                            String next = nextMapUrl(body, u);
                            if (next != null) { u = next; body = ""; continue; }
                            break;
                        }
                    }
                }
            } catch (Throwable ignored) {
                // 没网或解析失败：照样把原文交给网页端，能从文字里找就找，找不到会提示
            }
            String js;
            try {
                JSONObject o = new JSONObject();
                o.put("text", text);
                o.put("urls", urls);
                o.put("body", body);
                js = "window.onSharedPlace&&window.onSharedPlace(" + JSONObject.quote(o.toString()) + ")";
            } catch (Exception e) {
                return;
            }
            final String fjs = js;
            runOnUiThread(() -> {
                if (pageReady && web != null) web.evaluateJavascript(fjs, null);
                else pendingShareJs = fjs;
            });
        }).start();
    }

    private static final String DESKTOP_UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";
    private static final Pattern SONG_TITLE_ID = Pattern.compile("\"text\":\"((?:[^\"\\\\]|\\\\.){1,200})\",\"navigationEndpoint\":\\{\"watchEndpoint\":\\{\"videoId\":\"([\\w-]{11})\"");
    private static final Pattern ANY_VIDEO_ID = Pattern.compile("\"videoId\":\"([\\w-]{11})\"");

    /** 语音点歌（快）：YouTube Music 网页版自己用的搜索接口，只搜「歌曲」，返回 {影片编号, 歌名}；失败返回 null */
    private String[] ytmSearch(String q) {
        try {
            HttpURLConnection c = (HttpURLConnection) new URL("https://music.youtube.com/youtubei/v1/search?prettyPrint=false").openConnection();
            c.setConnectTimeout(4000); c.setReadTimeout(5000);
            c.setRequestMethod("POST"); c.setDoOutput(true);
            c.setRequestProperty("Content-Type", "application/json");
            c.setRequestProperty("User-Agent", DESKTOP_UA);
            c.setRequestProperty("Origin", "https://music.youtube.com");
            c.setRequestProperty("Referer", "https://music.youtube.com/");
            JSONObject client = new JSONObject();
            client.put("clientName", "WEB_REMIX"); client.put("clientVersion", "1.20241111.01.00"); client.put("hl", "zh-CN"); client.put("gl", "MY");
            JSONObject body = new JSONObject();
            body.put("context", new JSONObject().put("client", client));
            body.put("query", q);
            body.put("params", "EgWKAQIIAWoMEA4QChADEAQQCRAF");          // 只要「歌曲」
            try (java.io.OutputStream os = c.getOutputStream()) { os.write(body.toString().getBytes(StandardCharsets.UTF_8)); }
            if (c.getResponseCode() != 200) { c.disconnect(); return null; }
            String[] r = readUntilSong(c.getInputStream(), 1500000);
            c.disconnect();
            return r;
        } catch (Throwable t) { return null; }
    }

    /** 语音点歌（后备）：YouTube 搜索网页，边读边找，找到第一首就停 */
    private String[] ytWebSearch(String q) {
        try {
            String u = "https://www.youtube.com/results?search_query=" + java.net.URLEncoder.encode(q, "UTF-8") + "&sp=EgIQAQ%253D%253D";
            HttpURLConnection c = (HttpURLConnection) new URL(u).openConnection();
            c.setConnectTimeout(6000); c.setReadTimeout(8000);
            c.setRequestProperty("User-Agent", DESKTOP_UA);
            c.setRequestProperty("Accept-Language", "zh-CN,zh;q=0.9,en;q=0.8");
            c.setRequestProperty("Cookie", "CONSENT=YES+1; SOCS=CAI");
            ByteArrayOutputStream bo = new ByteArrayOutputStream();
            String id = null, title = "";
            try (InputStream in = c.getInputStream()) {
                byte[] buf = new byte[32768]; int n, scanned = 0;
                while ((n = in.read(buf)) > 0 && bo.size() < 2500000) {
                    bo.write(buf, 0, n);
                    if (bo.size() - scanned < 65536) continue;        // 每多读 64KB 找一次
                    scanned = bo.size();
                    String html = new String(bo.toByteArray(), StandardCharsets.UTF_8);
                    Matcher m = Pattern.compile("\"(?:videoRenderer|videoWithContextRenderer|compactVideoRenderer)\":\\{\"videoId\":\"([\\w-]{11})\"").matcher(html);
                    if (m.find()) {
                        Matcher tm = Pattern.compile("\"title\":\\{\"runs\":\\[\\{\"text\":\"((?:[^\"\\\\]|\\\\.)*)\"").matcher(html);
                        if (tm.find(m.end())) { id = m.group(1); title = tm.group(1); break; }   // 歌名还没读到就再读一点
                    }
                }
            }
            c.disconnect();
            if (id == null) {
                String html = new String(bo.toByteArray(), StandardCharsets.UTF_8);
                Matcher m = ANY_VIDEO_ID.matcher(html);
                if (m.find()) id = m.group(1);
            }
            return id == null ? null : new String[]{id, title};
        } catch (Throwable t) { return null; }
    }

    private static String[] readUntilSong(InputStream in0, int max) throws java.io.IOException {
        ByteArrayOutputStream bo = new ByteArrayOutputStream();
        try (InputStream in = in0) {
            byte[] buf = new byte[16384]; int n, scanned = 0;
            while ((n = in.read(buf)) > 0 && bo.size() < max) {
                bo.write(buf, 0, n);
                if (bo.size() - scanned < 32768) continue;
                scanned = bo.size();
                Matcher m = SONG_TITLE_ID.matcher(new String(bo.toByteArray(), StandardCharsets.UTF_8));
                if (m.find()) return new String[]{m.group(2), m.group(1)};
            }
        }
        String all = new String(bo.toByteArray(), StandardCharsets.UTF_8);
        Matcher m = SONG_TITLE_ID.matcher(all);
        if (m.find()) return new String[]{m.group(2), m.group(1)};
        m = ANY_VIDEO_ID.matcher(all);
        return m.find() ? new String[]{m.group(1), ""} : null;
    }

    /* ---------- Google 地点链接：网址和网页里都没有坐标时，开一个看不见的浏览器窗口把 Google 地图跑完，
       等它把网址改成带坐标的样子（…!3d纬度!4d经度 或 /@纬度,经度），结果送 window.onMapsResolved(id, 网址或 "") ---------- */
    private WebView mapsProbe;
    private WebView probeSpare;      // 提前建好、空闲着的隐形窗口（用的时候直接拿，省掉创建时间）
    // 拦掉对找坐标没用的东西：字体、图片、地图瓦片（不碰脚本，脚本拦了 Google 不会改网址）
    private static boolean probeJunk(String u) {
        if (u == null) return false;
        String l = u.toLowerCase(Locale.ROOT);
        if (l.contains("fonts.gstatic.com") || l.contains("fonts.googleapis.com") || l.contains("streetviewpixels") || l.contains("/maps/vt")) return true;
        int q = l.indexOf('?'); if (q >= 0) l = l.substring(0, q);
        return l.endsWith(".png") || l.endsWith(".jpg") || l.endsWith(".jpeg") || l.endsWith(".gif") || l.endsWith(".webp") || l.endsWith(".svg") || l.endsWith(".ico") || l.endsWith(".woff") || l.endsWith(".woff2") || l.endsWith(".ttf");
    }
    private WebView makeProbeView() {
        WebView w = new WebView(this);
        WebSettings st = w.getSettings();
        st.setJavaScriptEnabled(true); st.setDomStorageEnabled(true); st.setBlockNetworkImage(true);
        st.setUserAgentString("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36");
        w.setAlpha(0f); w.setTranslationX(-20000f);
        try { addContentView(w, new android.view.ViewGroup.LayoutParams(900, 700)); } catch (Exception ignored) { }
        return w;
    }
    private void prewarmProbe() {
        runOnUiThread(() -> {
            if (probeSpare != null || mapsProbe != null) return;
            try { probeSpare = makeProbeView(); probeSpare.loadUrl("about:blank"); } catch (Throwable ignored) { probeSpare = null; }
        });
    }
    private static final Pattern PROBE_OK = Pattern.compile("!3d-?\\d+\\.\\d+!4d-?\\d+\\.\\d+");   // 只认地点本身的大头针坐标（视野中心 @ 可能是「平板在哪里」）
    private void resolveMapsWeb(final String id, final String url) {
        runOnUiThread(() -> {
            finishProbe(null, null);
            final long start = System.currentTimeMillis();
            final String[] seen = { "" };
            WebView w = probeSpare != null ? probeSpare : makeProbeView();
            probeSpare = null;
            mapsProbe = w;
            w.setWebViewClient(new WebViewClient() {
                @Override public android.webkit.WebResourceResponse shouldInterceptRequest(WebView v, android.webkit.WebResourceRequest req) {
                    if (req != null && req.getUrl() != null && probeJunk(req.getUrl().toString()))
                        return new android.webkit.WebResourceResponse("text/plain", "utf-8", new java.io.ByteArrayInputStream(new byte[0]));
                    return super.shouldInterceptRequest(v, req);
                }
                @Override public void doUpdateVisitedHistory(WebView v, String u, boolean reload) { check(u); }
                @Override public void onPageFinished(WebView v, String u) { check(u); }
                @Override public boolean shouldOverrideUrlLoading(WebView v, String u) { return u != null && !u.startsWith("http"); }   // 不让它跳去开 Google 地图 app
                void check(String u) {
                    if (u == null || mapsProbe != w) return;
                    seen[0] = u;
                    if (PROBE_OK.matcher(u).find()) finishProbe(id, u);
                }
            });
            w.loadUrl(url + (url.contains("?") ? "&" : "?") + "hl=en");          // 英文版：地名是英文，后面查得到
            // 每 0.2 秒看一次网址（有些改网址的方式不会通知），最多 20 秒；只认地点本身的 !3d!4d 坐标，
            // 不再读 og:image 小地图的 center（Google 没解析出地点时它只是默认视野，会把人带去平板所在的吉隆坡）
            final Runnable[] poll = new Runnable[1];
            poll[0] = () -> {
                if (mapsProbe != w) return;
                String u = w.getUrl();
                if (u != null && PROBE_OK.matcher(u).find()) { finishProbe(id, u); return; }
                if (System.currentTimeMillis() - start > 20000) { finishProbe(id, ""); return; }
                ui.postDelayed(poll[0], 200);
            };
            ui.postDelayed(poll[0], 300);
        });
    }
    private void finishProbe(String id, String url) {
        WebView w = mapsProbe; mapsProbe = null;
        if (w != null) {
            try {
                w.stopLoading();
                w.setWebViewClient(new WebViewClient());
                if (probeSpare == null) { w.loadUrl("about:blank"); w.clearHistory(); probeSpare = w; }      // 留着下次用
                else { android.view.ViewParent pr = w.getParent(); if (pr instanceof android.view.ViewGroup) ((android.view.ViewGroup) pr).removeView(w); w.destroy(); }
            } catch (Exception ignored) { }
        }
        if (id != null && web != null) web.evaluateJavascript("window.onMapsResolved&&window.onMapsResolved(" + JSONObject.quote(id) + "," + JSONObject.quote(url == null ? "" : url) + ")", null);
    }

    /* ---------- 小浏览器：share.google 这类链接停在 Google 搜索页（不是地图页）。弹出一个全屏的小浏览器打开它，
       你点页面里的地图 / 路线，app 拦住那个跳转（不让它去开 Google 地图 app），把地图链接交回网页端走原来的流程 ---------- */
    private android.widget.LinearLayout shareBrowserBox;
    private WebView shareBrowser;
    private String shareBrowserId;
    private final java.util.ArrayList<String> sbSeen = new java.util.ArrayList<>();

    /** intent://maps.google.com/maps?...#Intent;scheme=https;...;end 还原成普通网址（或 geo: / google.navigation:） */
    private static String intentToUrl(String u) {
        try {
            int i = u.indexOf("#Intent;");
            String main = i >= 0 ? u.substring(0, i) : u;
            String params = i >= 0 ? u.substring(i + 8) : "";
            String rest = main.length() > 7 ? main.substring(7) : "";
            Matcher sm = Pattern.compile("(?:^|;)scheme=([^;]+)").matcher(params);
            String scheme = sm.find() ? sm.group(1) : "";
            if (rest.startsWith("//") && (scheme.equals("http") || scheme.equals("https"))) return scheme + ":" + rest;
            if (scheme.equals("geo") || scheme.startsWith("google.navigation")) return scheme + ":" + (rest.startsWith("//") ? rest.substring(2) : rest);
            Matcher fm = Pattern.compile("S\\.browser_fallback_url=([^;]+)").matcher(params);
            if (fm.find()) return Uri.decode(fm.group(1));
        } catch (Exception ignored) { }
        return null;
    }
    /** 是地图相关的跳转就返回整理好的网址（交给网页端），不是返回 null */
    private static String sbMapUrl(String u) {
        if (u == null) return null;
        String l = u.toLowerCase(Locale.ROOT);
        if (l.startsWith("geo:") || l.startsWith("google.navigation:")) return u;
        if (l.startsWith("intent:")) { String h = intentToUrl(u); return h == null ? null : sbMapUrl(h); }
        if (!(l.startsWith("http://") || l.startsWith("https://"))) return null;
        Uri p = Uri.parse(u);
        String host = p.getHost() == null ? "" : p.getHost().toLowerCase(Locale.ROOT);
        String path = p.getPath() == null ? "" : p.getPath();
        if (host.equals("maps.app.goo.gl") || (host.equals("goo.gl") && path.startsWith("/maps"))) return u;
        if (host.matches("(www\\.|maps\\.)?google\\.[a-z.]+") && (host.startsWith("maps.") || path.startsWith("/maps"))) {
            if (host.startsWith("maps.")) { String q = p.getEncodedQuery(); return "https://www.google.com" + (path.isEmpty() || path.equals("/") ? "/maps" : path) + (q == null ? "" : "?" + q); }
            return u;
        }
        return null;
    }
    /** 小浏览器里每个要打开的网址都过这里：地图相关的拦下来交回去；别的协议（intent: market: …）一律不放行，免得跳去别的 app；返回 true = 不要加载 */
    private boolean sbHandle(String u) {
        if (u == null || shareBrowser == null) return false;
        if (sbSeen.isEmpty() || !sbSeen.get(sbSeen.size() - 1).equals(u)) { sbSeen.add(u); if (sbSeen.size() > 30) sbSeen.remove(0); }
        final String m = sbMapUrl(u);
        if (m != null) { ui.post(() -> finishShareBrowser(m)); return true; }
        String l = u.toLowerCase(Locale.ROOT);
        return !(l.startsWith("http://") || l.startsWith("https://") || l.startsWith("about:") || l.startsWith("data:") || l.startsWith("blob:") || l.startsWith("javascript:"));
    }
    private void openShareBrowser(final String id, final String url) {
        if (shareBrowser != null) finishShareBrowser(null);
        final float dp = getResources().getDisplayMetrics().density;
        final android.widget.LinearLayout box = new android.widget.LinearLayout(this);
        box.setOrientation(android.widget.LinearLayout.VERTICAL);
        box.setBackgroundColor(0xFF10131A);
        box.setClickable(true);
        android.widget.LinearLayout bar = new android.widget.LinearLayout(this);
        bar.setOrientation(android.widget.LinearLayout.HORIZONTAL);
        bar.setGravity(android.view.Gravity.CENTER_VERTICAL);
        bar.setBackgroundColor(0xFF1B2030);
        int pad = (int) (12 * dp);
        bar.setPadding(pad * 2, pad, pad * 2, pad);
        android.widget.TextView tv = new android.widget.TextView(this);
        tv.setText("请点页面里的地图或「路线」，app 会接过去用");
        tv.setTextColor(0xFFFFFFFF); tv.setTextSize(17);
        android.widget.Button close = new android.widget.Button(this);
        close.setText("关闭");
        close.setOnClickListener(v -> finishShareBrowser(null));
        bar.addView(tv, new android.widget.LinearLayout.LayoutParams(0, android.view.ViewGroup.LayoutParams.WRAP_CONTENT, 1f));
        bar.addView(close, new android.widget.LinearLayout.LayoutParams(android.view.ViewGroup.LayoutParams.WRAP_CONTENT, android.view.ViewGroup.LayoutParams.WRAP_CONTENT));
        final WebView w = new WebView(this);
        WebSettings st = w.getSettings();
        st.setJavaScriptEnabled(true); st.setDomStorageEnabled(true); st.setSupportMultipleWindows(true);
        w.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView v, String u) { return sbHandle(u); }
            @Override public void doUpdateVisitedHistory(WebView v, String u, boolean reload) { sbHandle(u); }
        });
        w.setWebChromeClient(new WebChromeClient() {
            @Override public boolean onCreateWindow(WebView v, boolean isDialog, boolean userGesture, android.os.Message msg) {
                // 页面里「在新窗口打开」的链接：开一个临时窗口接住，地图链接就拦下，别的在小浏览器里打开
                final WebView t = new WebView(MainActivity.this);
                t.setWebViewClient(new WebViewClient() {
                    @Override public boolean shouldOverrideUrlLoading(WebView x, String s) { if (!sbHandle(s) && s != null) w.loadUrl(s); return true; }
                    @Override public void onPageStarted(WebView x, String s, Bitmap f) {
                        if (s == null || s.equals("about:blank")) return;
                        if (!sbHandle(s)) w.loadUrl(s);
                        ui.post(() -> { try { x.stopLoading(); x.destroy(); } catch (Exception ignored) { } });
                    }
                });
                ((WebView.WebViewTransport) msg.obj).setWebView(t);
                msg.sendToTarget();
                return true;
            }
        });
        box.addView(bar, new android.widget.LinearLayout.LayoutParams(android.view.ViewGroup.LayoutParams.MATCH_PARENT, android.view.ViewGroup.LayoutParams.WRAP_CONTENT));
        box.addView(w, new android.widget.LinearLayout.LayoutParams(android.view.ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f));
        shareBrowserBox = box; shareBrowser = w; shareBrowserId = id; sbSeen.clear();
        try { addContentView(box, new android.view.ViewGroup.LayoutParams(android.view.ViewGroup.LayoutParams.MATCH_PARENT, android.view.ViewGroup.LayoutParams.MATCH_PARENT)); }
        catch (Exception e) { finishShareBrowser(null); return; }
        w.loadUrl(url);
    }
    /** 关掉小浏览器；captured 是拦到的地图网址（没拦到 / 你按了关闭就是 null），结果送 window.onShareBrowser(id, 网址或 "", 看到过的网址们) */
    private void finishShareBrowser(String captured) {
        final WebView w = shareBrowser; final android.widget.LinearLayout box = shareBrowserBox; final String id = shareBrowserId;
        if (w == null) return;
        shareBrowser = null; shareBrowserBox = null; shareBrowserId = null;
        JSONArray seen = new JSONArray();
        for (String s : sbSeen) seen.put(s);
        sbSeen.clear();
        try {
            w.stopLoading();
            android.view.ViewParent pr = box == null ? null : box.getParent();
            if (pr instanceof android.view.ViewGroup) ((android.view.ViewGroup) pr).removeView(box);
            w.destroy();
        } catch (Exception ignored) { }
        if (id != null && web != null) web.evaluateJavascript("window.onShareBrowser&&window.onShareBrowser(" + JSONObject.quote(id) + "," + JSONObject.quote(captured == null ? "" : captured) + "," + seen.toString() + ")", null);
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
        if (requestCode == REQ_BT) { jsCall("onBtPerm", btHasPerm() ? "true" : "false"); return; }
        if (requestCode == REQ_ALL) { if (hasLocationPermission()) startNativeLocation(); if (pageReady && web != null) web.evaluateJavascript("window.onAppResume&&window.onAppResume()", null); return; }
        if (requestCode == REQ_LOCATION && geoCallback != null) {
            boolean ok = hasLocationPermission();
            geoCallback.invoke(geoOrigin, ok, ok);          // 只记住「允许」，不记住「拒绝」
            if (ok) { try { GeolocationPermissions.getInstance().clearAll(); } catch (Exception ignored) { } }
            geoCallback = null;
        }
        if (pageReady && web != null) web.evaluateJavascript("window.onAppResume&&window.onAppResume()", null);
        if (requestCode == REQ_VIZ) {
            boolean ok = grantResults.length > 0 && grantResults[0] == PackageManager.PERMISSION_GRANTED;
            if (ok && vizWant) vizStart(); else if (!ok) jsCall("onAudioEnv", "{\"st\":\"perm\"}");
            vizWant = false; return;
        }
        if (requestCode == REQ_MIC) {                     // 刚允许麦克风：直接开始听
            boolean ok = grantResults.length > 0 && grantResults[0] == PackageManager.PERMISSION_GRANTED;
            if (ok && voiceWant) voiceStart(); else if (!ok) voiceJs("{\"error\":\"perm\"}");
            voiceWant = false; return;
        }
        startNativeLocation();                            // 刚授权定位：马上开始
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
        if (list != null) {
            for (MediaController c : list) {                 // 只认指定的音乐应用，别的应用在放歌也不理
                if (musicPkg.equals(c.getPackageName())) { controller = c; break; }
            }
        }
        if (controller == null && warmCtl != null) controller = warmCtl;   // YT Music 还没在放，但已经预热连上：音乐卡照样能控制它
        if (controller != null) controller.registerCallback(controllerCallback);
        pushMedia();
    }

    /* ---- 预热音乐 app：像车机 / Android Auto 那样在后台连上它的播放服务，让它一直醒着，第一次点 ▶ 就马上播 ---- */
    private android.media.browse.MediaBrowser warmBrowser;
    private MediaController warmCtl;
    private volatile String warmState = "还没连接";
    private volatile boolean warmPlay = false;
    private long warmAt = 0;
    private final java.util.ArrayList<Object[]> warmTries = new java.util.ArrayList<>();
    private int warmTry = 0;
    private String warmWhy = "";
    private boolean warmGaveUp = false;
    private final Runnable warmTimeout = () -> {
        if (warmBrowser != null && !warmBrowser.isConnected()) { dropWarm(); warmNext("没有回应"); }
    };
    private void warmMusic() {
        if (warmBrowser != null) return;                                  // 已经连上或正在连
        if (warmGaveUp && System.currentTimeMillis() - warmAt < 60000) return;  // 刚试过全部方法都不行，一分钟内不再试
        warmAt = System.currentTimeMillis(); warmGaveUp = false; warmTries.clear(); warmTry = 0; warmWhy = "";
        try {
            List<ResolveInfo> l = getPackageManager().queryIntentServices(new Intent("android.media.browse.MediaBrowserService").setPackage(musicPkg), 0);
            if (l != null) for (ResolveInfo r : l) {
                ComponentName cn = new ComponentName(r.serviceInfo.packageName, r.serviceInfo.name);
                Bundle recent = new Bundle(); recent.putBoolean(android.service.media.MediaBrowserService.BrowserRoot.EXTRA_RECENT, true);
                warmTries.add(new Object[]{ cn, recent });                // 跟系统「继续播放」卡片一样的问法，很多音乐 app 会放行
                warmTries.add(new Object[]{ cn, null });                  // 普通问法（车机 / Android Auto）
            }
        } catch (Exception ignored) { }
        if (warmTries.isEmpty()) { warmState = "这个音乐 app 没有开放后台播放服务（或没安装）"; warmPlay = false; warmGaveUp = true; return; }
        warmNext(null);
    }
    private void warmNext(String why) {
        ui.removeCallbacks(warmTimeout);
        if (why != null) warmWhy = why;
        if (warmTry >= warmTries.size()) {
            warmState = "连不上（" + warmWhy + "，试了 " + warmTries.size() + " 种方法）"; warmPlay = false; warmGaveUp = true; warmAt = System.currentTimeMillis();
            return;
        }
        final int n = ++warmTry;
        Object[] t = warmTries.get(n - 1);
        final ComponentName svc = (ComponentName) t[0];
        final android.media.browse.MediaBrowser[] ref = new android.media.browse.MediaBrowser[1];
        ref[0] = new android.media.browse.MediaBrowser(this, svc, new android.media.browse.MediaBrowser.ConnectionCallback() {
            @Override public void onConnected() {
                if (warmBrowser != ref[0]) return;
                ui.removeCallbacks(warmTimeout);
                try {
                    warmCtl = new MediaController(MainActivity.this, ref[0].getSessionToken());
                    warmState = "已在后台准备好 ✓（方法 " + n + "）";
                    if (controller == null) { controller = warmCtl; controller.registerCallback(controllerCallback); pushMedia(); }
                    if (warmPlay) { warmPlay = false; warmCtl.getTransportControls().play(); }
                } catch (Exception e) { dropWarm(); warmNext("出错：" + e.getMessage()); }
            }
            @Override public void onConnectionFailed() {
                if (warmBrowser != ref[0]) return;
                warmBrowser = null; warmCtl = null;
                warmNext("被拒绝");
            }
            @Override public void onConnectionSuspended() {
                if (warmBrowser != ref[0]) return;
                if (controller != null && controller == warmCtl) { try { controller.unregisterCallback(controllerCallback); } catch (Exception ignored) { } controller = null; pushMedia(); }
                warmCtl = null; warmBrowser = null; warmState = "连接断了，下次回到本 app 会再连";
            }
        }, (Bundle) t[1]);
        warmBrowser = ref[0];
        warmState = "连接中…（方法 " + n + "/" + warmTries.size() + "）";
        try { warmBrowser.connect(); ui.postDelayed(warmTimeout, 6000); }   // 6 秒没回应就换下一种方法
        catch (Exception e) { warmBrowser = null; warmNext("出错：" + e.getMessage()); }
    }
    private void dropWarm() {
        ui.removeCallbacks(warmTimeout);
        android.media.browse.MediaBrowser b = warmBrowser; warmBrowser = null;
        if (controller != null && controller == warmCtl) { try { controller.unregisterCallback(controllerCallback); } catch (Exception ignored) { } controller = null; }
        warmCtl = null;
        if (b != null) try { b.disconnect(); } catch (Exception ignored) { }
    }

    private void reattachMedia() {
        try {
            if (sessionManager != null && watchingMedia) attach(sessionManager.getActiveSessions(new ComponentName(this, MediaListener.class)));
            else pushMedia();
        } catch (Exception e) { pushMedia(); }
    }

    private Bitmap lastArtBm = null;
    private volatile String artUriTried = "";
    private String artData(Bitmap bm) {
        try {
            int w = bm.getWidth(), h = bm.getHeight(), side = 240;
            float k = Math.min(1f, side / (float) Math.max(w, h));
            Bitmap sm = k < 1f ? Bitmap.createScaledBitmap(bm, Math.max(1, Math.round(w * k)), Math.max(1, Math.round(h * k)), true) : bm;
            ByteArrayOutputStream bo = new ByteArrayOutputStream();
            sm.compress(Bitmap.CompressFormat.JPEG, 84, bo);
            return "data:image/jpeg;base64," + Base64.encodeToString(bo.toByteArray(), Base64.NO_WRAP);
        } catch (Exception e) { return ""; }
    }
    /** 封面只有网址（content:// 或 https://）：后台下载，下好了还是同一首歌才送给网页 */
    private void loadArtUri(final String key, final String uri) {
        new Thread(() -> {
            try {
                Bitmap bm;
                if (uri.startsWith("http")) {
                    HttpURLConnection c = (HttpURLConnection) new URL(uri).openConnection();
                    c.setConnectTimeout(6000); c.setReadTimeout(8000);
                    try (InputStream in = c.getInputStream()) { bm = android.graphics.BitmapFactory.decodeStream(in); }
                } else {
                    try (InputStream in = getContentResolver().openInputStream(Uri.parse(uri))) { bm = android.graphics.BitmapFactory.decodeStream(in); }
                }
                if (bm == null) return;
                final String art = artData(bm);
                if (art.isEmpty()) return;
                runOnUiThread(() -> {
                    if (!key.equals(lastArtKey) || !lastArtData.isEmpty() || web == null) return;
                    lastArtData = art;
                    web.evaluateJavascript("window.setMediaArt&&window.setMediaArt(" + JSONObject.quote(key) + "," + JSONObject.quote(art) + ")", null);
                });
            } catch (Throwable ignored) { }
        }).start();
    }

    private void pushMedia() {
        if (web == null) return;
        if (controller == null) { lastArtKey = null; lastArtBm = null; }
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
                    // 专辑封面（缩到 240 像素的 JPEG）：
                    // · 音乐 app 常常先给歌名、过一下才给封面 → 同一首歌后来才来的封面也要送
                    // · 中途来的资料没附封面 → 不清掉（以前就是这样一下有一下没有）
                    // · 只有网址没有图 → 在后台下载
                    String key = (title == null ? "" : title) + "|" + (artist == null ? "" : artist);
                    boolean newSong = !key.equals(lastArtKey);
                    Bitmap bm = null;
                    try {
                        bm = m.getBitmap(MediaMetadata.METADATA_KEY_ALBUM_ART);
                        if (bm == null) bm = m.getBitmap(MediaMetadata.METADATA_KEY_ART);
                        if (bm == null) bm = m.getBitmap(MediaMetadata.METADATA_KEY_DISPLAY_ICON);
                    } catch (Exception ignored) { }
                    if (newSong) { lastArtKey = key; lastArtBm = null; lastArtData = ""; o.put("art", ""); }
                    if (bm != null && bm != lastArtBm) {
                        lastArtBm = bm;
                        String art = artData(bm);
                        if (!art.isEmpty() && !art.equals(lastArtData)) { lastArtData = art; o.put("art", art); }
                    } else if (bm == null && lastArtData.isEmpty()) {
                        String uri = m.getString(MediaMetadata.METADATA_KEY_ALBUM_ART_URI);
                        if (uri == null || uri.isEmpty()) uri = m.getString(MediaMetadata.METADATA_KEY_ART_URI);
                        if (uri == null || uri.isEmpty()) uri = m.getString(MediaMetadata.METADATA_KEY_DISPLAY_ICON_URI);
                        if (uri != null && !uri.isEmpty() && !(key + uri).equals(artUriTried)) { artUriTried = key + uri; loadArtUri(key, uri); }
                    }
                }
                if (st != null) {
                    o.put("playing", st.getState() == PlaybackState.STATE_PLAYING);
                    // 现在的播放位置：PlaybackState 记的是「上次更新时」的位置，要加上之后过去的时间（毫秒精度，歌词才对得上拍子）
                    long pos = st.getPosition();
                    if (st.getState() == PlaybackState.STATE_PLAYING && st.getLastPositionUpdateTime() > 0)
                        pos += (long) ((android.os.SystemClock.elapsedRealtime() - st.getLastPositionUpdateTime()) * (st.getPlaybackSpeed() > 0 ? st.getPlaybackSpeed() : 1f));
                    o.put("position", Math.max(0, pos) / 1000.0);
                    // 音乐 app 自己提供的按钮（YT Music 给 Android Auto 用的：喜欢 / 随机 / 循环 …）
                    try {
                        JSONArray acts = new JSONArray();
                        for (PlaybackState.CustomAction ca : st.getCustomActions()) {
                            JSONObject a = new JSONObject(); a.put("a", ca.getAction()); a.put("n", String.valueOf(ca.getName())); acts.put(a);
                        }
                        o.put("acts", acts);
                        o.put("rating", (st.getActions() & PlaybackState.ACTION_SET_RATING) != 0);
                    } catch (Exception ignored) { }
                }
            }
            final String js = "window.setMedia&&window.setMedia(" + o.toString() + ")";
            runOnUiThread(() -> web.evaluateJavascript(js, null));
        } catch (Exception ignored) {
        }
    }

    // ---------------- 嵌入其他应用（Android 12L+ Activity Embedding） ----------------
    // 做法：为每个要嵌入的包名加一条 SplitPairRule（本应用在右、对方在左），
    // 再用「不带 NEW_TASK」的方式启动对方，让它进到本应用的任务里，系统就会左右分屏显示。
    // 对方应用必须允许被嵌入（android:allowUntrustedActivityEmbedding="true"），改过的 APK 已经处理。
    private boolean embeddingAvailable() {
        if (Build.VERSION.SDK_INT < 32) return false;
        try {
            return SplitController.getInstance(this).getSplitSupportStatus()
                    == SplitController.SplitSupportStatus.SPLIT_AVAILABLE;
        } catch (Throwable t) {
            return false;
        }
    }

    private void ensureEmbedRule(String pkg) {
        if (embedRules.contains(pkg)) return;
        SplitPairFilter filter = new SplitPairFilter(
                new ComponentName(this, MainActivity.class),
                new ComponentName(pkg, "*"),              // 对方应用里的任何界面
                null);
        Set<SplitPairFilter> filters = new HashSet<>();
        filters.add(filter);
        SplitAttributes attrs = currentAttrs();   // ratio = 本应用（主界面）占的比例；主界面在右，嵌入的应用在左
        SplitPairRule rule = new SplitPairRule.Builder(filters)
                .setDefaultSplitAttributes(attrs)
                .setMinWidthDp(600)
                .setMinSmallestWidthDp(600)
                .setFinishPrimaryWithSecondary(SplitRule.FinishBehavior.NEVER)
                .setFinishSecondaryWithPrimary(SplitRule.FinishBehavior.ALWAYS)
                .setClearTop(true)                        // 换一个嵌入应用时，替换掉左边原来那个
                .build();
        RuleController.getInstance(this).addRule(rule);
        embedRules.add(pkg);
    }

    /** 嵌入启动；做不到（系统不支持、没装、规则出错）就返回 false，由调用方退回普通启动。 */
    private SplitAttributes currentAttrs() {
        return new SplitAttributes.Builder()
                .setSplitType(SplitAttributes.SplitType.ratio(1f - embedLeftShare))
                .setLayoutDirection(SplitAttributes.LayoutDirection.RIGHT_TO_LEFT)
                .build();
    }

    /** 装上比例计算器：系统每次布局分屏时都来问当前比例，这样拖分隔线就能实时改宽度。需要较新的系统窗口扩展，不支持就保持固定比例。 */
    private void installCalculator() {
        if (calculatorOn || Build.VERSION.SDK_INT < 32) return;
        try {
            SplitController.getInstance(this).setSplitAttributesCalculator(
                    new Function1<SplitAttributesCalculatorParams, SplitAttributes>() {
                        @Override public SplitAttributes invoke(SplitAttributesCalculatorParams params) {
                            if (!params.areDefaultConstraintsSatisfied()) {
                                return new SplitAttributes.Builder().setSplitType(SplitAttributes.SplitType.SPLIT_TYPE_EXPAND).build();
                            }
                            return currentAttrs();
                        }
                    });
            calculatorOn = true;
        } catch (Throwable t) {
            calculatorOn = false;
        }
    }

    /** 拖分隔线时调用：改比例并让系统立刻重新布局。 */
    private void applyLeftShareLive(float share) {
        embedLeftShare = Math.max(0.25f, Math.min(0.75f, share));
        if (!calculatorOn || !liveResizeOk) return;
        try {
            ActivityEmbeddingController.getInstance(this).invalidateVisibleActivityStacks();   // 让系统马上按新比例重新布局
        } catch (Throwable t) {
            liveResizeOk = false;
        }
    }

    // ---------------- 覆盖层 ----------------
    private boolean overlayAvailable() {
        if (Build.VERSION.SDK_INT < 32 || !embeddingAvailable()) return false;
        try {
            return WindowSdkExtensions.getInstance().getExtensionVersion() >= 8;
        } catch (Throwable t) {
            return false;
        }
    }

    /** 系统给覆盖层加的「背景变暗」只作用在 YT Music 自己那块，不要蒙住 Bezza Dash（否则整页像蒙了一层白雾）。 */
    private boolean dimConfigured = false;
    private void configureDim() {
        if (dimConfigured || Build.VERSION.SDK_INT < 32) return;
        dimConfigured = true;
        try {
            if (WindowSdkExtensions.getInstance().getExtensionVersion() < 5) return;
            ActivityEmbeddingController.getInstance(this).setEmbeddingConfiguration(
                    new EmbeddingConfiguration.Builder()
                            .setDimAreaBehavior(EmbeddingConfiguration.DimAreaBehavior.ON_ACTIVITY_STACK)
                            .build());
        } catch (Throwable ignored) { }
    }

    private OverlayAttributes overlayAttrs() {
        float w = Math.max(0.2f, Math.min(0.95f, overlayW)), h = Math.max(0.3f, Math.min(0.99f, overlayH));
        return new OverlayAttributes(new EmbeddingBounds(EmbeddingBounds.Alignment.ALIGN_LEFT,
                EmbeddingBounds.Dimension.ratio(w), EmbeddingBounds.Dimension.ratio(h)));
    }

    /** 一直监听覆盖层：开了 / 关了（包括在 YT Music 里按返回关掉）都告诉网页。 */
    private void startOverlayWatch() {
        if (overlayWatch != null || !overlayAvailable()) return;
        try {
            final kotlinx.coroutines.flow.Flow<OverlayInfo> flow = OverlayController.getInstance(this).overlayInfo(OVERLAY_TAG);
            final FlowCollector<OverlayInfo> collector = (info, cont) -> {
                ActivityStack st = info == null ? null : info.getActivityStack();
                boolean on = st != null && !st.isEmpty();
                overlayStack = on ? st : null;
                if (on) { overlayOn = true; updateEmbedActive(); }   // 关闭由 overlayCheck 判断，避免回报晚到时误判
                return kotlin.Unit.INSTANCE;
            };
            overlayWatch = BuildersKt.launch(GlobalScope.INSTANCE, Dispatchers.getMain(), CoroutineStart.DEFAULT,
                    (scope, cont) -> flow.collect(collector, cont));
        } catch (Throwable t) {
            overlayWatch = null;
        }
    }

    /** 要打开的界面：有链接（例如 YT Music 的搜索页）且该 app 能打开就用链接，否则打开它的首页 */
    private String launchUri = null;
    private Intent appIntent(String pkg) {
        String u = launchUri; launchUri = null;
        if (u != null) {
            try {
                Intent v = new Intent(Intent.ACTION_VIEW, Uri.parse(u)); v.setPackage(pkg);
                if (v.resolveActivity(getPackageManager()) != null) return v;
            } catch (Exception ignored) { }
        }
        return getPackageManager().getLaunchIntentForPackage(pkg);
    }

    private boolean launchOverlay(String pkg) {
        if (!overlayAvailable()) return false;
        try {
            Intent i = appIntent(pkg);
            if (i == null) return false;
            startOverlayWatch();
            configureDim();
            i.setFlags(0);                                // 和分屏一样，不能带 NEW_TASK
            // 打开动画：YT Music 从下往上滑入，Bezza Dash 不动（系统不接受时会用默认动画）
            Bundle opts = ActivityOptions.makeCustomAnimation(this, R.anim.bz_slide_left_in, R.anim.bz_hold).toBundle();
            ActivityEmbeddingOptions.setOverlayCreateParams(opts, this, new OverlayCreateParams(OVERLAY_TAG, overlayAttrs()));
            startActivity(i, opts);
            overlayOn = true;                             // 不等系统回报，先当作已打开（网页马上画面板框和把手）
            updateEmbedActive();
            ui.removeCallbacks(overlayCheck);
            ui.postDelayed(overlayCheck, 1500);           // 等它真正打开后再开始检查有没有被关掉
            return true;
        } catch (Throwable t) {
            return false;
        }
    }

    private void setOverlayBounds(float w, float h) {
        overlayW = w; overlayH = h;
        if (!embedActive) return;                          // 覆盖层的状态不一定报得上来：开着就直接试着更新
        try { OverlayController.getInstance(this).updateOverlayAttributes(OVERLAY_TAG, overlayAttrs()); } catch (Throwable ignored) { }
    }

    private boolean launchEmbedded(String pkg) {
        if (!embeddingAvailable()) return false;
        try {
            Intent i = appIntent(pkg);
            if (i == null) return false;
            installCalculator();
            ensureEmbedRule(pkg);
            i.setFlags(0);                                // 关键：不要 FLAG_ACTIVITY_NEW_TASK
            startActivity(i);
            return true;
        } catch (Throwable t) {
            return false;
        }
    }

    private boolean navSplit = true;
    /* 已经在分屏：直接开在另一半。还没分屏：用无障碍服务叫系统进入分屏，0.7 秒后再开（Samsung 不让「开在旁边」自己进分屏） */
    private void splitThen(Runnable launch) {
        String how;
        if (isInMultiWindowMode()) { launch.run(); how = "ok"; }
        else if (BackGuardService.splitScreen()) { ui.postDelayed(launch, 700); how = "a11y"; }
        else { launch.run(); how = "noa11y"; }
        if (web != null) { final String js = "window.onSplitOpen&&window.onSplitOpen('" + how + "')"; web.evaluateJavascript(js, null); }
    }
    /* 系统分屏：FLAG_ACTIVITY_LAUNCH_ADJACENT（Android 12L 起，大屏幕从全屏也能直接分屏） */
    private void launchAdjacent(String pkg, Intent given) {
        try {
            Intent i = given != null ? given : getPackageManager().getLaunchIntentForPackage(pkg);
            if (i == null) { launchNormal(pkg); return; }
            i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_LAUNCH_ADJACENT);
            startActivity(i);
        } catch (Exception e) { launchNormal(pkg); }
    }

    private void launchNormal(String pkg) {
        try {
            Intent i = appIntent(pkg);
            if (i == null) i = new Intent(Intent.ACTION_VIEW, Uri.parse("market://details?id=" + pkg));
            i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            startActivity(i);
        } catch (Exception ignored) { }
    }

    /** 收起左边的嵌入应用：重新把本界面拉到最前（singleTask + CLEAR_TOP 会关掉叠在上面的嵌入界面）。 */
    private void closeEmbedded() {
        boolean wasOverlay = overlayOn;
        if (overlayOn) { closingUntil = System.currentTimeMillis() + 3000; ui.removeCallbacks(overlayCheck); ui.postDelayed(overlayCheck, 120); }
        // 新办法：直接关掉覆盖层那一叠，并请系统用「往下滑出」的动画（系统接受的话就是往下收）
        if (wasOverlay && overlayStack != null) {
            try {
                Set<ActivityStack> set = new HashSet<>();
                set.add(overlayStack);
                ActivityEmbeddingController.getInstance(this).finishActivityStacks(set);
                overridePendingTransition(R.anim.bz_hold, R.anim.bz_slide_left_out);
                ui.postDelayed(() -> {                    // 0.8 秒后还没关掉：用旧办法（把本界面拉回最前）
                    if (!overlayOn || taskActivityCount() <= 1) return;
                    try {
                        Intent i = new Intent(this, MainActivity.class);
                        i.addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_SINGLE_TOP);
                        startActivity(i);
                    } catch (Exception ignored) { }
                }, 800);
                return;
            } catch (Throwable ignored) { }
        }
        // 先用「把本界面拉回最前」的方式关：可以带自定义动画（YT Music 往下滑出）
        try {
            Intent i = new Intent(this, MainActivity.class);
            i.addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_SINGLE_TOP);
            if (wasOverlay) startActivity(i, ActivityOptions.makeCustomAnimation(this, R.anim.bz_hold, R.anim.bz_slide_left_out).toBundle());
            else startActivity(i);
        } catch (Exception ignored) { }
        // 0.7 秒后还没关掉（个别系统不认这种方式）：直接关掉覆盖层那一叠界面
        if (wasOverlay) ui.postDelayed(() -> {
            if (!overlayOn || overlayStack == null || taskActivityCount() <= 1) return;
            try {
                Set<ActivityStack> set = new HashSet<>();
                set.add(overlayStack);
                ActivityEmbeddingController.getInstance(this).finishActivityStacks(set);
            } catch (Throwable ignored) { }
        }, 700);
    }

    private void setEmbedLeftShare(float share) {
        float v = Math.max(0.25f, Math.min(0.75f, share));
        if (Math.abs(v - embedLeftShare) < 0.001f) return;
        if (embedActive) { applyLeftShareLive(v); return; }   // 分屏中：实时改（不支持时保持原宽度）
        embedLeftShare = v;
        if (calculatorOn) return;                         // 有计算器：下次分屏自动用新比例
        try { RuleController.getInstance(this).clearRules(); } catch (Throwable ignored) { }
        embedRules.clear();                               // 没计算器：下次启动时按新比例重新加规则
    }

    private void startSplitWatch() {
        if (Build.VERSION.SDK_INT < 32 || splitListener != null) return;
        try {
            splitAdapter = new SplitControllerCallbackAdapter(SplitController.getInstance(this));
            splitListener = list -> {
                splitOn = list != null && !list.isEmpty();
                updateEmbedActive();
            };
            splitAdapter.addSplitListener(this, getMainExecutor(), splitListener);
        } catch (Throwable t) {
            splitListener = null;
        }
    }

    private void stopSplitWatch() {
        try { if (splitAdapter != null && splitListener != null) splitAdapter.removeSplitListener(splitListener); } catch (Throwable ignored) { }
        splitListener = null;
    }

    /* 诊断：嵌入没成功（变成全屏）时告诉网页原因，回到本 app 时提示 */
    private void embedFail(String why) {
        if (web == null) return;
        final String js = "window.onEmbedFail&&window.onEmbedFail(" + JSONObject.quote(why) + ")";
        runOnUiThread(() -> web.evaluateJavascript(js, null));
    }
    private String splitStatus() {
        try { return String.valueOf(SplitController.getInstance(this).getSplitSupportStatus()); } catch (Throwable t) { return "err"; }
    }

    private void pushEmbedState() {
        if (web == null) return;
        final String js = "window.onEmbedState&&window.onEmbedState(" + embedActive + ",'" + (overlayOn ? "overlay" : "split") + "')";
        runOnUiThread(() -> web.evaluateJavascript(js, null));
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
    public void onMultiWindowModeChanged(boolean on, android.content.res.Configuration c) {
        super.onMultiWindowModeChanged(on, c);
        BackGuardService.hostMulti = on;
    }

    @Override
    protected void onResume() {
        super.onResume();
        BackGuardService.hostMulti = isInMultiWindowMode();
        hideSystemUi();
        web.onResume();
        startMediaWatch();
        warmMusic();
        pushMedia();
        // 从系统设置页回来：让网页重新检查权限（权限引导页会自动更新 / 关闭）
        if (pageReady) web.evaluateJavascript("window.onAppResume&&window.onAppResume()", null);
    }

    // ---------------- 原生 GPS（比网页自己要定位更稳、更及时）----------------
    // 直接向系统要卫星定位，每秒一次，带车速和行驶方向；没有卫星时用网络定位兜底
    private LocationManager locMgr;
    private boolean nativeLocWanted = false, nativeLocOn = false;
    private long lastGpsFixAt = 0;
    private final LocationListener locListener = new LocationListener() {
        @Override public void onLocationChanged(Location l) { pushFix(l); }
        @Override public void onProviderEnabled(String p) { }
        @Override public void onProviderDisabled(String p) { }
        @Override public void onStatusChanged(String p, int status, Bundle extras) { }
    };

    private void pushFix(Location l) {
        if (l == null || web == null || !pageReady) return;
        boolean gps = LocationManager.GPS_PROVIDER.equals(l.getProvider());
        long now = System.currentTimeMillis();
        if (gps) lastGpsFixAt = now;
        else if (now - lastGpsFixAt < 4000) return;      // 有卫星定位时，不要网络定位来捣乱
        try {
            JSONObject o = new JSONObject();
            o.put("lat", l.getLatitude()); o.put("lng", l.getLongitude());
            o.put("acc", l.hasAccuracy() ? l.getAccuracy() : 50);
            if (l.hasSpeed()) o.put("speed", l.getSpeed());          // 米/秒
            if (l.hasBearing()) o.put("hdg", l.getBearing());        // 行驶方向（度）
            o.put("t", l.getTime()); o.put("gps", gps);
            final String js = "window.onNativeFix&&window.onNativeFix(" + o + ")";
            web.evaluateJavascript(js, null);
        } catch (Exception ignored) { }
    }

    @SuppressWarnings("MissingPermission")
    private void startNativeLocation() {
        if (!nativeLocWanted || nativeLocOn || !hasLocationPermission()) return;
        try {
            if (locMgr == null) locMgr = (LocationManager) getSystemService(LOCATION_SERVICE);
            if (locMgr.isProviderEnabled(LocationManager.GPS_PROVIDER))
                locMgr.requestLocationUpdates(LocationManager.GPS_PROVIDER, 1000, 0, locListener, Looper.getMainLooper());
            if (locMgr.isProviderEnabled(LocationManager.NETWORK_PROVIDER))
                locMgr.requestLocationUpdates(LocationManager.NETWORK_PROVIDER, 3000, 0, locListener, Looper.getMainLooper());
            nativeLocOn = true;
            Location last = locMgr.getLastKnownLocation(LocationManager.GPS_PROVIDER);
            if (last != null && System.currentTimeMillis() - last.getTime() < 60000) pushFix(last);
        } catch (Exception e) { nativeLocOn = false; }
    }

    private void stopNativeLocation() {
        try { if (locMgr != null) locMgr.removeUpdates(locListener); } catch (Exception ignored) { }
        nativeLocOn = false;
    }

    // ---------------- 系统深浅色 ----------------
    private boolean systemDark() {
        return (getResources().getConfiguration().uiMode & android.content.res.Configuration.UI_MODE_NIGHT_MASK)
                == android.content.res.Configuration.UI_MODE_NIGHT_YES;
    }

    private void pushSystemTheme() {
        if (web == null || !pageReady) return;
        web.evaluateJavascript("window.setSystemDark&&window.setSystemDark(" + systemDark() + ")", null);
    }

    /** Manifest 里声明了 uiMode，系统切深浅色时不会重建界面，只会走这里 → 通知网页（「跟随系统」时马上切）。 */
    @Override
    public void onConfigurationChanged(android.content.res.Configuration newConfig) {
        super.onConfigurationChanged(newConfig);
        pushSystemTheme();
    }

    @Override
    protected void onStart() {
        super.onStart();
        TrackService.hold(false);                         // 回到前台：放掉唤醒锁
        try { startService(new Intent(this, ExitWatch.class)); } catch (Exception ignored) { }   // 从最近任务划掉本 app 时顺便暂停音乐
        if (web != null) web.onResume();
        startSplitWatch();
        startOverlayWatch();
        startNativeLocation();
        startLight();
    }

    /* 后台继续记录行程（设置里的开关）：开着时，被 Grab 等 app 全屏盖住也不暂停定位和网页，行程照记 */
    private volatile boolean keepBg = false, trackOn = false;

    private void syncTrackService() {
        try {
            Intent it = new Intent(this, TrackService.class);
            if (keepBg && hasLocationPermission()) {
                startForegroundService(it);
                trackOn = true;
                if (Build.VERSION.SDK_INT >= 26 && web != null) web.setRendererPriorityPolicy(android.webkit.WebView.RENDERER_PRIORITY_IMPORTANT, false);   // 看不见时也别把网页进程降级
            } else {
                stopService(it);
                trackOn = false;
                if (Build.VERSION.SDK_INT >= 26 && web != null) web.setRendererPriorityPolicy(android.webkit.WebView.RENDERER_PRIORITY_IMPORTANT, true);
            }
        } catch (Throwable t) {
            trackOn = false;
        }
    }

    @Override
    protected void onStop() {
        if (!trackOn) stopNativeLocation();               // 退到后台不耗电（开了后台记录就留着）
        stopLight();
        stopSplitWatch();
        if (!trackOn) web.onPause();                      // 真正退到后台才暂停网页（开了后台记录就不暂停）
        else TrackService.hold(true);                     // 后台记录：只在被盖住时才不让平板打盹
        super.onStop();
    }

    @Override
    protected void onPause() {
        // YT Music 盖在上面时本界面会进入 onPause，但仍然看得见：不暂停网页，地图、车速照常更新
        super.onPause();
    }

    @Override
    @SuppressWarnings("deprecation")
    public void onBackPressed() {
        // 车机界面：返回键不退出（小浏览器开着时：能后退就后退，不能就关掉小浏览器）
        if (shareBrowser != null) { if (shareBrowser.canGoBack()) shareBrowser.goBack(); else finishShareBrowser(null); return; }
        // 交给网页：例如正在看某趟行程的路线 → 回到行程页；网页不处理就什么都不做（不退出）
        if (web != null) try { web.evaluateJavascript("window.onHwBack&&window.onHwBack()", null); } catch (Exception ignored) { }
    }

    @Override
    protected void onDestroy() {
        if (live == this) live = null;
        if (isFinishing()) { try { stopService(new Intent(this, TrackService.class)); } catch (Throwable ignored) { } }   // 界面退出了，后台记录也一起停
        if (car != null) car.shutdown();
        vizStop();
        dropWarm();
        try { if (recog != null) recog.destroy(); } catch (Exception ignored) { }
        try { if (overlayWatch != null) overlayWatch.cancel(null); } catch (Throwable ignored) { }
        try {
            if (sessionManager != null) sessionManager.removeOnActiveSessionsChangedListener(sessionsListener);
        } catch (Exception ignored) { }
        if (tts != null) { tts.stop(); tts.shutdown(); }
        if (web != null) web.destroy();
        try { ui.removeCallbacks(silenceStop); if (probeSpare != null) { probeSpare.destroy(); probeSpare = null; } } catch (Throwable ignored) { }
        try { if (shareBrowser != null) { shareBrowser.destroy(); shareBrowser = null; } } catch (Throwable ignored) { }
        super.onDestroy();
    }

    // ---------------- 网页能调用的功能（window.Android.*） ----------------

    /** 把应用图标缩成 96px 的 PNG（base64），给网页里的应用抽屉用。 */
    private static final java.util.concurrent.ConcurrentHashMap<String, String> APP_ICONS = new java.util.concurrent.ConcurrentHashMap<>();   // 画过的应用图标
    static String iconB64(Drawable d) {
        int sz = 72;                                      // 72 像素够用（以前 96，体积大一倍）
        Bitmap bm = Bitmap.createBitmap(sz, sz, Bitmap.Config.ARGB_8888);
        Canvas c = new Canvas(bm);
        d.setBounds(0, 0, sz, sz); d.draw(c);
        ByteArrayOutputStream bo = new ByteArrayOutputStream();
        bm.compress(Bitmap.CompressFormat.PNG, 100, bo);
        return "data:image/png;base64," + Base64.encodeToString(bo.toByteArray(), Base64.NO_WRAP);
    }

    // ---------------- App 内更新 ----------------
    private volatile boolean updDownloading = false;
    private java.io.File updFile() { java.io.File d = new java.io.File(getCacheDir(), "updates"); d.mkdirs(); return new java.io.File(d, "BezzaDash.apk"); }
    private void updJs(final String js) { runOnUiThread(() -> { if (web != null) web.evaluateJavascript(js, null); }); }

    private void downloadUpdate(final String url) {
        if (updDownloading || url == null || !url.startsWith("https://")) return;
        updDownloading = true;
        new Thread(() -> {
            java.io.File out = updFile(), tmp = new java.io.File(out.getPath() + ".part");
            try {
                String u = url; HttpURLConnection c = null;
                for (int hop = 0; hop < 6; hop++) {                       // GitHub 会跳转到下载服务器
                    c = (HttpURLConnection) new URL(u).openConnection();
                    c.setInstanceFollowRedirects(false); c.setConnectTimeout(15000); c.setReadTimeout(30000);
                    c.setRequestProperty("User-Agent", "BezzaDash");
                    int code = c.getResponseCode();
                    if (code >= 300 && code < 400 && c.getHeaderField("Location") != null) { u = new URL(new URL(u), c.getHeaderField("Location")).toString(); c.disconnect(); continue; }
                    if (code != 200) throw new Exception("HTTP " + code);
                    break;
                }
                long total = c.getContentLengthLong(), got = 0; int lastPct = -1;
                try (InputStream in = c.getInputStream(); java.io.FileOutputStream fo = new java.io.FileOutputStream(tmp)) {
                    byte[] buf = new byte[64 * 1024]; int n;
                    while ((n = in.read(buf)) > 0) {
                        fo.write(buf, 0, n); got += n;
                        int pct = total > 0 ? (int) (got * 100 / total) : -1;
                        if (pct != lastPct && pct % 5 == 0) { lastPct = pct; updJs("window.onUpdateProgress&&window.onUpdateProgress(" + pct + ")"); }
                    }
                }
                if (got < 100000) throw new Exception("文件太小");
                if (out.exists()) out.delete();
                if (!tmp.renameTo(out)) throw new Exception("保存失败");
                updJs("window.onUpdateProgress&&window.onUpdateProgress(100,'done')");
                runOnUiThread(this::installUpdate);
            } catch (Exception e) {
                tmp.delete();
                updJs("window.onUpdateProgress&&window.onUpdateProgress(-1," + JSONObject.quote(String.valueOf(e.getMessage())) + ")");
            } finally { updDownloading = false; }
        }).start();
    }

    private void installUpdate() {
        java.io.File f = updFile();
        if (!f.exists()) { updJs("window.onUpdateProgress&&window.onUpdateProgress(-1,'没有下载好的安装包')"); return; }
        try {
            if (Build.VERSION.SDK_INT >= 26 && !getPackageManager().canRequestPackageInstalls()) {
                // 第一次：系统要你允许「Bezza Dash 安装未知应用」，允许后回来再点一次安装
                updJs("window.onUpdateProgress&&window.onUpdateProgress(100,'perm')");
                startActivity(new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:" + getPackageName())));
                return;
            }
            Uri uri = androidx.core.content.FileProvider.getUriForFile(this, getPackageName() + ".files", f);
            Intent i = new Intent(Intent.ACTION_VIEW);
            i.setDataAndType(uri, "application/vnd.android.package-archive");
            i.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
            startActivity(i);
        } catch (Exception e) {
            updJs("window.onUpdateProgress&&window.onUpdateProgress(-1," + JSONObject.quote(String.valueOf(e.getMessage())) + ")");
        }
    }

    public class Bridge {
        private long navSpeakUntil = 0, otherSpeakUntil = 0;   // 估算导航 / 其它语音念到几点（语音优先级用）

        /** 歌词自动对拍：开 / 关「听声音的响度」。结果用 window.onAudioEnv 回传 */
        @JavascriptInterface
        public void audioEnv(boolean on) { runOnUiThread(() -> { if (on) vizStart(); else vizStop(); }); }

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
                    // 1) 先只送名字（很快），列表马上出来
                    JSONArray arr = new JSONArray();
                    for (String[] r : rows) {
                        JSONObject o = new JSONObject();
                        o.put("n", r[0]); o.put("p", r[1]);
                        String ic = APP_ICONS.get(r[1]); o.put("i", ic == null ? "" : ic);
                        arr.put(o);
                    }
                    final String js = "window.onInstalledApps && window.onInstalledApps(" + JSONObject.quote(arr.toString()) + ")";
                    runOnUiThread(() -> web.evaluateJavascript(js, null));
                    // 2) 图标在后台一批一批画好再送（画过的记住，下次不用再画）
                    JSONObject batch = new JSONObject(); int n = 0;
                    for (String[] r : rows) {
                        if (APP_ICONS.containsKey(r[1])) continue;
                        String ic; try { ic = iconB64(pm.getApplicationIcon(r[1])); } catch (Throwable e) { ic = ""; }
                        APP_ICONS.put(r[1], ic); if (ic.isEmpty()) continue;
                        batch.put(r[1], ic); n++;
                        if (n >= 16) { final String bj = "window.onAppIcons && window.onAppIcons(" + JSONObject.quote(batch.toString()) + ")"; runOnUiThread(() -> web.evaluateJavascript(bj, null)); batch = new JSONObject(); n = 0; }
                    }
                    if (n > 0) { final String bj = "window.onAppIcons && window.onAppIcons(" + JSONObject.quote(batch.toString()) + ")"; runOnUiThread(() -> web.evaluateJavascript(bj, null)); }
                    return;
                } catch (Throwable t) { out = "[]"; }
                final String js = "window.onInstalledApps && window.onInstalledApps(" + JSONObject.quote(out) + ")";
                runOnUiThread(() -> web.evaluateJavascript(js, null));
            }).start();
        }


        @JavascriptInterface
        public String version() { return "4.2"; }

        @JavascriptInterface
        public void openApp(final String pkg) {
            runOnUiThread(() -> launchNormal(pkg));
        }

        /** 用平板自带的分屏打开（本 app 留在一边，那个 app 在另一边）；不支持分屏的 app 系统会照样全屏打开 */
        @JavascriptInterface
        public void openAppSplit(final String pkg) {
            runOnUiThread(() -> splitThen(() -> launchAdjacent(pkg, null)));
        }
        @JavascriptInterface
        public void setExternalNavSplit(boolean on) { navSplit = on; }

        /** 把一段文字分享出去（系统的分享选单：WhatsApp、Telegram、电邮…），行车记录用 */
        @JavascriptInterface
        public void shareText(final String title, final String text) {
            runOnUiThread(() -> {
                try {
                    Intent i = new Intent(Intent.ACTION_SEND); i.setType("text/plain");
                    i.putExtra(Intent.EXTRA_SUBJECT, title); i.putExtra(Intent.EXTRA_TEXT, text);
                    Intent c = Intent.createChooser(i, title); c.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK); startActivity(c);
                } catch (Exception ignored) { }
            });
        }

        /** 用小窗口（三星的弹出窗口 / 自由窗口）打开一个链接，例如 WhatsApp 发消息；系统不支持小窗口就退回分屏 */
        @JavascriptInterface
        public void openUrlPopup(final String url, final String pkg) {
            runOnUiThread(() -> {
                try {
                    Intent i = new Intent(Intent.ACTION_VIEW, Uri.parse(url));
                    if (pkg != null && !pkg.isEmpty() && getPackageManager().getLaunchIntentForPackage(pkg) != null) i.setPackage(pkg);
                    i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_MULTIPLE_TASK);
                    android.util.DisplayMetrics dm = getResources().getDisplayMetrics();
                    int w = dm.widthPixels, h = dm.heightPixels;
                    android.app.ActivityOptions o = android.app.ActivityOptions.makeBasic();
                    o.setLaunchBounds(new android.graphics.Rect((int) (w * 0.56), (int) (h * 0.10), (int) (w * 0.97), (int) (h * 0.90)));   // 右边一个小窗口，地图留在左边
                    try { android.app.ActivityOptions.class.getMethod("setLaunchWindowingMode", int.class).invoke(o, 5); } catch (Throwable ignored) { }   // 5 = 自由窗口（系统不让就算了）
                    startActivity(i, o.toBundle());
                } catch (Exception e) {
                    try { Intent v = new Intent(Intent.ACTION_VIEW, Uri.parse(url)); v.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_LAUNCH_ADJACENT); startActivity(v); } catch (Exception ignored) { }
                }
            });
        }

        /** 把一个 app 开成小窗口（三星弹出窗口 / 自由窗口），位置用屏幕比例 0~1 给（例如 Grab 放在右边车区）。
         *  系统不让开小窗口就退回分屏。返回 true = 已经请系统用小窗口开。 */
        @JavascriptInterface
        public boolean openAppPopup(final String pkg, final float l, final float t, final float r, final float b) {
            final Intent i = appIntent(pkg);
            if (i == null) return false;
            runOnUiThread(() -> {
                try {
                    i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                    // 比例是按网页（WebView）的大小算的：用 WebView 在屏幕上的真实位置和大小换成像素，才跟地图卡片对得齐
                    android.util.DisplayMetrics dm = getResources().getDisplayMetrics();
                    int x0 = 0, y0 = 0, w = dm.widthPixels, h = dm.heightPixels;
                    if (web != null && web.getWidth() > 0 && web.getHeight() > 0) { int[] loc = new int[2]; web.getLocationOnScreen(loc); x0 = loc[0]; y0 = loc[1]; w = web.getWidth(); h = web.getHeight(); }
                    float cl = Math.max(0f, Math.min(1f, l)), ct = Math.max(0f, Math.min(1f, t)), cr = Math.max(cl + 0.1f, Math.min(1f, r)), cb = Math.max(ct + 0.1f, Math.min(1f, b));
                    android.app.ActivityOptions o = android.app.ActivityOptions.makeBasic();
                    o.setLaunchBounds(new android.graphics.Rect(x0 + Math.round(w * cl), y0 + Math.round(h * ct), x0 + Math.round(w * cr), y0 + Math.round(h * cb)));
                    try { android.app.ActivityOptions.class.getMethod("setLaunchWindowingMode", int.class).invoke(o, 5); } catch (Throwable ignored) { }   // 5 = 自由窗口
                    startActivity(i, o.toBundle());
                } catch (Exception e) { launchAdjacent(pkg, null); }
            });
            return true;
        }

        /** 收起用 openAppPopup 开的小窗口：靠无障碍服务按窗口上的「最小化」。按不到就返回 false（网页会提示手动收） */
        @JavascriptInterface
        public String closeAppPopup(final String pkg) { return BackGuardService.minimizePopup(pkg); }

        /** 嵌在左边打开；不支持时自动退回普通打开。返回 true 表示走了嵌入方式。 */
        @JavascriptInterface
        public boolean openAppEmbedded(final String pkg) {
            if (!embeddingAvailable() || getPackageManager().getLaunchIntentForPackage(pkg) == null) {
                if (!embeddingAvailable()) embedFail("unavailable:" + splitStatus());
                runOnUiThread(() -> launchNormal(pkg));
                return false;
            }
            runOnUiThread(() -> { if (!launchOverlay(pkg) && !launchEmbedded(pkg)) launchNormal(pkg); });
            return true;
        }

        /** 和 openAppEmbedded 一样，但打开 app 里的某个链接（语音点歌：YT Music 搜索结果页） */
        @JavascriptInterface
        public boolean openAppEmbeddedUri(final String pkg, final String uri) {
            runOnUiThread(() -> {
                if (embedActive && overlayOn) {                     // YT Music 已经盖在上面：直接让它打开这个链接
                    try { Intent v = new Intent(Intent.ACTION_VIEW, Uri.parse(uri)); v.setPackage(pkg); v.setFlags(0); startActivity(v); return; } catch (Exception ignored) { }
                }
                launchUri = uri; boolean ok = embeddingAvailable() && launchOverlay(pkg);
                if (!ok) { launchUri = uri; ok = embeddingAvailable() && launchEmbedded(pkg); }
                if (!ok) { embedFail("unavailable:" + splitStatus()); launchUri = uri; launchNormal(pkg); }
            });
            return embeddingAvailable();
        }

        /** 嵌入方式："overlay"（盖在地图上）/ "split"（左右分屏）/ "none"（不支持，普通打开）。 */
        @JavascriptInterface
        public String embedMode() { return overlayAvailable() ? "overlay" : embeddingAvailable() ? "split" : "none"; }

        @JavascriptInterface
        public int windowExtensionLevel() {
            try { return WindowSdkExtensions.getInstance().getExtensionVersion(); } catch (Throwable t) { return 0; }
        }

        /** 覆盖层的大小（占屏幕宽、高的比例）；打开着时立刻生效（拖地图分隔线时用）。 */
        @JavascriptInterface
        public void setOverlayBounds(final float w, final float h) { runOnUiThread(() -> MainActivity.this.setOverlayBounds(w, h)); }

        /** Google 地点链接没有坐标：用看不见的浏览器窗口跑一次 Google 地图拿坐标（只接受 google 网址） */
        @JavascriptInterface
        public void resolveMapsWeb(String id, String url) {
            if (url == null || !url.matches("https://(www\\.)?google\\.[a-z.]+/maps/.*")) { final String js = "window.onMapsResolved&&window.onMapsResolved(" + JSONObject.quote(id) + ",\"\")"; runOnUiThread(() -> web.evaluateJavascript(js, null)); return; }
            MainActivity.this.resolveMapsWeb(id, url);
        }

        /** 小浏览器：打开 Google 搜索页（share.google 跳过去的），等你点地图 / 路线，拦到的地图链接送 window.onShareBrowser */
        @JavascriptInterface
        public void openShareBrowser(final String id, final String url) {
            runOnUiThread(() -> {
                boolean ok = false;
                try {
                    Uri p = Uri.parse(url == null ? "" : url);
                    String h = p.getHost() == null ? "" : p.getHost().toLowerCase(Locale.ROOT);
                    ok = "https".equals(p.getScheme()) && (h.matches("(www\\.)?google\\.[a-z.]+") || h.equals("share.google") || h.equals("goo.gl") || h.endsWith(".goo.gl"));
                } catch (Exception ignored) { }
                if (!ok) { if (web != null) web.evaluateJavascript("window.onShareBrowser&&window.onShareBrowser(" + JSONObject.quote(id) + ",\"\",[])", null); return; }
                MainActivity.this.openShareBrowser(id, url);
            });
        }

        /** 网页搜索框里贴的 Google 地图链接，也走同样的解析。 */
        @JavascriptInterface
        public void resolveShared(final String text) { MainActivity.this.resolveShared(text); }

        @JavascriptInterface
        public boolean embedSupported() { return embeddingAvailable(); }

        @JavascriptInterface
        public boolean embedActive() { return embedActive; }

        /** 平板电量：{"level":0~1,"charging":true/false}。读系统粘性广播，不用注册接收器。 */
        @JavascriptInterface
        public String getBattery() {
            try {
                Intent b = registerReceiver(null, new android.content.IntentFilter(Intent.ACTION_BATTERY_CHANGED));
                if (b == null) return "{}";
                int level = b.getIntExtra(android.os.BatteryManager.EXTRA_LEVEL, -1);
                int scale = b.getIntExtra(android.os.BatteryManager.EXTRA_SCALE, 100);
                int status = b.getIntExtra(android.os.BatteryManager.EXTRA_STATUS, -1);
                boolean charging = status == android.os.BatteryManager.BATTERY_STATUS_CHARGING || status == android.os.BatteryManager.BATTERY_STATUS_FULL;
                JSONObject o = new JSONObject();
                o.put("level", level < 0 || scale <= 0 ? -1 : level / (double) scale);
                o.put("charging", charging);
                int t = b.getIntExtra(android.os.BatteryManager.EXTRA_TEMPERATURE, Integer.MIN_VALUE);
                if (t != Integer.MIN_VALUE) o.put("temp", t / 10.0);          // 平板电池温度（°C）
                // 系统温控等级（三星判断「过热」、要不要降速时看的是这个，比电池温度更准）：0 正常 1 轻微 2 中等 3 严重 4 危急 5 紧急 6 关机
                try {
                    android.os.PowerManager pm = (android.os.PowerManager) getSystemService(POWER_SERVICE);
                    if (pm != null && Build.VERSION.SDK_INT >= 29) o.put("thermal", pm.getCurrentThermalStatus());
                    if (pm != null && Build.VERSION.SDK_INT >= 30) { float h = pm.getThermalHeadroom(10); if (!Float.isNaN(h)) o.put("headroom", h); }   // 1.0 = 到了系统要降速的地步
                } catch (Throwable ignored) { }
                return o.toString();
            } catch (Exception e) {
                return "{}";
            }
        }

        /** 整块屏幕的宽度（网页像素）。分屏时网页自己的 screen.width 可能只报本窗口宽度，所以从系统读。 */
        @JavascriptInterface
        public float screenWidthCss() {
            try {
                int px = Build.VERSION.SDK_INT >= 30
                        ? getWindowManager().getMaximumWindowMetrics().getBounds().width()
                        : getResources().getDisplayMetrics().widthPixels;
                return px / getResources().getDisplayMetrics().density;
            } catch (Throwable t) {
                return 0f;
            }
        }

        /** 分屏中能否拖动实时改宽度（装了计算器、系统也支持立刻重新布局）。 */
        @JavascriptInterface
        public boolean embedLiveResize() { return calculatorOn && liveResizeOk; }

        @JavascriptInterface
        public void closeEmbedded() { runOnUiThread(MainActivity.this::closeEmbedded); }

        @JavascriptInterface
        public void setEmbedLeftShare(final float share) { runOnUiThread(() -> MainActivity.this.setEmbedLeftShare(share)); }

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
                i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | (navSplit ? Intent.FLAG_ACTIVITY_LAUNCH_ADJACENT : 0));
                if (i.resolveActivity(getPackageManager()) == null) return false;
                final Intent go = i;
                runOnUiThread(() -> {
                    if (navSplit) splitThen(() -> { try { startActivity(go); } catch (Exception ignored) { } });
                    else { try { startActivity(go); } catch (Exception ignored) { } }
                });
                return true;
            } catch (Exception e) {
                return false;
            }
        }

        @JavascriptInterface
        public void setVolume(int level) {
            int max = audio.getStreamMaxVolume(AudioManager.STREAM_MUSIC);
            int v = Math.max(0, Math.min(max, Math.round(level / 100f * max)));
            // YT Music 盖在上面时，同时显示系统自带的音量条（系统界面在所有 App 之上，100% 看得见）
            audio.setStreamVolume(AudioManager.STREAM_MUSIC, v, embedActive ? AudioManager.FLAG_SHOW_UI : 0);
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
            MediaController c = controller;
            if (c != null) {                                  // 已连上：直接用它的播放控制，最可靠
                try {
                    MediaController.TransportControls t = c.getTransportControls();
                    switch (key) {
                        case KeyEvent.KEYCODE_MEDIA_PLAY: t.play(); break;
                        case KeyEvent.KEYCODE_MEDIA_PAUSE: t.pause(); break;
                        case KeyEvent.KEYCODE_MEDIA_NEXT: t.skipToNext(); break;
                        default: t.skipToPrevious(); break;
                    }
                    return;
                } catch (Exception ignored) { }
            }
            if (key == KeyEvent.KEYCODE_MEDIA_PLAY) { warmPlay = true; runOnUiThread(MainActivity.this::warmMusic); }   // 顺便把它叫醒，连上后马上播
            // 还没连上（没授权「通知使用权」或 YT Music 没在运行）：发系统媒体键，系统会交给正在播放 / 上次播放的应用
            audio.dispatchMediaKeyEvent(new KeyEvent(KeyEvent.ACTION_DOWN, key));
            audio.dispatchMediaKeyEvent(new KeyEvent(KeyEvent.ACTION_UP, key));
        }

        /** 像蓝牙耳机按「播放」一样，直接把播放键发给音乐 app 的媒体按键接收器（不用打开它的画面）。
         *  返回找到几个接收器：0 = 这个 app 不接受这种叫法 */
        @JavascriptInterface
        public int mediaButtonTo(String pkg, String cmd) {
            int key;
            switch (cmd == null ? "" : cmd) {
                case "pause": key = KeyEvent.KEYCODE_MEDIA_PAUSE; break;
                case "toggle": key = KeyEvent.KEYCODE_MEDIA_PLAY_PAUSE; break;
                default: key = KeyEvent.KEYCODE_MEDIA_PLAY; break;
            }
            int n = 0;
            try {
                Intent q = new Intent(Intent.ACTION_MEDIA_BUTTON).setPackage(pkg);
                java.util.List<ResolveInfo> rs = getPackageManager().queryBroadcastReceivers(q, 0);
                long now = android.os.SystemClock.uptimeMillis();
                for (ResolveInfo r : rs) {
                    if (r.activityInfo == null) continue;
                    ComponentName cn = new ComponentName(r.activityInfo.packageName, r.activityInfo.name);
                    for (int act : new int[]{ KeyEvent.ACTION_DOWN, KeyEvent.ACTION_UP }) {
                        Intent i = new Intent(Intent.ACTION_MEDIA_BUTTON).setComponent(cn);
                        i.putExtra(Intent.EXTRA_KEY_EVENT, new KeyEvent(now, now, act, key, 0));
                        try { sendBroadcast(i); } catch (Exception ignored) { }
                    }
                    n++;
                }
            } catch (Exception ignored) { }
            return n;
        }

        @JavascriptInterface
        public void setMusicPackage(final String pkg) {
            runOnUiThread(() -> {
                String p = (pkg == null || pkg.trim().isEmpty()) ? DEFAULT_MUSIC_PKG : pkg.trim();
                BackGuardService.musicPkg = p;
                if (!p.equals(musicPkg)) { musicPkg = p; dropWarm(); warmGaveUp = false; reattachMedia(); warmMusic(); }
            });
        }

        @JavascriptInterface
        public String musicPackage() { return musicPkg; }

        @JavascriptInterface
        public String musicWarmState() { return warmState; }

        @JavascriptInterface
        public void speak(String text) {
            if (ttsReady && text != null) {
                duckFor(15000);
                long now = System.currentTimeMillis();
                // 导航提示优先级最高：别的话还在念（语音提醒、AI 回答）就切掉它先念导航；导航自己的话排队
                boolean other = now < otherSpeakUntil;
                navSpeakUntil = Math.max(now, navSpeakUntil) + 500 + text.length() * 260L;
                if (other) { otherSpeakUntil = 0; tts.speak(text, TextToSpeech.QUEUE_FLUSH, null, "nav"); }
                else tts.speak(text, TextToSpeech.QUEUE_ADD, null, "nav");
            }
        }

        /* 防全屏（无障碍服务）：开关、状态、去系统设置打开 */
        @JavascriptInterface
        public void setBackGuard(boolean on) { BackGuardService.enabled = on; }

        /* ---------- 网络请求（给 Google / Foursquare / HERE 用）：由 APK 发，不受网页的跨网域限制 ----------
           结果送 window.onHttp(id, status, text)；只允许 https，回应最多读 3MB（函数在离线路线那段后面） */
        /* ---------- 离线路线（BRouter + 西马路网）：资料放在 app 自己的资料夹 files/brouter ---------- */
        private final String[] SEGS = { "E100_N0", "E100_N5" };          // 5°×5° 区块：经度 100–105、纬度 0–5 和 5–10，包住整个西马（浮罗交怡除外）
        private volatile boolean offDl = false, offCancel = false;
        private File offDir() { return new File(getFilesDir(), "brouter"); }

        @JavascriptInterface
        public String offlineStatus() {
            try {
                JSONObject o = new JSONObject(); JSONArray a = new JSONArray(); long bytes = 0, at = 0;
                for (String n : SEGS) { File f = new File(offDir(), "segments4/" + n + ".rd5"); if (f.exists() && f.length() > 1000) { a.put(n); bytes += f.length(); at = Math.max(at, f.lastModified()); } }
                o.put("have", a); o.put("need", SEGS.length); o.put("bytes", bytes); o.put("at", at); o.put("busy", offDl);
                return o.toString();
            } catch (Exception e) { return "{}"; }
        }

        /** 下载西马路网（brouter.de 每周更新的区块）；进度交给网页 window.onOfflineDl */
        @JavascriptInterface
        public void offlineDownload() {
            if (offDl) return; offDl = true; offCancel = false;
            new Thread(() -> {
                String err = null;
                try {
                    File dir = new File(offDir(), "segments4"); //noinspection ResultOfMethodCallIgnored
                    dir.mkdirs();
                    for (int k = 0; k < SEGS.length; k++) {
                        String n = SEGS[k]; File out = new File(dir, n + ".rd5"), tmp = new File(dir, n + ".rd5.part");
                        if (out.exists() && out.length() > 1000 && System.currentTimeMillis() - out.lastModified() < 3L * 86400000L) { offProgress(k, n, out.length(), out.length(), false, null); continue; }   // 3 天内下载过：跳过
                        offProgress(k, n, -1, 0, false, null);                                     // -1 = 正在连线
                        long have = tmp.exists() ? tmp.length() : 0;                               // 上次断掉的：接着下载
                        HttpURLConnection c = (HttpURLConnection) new URL("https://brouter.de/brouter/segments4/" + n + ".rd5").openConnection();
                        c.setConnectTimeout(20000); c.setReadTimeout(45000); c.setInstanceFollowRedirects(true);
                        if (have > 0) c.setRequestProperty("Range", "bytes=" + have + "-");
                        int code = c.getResponseCode();
                        if (code == 416) { have = 0; //noinspection ResultOfMethodCallIgnored
                            tmp.delete(); c.disconnect(); k--; continue; }
                        if (code != 200 && code != 206) throw new java.io.IOException(n + " HTTP " + code);
                        boolean append = code == 206 && have > 0; if (!append) have = 0;
                        long total = c.getContentLengthLong() + have, done = have, last = 0;
                        try (InputStream in = c.getInputStream(); java.io.FileOutputStream fo = new java.io.FileOutputStream(tmp, append)) {
                            byte[] buf = new byte[65536]; int r;
                            while ((r = in.read(buf)) > 0) {
                                if (offCancel) throw new java.io.IOException("已取消（下次接着下载）");
                                fo.write(buf, 0, r); done += r;
                                long now = System.currentTimeMillis();
                                if (now - last > 700) { last = now; offProgress(k, n, done, total, false, null); }
                            }
                        }
                        c.disconnect();
                        if (total > 0 && done < total) throw new java.io.IOException(n + " 没下载完");
                        if (out.exists()) //noinspection ResultOfMethodCallIgnored
                            out.delete();
                        if (!tmp.renameTo(out)) throw new java.io.IOException("存不进去");
                        offProgress(k, n, done, total, false, null);
                    }
                } catch (Throwable t) { err = String.valueOf(t.getMessage()); }
                offDl = false;
                offProgress(SEGS.length, "", 0, 0, true, err);
            }).start();
        }
        private void offProgress(int k, String n, long done, long total, boolean end, String err) {
            try {
                JSONObject o = new JSONObject(); o.put("k", k); o.put("n", SEGS.length); o.put("name", n); o.put("done", done); o.put("total", total); o.put("end", end); if (err != null) o.put("err", err);
                final String js = "window.onOfflineDl&&window.onOfflineDl(" + o + ")";
                runOnUiThread(() -> { if (web != null) web.evaluateJavascript(js, null); });
            } catch (Exception ignored) { }
        }

        @JavascriptInterface
        public void offlineCancel() { offCancel = true; }

        @JavascriptInterface
        public void offlineDelete() {
            File[] fs = new File(offDir(), "segments4").listFiles();
            if (fs != null) for (File f : fs) //noinspection ResultOfMethodCallIgnored
                f.delete();
        }

        /** 离线算一条路线；结果交给网页 window.onOfflineRoute(id, 结果) */
        @JavascriptInterface
        public void offlineRoute(final String id, final double fLat, final double fLng, final double tLat, final double tLng, final boolean avoidToll) {
            new Thread(() -> {
                String json;
                try {
                    File prof = new File(offDir(), "profiles2"); //noinspection ResultOfMethodCallIgnored
                    prof.mkdirs();
                    for (String n : new String[]{ "lookups.dat", "car-vario.brf" }) {          // 路线规则（app 里带着）：第一次用时复制出来
                        File f = new File(prof, n);
                        if (!f.exists() || f.length() == 0) {
                            try (InputStream in = getAssets().open("brouter/" + n); java.io.FileOutputStream fo = new java.io.FileOutputStream(f)) { byte[] b = new byte[16384]; int r; while ((r = in.read(b)) > 0) fo.write(b, 0, r); }
                        }
                    }
                    json = btools.router.BezzaRouter.route(new File(offDir(), "segments4"), new File(prof, "car-vario.brf"), fLat, fLng, tLat, tLng, avoidToll, 60000);
                } catch (Throwable t) { json = "{\"err\":" + JSONObject.quote(String.valueOf(t)) + "}"; }
                final String js = "window.onOfflineRoute&&window.onOfflineRoute(" + JSONObject.quote(id) + "," + json + ")";
                runOnUiThread(() -> { if (web != null) web.evaluateJavascript(js, null); });
            }).start();
        }

        @JavascriptInterface
        public void httpReq(final String id, final String method, final String url, final String headersJson, final String body) {
            new Thread(() -> {
                int code = 0; String text = "";
                try {
                    if (url == null || !url.startsWith("https://")) throw new java.io.IOException("https only");
                    HttpURLConnection c = (HttpURLConnection) new URL(url).openConnection();
                    c.setConnectTimeout(8000); c.setReadTimeout(12000);
                    c.setRequestMethod(method == null || method.isEmpty() ? "GET" : method);
                    c.setRequestProperty("Accept", "application/json");
                    try {
                        JSONObject h = new JSONObject(headersJson == null || headersJson.isEmpty() ? "{}" : headersJson);
                        for (java.util.Iterator<String> it = h.keys(); it.hasNext(); ) { String k = it.next(); c.setRequestProperty(k, h.getString(k)); }
                    } catch (Exception ignored) { }
                    if (body != null && !body.isEmpty() && !"GET".equals(c.getRequestMethod())) {
                        c.setDoOutput(true);
                        try (java.io.OutputStream os = c.getOutputStream()) { os.write(body.getBytes(StandardCharsets.UTF_8)); }
                    }
                    code = c.getResponseCode();
                    InputStream in = code >= 400 ? c.getErrorStream() : c.getInputStream();
                    if (in != null) {
                        ByteArrayOutputStream bo = new ByteArrayOutputStream(); byte[] buf = new byte[16384]; int n;
                        try (InputStream is = in) { while ((n = is.read(buf)) > 0 && bo.size() < 3_000_000) bo.write(buf, 0, n); }
                        text = new String(bo.toByteArray(), StandardCharsets.UTF_8);
                    }
                    c.disconnect();
                } catch (Throwable t) { text = String.valueOf(t.getMessage()); }
                final String js = "window.onHttp&&window.onHttp(" + JSONObject.quote(id) + "," + code + "," + JSONObject.quote(text) + ")";
                runOnUiThread(() -> { if (web != null) web.evaluateJavascript(js, null); });
            }).start();
        }

        /* ---------- WiFi：车机自己的列表 / 连接（不用系统设置页） ---------- */
        private WifiHelper wifiH() { if (wifi == null) wifi = new WifiHelper(MainActivity.this, MainActivity.this::jsCall); return wifi; }
        /** {"hw","on","connected","ssid","connecting"} */
        @JavascriptInterface
        public String wifiState() { try { return wifiH().state(); } catch (Throwable t) { return "{}"; } }
        /** 附近的 WiFi（JSON 数组）；没有定位权限时先申请，返回 "[]" */
        @JavascriptInterface
        public String wifiScan() {
            try {
                if (!hasLocationPermission()) { runOnUiThread(() -> requestLocationPermission()); return "[]"; }
                return wifiH().scan();
            } catch (Throwable t) { return "[]"; }
        }
        /** 连接；结果送 window.onWifiResult({ok, ssid, err}) */
        @JavascriptInterface
        public void wifiConnect(String ssid, String pwd) { try { wifiH().connect(ssid, pwd); } catch (Throwable t) { jsCall("onWifiResult", "{\"ok\":false,\"err\":\"error\"}"); } }
        @JavascriptInterface
        public void wifiSettings() { try { Intent i = new Intent(Settings.ACTION_WIFI_SETTINGS); i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK); startActivity(i); } catch (Exception ignored) { } }

        /* ---------- 蓝牙：OBD 插头、胎压传感器 ---------- */
        private CarLink link() { if (car == null) car = new CarLink(MainActivity.this, MainActivity.this::jsCall); return car; }
        /** {"perm":true,"on":true,"hw":true} */
        @JavascriptInterface
        public String btStatus() {
            try { JSONObject o = new JSONObject(); o.put("perm", btHasPerm()); o.put("hw", link().available()); o.put("on", link().enabled()); return o.toString(); } catch (Exception e) { return "{}"; }
        }
        @JavascriptInterface
        public void btRequest() {
            runOnUiThread(() -> {
                if (Build.VERSION.SDK_INT >= 31) requestPermissions(new String[]{ Manifest.permission.BLUETOOTH_CONNECT, Manifest.permission.BLUETOOTH_SCAN, Manifest.permission.ACCESS_FINE_LOCATION }, REQ_BT);
                else requestPermissions(new String[]{ Manifest.permission.ACCESS_FINE_LOCATION }, REQ_BT);
            });
        }
        @JavascriptInterface
        public void btSettings() { try { Intent i = new Intent(Settings.ACTION_BLUETOOTH_SETTINGS); i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK); startActivity(i); } catch (Exception ignored) { } }
        /** 已配对的设备（JSON 数组）；同时扫附近 6 秒，结果陆续送 window.onBtScan */
        @JavascriptInterface
        public String btDevices() { if (!btHasPerm()) return "[]"; String b = link().bonded(); link().scanDevices(6000); return b; }
        /** 上车蓝牙：选一个（addr 空 = 清掉）、问连没连着 */
        @JavascriptInterface
        public void carBtSet(String addr, String name) { try { CarBt.set(MainActivity.this, addr, name); } catch (Throwable ignored) { } }
        @JavascriptInterface
        public String carBtState() { try { return CarBt.state(MainActivity.this); } catch (Throwable t) { return "{}"; } }
        @JavascriptInterface
        public void carBtRefresh() { try { CarBt.refresh(MainActivity.this); } catch (Throwable ignored) { } }
        @JavascriptInterface
        public void obdConnect(String addr) { if (btHasPerm()) link().obdStart(addr); }
        @JavascriptInterface
        public void obdStop() { if (car != null) car.obdStop(); }
        /** "dtc" 读故障码 / "clear" 清故障码，结果送 window.onObdJob */
        @JavascriptInterface
        public void obdJob(String what) { if (car != null) car.obdJob(what); }
        @JavascriptInterface
        public void tpmsScan(boolean on, boolean diag) { if (!btHasPerm()) return; if (on) link().tpmsStart(diag); else link().tpmsStop(); }

        /** 读 WhatsApp / 微信 里朋友发来的地点（设置里可关） */
        @JavascriptInterface
        public void setChatPlaces(boolean on) { MediaListener.chatOn = on; }

        @JavascriptInterface
        public void setChatMsgs(boolean on) { MediaListener.msgOn = on; }

        /** 用通知自带的「回复」按钮回消息 */
        @JavascriptInterface
        public boolean chatReply(String id, String text) { return MediaListener.reply(MainActivity.this, id, text); }

        /** 打开那条消息的对话（通知自带的点击动作）；打不开就回 false，网页改成只打开 app */
        @JavascriptInterface
        public boolean chatOpen(String id) { return MediaListener.open(MainActivity.this, id); }

        @JavascriptInterface
        public String tileCacheInfo() {
            TileCache t = tiles;
            try {
                JSONObject o = new JSONObject();
                o.put("size", t == null ? 0 : t.size()); o.put("limit", t == null ? 0 : t.limit);
                o.put("hits", t == null ? 0 : t.hits); o.put("misses", t == null ? 0 : t.misses); o.put("offline", t == null ? 0 : t.offline);
                o.put("prefetch", t == null ? 0 : t.prefetchLeft.get()); o.put("on", tileCacheOn);
                return o.toString();
            } catch (Exception e) { return "{}"; }
        }
        @JavascriptInterface public void keepBgSet(boolean on) { keepBg = on; runOnUiThread(() -> syncTrackService()); }
        @JavascriptInterface public void tileCacheSet(boolean on, int limitMb) { tileCacheOn = on; if (tiles != null) tiles.setLimitMb(limitMb); }
        @JavascriptInterface public void tileCacheClear() { if (tiles != null) tiles.clear(); }
        @JavascriptInterface
        public void tilePrefetch(String jsonArr) {
            try {
                JSONArray a = new JSONArray(jsonArr);
                String[] u = new String[Math.min(a.length(), 4000)];
                for (int i = 0; i < u.length; i++) u[i] = a.getString(i);
                if (tiles != null && tileCacheOn) tiles.prefetch(u);
            } catch (Exception ignored) { }
        }

        @JavascriptInterface
        public String javaErrors() {
            try { File f = crashFile(); return f.exists() ? new String(java.nio.file.Files.readAllBytes(f.toPath()), StandardCharsets.UTF_8) : ""; } catch (Exception e) { return ""; }
        }
        @JavascriptInterface public void clearJavaErrors() { try { //noinspection ResultOfMethodCallIgnored
            crashFile().delete(); } catch (Exception ignored) { } }

        /** 备份存到「下载」资料夹，回传文件名；失败回传「错误：…」 */
        @JavascriptInterface
        public String saveBackup(String json) {
            String name = "BezzaDash-备份-" + new java.text.SimpleDateFormat("yyyyMMdd-HHmm", Locale.US).format(new java.util.Date()) + ".json";
            if (Build.VERSION.SDK_INT < 29) return "错误：要 Android 10 以上";
            try {
                android.content.ContentValues v = new android.content.ContentValues();
                v.put(android.provider.MediaStore.MediaColumns.DISPLAY_NAME, name);
                v.put(android.provider.MediaStore.MediaColumns.MIME_TYPE, "application/json");
                v.put(android.provider.MediaStore.MediaColumns.RELATIVE_PATH, android.os.Environment.DIRECTORY_DOWNLOADS + "/BezzaDash");
                Uri u = getContentResolver().insert(android.provider.MediaStore.Downloads.EXTERNAL_CONTENT_URI, v);
                if (u == null) return "错误：系统不让建文件";
                try (java.io.OutputStream o = getContentResolver().openOutputStream(u)) { if (o == null) return "错误：打不开文件"; o.write(json.getBytes(StandardCharsets.UTF_8)); }
                return "下载/BezzaDash/" + name;
            } catch (Exception e) { return "错误：" + e.getMessage(); }
        }
        /** 文字文件（例如行车记录 CSV）存到「下载/BezzaDash」，回传路径；失败回传「错误：…」 */
        @JavascriptInterface
        public String saveText(String name, String mime, String text) {
            if (Build.VERSION.SDK_INT < 29) return "错误：要 Android 10 以上";
            String safe = (name == null || name.isEmpty() ? "BezzaDash.txt" : name).replaceAll("[\\\\/:*?\"<>|]", "_");
            try {
                android.content.ContentValues v = new android.content.ContentValues();
                v.put(android.provider.MediaStore.MediaColumns.DISPLAY_NAME, safe);
                v.put(android.provider.MediaStore.MediaColumns.MIME_TYPE, mime == null || mime.isEmpty() ? "text/plain" : mime);
                v.put(android.provider.MediaStore.MediaColumns.RELATIVE_PATH, android.os.Environment.DIRECTORY_DOWNLOADS + "/BezzaDash");
                Uri u = getContentResolver().insert(android.provider.MediaStore.Downloads.EXTERNAL_CONTENT_URI, v);
                if (u == null) return "错误：系统不让建文件";
                try (java.io.OutputStream o = getContentResolver().openOutputStream(u)) { if (o == null) return "错误：打不开文件"; o.write((text == null ? "" : text).getBytes(StandardCharsets.UTF_8)); }
                return "下载/BezzaDash/" + safe;
            } catch (Exception e) { return "错误：" + e.getMessage(); }
        }
        @JavascriptInterface
        public void pickBackup() {
            runOnUiThread(() -> {
                try {
                    Intent i = new Intent(Intent.ACTION_OPEN_DOCUMENT);
                    i.addCategory(Intent.CATEGORY_OPENABLE);
                    i.setType("*/*");
                    i.putExtra(Intent.EXTRA_MIME_TYPES, new String[]{"application/json", "text/plain", "application/octet-stream"});
                    startActivityForResult(i, REQ_BACKUP);
                } catch (Exception e) { if (web != null) web.evaluateJavascript("window.onBackupPicked&&window.onBackupPicked('', " + JSONObject.quote(e.toString()) + ")", null); }
            });
        }

        /** 设置页检查用：通知服务连着没、最后看到的聊天通知 */
        @JavascriptInterface
        public String chatDebug() {
            boolean access = false;
            try { String f = Settings.Secure.getString(getContentResolver(), "enabled_notification_listeners"); access = f != null && f.contains(getPackageName()); } catch (Exception ignored) { }
            return (access ? (MediaListener.connected ? "通知使用权：已开，已连上" : "通知使用权：已开，但没连上（关掉再打开一次）") : "通知使用权：没开") + "\n" + MediaListener.lastSeen;
        }
        @JavascriptInterface
        public boolean backGuardOn() {
            if (BackGuardService.running != null) return true;
            try {
                String list = Settings.Secure.getString(getContentResolver(), Settings.Secure.ENABLED_ACCESSIBILITY_SERVICES);
                return list != null && list.contains(getPackageName() + "/");
            } catch (Exception e) { return false; }
        }
        @JavascriptInterface
        public String backGuardInfo() { return BackGuardService.last; }
        @JavascriptInterface
        public void openAccessibilitySettings() {
            runOnUiThread(() -> {
                try { Intent i = new Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS); i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK); startActivity(i); } catch (Exception ignored) { }
            });
        }
        @JavascriptInterface
        public void openAppInfo() {                       // 侧载的 app 要先在这里「允许受限制的设置」才能打开无障碍
            runOnUiThread(() -> {
                try { Intent i = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:" + getPackageName())); i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK); startActivity(i); } catch (Exception ignored) { }
            });
        }

        /* 音乐卡的「喜欢 / 随机 / 循环」：执行音乐 app 自己的按钮；like=true 时没有按钮就用「评分：喜欢」 */
        @JavascriptInterface
        public boolean mediaCustom(String action, boolean like) {
            MediaController c = controller; if (c == null) return false;
            try {
                if (action != null && !action.isEmpty()) { c.getTransportControls().sendCustomAction(action, new Bundle()); return true; }
                if (like) { c.getTransportControls().setRating(android.media.Rating.newThumbRating(true)); return true; }
            } catch (Exception ignored) { }
            return false;
        }

        /* 现在这首歌的封面（网页重新载入、或中间丢了封面时主动来要） */
        @JavascriptInterface
        public String mediaArt() { return lastArtData == null ? "" : lastArtData; }

        /* 语音指令 */
        @JavascriptInterface
        public void voiceStart() { runOnUiThread(MainActivity.this::voiceStart); }

        /* 识别偏向词：JSON 数组（字符串），最多 300 个；每个最多 40 字。API 33+ 的识别器会优先往这些词靠 */
        @JavascriptInterface
        public void voiceBias(String json) {
            try {
                JSONArray a = new JSONArray(json == null ? "[]" : json);
                ArrayList<String> out = new ArrayList<>();
                for (int k = 0; k < a.length() && out.size() < 300; k++) {
                    String w = a.optString(k, "").trim();
                    if (w.isEmpty() || w.length() > 40) continue;
                    out.add(w);
                }
                voiceBiasList = out;
            } catch (Exception ignored) { }
        }

        @JavascriptInterface
        public void voiceStop() { runOnUiThread(() -> { try { if (recog != null) recog.stopListening(); } catch (Exception ignored) { } }); }

        @JavascriptInterface
        public void speakMsg(String text) { if (ttsReady && text != null) { duckFor(30000); tts.speak(text, TextToSpeech.QUEUE_FLUSH, null, "msg"); } }

        @JavascriptInterface
        public void speakNow(String text) {
            if (!ttsReady || text == null) return;
            duckFor(15000);
            long now = System.currentTimeMillis();
            otherSpeakUntil = Math.max(now, otherSpeakUntil) + 500 + text.length() * 260L;
            // 导航提示正在念：别的话排在后面，不打断；没有导航在念才像以前一样切掉重念
            tts.speak(text, now < navSpeakUntil ? TextToSpeech.QUEUE_ADD : TextToSpeech.QUEUE_FLUSH, null, "test");
        }

        /* 接在正在念的话后面念（AI 回答边收边念，一句一句排队） */
        @JavascriptInterface
        public void speakAdd(String text) { if (ttsReady && text != null) { duckFor(15000); otherSpeakUntil = Math.max(System.currentTimeMillis(), otherSpeakUntil) + 500 + text.length() * 260L; tts.speak(text, TextToSpeech.QUEUE_ADD, null, "aiq" + System.nanoTime()); } }

        /* 马上停掉正在念的话（早安卡按「知道了」、按麦克风时），音乐马上恢复音量 */
        @JavascriptInterface
        public void stopSpeak() {
            runOnUiThread(() -> {
                try { if (tts != null) tts.stop(); } catch (Exception ignored) { }
                ui.removeCallbacks(unduck); ui.post(unduck);
            });
        }

        /* 语音点歌：交给音乐 app 搜索并播放（安卓标准「按名字播放」，Google 助理也是这样叫 YT Music 的）
           · 音乐 app 正在运行：直接用它的播放控制换歌，不跳画面
           · 没在运行：发「搜索并播放」请求给它（会打开它）
           返回 "session" / "intent" / "fail" */
        @JavascriptInterface
        public String playSong(String query) {
            if (query == null || query.trim().isEmpty()) return "fail";
            final String q = query.trim();
            // 只用「正在播放的那个 app」的播放控制（不跳画面）；没在播放就交给网页改用嵌入的搜索页
            MediaController c = controller;
            if (c != null) {
                try { c.getTransportControls().playFromSearch(q, new Bundle()); return "session"; } catch (Exception ignored) { }
            }
            return "nosession";
        }

        /* 语音点歌：在后台查 YouTube 搜索结果，拿第一首的影片编号（不用密钥）
           结果交给 window.onSongFound({q, id, title})；找不到 id 为空 */
        @JavascriptInterface
        public void findSong(final String query) {
            new Thread(() -> {
                String[] r = ytmSearch(query);                     // 快：YouTube Music 搜索接口，回来的资料很小（约 1~3 秒）
                if (r == null) r = ytWebSearch(query);             // 后备：YouTube 搜索网页，找到第一首就停（不再整页读完）
                String id = r == null ? "" : r[0], title = r == null ? "" : r[1];
                try {
                    JSONObject o = new JSONObject(); o.put("q", query); o.put("id", id); o.put("title", title);
                    final String js = "window.onSongFound&&window.onSongFound(" + o + ")";
                    runOnUiThread(() -> { if (web != null) web.evaluateJavascript(js, null); });
                } catch (Exception ignored) { }
            }).start();
        }

        /* 提示声要响之前叫一下：音乐调小 ms 毫秒后恢复 */
        @JavascriptInterface
        public void duck(int ms) { duckFor(ms); }

        @JavascriptInterface
        public void setDuckMusic(boolean on) { duckMusic = on; }

        /* 拖动音乐进度条 */
        @JavascriptInterface
        public void mediaSeek(double sec) {
            MediaController c = controller;
            if (c == null) return;
            try { c.getTransportControls().seekTo(Math.max(0L, Math.round(sec * 1000))); } catch (Exception ignored) { }
        }

        /* 覆盖层的「父容器」（本应用的任务窗口，分屏时只有半个屏幕）和网页在里面的位置，单位都是网页 px。
           分屏时状态栏、标题栏会让网页不在窗口最上面，YT Music 是按窗口上下居中摆的，网页要按这个算框的位置 */
        @JavascriptInterface
        public String overlayGeom() {
            final String[] out = { "" };
            final java.util.concurrent.CountDownLatch done = new java.util.concurrent.CountDownLatch(1);
            runOnUiThread(() -> {
                try {
                    float d = getResources().getDisplayMetrics().density;
                    android.graphics.Rect wb;
                    if (Build.VERSION.SDK_INT >= 30) wb = getWindowManager().getCurrentWindowMetrics().getBounds();
                    else { wb = new android.graphics.Rect(); getWindow().getDecorView().getWindowVisibleDisplayFrame(wb); }
                    int[] loc = new int[2]; web.getLocationOnScreen(loc);
                    JSONObject o = new JSONObject();
                    o.put("pw", wb.width() / d); o.put("ph", wb.height() / d);
                    o.put("ox", (loc[0] - wb.left) / d); o.put("oy", (loc[1] - wb.top) / d);
                    out[0] = o.toString();
                } catch (Exception ignored) { }
                done.countDown();
            });
            try { done.await(400, java.util.concurrent.TimeUnit.MILLISECONDS); } catch (InterruptedException ignored) { }
            return out[0];
        }

        /* 自适应亮度开关；bias = 偏亮/偏暗（-0.3 ~ +0.3） */
        @JavascriptInterface
        public void setAutoBrightness(final boolean on, final double bias) {
            runOnUiThread(() -> {
                brightBias = (float) Math.max(-0.3, Math.min(0.3, bias));
                lastBright = -1f;                                   // 偏亮偏暗改了：下一次读数马上生效
                if (on) { autoBright = true; startLight(); }
                else { autoBright = false; stopLight(); lightEma = -1f; applyWindowBrightness(-1f); }
            });
        }

        @JavascriptInterface
        public boolean hasLightSensor() {
            try { android.hardware.SensorManager m = (android.hardware.SensorManager) getSystemService(SENSOR_SERVICE); return m != null && m.getDefaultSensor(android.hardware.Sensor.TYPE_LIGHT) != null; } catch (Exception e) { return false; }
        }

        /* 本应用窗口亮度：0.05~1；小于 0 = 跟随系统（不需要额外权限，只影响本应用） */
        @JavascriptInterface
        public void setBrightness(final double v) {
            runOnUiThread(() -> {
                WindowManager.LayoutParams lp = getWindow().getAttributes();
                lp.screenBrightness = v < 0 ? WindowManager.LayoutParams.BRIGHTNESS_OVERRIDE_NONE : (float) Math.max(0.05, Math.min(1.0, v));
                getWindow().setAttributes(lp);
            });
        }

        /* App 内更新：版本号（= GitHub 构建编号）、下载新 APK、交给系统安装 */
        @JavascriptInterface
        public long appVersionCode() {
            try {
                android.content.pm.PackageInfo pi = getPackageManager().getPackageInfo(getPackageName(), 0);
                return Build.VERSION.SDK_INT >= 28 ? pi.getLongVersionCode() : pi.versionCode;
            } catch (Exception e) { return 0; }
        }

        @JavascriptInterface
        public void downloadUpdate(final String url) { MainActivity.this.downloadUpdate(url); }

        @JavascriptInterface
        public void installUpdate() { MainActivity.this.installUpdate(); }

        @JavascriptInterface
        public void keepScreenOn(final boolean on) {
            runOnUiThread(() -> {
                if (on) getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
                else getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
            });
        }

        @JavascriptInterface
        public boolean hasNotificationAccess() { return MainActivity.this.hasNotificationAccess(); }

        /** 网页说要用原生 GPS：开始每秒推送定位（window.onNativeFix）。返回是否已开始。 */
        @JavascriptInterface
        public boolean nativeLocation(final boolean on) {
            runOnUiThread(() -> { nativeLocWanted = on; if (on) startNativeLocation(); else stopNativeLocation(); });
            return hasLocationPermission();
        }

        @JavascriptInterface
        public boolean gpsEnabled() {
            try { LocationManager m = (LocationManager) getSystemService(LOCATION_SERVICE); return m.isProviderEnabled(LocationManager.GPS_PROVIDER); } catch (Exception e) { return false; }
        }

        @JavascriptInterface
        public boolean isSystemDark() { return systemDark(); }

        @JavascriptInterface
        public boolean hasLocationPermission() { return MainActivity.this.hasLocationPermission(); }

        @JavascriptInterface
        public void requestLocation() { runOnUiThread(MainActivity.this::requestLocationPermission); }

        /** 打开本应用的「应用信息」页（解开「受限设置」要从这里：右上角 ⋮ → 允许受限设置）。 */
        @JavascriptInterface
        public void openAppDetails() {
            runOnUiThread(() -> {
                try {
                    startActivity(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:" + getPackageName())));
                } catch (Exception ignored) { }
            });
        }

        /* ---------- 权限一览（打开 app 时的权限引导用） ---------- */
        @JavascriptInterface public boolean hasMicPermission() { return checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED; }
        @JavascriptInterface public boolean hasBtPermission() { return Build.VERSION.SDK_INT < 31 || btHasPerm(); }
        @JavascriptInterface public boolean hasAllFiles() { return ChatMedia.hasFiles(MainActivity.this); }
        /** 一次问完还没给的「定位 / 麦克风 / 蓝牙」（系统会一个个弹） */
        @JavascriptInterface
        public void requestRuntimePerms() {
            runOnUiThread(() -> {
                java.util.ArrayList<String> want = new java.util.ArrayList<>();
                if (!hasLocationPermission()) { want.add(Manifest.permission.ACCESS_FINE_LOCATION); want.add(Manifest.permission.ACCESS_COARSE_LOCATION); }
                if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) want.add(Manifest.permission.RECORD_AUDIO);
                if (Build.VERSION.SDK_INT >= 31 && !btHasPerm()) { want.add(Manifest.permission.BLUETOOTH_CONNECT); want.add(Manifest.permission.BLUETOOTH_SCAN); }
                if (Build.VERSION.SDK_INT < 30 && checkSelfPermission(Manifest.permission.READ_EXTERNAL_STORAGE) != PackageManager.PERMISSION_GRANTED) want.add(Manifest.permission.READ_EXTERNAL_STORAGE);
                if (!want.isEmpty()) requestPermissions(want.toArray(new String[0]), REQ_ALL);
            });
        }
        @JavascriptInterface
        public void openAllFilesAccess() {
            runOnUiThread(() -> {
                try { startActivity(new Intent(Settings.ACTION_MANAGE_APP_ALL_FILES_ACCESS_PERMISSION, Uri.parse("package:" + getPackageName()))); }
                catch (Exception e) { try { startActivity(new Intent(Settings.ACTION_MANAGE_ALL_FILES_ACCESS_PERMISSION)); } catch (Exception ignored) { } }
            });
        }

        /* ---------- WhatsApp 语音 / 图片 ---------- */
        @JavascriptInterface public String chatMediaInfo(String id) { return ChatMedia.info(MainActivity.this, id); }
        @JavascriptInterface
        public boolean chatVoicePlay(String id) {
            return ChatMedia.play(MainActivity.this, id, (mid, state) -> jsCall("onChatVoice", JSONObject.quote(mid) + "," + JSONObject.quote(state)));
        }
        @JavascriptInterface public void chatVoiceStop() { ChatMedia.stop(MainActivity.this); }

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
