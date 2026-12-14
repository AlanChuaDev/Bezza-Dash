import 'package:flutter/foundation.dart';
import 'package:flutter_local_notifications/flutter_local_notifications.dart';
import 'package:timezone/timezone.dart' as tz;

import 'reminder_logic.dart';

/// flutter_local_notifications 的一层薄封装（只有 Android）。
/// 日期类提醒用 zonedSchedule（不精确闹钟，不需要 SCHEDULE_EXACT_ALARM，准点前后几分钟都算正常）；
/// 状态类提醒直接 show。
///
/// 时区：不引入 flutter_timezone。排程时间先在 Dart 里用「手机当地时间」算出 9 点，
/// 再换成同一个时刻的 UTC TZDateTime 交给插件，所以不需要加载时区数据库，也不会错。
class NotificationService {
  NotificationService._();
  static final NotificationService instance = NotificationService._();

  final FlutterLocalNotificationsPlugin _plugin = FlutterLocalNotificationsPlugin();
  bool _ready = false;

  static const _dateChannel = AndroidNotificationDetails(
    'bezza_dates',
    '证件与保养到期',
    channelDescription: '路税、保险、驾照、保养到期前的提醒',
    importance: Importance.high,
    priority: Priority.high,
  );
  static const _statusChannel = AndroidNotificationDetails(
    'bezza_status',
    '车辆状态提醒',
    channelDescription: '续航偏低、胎压偏低、车机离线、停好车了没记位置',
    importance: Importance.high,
    priority: Priority.high,
  );

  Future<void> init() async {
    if (_ready || kIsWeb || defaultTargetPlatform != TargetPlatform.android) return;
    await _plugin.initialize(
      const InitializationSettings(android: AndroidInitializationSettings('@mipmap/ic_launcher')),
    );
    _ready = true;
  }

  AndroidFlutterLocalNotificationsPlugin? get _android =>
      _plugin.resolvePlatformSpecificImplementation<AndroidFlutterLocalNotificationsPlugin>();

  /// Android 13+ 会弹出系统的通知权限；旧系统直接算有。返回有没有权限。
  Future<bool> requestPermission() async {
    await init();
    if (!_ready) return false;
    final a = _android;
    if (a == null) return false;
    final granted = await a.requestNotificationsPermission();
    return granted ?? await a.areNotificationsEnabled() ?? false;
  }

  Future<bool> enabled() async {
    await init();
    if (!_ready) return false;
    return await _android?.areNotificationsEnabled() ?? false;
  }

  /// 全部重新排：先取消所有日期类，再排还没到点的。
  /// [enabled] 为 false 时只取消。返回排了几条。
  Future<int> rescheduleDates(List<PlannedReminder> plan, {required bool enabled}) async {
    await init();
    if (!_ready) return 0;
    for (final id in allDateReminderIds()) {
      await _plugin.cancel(id);
    }
    if (!enabled) return 0;
    var n = 0;
    for (final r in plan) {
      try {
        await _plugin.zonedSchedule(
          r.id,
          r.title,
          r.body,
          tz.TZDateTime.from(r.fireAt.toUtc(), tz.UTC), // 同一个时刻，用 UTC 表示
          const NotificationDetails(android: _dateChannel),
          androidScheduleMode: AndroidScheduleMode.inexactAllowWhileIdle,
          uiLocalNotificationDateInterpretation: UILocalNotificationDateInterpretation.absoluteTime,
        );
        n++;
      } catch (e) {
        debugPrint('schedule ${r.id} failed: $e');
      }
    }
    return n;
  }

  /// [payload] 是点通知时要打开的深链接（如 `bezza://parking?at=…`）：
  /// 插件点开 app 时带着它，MainActivity 认出来交给 LaunchHandler。
  Future<void> show(int id, String title, String body, {String? payload}) async {
    await init();
    if (!_ready) return;
    await _plugin.show(id, title, body, const NotificationDetails(android: _statusChannel), payload: payload);
  }
}
