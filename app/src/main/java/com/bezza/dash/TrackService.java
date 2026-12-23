package com.bezza.dash;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.os.Build;
import android.os.IBinder;
import android.os.PowerManager;

/**
 * 后台继续记录行程：Grab 全屏盖住 Bezza Dash 时，让本 app 的进程、定位和网页都继续跑，行程照常记。
 * 做法就是一个「前台服务」（类型：定位）：系统看到有它在，就不会把本 app 当成后台 app 掐掉定位。
 * · 通知栏会常驻一条「Bezza Dash 正在后台记录行程」（系统要求前台服务必须有）
 * · 只在被盖住（退到后台）时持有「部分唤醒锁」，平板息屏打盹时也不会停；回到前台就放掉（平板接着车上电源；不想要就在设置里关掉「后台继续记录」）
 * · 由 MainActivity 的 keepBgSet 开关；设置里关掉、通知上点「退出」、或从最近任务划掉本 app，就彻底停（进程一起结束）
 */
public class TrackService extends Service {
    private static final String CHANNEL = "track";
    private static final int NOTIFY_ID = 4701;
    static final String ACTION_EXIT = "com.bezza.dash.TRACK_EXIT";
    private PowerManager.WakeLock wl;
    private static volatile TrackService inst;

    /** 只在 Bezza Dash 被盖住（退到后台）时才占唤醒锁；回到前台就放掉，全屏用的时候和原来一样 */
    static void hold(boolean on) {
        TrackService s = inst; if (s != null) s.wake(on);
    }
    private synchronized void wake(boolean on) {
        try {
            if (on) {
                if (wl == null) {
                    PowerManager pm = (PowerManager) getSystemService(POWER_SERVICE);
                    wl = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "bezza:track");
                    wl.setReferenceCounted(false);
                }
                if (!wl.isHeld()) wl.acquire(12 * 60 * 60 * 1000L);   // 最多 12 小时，忘了关也不会一直占着
            } else if (wl != null && wl.isHeld()) wl.release();
        } catch (Throwable ignored) { }
    }

    @Override public IBinder onBind(Intent i) { return null; }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        if (intent != null && ACTION_EXIT.equals(intent.getAction())) {       // 通知上的「退出」：彻底关掉
            stopForeground(true);
            stopSelf();
            MainActivity.quit(this);
            return START_NOT_STICKY;
        }
        try {
            NotificationManager nm = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
            if (Build.VERSION.SDK_INT >= 26) {
                NotificationChannel ch = new NotificationChannel(CHANNEL, "后台记录行程", NotificationManager.IMPORTANCE_LOW);
                ch.setDescription("Bezza Dash 被别的 app 盖住时，继续记录行程");
                ch.setShowBadge(false);
                nm.createNotificationChannel(ch);
            }
            Intent open = new Intent(this, MainActivity.class)
                    .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_REORDER_TO_FRONT);
            PendingIntent pi = PendingIntent.getActivity(this, 0, open, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
            Notification.Builder b = new Notification.Builder(this, CHANNEL);
            b.setSmallIcon(R.mipmap.ic_launcher)
                    .setContentTitle("Bezza Dash 正在后台记录行程")
                    .setContentText("点这里回到 Bezza Dash")
                    .setContentIntent(pi)
                    .addAction(new Notification.Action.Builder(null, "退出",
                            PendingIntent.getService(this, 1, new Intent(this, TrackService.class).setAction(ACTION_EXIT),
                                    PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE)).build())
                    .setOngoing(true)
                    .setShowWhen(false);
            Notification n = b.build();
            if (Build.VERSION.SDK_INT >= 29) startForeground(NOTIFY_ID, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_LOCATION);
            else startForeground(NOTIFY_ID, n);
            inst = this;
        } catch (Throwable t) {
            stopSelf();
        }
        return START_NOT_STICKY;
    }

    @Override
    public void onTaskRemoved(Intent root) {            // 从最近任务划掉本 app：不再记，免得白白耗电；进程也一起结束，不留声音和耗电
        stopSelf();
        new android.os.Handler(android.os.Looper.getMainLooper()).postDelayed(
                () -> android.os.Process.killProcess(android.os.Process.myPid()), 1500);   // 等音乐看门（ExitWatch）先把音乐暂停
        super.onTaskRemoved(root);
    }

    @Override
    public void onDestroy() {
        wake(false);
        wl = null;
        if (inst == this) inst = null;
        super.onDestroy();
    }
}
