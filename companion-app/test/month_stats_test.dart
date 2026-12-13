import 'package:bezza_companion/models/fuel_record.dart';
import 'package:bezza_companion/models/month_stats.dart';
import 'package:bezza_companion/models/trip.dart';
import 'package:flutter_test/flutter_test.dart';

FuelRecord fill(String id, DateTime d, double liters, double odo,
        {double price = 2.0, bool full = true}) =>
    FuelRecord(
      id: id,
      date: d,
      station: 's',
      liters: liters,
      pricePerLiter: price,
      total: liters * price,
      odometerKm: odo,
      fullTank: full,
    );

Trip trip(DateTime d, double km, double litres) => Trip(
      id: '${d.millisecondsSinceEpoch}',
      startAddress: '',
      endAddress: '',
      date: d,
      distanceKm: km,
      durationMinutes: 30,
      fuelUsedLitres: litres,
    );

void main() {
  final now = DateTime(2026, 12, 13);

  test('six months, oldest first, ending with this month', () {
    final s = computeMonthlyStats(trips: const [], records: const [], now: now);
    expect(s.map((m) => '${m.year}-${m.month}'),
        ['2026-7', '2026-8', '2026-9', '2026-10', '2026-11', '2026-12']);
    expect(s.every((m) => m.isEmpty), isTrue);
  });

  test('crosses the year boundary', () {
    final s = computeMonthlyStats(
        trips: const [], records: const [], now: DateTime(2026, 2, 3), months: 4);
    expect(s.map((m) => '${m.year}-${m.month}'),
        ['2025-11', '2025-12', '2026-1', '2026-2']);
  });

  test('fuel spent, km from trips, cost per km', () {
    final s = computeMonthlyStats(
      now: now,
      trips: [
        trip(DateTime(2026, 12, 2), 40, 3),
        trip(DateTime(2026, 12, 9), 60, 5),
        trip(DateTime(2026, 11, 9), 100, 7),
      ],
      records: [
        fill('a', DateTime(2026, 11, 20), 30, 1000),
        fill('b', DateTime(2026, 12, 8), 35, 1500, price: 2.0),
      ],
    );
    final dec = s.last;
    expect(dec.fuelSpent, closeTo(70, 1e-9));
    expect(dec.fills, 1);
    expect(dec.tripCount, 2);
    expect(dec.km, 100);
    expect(dec.costPerKm, closeTo(0.7, 1e-9));
    // full-tank method wins over the trips' own estimate: 35 L / 500 km
    expect(dec.lPer100Km, closeTo(7.0, 1e-9));
    final nov = s[s.length - 2];
    expect(nov.km, 100);
    expect(nov.lPer100Km, closeTo(7.0, 1e-9)); // from trips: 7 L / 100 km
  });

  test('without trips the km between full tanks is used', () {
    final s = computeMonthlyStats(
      now: now,
      trips: const [],
      records: [
        fill('a', DateTime(2026, 11, 20), 30, 1000),
        fill('b', DateTime(2026, 12, 8), 40, 1500),
      ],
    );
    expect(s.last.km, 500);
    expect(s.last.lPer100Km, closeTo(8.0, 1e-9));
    expect(s.last.costPerKm, closeTo(80 / 500, 1e-9));
  });

  test('no distance: cost per km and consumption stay null', () {
    final s = computeMonthlyStats(
      now: now,
      trips: const [],
      records: [fill('a', DateTime(2026, 12, 8), 40, 1500)],
    );
    expect(s.last.fuelSpent, 80);
    expect(s.last.km, 0);
    expect(s.last.costPerKm, isNull);
    expect(s.last.lPer100Km, isNull);
  });
}
