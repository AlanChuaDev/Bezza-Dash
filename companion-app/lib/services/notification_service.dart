import 'package:flutter_local_notifications/flutter_local_notifications.dart';

/// NotificationService — schedules and displays local push notifications
/// for maintenance reminders and tyre pressure alerts.
class NotificationService {
  static const _channelId = 'bezza_alerts';
  static const _channelName = 'Bezza 提醒';

  final FlutterLocalNotificationsPlugin _plugin =
      FlutterLocalNotificationsPlugin();

  Future<void> initialize() async {
    const androidSettings =
        AndroidInitializationSettings('@mipmap/ic_launcher');
    const iosSettings = DarwinInitializationSettings(
      requestAlertPermission: true,
      requestBadgePermission: true,
      requestSoundPermission: true,
    );
    const settings = InitializationSettings(
      android: androidSettings,
      iOS: iosSettings,
    );
    await _plugin.initialize(settings);
  }

  Future<void> showMaintenanceDueAlert({
    required String itemName,
    required int overduKm,
  }) async {
    await _plugin.show(
      _hashId(itemName),
      '保养提醒',
      '$itemName 已超期 $overduKm km，请尽快安排保养。',
      _buildDetails(),
    );
  }

  Future<void> showTyrePressureAlert({
    required String position,
    required double psi,
    required bool isLow,
  }) async {
    await _plugin.show(
      _hashId('tyre_$position'),
      '胎压${isLow ? "偏低" : "偏高"}警告',
      '$position 胎压 ${psi.toStringAsFixed(1)} psi，请检查。',
      _buildDetails(),
    );
  }

  NotificationDetails _buildDetails() {
    return const NotificationDetails(
      android: AndroidNotificationDetails(
        _channelId,
        _channelName,
        importance: Importance.high,
        priority: Priority.high,
        color: Color(0xFFFF6B35),
      ),
      iOS: DarwinNotificationDetails(),
    );
  }

  int _hashId(String key) => key.hashCode.abs() % 100000;
}
