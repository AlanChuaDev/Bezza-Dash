package com.bezza.dash;

import android.service.notification.NotificationListenerService;

/**
 * 空壳服务：只是为了让系统允许本应用通过 MediaSessionManager 读取「正在播放」。
 * 用户在 系统设置 → 通知使用权 里打开后才生效。
 */
public class MediaListener extends NotificationListenerService {
}
