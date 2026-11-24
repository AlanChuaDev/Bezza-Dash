package com.bezza.dash;

import android.accessibilityservice.AccessibilityService;
import android.graphics.Rect;
import android.os.Handler;
import android.os.Looper;
import android.util.DisplayMetrics;
import android.view.accessibility.AccessibilityEvent;
import android.view.accessibility.AccessibilityNodeInfo;
import android.view.accessibility.AccessibilityWindowInfo;

import java.util.List;

/**
 * 防全屏：音乐 app（YT Music）一变成全屏，马上替你按「返回」。
 * · 它嵌在 Bezza Dash 左边时（窗口只占一部分宽度）不管
 * · 只有在无障碍设定里打开本服务才会运作；Bezza Dash 设置里也有开关
 */
public class BackGuardService extends AccessibilityService {
    static volatile String musicPkg = "anddea.youtube.music";
    static volatile boolean enabled = true;
    static volatile String last = "还没有拦过";
    static volatile BackGuardService running = null;
    /** Bezza Dash 自己是不是在系统分屏里（MainActivity 告诉我们）：分屏时 YT「全屏」只占半个屏幕 */
    static volatile boolean hostMulti = false;
    static volatile String hostPkg = "com.bezza.dash";

    private final Handler ui = new Handler(Looper.getMainLooper());
    private long lastBack = 0, burstStart = 0;
    private int burst = 0;
    private boolean checking = false;

    @Override protected void onServiceConnected() { running = this; }

    /** 叫系统进入分屏（和手动在最近任务里选「分屏」一样）：本 app 在一边，另一边等着放别的 app */
    static boolean splitScreen() {
        BackGuardService sv = running;
        if (sv == null) return false;
        try { return sv.performGlobalAction(GLOBAL_ACTION_TOGGLE_SPLIT_SCREEN); } catch (Throwable t) { return false; }
    }
    @Override public boolean onUnbind(android.content.Intent i) { running = null; return super.onUnbind(i); }
    @Override public void onDestroy() { running = null; super.onDestroy(); }
    @Override public void onInterrupt() { }

    @Override
    public void onAccessibilityEvent(AccessibilityEvent e) {
        if (!enabled || e == null) return;
        CharSequence p = e.getPackageName();
        if (p != null && !musicPkg.contentEquals(p) && e.getEventType() == AccessibilityEvent.TYPE_WINDOW_STATE_CHANGED) return;
        if (checking) return;
        checking = true;
        ui.postDelayed(this::check, 250);                 // 等窗口摆好再看
    }

    /** 音乐 app 有没有一个占满屏幕宽度的窗口 */
    private boolean musicFullScreen() {
        try {
            DisplayMetrics dm = getResources().getDisplayMetrics();
            int sw = Math.max(dm.widthPixels, dm.heightPixels);
            List<AccessibilityWindowInfo> ws = getWindows();
            if (ws == null) return false;
            Rect r = new Rect();
            int musicW = 0; boolean hostSeen = false;
            for (AccessibilityWindowInfo w : ws) {
                if (w.getType() != AccessibilityWindowInfo.TYPE_APPLICATION) continue;
                AccessibilityNodeInfo root = w.getRoot();
                if (root == null) continue;
                CharSequence pk = root.getPackageName();
                if (pk == null) continue;
                if (hostPkg.contentEquals(pk)) { hostSeen = true; continue; }
                if (!musicPkg.contentEquals(pk)) continue;
                w.getBoundsInScreen(r);
                musicW = Math.max(musicW, r.width());
            }
            if (musicW >= sw * 0.9f) return true;
            // 系统分屏里：YT 把 Bezza Dash 那一半整个占掉（看不到 Bezza Dash 了）也算全屏
            if (hostMulti && !hostSeen && musicW >= sw * 0.35f) return true;
        } catch (Throwable ignored) { }
        return false;
    }

    private void check() {
        checking = false;
        if (!enabled || !musicFullScreen()) return;
        long now = System.currentTimeMillis();
        if (now - lastBack < 450) { ui.postDelayed(this::check, 500); return; }
        if (now - burstStart > 6000) { burstStart = now; burst = 0; }
        if (burst >= 5) return;                            // 6 秒内按了 5 次还在：放弃，避免一直按
        burst++; lastBack = now;
        performGlobalAction(GLOBAL_ACTION_BACK);
        last = new java.text.SimpleDateFormat("HH:mm:ss", java.util.Locale.US).format(new java.util.Date()) + " 已替你按返回（第 " + burst + " 次）";
        ui.postDelayed(this::check, 600);                  // 有时要按两次（先收起播放页，再退出）
    }
}
