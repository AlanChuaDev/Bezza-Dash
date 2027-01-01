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
    /** 找到某个 app 的小窗口（不是全屏的那个），按它标题栏上的「最小化」。系统标题栏的按钮优先，找不到才看窗口里标明 minimize 的按钮 */
    private static final java.util.regex.Pattern MIN = java.util.regex.Pattern.compile("(?i)minimi[sz]e|最小化|Kecilkan");
    /** 返回 ok = 已按最小化；gone = 找不到小窗（已经关了）；fail = 找到但没按到；noa11y = 无障碍服务没开 */
    static String minimizePopup(String pkg) {
        BackGuardService sv = running;
        if (sv == null) return "noa11y";
        if (pkg == null || pkg.isEmpty()) return "gone";
        try {
            DisplayMetrics dm = sv.getResources().getDisplayMetrics();
            int sw = Math.max(dm.widthPixels, dm.heightPixels);
            List<AccessibilityWindowInfo> ws = sv.getWindows();
            if (ws == null) return "fail";
            Rect r = new Rect(), pop = null;
            for (AccessibilityWindowInfo w : ws) {
                AccessibilityNodeInfo root = w.getRoot();
                if (root == null || root.getPackageName() == null || !pkg.contentEquals(root.getPackageName())) continue;
                w.getBoundsInScreen(r);
                if (r.width() < sw * 0.9f) { pop = new Rect(r); break; }
            }
            if (pop == null) return "gone";
            for (int pass = 0; pass < 2; pass++) {                  // 第一轮只看系统（别的包）的按钮，第二轮才看 app 自己的
                for (AccessibilityWindowInfo w : ws) {
                    w.getBoundsInScreen(r);
                    if (!Rect.intersects(r, pop)) continue;
                    AccessibilityNodeInfo n = findMin(w.getRoot(), pkg, pass == 1, 0);
                    if (n != null && n.performAction(AccessibilityNodeInfo.ACTION_CLICK)) return "ok";
                }
            }
        } catch (Throwable ignored) { }
        return "fail";
    }
    private static AccessibilityNodeInfo findMin(AccessibilityNodeInfo n, String pkg, boolean own, int depth) {
        if (n == null || depth > 40) return null;
        CharSequence p = n.getPackageName(), d = n.getContentDescription(), t = n.getText();
        String id = n.getViewIdResourceName();
        boolean mine = p != null && pkg.contentEquals(p);
        if (mine == own && ((d != null && MIN.matcher(d).find()) || (t != null && MIN.matcher(t).find()) || (id != null && id.toLowerCase(java.util.Locale.US).contains("minimize")))) {
            AccessibilityNodeInfo c = n;
            for (int k = 0; c != null && !c.isClickable() && k < 4; k++) c = c.getParent();
            if (c != null && c.isClickable()) return c;
        }
        for (int i = 0; i < n.getChildCount(); i++) { AccessibilityNodeInfo f = findMin(n.getChild(i), pkg, own, depth + 1); if (f != null) return f; }
        return null;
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
