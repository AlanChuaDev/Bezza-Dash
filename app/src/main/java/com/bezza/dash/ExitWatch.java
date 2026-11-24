package com.bezza.dash;

import android.app.Service;
import android.content.ComponentName;
import android.content.Intent;
import android.media.session.MediaController;
import android.media.session.MediaSessionManager;
import android.os.IBinder;

import java.util.List;

/**
 * 退出看门：本 app 从「最近任务」被划掉时，系统会叫 onTaskRemoved，
 * 这时把音乐 app（YT Music）暂停并停止播放，免得它在背后继续唱。
 * 要用到「读取正在播放」权限（音乐卡本来就要开）；没开就什么都不做。
 */
public class ExitWatch extends Service {
    @Override public IBinder onBind(Intent i) { return null; }
    @Override public int onStartCommand(Intent i, int f, int id) { return START_NOT_STICKY; }

    @Override
    public void onTaskRemoved(Intent root) {
        try {
            MediaSessionManager sm = (MediaSessionManager) getSystemService(MEDIA_SESSION_SERVICE);
            List<MediaController> list = sm.getActiveSessions(new ComponentName(this, MediaListener.class));
            for (MediaController c : list) {
                if (!BackGuardService.musicPkg.equals(c.getPackageName())) continue;
                try { c.getTransportControls().pause(); } catch (Exception ignored) { }
                try { c.getTransportControls().stop(); } catch (Exception ignored) { }
            }
        } catch (Throwable ignored) { }
        stopSelf();
        super.onTaskRemoved(root);
    }
}
