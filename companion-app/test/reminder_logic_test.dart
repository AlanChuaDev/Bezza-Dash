// ignore_for_file: prefer_const_constructors
import 'package:flutter_test/flutter_test.dart';
import 'package:bezza_companion/models/maintenance_status.dart';
import 'package:bezza_companion/models/range_status.dart';
import 'package:bezza_companion/models/tire_pressure.dart';
import 'package:bezza_companion/models/vehicle_docs.dart';
import 'package:bezza_companion/services/reminder_logic.dart';

void main() {
  group('日期类排程', () {
    test('到期前 30 / 7 / 1 天的早上 9 点', () {
      final now = DateTime(2026, 1, 1, 12);
      final plan = planDateReminders([DateItem(DateKind.roadTax, DateTime(2026, 3, 31))], now);
      expect(plan.map((p) => p.fireAt).toList(), [
        DateTime(2026, 3, 1, 9),
        DateTime(2026, 3, 24, 9),
        DateTime(2026, 3, 30, 9),
      ]);
      expect(plan.first.title, '路税还有 30 天到期');
      expect(plan.last.title, '路税明天到期');
    });

    test('已经过了的时间不排；今天 9 点之后设的，当天那条不排', () {
      // 到期日 10 天后：30 天那条已过，只剩 7 天和 1 天
      final now = DateTime(2026, 5, 1, 8);
      final plan = planDateReminders([DateItem(DateKind.insurance, DateTime(2026, 5, 11))], now);
      expect(plan.map((p) => p.fireAt).toList(), [DateTime(2026, 5, 4, 9), DateTime(2026, 5, 10, 9)]);
      // 到期前一天的 9 点已过 → 没有任何提醒
      final late = planDateReminders([DateItem(DateKind.insurance, DateTime(2026, 5, 2))], DateTime(2026, 5, 1, 10));
      expect(late, isEmpty);
    });

    test('已过期的日期不排', () {
      expect(planDateReminders([DateItem(DateKind.license, DateTime(2026, 1, 1))], DateTime(2026, 2, 1)), isEmpty);
    });

    test('同一种有两个日期，只管最近没过期的那个', () {
      final now = DateTime(2026, 1, 1);
      final plan = planDateReminders([
        DateItem(DateKind.roadTax, DateTime(2026, 9, 1)),
        DateItem(DateKind.roadTax, DateTime(2026, 6, 1)),
        DateItem(DateKind.roadTax, DateTime(2025, 12, 1)), // 已过期，忽略
      ], now);
      expect(plan.length, 3);
      expect(plan.last.fireAt, DateTime(2026, 5, 31, 9));
    });

    test('跨月 / 跨年的日子算对', () {
      final plan = planDateReminders([DateItem(DateKind.license, DateTime(2027, 1, 5))], DateTime(2026, 6, 1));
      expect(plan[0].fireAt, DateTime(2026, 12, 6, 9)); // 1 月 5 日 - 30 天
      expect(plan[1].fireAt, DateTime(2026, 12, 29, 9));
      expect(plan[2].fireAt, DateTime(2027, 1, 4, 9));
    });

    test('id 稳定、各种类各档互不相同', () {
      final ids = allDateReminderIds();
      expect(ids.toSet().length, DateKind.values.length * dateReminderOffsets.length);
      final plan = planDateReminders([DateItem(DateKind.insurance, DateTime(2026, 9, 1))], DateTime(2026, 1, 1));
      expect(plan.map((p) => p.id), everyElement(isIn(ids)));
    });

    test('collectDateItems：保养机油到期 + 两边的路税保险 + 驾照', () {
      final now = DateTime(2026, 3, 10);
      final maint = MaintenanceStatus(
          oilEveryMon: 6, oilDate: DateTime(2026, 2, 1), roadTax: DateTime(2026, 8, 1), insurance: DateTime(2026, 9, 1));
      final docs = VehicleDocs(roadTax: DateTime(2026, 8, 1), license: DateTime(2027, 1, 1));
      final items = collectDateItems(maintenance: maint, docs: docs, now: now);
      expect(items.where((i) => i.kind == DateKind.oil).single.date, DateTime(2026, 8, 1));
      expect(items.where((i) => i.kind == DateKind.roadTax).length, 2);
      expect(items.where((i) => i.kind == DateKind.license).single.date, DateTime(2027, 1, 1));
      // 路税两边日期一样，排程只会有一份
      final plan = planDateReminders(items, now);
      expect(plan.where((p) => p.title.startsWith('路税')).length, 3);
      expect(collectDateItems(now: now), isEmpty);
    });
  });

  group('状态类提醒', () {
    final now = DateTime(2026, 3, 10, 12);
    const all = ReminderSettings();
    RangeStatus range(double km, {Duration ago = const Duration(minutes: 1)}) =>
        RangeStatus(rangeKm: km, at: now.subtract(ago));
    TirePressureSnapshot tire(Map<String, double> psi, {Duration ago = const Duration(minutes: 5)}) =>
        TirePressureSnapshot(recordedAt: now.subtract(ago), pressuresPsi: psi);

    List<String> keys(List<StatusAlert> a) => a.map((e) => e.key).toList();

    test('续航：两档阈值只报最严重的一档', () {
      const fuel = FuelState(warn1Km: 100, warn2Km: 50);
      List<StatusAlert> run(double km) =>
          evaluateStatusAlerts(settings: all, range: range(km), fuel: fuel, tire: null, now: now);
      expect(run(300), isEmpty);
      expect(keys(run(100)), ['range1']);
      expect(keys(run(80)), ['range1']);
      expect(keys(run(50)), ['range2']);
      expect(keys(run(20)), ['range2']);
    });

    test('续航：没有 fuel 文件用默认 100 / 50；数据太旧不判断', () {
      expect(keys(evaluateStatusAlerts(settings: all, range: range(90), fuel: null, tire: null, now: now)),
          ['range1']);
      final old = evaluateStatusAlerts(
          settings: all, range: range(10, ago: const Duration(hours: 3)), fuel: null, tire: null, now: now);
      expect(keys(old), isNot(contains('range2')));
    });

    test('开关关掉就不提醒', () {
      const off = ReminderSettings(range: false, tire: false, offline: false);
      final a = evaluateStatusAlerts(
          settings: off,
          range: range(10, ago: const Duration(hours: 9)),
          fuel: null,
          tire: tire({'FL': 20, 'FR': 32, 'RL': 32, 'RR': 32}),
          now: now);
      expect(a, isEmpty);
    });

    test('胎压：低压报哪几个轮子；偏高和正常不报；数据太旧不报', () {
      final a = evaluateStatusAlerts(
          settings: all, range: null, fuel: null, tire: tire({'FL': 25, 'FR': 32, 'RL': 32, 'RR': 20}), now: now);
      expect(keys(a), ['tire']);
      expect(a.single.body, contains('左前'));
      expect(a.single.body, contains('右后'));
      expect(
          evaluateStatusAlerts(
              settings: all, range: null, fuel: null, tire: tire({'FL': 45, 'FR': 32, 'RL': 32, 'RR': 32}), now: now),
          isEmpty);
      expect(
          evaluateStatusAlerts(
              settings: all,
              range: null,
              fuel: null,
              tire: tire({'FL': 20, 'FR': 32}, ago: const Duration(days: 2)),
              now: now),
          isEmpty);
    });

    test('车机离线：超过 6 小时才提醒；带事件标记', () {
      List<StatusAlert> run(Duration ago) =>
          evaluateStatusAlerts(settings: all, range: range(200, ago: ago), fuel: null, tire: null, now: now);
      expect(run(const Duration(hours: 5, minutes: 59)), isEmpty);
      final a = run(const Duration(hours: 6, minutes: 1)).single;
      expect(a.key, 'offline');
      expect(a.oncePerEvent, isTrue);
      expect(a.eventId, '${now.subtract(const Duration(hours: 6, minutes: 1)).millisecondsSinceEpoch}');
      // 没有 range 文件 / 没有 at：不当作离线提醒
      expect(evaluateStatusAlerts(settings: all, range: null, fuel: null, tire: null, now: now), isEmpty);
      expect(
          evaluateStatusAlerts(settings: all, range: const RangeStatus(rangeKm: 100), fuel: null, tire: null, now: now),
          isEmpty);
    });

    test('6 小时节流', () {
      final a = StatusAlert(key: 'tire', id: 1, title: 't', body: 'b');
      expect(shouldSendAlert(a, null, now), isTrue);
      final rec = encodeAlertRecord(a, now);
      expect(shouldSendAlert(a, rec, now.add(const Duration(hours: 5, minutes: 59))), isFalse);
      expect(shouldSendAlert(a, rec, now.add(const Duration(hours: 6))), isTrue);
      expect(shouldSendAlert(a, rec, now.subtract(const Duration(hours: 1))), isFalse); // 手机时间倒退
      expect(shouldSendAlert(a, 'garbage', now), isTrue);
    });

    test('离线：同一次离线只提醒一次，车机回来又离线才再提醒', () {
      final a1 = StatusAlert(key: 'offline', id: 4, title: 't', body: 'b', eventId: '1000', oncePerEvent: true);
      final rec = encodeAlertRecord(a1, now);
      expect(shouldSendAlert(a1, rec, now.add(const Duration(days: 2))), isFalse);
      final a2 = StatusAlert(key: 'offline', id: 4, title: 't', body: 'b', eventId: '2000', oncePerEvent: true);
      expect(shouldSendAlert(a2, rec, now.add(const Duration(hours: 7))), isTrue);
      expect(shouldSendAlert(a2, rec, now.add(const Duration(hours: 1))), isFalse);
    });
  });
}
