import 'package:flutter_test/flutter_test.dart';
import 'package:bezza_companion/models/fuel_record.dart';
import 'package:bezza_companion/models/fuel_stats.dart';
import 'package:bezza_companion/services/station_finder.dart';

FuelRecord rec(
  String id,
  DateTime date,
  double liters, {
  double? odo,
  bool full = true,
  double price = 2.0,
}) =>
    FuelRecord(
      id: id,
      date: date,
      station: 's',
      liters: liters,
      pricePerLiter: price,
      total: liters * price,
      odometerKm: odo,
      fullTank: full,
    );

void main() {
  group('computeConsumption (full-tank method)', () {
    test('two full tanks: litres of the later fill / km x 100', () {
      final c = computeConsumption([
        rec('a', DateTime(2026, 11, 1), 30, odo: 1000),
        rec('b', DateTime(2026, 11, 10), 28, odo: 1400),
      ]);
      expect(c.keys, ['b']);
      expect(c['b']!.km, 400);
      expect(c['b']!.liters, 28);
      expect(c['b']!.lPer100Km, closeTo(7.0, 1e-9));
      expect(c['b']!.rmPerKm, closeTo(56 / 400, 1e-9));
    });

    test('partial fills are added to the next full fill', () {
      final c = computeConsumption([
        rec('a', DateTime(2026, 11, 1), 30, odo: 1000),
        rec('p', DateTime(2026, 11, 5), 10, odo: 1150, full: false),
        rec('b', DateTime(2026, 11, 10), 20, odo: 1400),
      ]);
      expect(c['b']!.liters, 30);
      expect(c['b']!.lPer100Km, closeTo(7.5, 1e-9));
      expect(c.containsKey('p'), isFalse);
    });

    test('input order does not matter', () {
      final c = computeConsumption([
        rec('b', DateTime(2026, 11, 10), 28, odo: 1400),
        rec('a', DateTime(2026, 11, 1), 30, odo: 1000),
      ]);
      expect(c['b']!.lPer100Km, closeTo(7.0, 1e-9));
    });

    test('missing or non-increasing odometer is ignored', () {
      final c = computeConsumption([
        rec('a', DateTime(2026, 11, 1), 30, odo: 1000),
        rec('b', DateTime(2026, 11, 5), 28), // no odometer: chain restarts
        rec('c', DateTime(2026, 11, 8), 28, odo: 1500), // new reference
        rec('d', DateTime(2026, 11, 12), 28, odo: 1500), // not increasing
        rec('e', DateTime(2026, 11, 20), 30, odo: 1900),
      ]);
      expect(c.keys, ['e']);
      expect(c['e']!.lPer100Km, closeTo(7.5, 1e-9));
    });

    test('partial fills before the first full tank are ignored', () {
      final c = computeConsumption([
        rec('p', DateTime(2026, 10, 1), 10, odo: 800, full: false),
        rec('a', DateTime(2026, 11, 1), 30, odo: 1000),
        rec('b', DateTime(2026, 11, 10), 28, odo: 1400),
      ]);
      expect(c['b']!.liters, 28);
    });

    test('empty and single record give nothing', () {
      expect(computeConsumption([]), isEmpty);
      expect(
          computeConsumption([rec('a', DateTime(2026, 11, 1), 30, odo: 1000)]),
          isEmpty);
    });
  });

  group('summarizeMonth', () {
    test('totals and weighted average for one month', () {
      final all = [
        rec('a', DateTime(2026, 10, 25), 30, odo: 1000),
        rec('b', DateTime(2026, 11, 3), 28, odo: 1400),
        rec('c', DateTime(2026, 11, 20), 32, odo: 1900),
      ];
      final c = computeConsumption(all);
      final s = summarizeMonth(all, c, 2026, 11);
      expect(s.fills, 2);
      expect(s.liters, 60);
      expect(s.spent, closeTo(120, 1e-9));
      expect(s.lPer100Km, closeTo(60 / 900 * 100, 1e-9));
      expect(s.rmPerKm, closeTo(120 / 900, 1e-9));
      final empty = summarizeMonth(all, c, 2026, 9);
      expect(empty.fills, 0);
      expect(empty.lPer100Km, isNull);
    });
  });

  group('parseOverpass', () {
    const body = '''
{"elements":[
 {"type":"node","lat":3.1010,"lon":101.6000,"tags":{"name":"Petron SS2"}},
 {"type":"way","center":{"lat":3.1011,"lon":101.6001},"tags":{"name":"Petron SS2"}},
 {"type":"node","lat":3.1050,"lon":101.6000,"tags":{"brand":"Shell"}},
 {"type":"node","lat":3.1100,"lon":101.6000,"tags":{"operator":"Caltex Co"}},
 {"type":"node","lat":3.0900,"lon":101.6000,"tags":{}},
 {"type":"relation","tags":{"name":"no position"}}
]}''';

    test('names, ways, distance order and de-duplication', () {
      final r = StationFinder.parseOverpass(body, 3.1, 101.6);
      expect(r.map((s) => s.name).toList(),
          ['Petron SS2', 'Shell', 'Caltex Co', '加油站']);
      expect(r.first.distanceM, lessThan(150));
      for (var i = 1; i < r.length; i++) {
        expect(r[i].distanceM, greaterThanOrEqualTo(r[i - 1].distanceM));
      }
    });

    test('bad payload gives an empty list', () {
      expect(StationFinder.parseOverpass('{"foo":1}', 3.1, 101.6), isEmpty);
    });
  });
}
