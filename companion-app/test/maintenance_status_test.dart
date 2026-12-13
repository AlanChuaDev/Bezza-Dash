import 'package:flutter_test/flutter_test.dart';
import 'package:bezza_companion/models/maintenance_status.dart';

void main() {
  final now = DateTime(2026, 3, 10, 15, 30);

  test('parseDay / fmtDay', () {
    expect(parseDay('2026-03-10'), DateTime(2026, 3, 10));
    expect(parseDay(''), isNull);
    expect(parseDay('2026-02-31'), isNull);
    expect(parseDay(null), isNull);
    expect(fmtDay(DateTime(2026, 3, 5)), '2026-03-05');
  });

  test('daysBetween ignores time of day and DST', () {
    expect(daysBetween(DateTime(2026, 3, 10, 23, 59), DateTime(2026, 3, 11, 0, 1)), 1);
    expect(daysBetween(DateTime(2026, 3, 10), DateTime(2026, 3, 10, 23)), 0);
    expect(daysBetween(DateTime(2026, 3, 10), DateTime(2026, 3, 1)), -9);
  });

  test('addMonths matches the car (JS setMonth overflow)', () {
    expect(addMonths(DateTime(2025, 12, 1), 6), DateTime(2026, 6, 1));
    expect(addMonths(DateTime(2025, 8, 31), 6), DateTime(2026, 3, 3));
    expect(addMonths(DateTime(2025, 11, 15), 3), DateTime(2026, 2, 15));
  });

  test('oil: km limit comes first', () {
    final r = oilReport(
        MaintenanceStatus(oilEveryKm: 10000, oilEveryMon: 6, oilDate: DateTime(2026, 2, 1), oilSinceKm: 8000), now);
    expect(r.kmLeft, 2000);
    expect(r.first, 'km');
    expect(r.daysLeft, daysBetween(now, DateTime(2026, 8, 1)));
    expect(r.level, MaintLevel.ok);
    expect(r.monthsSince, closeTo(1.2, 0.1));
  });

  test('oil: month limit comes first', () {
    final r = oilReport(
        MaintenanceStatus(oilEveryKm: 10000, oilEveryMon: 6, oilDate: DateTime(2025, 9, 20), oilSinceKm: 1500), now);
    expect(r.first, 'days');
    expect(r.daysLeft, 10); // 2026-03-20
    expect(r.level, MaintLevel.warn); // 14 天内
  });

  test('oil: thresholds match the car (500 km / 14 days warn, 0 = overdue)', () {
    MaintLevel lv(double km) => oilReport(MaintenanceStatus(oilSinceKm: km), now).level;
    expect(lv(9400), MaintLevel.ok);
    expect(lv(9500), MaintLevel.warn);
    expect(lv(9999), MaintLevel.warn);
    expect(lv(10000), MaintLevel.bad);
    expect(lv(12000), MaintLevel.bad);
    expect(oilReport(const MaintenanceStatus(oilSinceKm: 12000), now).kmLeft, -2000);
    // 超过 6 个月，哪怕里程还够
    final late = oilReport(MaintenanceStatus(oilDate: DateTime(2025, 8, 1), oilSinceKm: 100), now);
    expect(late.daysLeft, lessThan(0));
    expect(late.level, MaintLevel.bad);
  });

  test('oil: nothing known', () {
    final r = oilReport(const MaintenanceStatus(), now);
    expect(r.level, MaintLevel.none);
    expect(r.hasData, isFalse);
    expect(r.first, isNull);
  });

  test('road tax / insurance', () {
    expect(dateReport(null, now).level, MaintLevel.none);
    expect(dateReport(DateTime(2026, 3, 9), now).expired, isTrue);
    expect(dateReport(DateTime(2026, 3, 9), now).level, MaintLevel.bad);
    expect(dateReport(DateTime(2026, 3, 10), now).daysLeft, 0);
    expect(dateReport(DateTime(2026, 3, 10), now).level, MaintLevel.warn);
    expect(dateReport(DateTime(2026, 4, 9), now).level, MaintLevel.warn); // 30 天
    expect(dateReport(DateTime(2026, 4, 10), now).level, MaintLevel.ok);
  });

  test('fromMap tolerates missing / odd values; pending + last sync', () {
    final s = MaintenanceStatus.fromMap({
      'oilEveryKm': 5000,
      'oilEveryMon': 4.0,
      'oilDate': '2026-01-05',
      'oilSinceKm': 123.4,
      'roadTax': '',
      'updatedBy': 'phone',
      'updatedAt': DateTime(2026, 3, 10, 10),
      'carSyncedAt': DateTime(2026, 3, 10, 9),
    });
    expect(s.oilEveryKm, 5000);
    expect(s.oilEveryMon, 4);
    expect(s.oilDate, DateTime(2026, 1, 5));
    expect(s.roadTax, isNull);
    expect(s.pendingOnCar, isTrue);
    expect(s.lastCarSync, DateTime(2026, 3, 10, 9));
    final applied = MaintenanceStatus.fromMap({
      'updatedBy': 'phone',
      'updatedAt': DateTime(2026, 3, 10, 10),
      'appliedPhoneAt': DateTime(2026, 3, 10, 10),
    });
    expect(applied.pendingOnCar, isFalse);
    final empty = MaintenanceStatus.fromMap({'oilEveryKm': 'x', 'oilEveryMon': -1});
    expect(empty.oilEveryKm, 10000);
    expect(empty.oilEveryMon, 6);
    expect(empty.pendingOnCar, isFalse);
    expect(empty.lastCarSync, isNull);
    final car = MaintenanceStatus.fromMap({'updatedBy': 'car', 'updatedAt': DateTime(2026, 3, 1)});
    expect(car.lastCarSync, DateTime(2026, 3, 1));
  });
}
