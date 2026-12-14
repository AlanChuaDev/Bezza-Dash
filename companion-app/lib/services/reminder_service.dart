import 'dart:async';
import 'dart:io' show Platform;

import 'package:firebase_auth/firebase_auth.dart';
import 'package:firebase_core/firebase_core.dart';
import 'package:flutter/foundation.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:workmanager/workmanager.dart';

import '../models/maintenance_status.dart';
import '../models/range_status.dart';
import '../models/tire_pressure.dart';
import '../models/vehicle_docs.dart';
import 'firestore_service.dart';
import 'notification_service.dart';
import 'park_prompt.dart';
import 'reminder_logic.dart';

const _taskUnique = 'bezza-status-check';
const _taskName = 'statusCheck';

/// 后台任务入口（workmanager 在独立 isolate 里调用）。尽力而为，系统可能延后。
@pragma('vm:entry-point')
void reminderCallbackDispatcher() {
  Workmanager().executeTask((task, inputData) async {
    try {
      await Firebase.initializeApp();
      final user = FirebaseAuth.instance.currentUser ??
          await FirebaseAuth.instance.authStateChanges().first.timeout(const Duration(seconds: 8));
      if (user == null) return true;
      await ReminderService.checkStatus(user.uid);
      return true;
    } catch (e) {
      debugPrint('background check failed: $e');
      return true; // 失败就等下一轮，别让系统反复重试
    }
  });
}

/// 提醒开关（shared_preferences）+ 排程 + 状态检查。
class ReminderService {
  ReminderService._();

  static const _kDates = 'rem_dates';
  static const _kRange = 'rem_range';
  static const _kTire = 'rem_tire';
  static const _kOffline = 'rem_offline';

  static bool get _android => !kIsWeb && Platform.isAndroid;

  // ---- 开关 ----

  static Future<ReminderSettings> loadSettings() async {
    final p = await SharedPreferences.getInstance();
    await p.reload(); // 后台 isolate 和前台各有一份缓存
    return ReminderSettings(
      dates: p.getBool(_kDates) ?? true,
      range: p.getBool(_kRange) ?? true,
      tire: p.getBool(_kTire) ?? true,
      offline: p.getBool(_kOffline) ?? true,
    );
  }

  static Future<void> saveSettings(ReminderSettings s) async {
    final p = await SharedPreferences.getInstance();
    await p.setBool(_kDates, s.dates);
    await p.setBool(_kRange, s.range);
    await p.setBool(_kTire, s.tire);
    await p.setBool(_kOffline, s.offline);
  }

  // ---- 启动 ----

  /// 在 main() 里调用一次：初始化通知、注册后台任务。任何一步失败都不影响 app 启动。
  static Future<void> init() async {
    if (!_android) return;
    try {
      await NotificationService.instance.init();
    } catch (e) {
      debugPrint('notification init failed: $e');
    }
    try {
      await Workmanager().initialize(reminderCallbackDispatcher);
      await syncBackgroundTask();
    } catch (e) {
      debugPrint('workmanager init failed: $e');
    }
  }

  /// 后台任务约每 15 分钟一次（系统可能延后）。停车兜底提醒一直要，所以状态提醒全关了也照跑
  /// （那时只看停车，不发别的）。
  static Future<void> syncBackgroundTask() async {
    if (!_android) return;
    final wm = Workmanager();
    await wm.registerPeriodicTask(
      _taskUnique,
      _taskName,
      frequency: const Duration(minutes: 15),
      existingWorkPolicy: ExistingWorkPolicy.keep,
      constraints: Constraints(networkType: NetworkType.connected),
    );
  }

  // ---- 日期类：重新排程 ----

  static MaintenanceStatus? _lastMaintenance;
  static VehicleDocs? _lastDocs;

  /// 保养 / 证件数据变化、开关变化后调用。传 null 的数据沿用上次收到的（开关变化时没有新数据）。
  static Future<int> rescheduleDates({
    MaintenanceStatus? maintenance,
    VehicleDocs? docs,
    DateTime? now,
  }) async {
    if (!_android) return 0;
    if (maintenance != null) _lastMaintenance = maintenance;
    if (docs != null) _lastDocs = docs;
    // 排队执行：连着两次调用时，后面的一定在前面的做完之后、用最新的数据重排
    final run = _chain.then((_) async {
      final s = await loadSettings();
      final t = now ?? DateTime.now();
      final plan = planDateReminders(
          collectDateItems(maintenance: _lastMaintenance, docs: _lastDocs, now: t), t);
      return NotificationService.instance.rescheduleDates(plan, enabled: s.dates);
    });
    _chain = run.then<void>((_) {}, onError: (_) {});
    return run;
  }

  static Future<void> _chain = Future<void>.value();

  // ---- 状态类：检查并通知 ----

  /// 读一次云端状态，成立的事件各发一条通知（同一件事 6 小时内只发一次）。
  /// app 回到前台时调用，也是后台任务做的事。返回发了几条。
  static Future<int> checkStatus(String vehicleId, {DateTime? now}) async {
    if (!_android) return 0;
    final t = now ?? DateTime.now();
    final fs = FirestoreService(vehicleId: vehicleId);

    Future<Map<String, dynamic>?> read(String name) async {
      try {
        return await fs.statusDocOnce(name);
      } catch (_) {
        return null; // 读不到（没网络）就当没有这项数据
      }
    }

    final parked = await checkParking(await read('location'), t);
    final s = await loadSettings();
    if (!s.anyStatus) return parked;

    final rangeMap = await read('range');
    final fuelMap = await read('fuel');
    final tireMap = await read('tirePressure');
    final alerts = evaluateStatusAlerts(
      settings: s,
      range: rangeMap == null ? null : RangeStatus.fromMap(rangeMap),
      fuel: fuelMap == null ? null : FuelState.fromMap(fuelMap),
      tire: tireMap == null ? null : TirePressureSnapshot.fromMap(tireMap),
      now: t,
    );
    if (alerts.isEmpty) return parked;

    final prefs = await SharedPreferences.getInstance();
    await prefs.reload();
    var sent = 0;
    for (final a in alerts) {
      final k = 'alert_${a.key}';
      if (!shouldSendAlert(a, prefs.getString(k), t)) continue;
      await NotificationService.instance.show(a.id, a.title, a.body);
      await prefs.setString(k, encodeAlertRecord(a, t));
      sent++;
    }
    return sent + parked;
  }

  /// 车机说停好车了（status/location 变成 parked），而这次停车车机的 ntfy、手机的上车蓝牙
  /// 都没提醒过、也没点开过停车链接：补一条「已停好车？」，点了进停车页。回发了几条（0 / 1）。
  /// [show] 可以换掉（测试用），默认弹本地通知。
  static Future<int> checkParking(
    Map<String, dynamic>? location,
    DateTime now, {
    Future<void> Function(int id, String title, String body, String payload)? show,
  }) async {
    try {
      final d = await ParkPromptStore.check(location, now);
      if (d == null) return 0;
      final send = show ??
          (id, title, body, payload) =>
              NotificationService.instance.show(id, title, body, payload: payload);
      await send(parkPromptNotifyId, d.title, d.body, d.payload);
      return 1;
    } catch (e) {
      debugPrint('parking check failed: $e');
      return 0;
    }
  }

  /// 「通知」页的测试按钮。
  static Future<void> sendTest() =>
      NotificationService.instance.show(9000, 'Bezza 提醒测试', '能看到这条，说明通知正常');
}
