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
    static volatile boolean msgOn = false;
    /** 可以回复的消息：id → 通知自带的「回复」按钮（只放内存，最多 30 个） */
    private static final Map<String, Notification.Action> REPLY = new LinkedHashMap<String, Notification.Action>(32, 0.75f, true) {
        @Override protected boolean removeEldestEntry(Map.Entry<String, Notification.Action> e) { return size() > 30; }
    };
    private static Notification.Action findReply(Notification n) {
        java.util.List<Notification.Action> acts = new java.util.ArrayList<>();
        if (n.actions != null) acts.addAll(java.util.Arrays.asList(n.actions));
        try { acts.addAll(new Notification.WearableExtender(n).getActions()); } catch (Throwable ignored) { }
        for (Notification.Action a : acts) {
            android.app.RemoteInput[] ri = a.getRemoteInputs();
            if (ri != null) for (android.app.RemoteInput r : ri) if (r.getAllowFreeFormInput()) return a;
        }
        return null;
    }
    /** 点「打开 WhatsApp」：用通知自带的点击动作，直接打开那个人的对话（只放内存，最多 30 个） */
    private static final Map<String, android.app.PendingIntent> OPEN = new LinkedHashMap<String, android.app.PendingIntent>(32, 0.75f, true) {
        @Override protected boolean removeEldestEntry(Map.Entry<String, android.app.PendingIntent> e) { return size() > 30; }
    };
    static boolean open(android.content.Context ctx, String id) {
        android.app.PendingIntent pi;
        synchronized (OPEN) { pi = OPEN.get(id); }
        if (pi == null) return false;
        try {
            if (android.os.Build.VERSION.SDK_INT >= 34) {
                android.app.ActivityOptions ao = android.app.ActivityOptions.makeBasic();
                ao.setPendingIntentBackgroundActivityStartMode(android.app.ActivityOptions.MODE_BACKGROUND_ACTIVITY_START_ALLOWED);
                pi.send(ctx, 0, null, null, null, null, ao.toBundle());
            } else pi.send();
            return true;
        } catch (Throwable e) { return false; }
    }
    private static String newId(Notification n) {
        String id = Long.toString(System.currentTimeMillis(), 36) + Integer.toString((int) (Math.random() * 1000), 36);
        if (n.contentIntent != null) synchronized (OPEN) { OPEN.put(id, n.contentIntent); }
        return id;
    }
    static boolean reply(android.content.Context ctx, String id, String text) {
        Notification.Action a;
        synchronized (REPLY) { a = REPLY.get(id); }
        if (a == null || text == null || text.trim().isEmpty()) return false;
        try {
            android.app.RemoteInput[] ri = a.getRemoteInputs();
            android.content.Intent in = new android.content.Intent();
            Bundle b = new Bundle();
            for (android.app.RemoteInput r : ri) b.putCharSequence(r.getResultKey(), text);
            android.app.RemoteInput.addResultsToIntent(ri, in, b);
            a.actionIntent.send(ctx, 0, in);
            return true;
        } catch (Throwable e) { return false; }
    }
    /** 检查用：通知服务有没有连上、最后看到的一条聊天通知（只放在内存里，给设置页显示） */
    static volatile boolean connected = false;
    static volatile String lastSeen = "还没看到 WhatsApp / 微信 的通知";
    private static void note(String pkg, String why, String text) {
        String app = pkg.equals("com.tencent.mm") ? "微信" : "WhatsApp";
        String t = text == null ? "" : text.replace('\n', ' ');
        if (t.length() > 50) t = t.substring(0, 50) + "…";
        lastSeen = new java.text.SimpleDateFormat("HH:mm:ss", java.util.Locale.US).format(new java.util.Date()) + " " + app + "：" + why + (t.isEmpty() ? "" : "（" + t + "）");
    }

    @Override public void onListenerConnected() { connected = true; }
    @Override public void onListenerDisconnected() {
        connected = false;
        try { requestRebind(new android.content.ComponentName(this, MediaListener.class)); } catch (Throwable ignored) { }   // 更新后断开：请系统重新连上
    }

    private static final Pattern PLACE = Pattern.compile(
            "(https?://\\S*(share\\.google|goo\\.gle|g\\.page|maps\\.app\\.goo\\.gl|goo\\.gl/maps|google\\.[a-z.]+/maps|maps\\.google|waze\\.com|maps\\.apple|apple\\.co|g\\.co/kgs|amap\\.com|map\\.baidu|surl\\.amap|here\\.com|petalmaps|openstreetmap\\.org|osm\\.org|bing\\.com/maps))|google\\.navigation:|waze://"
            + "|geo:-?\\d|-?\\d{1,2}\\.\\d{4,}\\s*,\\s*-?\\d{1,3}\\.\\d{4,}|\\d°\\s*\\d"
            + "|📍|\\[位置]|\\[Location]|[23456789CFGHJMPQRVWX]{4,8}\\+[23456789CFGHJMPQRVWX]{2,3}"
            // 直接打地址：马来西亚邮编 + 地名（55100 Kuala Lumpur）、或「Jalan / Lorong / Taman … ,」这种
            + "|\\b\\d{5}\\s+[A-Za-z]{3,}|\\b(Jalan|Jln|Lorong|Lrg|Persiaran|Lingkaran|Lebuhraya|Taman|Tmn|Bandar)\\s+[^,\\n]{2,40},\\s*\\S",
            Pattern.CASE_INSENSITIVE);

    /** 同一条消息 WhatsApp 会重复发好几次通知（来新消息时整串再发一次）：30 分钟内只处理一次 */
    private static final Map<String, Long> SEEN = new LinkedHashMap<String, Long>(64, 0.75f, true) {
        @Override protected boolean removeEldestEntry(Map.Entry<String, Long> e) { return size() > 80; }
    };

    private static String s(CharSequence c) { return c == null ? "" : c.toString().trim(); }

    @Override
    public void onNotificationPosted(StatusBarNotification sbn) {
        try {
            if ((!chatOn && !msgOn) || sbn == null) return;
            String pkg = sbn.getPackageName();
            boolean chat = false;
            for (String p : CHAT_PKGS) if (p.equals(pkg)) { chat = true; break; }
            if (!chat) return;
            Notification n = sbn.getNotification();
            if (n == null) return;
            boolean summary = (n.flags & Notification.FLAG_GROUP_SUMMARY) != 0;   // 有的平板上 WhatsApp 只发汇总通知，消息就在里面：照样读（重复的会被下面挡掉）
            Bundle x = n.extras;
            if (x == null) return;
            String title = s(x.getCharSequence(Notification.EXTRA_TITLE));
            String convo = s(x.getCharSequence(Notification.EXTRA_CONVERSATION_TITLE));
            String from = "", text = "";
            boolean mine = false;
            long msgTime = 0;                                                   // 这条消息发出的时间：同样的内容再发一次，时间不同，就当成新的
            // 新版通知（MessagingStyle）：拿最后一条，也就是刚收到的那条
            Parcelable[] ms = x.getParcelableArray(Notification.EXTRA_MESSAGES);
            String dataType = "", dataUri = "";                                 // 图片消息：通知里可能带一张预览（content:// 网址）
            if (ms != null && ms.length > 0 && ms[ms.length - 1] instanceof Bundle) {
                Bundle m = (Bundle) ms[ms.length - 1];
                msgTime = m.getLong("time", 0);
                try { dataType = s(m.getString("type")); Object u = m.get("uri"); if (u != null) dataUri = u.toString(); } catch (Throwable ignored) { }
                text = s(m.getCharSequence("text"));
                from = s(m.getCharSequence("sender"));
                if (from.isEmpty()) {
                    try { Object p = m.get("sender_person"); if (p instanceof android.app.Person) from = s(((android.app.Person) p).getName()); } catch (Throwable ignored) { }
                }
                if (from.isEmpty()) mine = true;                                 // 没有发送人 = 自己发出去的
            }
            if (text.isEmpty()) {                                                // 汇总通知常用 InboxStyle：一行一条，取最后一行
                CharSequence[] lines = x.getCharSequenceArray(Notification.EXTRA_TEXT_LINES);
                if (lines != null && lines.length > 0) text = s(lines[lines.length - 1]);
            }
            if (text.isEmpty()) text = s(x.getCharSequence(Notification.EXTRA_BIG_TEXT));
            if (text.isEmpty()) text = s(x.getCharSequence(Notification.EXTRA_TEXT));
            if (from.isEmpty()) from = title;
            // 汇总通知：标题是 app 名字（「WhatsApp」），内容是「Mother: …」→ 发送人从内容取
            if (pkg.startsWith("com.whatsapp") && (summary || from.isEmpty() || from.equalsIgnoreCase("WhatsApp") || from.equalsIgnoreCase("WhatsApp Business") || from.matches("^\\d+\\s*(new messages?|条新消息).*"))) {
                java.util.regex.Matcher g = Pattern.compile("^([^:：\\n]{1,40})[:：]\\s*(.+)$", Pattern.DOTALL).matcher(text);
                if (g.find() && !g.group(1).trim().toLowerCase().startsWith("http")) { from = g.group(1).trim(); text = g.group(2).trim(); }
            }
            text = text.replaceFirst("^\\[\\d+条]\\s*", "");                 // 微信：「[2条]小明: …」
            if (pkg.equals("com.tencent.mm")) {                                  // 微信群：「小明: …」
                java.util.regex.Matcher g = Pattern.compile("^([^:：\\n]{1,30})[:：]\\s*(.+)$", Pattern.DOTALL).matcher(text);
                if (g.find() && !g.group(1).startsWith("http")) { from = g.group(1).trim(); text = g.group(2).trim(); }
            }
            if (text.isEmpty() && summary) { note(pkg, "汇总通知，里面没有消息内容", title); return; }
            if (text.isEmpty()) { note(pkg, "通知里读不到内容（微信要开「通知显示消息详情」）", title); return; }
            if (text.length() > 3000 || !PLACE.matcher(text).find() || !chatOn) {
                if (msgOn && !mine && text.length() <= 3000) {      // 普通消息：交给网页弹「要念吗？」卡片
                    // 去重：同一条消息的重复通知（汇总 + 单条、来新消息时整串再发）挡掉；朋友真的再发一次同样的话要照样弹
                    // · 有消息时间：按时间认（30 分钟内同一条才挡）  · 同样的内容 1 分钟内也挡（汇总和单条同时到）
                    String mk = "m|" + pkg + "|" + text, mt = msgTime > 0 ? mk + "|" + msgTime : null;
                    long now0 = System.currentTimeMillis();
                    synchronized (SEEN) {
                        Long t0 = SEEN.get(mk), t1 = mt != null ? SEEN.get(mt) : null;
                        if (t1 != null && now0 - t1 < 30 * 60_000L) return;
                        if (t0 != null && now0 - t0 < 60_000L) return;
                        SEEN.put(mk, now0); if (mt != null) SEEN.put(mt, now0);
                    }
                    String id = newId(n);
                    Notification.Action ra = findReply(n);
                    if (ra != null) synchronized (REPLY) { REPLY.put(id, ra); }
                    JSONObject o = new JSONObject();
                    o.put("id", id); o.put("app", pkg); o.put("from", from);
                    o.put("group", !convo.isEmpty() && !convo.equals(from) ? convo : "");
                    o.put("text", text); o.put("reply", ra != null); o.put("at", now0);
                    String kind = ChatMedia.kind(text, dataType);
                    if (!kind.isEmpty()) { o.put("media", kind); ChatMedia.remember(this, id, pkg, kind, msgTime > 0 ? msgTime : now0, dataType.startsWith("image/") ? dataUri : ""); }
                    MainActivity.chatMsg(o.toString());
                    note(pkg, "普通消息，交给消息卡片", "");
                    return;
                }
                note(pkg, (summary ? "汇总通知：" : "") + "不是地点，跳过", text); return;
            }
            // 去重：WhatsApp 每来一条新消息会把整串再通知一次。有消息时间就按时间认（朋友再发一次同样的地点照样弹）；
            // 没有时间（汇总通知）就只挡 1 分钟内的重复
            String key = pkg + "|" + from + "|" + text + (msgTime > 0 ? "|" + msgTime : "");
            long now = System.currentTimeMillis();
            synchronized (SEEN) {
                Long t = SEEN.get(key);
                if (t != null && now - t < (msgTime > 0 ? 30 * 60_000L : 60_000L)) { note(pkg, "同一条已处理过", text); return; }
                SEEN.put(key, now);
            }
            JSONObject o = new JSONObject();
            o.put("id", newId(n));
            o.put("app", pkg);
            o.put("from", from);
            o.put("group", !convo.isEmpty() && !convo.equals(from) ? convo : "");
            o.put("text", text);
            o.put("at", now);
            note(pkg, MainActivity.chatPlace(o.toString()) ? "✓ 已交给地图弹卡片" : "✓ 认出地点，app 没开着，打开后弹出", text);
        } catch (Throwable e) { lastSeen = "读通知出错：" + e; }
    }
}
