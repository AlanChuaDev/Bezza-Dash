package com.bezza.dash;

import android.app.Notification;
import android.os.Bundle;
import android.os.Parcelable;
import android.service.notification.NotificationListenerService;
import android.service.notification.StatusBarNotification;

import org.json.JSONObject;

import java.util.LinkedHashMap;
import java.util.Map;
import java.util.regex.Pattern;

/**
 * 通知使用权：
 * 1. 让本应用通过 MediaSessionManager 读取「正在播放」（音乐卡）
 * 2. 朋友在 WhatsApp / 微信 发地点给你：只看这两个 app 的通知，里面有地图链接、坐标或「位置」才交给网页弹卡片
 *    其它通知、其它内容一概不看、不存、不上传
 */
public class MediaListener extends NotificationListenerService {
    static final String[] CHAT_PKGS = {"com.whatsapp", "com.whatsapp.w4b", "com.tencent.mm"};
    static volatile boolean chatOn = true;

    private static final Pattern PLACE = Pattern.compile(
            "(https?://\\S*(maps\\.app\\.goo\\.gl|goo\\.gl/maps|google\\.[a-z.]+/maps|maps\\.google|waze\\.com|maps\\.apple|apple\\.co|g\\.co/kgs|amap\\.com|map\\.baidu|surl\\.amap))"
            + "|geo:-?\\d|-?\\d{1,2}\\.\\d{4,}\\s*,\\s*-?\\d{1,3}\\.\\d{4,}|\\d°\\s*\\d"
            + "|📍|\\[位置]|\\[Location]|[23456789CFGHJMPQRVWX]{4,8}\\+[23456789CFGHJMPQRVWX]{2,3}",
            Pattern.CASE_INSENSITIVE);

    /** 同一条消息 WhatsApp 会重复发好几次通知（来新消息时整串再发一次）：30 分钟内只处理一次 */
    private static final Map<String, Long> SEEN = new LinkedHashMap<String, Long>(64, 0.75f, true) {
        @Override protected boolean removeEldestEntry(Map.Entry<String, Long> e) { return size() > 80; }
    };

    private static String s(CharSequence c) { return c == null ? "" : c.toString().trim(); }

    @Override
    public void onNotificationPosted(StatusBarNotification sbn) {
        try {
            if (!chatOn || sbn == null) return;
            String pkg = sbn.getPackageName();
            boolean chat = false;
            for (String p : CHAT_PKGS) if (p.equals(pkg)) { chat = true; break; }
            if (!chat) return;
            Notification n = sbn.getNotification();
            if (n == null || (n.flags & Notification.FLAG_GROUP_SUMMARY) != 0) return;
            Bundle x = n.extras;
            if (x == null) return;
            String title = s(x.getCharSequence(Notification.EXTRA_TITLE));
            String convo = s(x.getCharSequence(Notification.EXTRA_CONVERSATION_TITLE));
            String from = "", text = "";
            // 新版通知（MessagingStyle）：拿最后一条，也就是刚收到的那条
            Parcelable[] ms = x.getParcelableArray(Notification.EXTRA_MESSAGES);
            if (ms != null && ms.length > 0 && ms[ms.length - 1] instanceof Bundle) {
                Bundle m = (Bundle) ms[ms.length - 1];
                text = s(m.getCharSequence("text"));
                from = s(m.getCharSequence("sender"));
                if (from.isEmpty()) {
                    try { Object p = m.get("sender_person"); if (p instanceof android.app.Person) from = s(((android.app.Person) p).getName()); } catch (Throwable ignored) { }
                }
            }
            if (text.isEmpty()) text = s(x.getCharSequence(Notification.EXTRA_BIG_TEXT));
            if (text.isEmpty()) text = s(x.getCharSequence(Notification.EXTRA_TEXT));
            if (from.isEmpty()) from = title;
            text = text.replaceFirst("^\\[\\d+条]\\s*", "");                 // 微信：「[2条]小明: …」
            if (pkg.equals("com.tencent.mm")) {                                  // 微信群：「小明: …」
                java.util.regex.Matcher g = Pattern.compile("^([^:：\\n]{1,30})[:：]\\s*(.+)$", Pattern.DOTALL).matcher(text);
                if (g.find() && !g.group(1).startsWith("http")) { from = g.group(1).trim(); text = g.group(2).trim(); }
            }
            if (text.isEmpty() || text.length() > 3000 || !PLACE.matcher(text).find()) return;
            String key = pkg + "|" + from + "|" + text;
            long now = System.currentTimeMillis();
            synchronized (SEEN) {
                Long t = SEEN.get(key);
                if (t != null && now - t < 30 * 60_000L) return;
                SEEN.put(key, now);
            }
            JSONObject o = new JSONObject();
            o.put("app", pkg);
            o.put("from", from);
            o.put("group", !convo.isEmpty() && !convo.equals(from) ? convo : "");
            o.put("text", text);
            o.put("at", now);
            MainActivity.chatPlace(o.toString());
        } catch (Throwable ignored) { }
    }
}
