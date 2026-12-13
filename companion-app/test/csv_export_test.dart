import 'package:bezza_companion/models/fuel_record.dart';
import 'package:bezza_companion/models/maintenance_status.dart';
import 'package:bezza_companion/models/trip.dart';
import 'package:bezza_companion/screens/export_screen.dart';
import 'package:bezza_companion/services/csv_export.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

Trip trip(String id, DateTime d,
        {String from = 'A', String to = 'B', double km = 10}) =>
    Trip(
      id: id,
      startAddress: from,
      endAddress: to,
      date: d,
      distanceKm: km,
      durationMinutes: 20,
      fuelUsedLitres: 0.8,
      costRM: 1.6,
    );

void main() {
  group('csvCell', () {
    test('plain text and numbers are left alone', () {
      expect(csvCell('Petronas'), 'Petronas');
      expect(csvCell(12.5), '12.5');
      expect(csvCell(null), '');
      expect(csvCell('加油站'), '加油站');
    });

    test('comma, quote and line breaks are wrapped in quotes', () {
      expect(csvCell('Jalan A, KL'), '"Jalan A, KL"');
      expect(csvCell('say "hi"'), '"say ""hi"""');
      expect(csvCell('line1\nline2'), '"line1\nline2"');
      expect(csvCell('a\r\nb'), '"a\r\nb"');
    });

    test('formula starters are neutralised', () {
      expect(csvCell('=SUM(A1)'), "'=SUM(A1)");
      expect(csvCell('+60123'), "'+60123");
      expect(csvCell('@home'), "'@home");
      // a negative NUMBER stays a number
      expect(csvCell(-3), '-3');
    });
  });

  group('buildCsv', () {
    test('BOM first, CRLF between rows', () {
      final s = buildCsv(['a', 'b'], [
        [1, 'x,y'],
        [2, null],
      ]);
      expect(s.startsWith(csvBom), isTrue);
      expect(s, '${csvBom}a,b\r\n1,"x,y"\r\n2,\r\n');
    });

    test('BOM can be left out', () {
      expect(buildCsv(['a'], [], bom: false), 'a\r\n');
    });

    test('utf-8 bytes start with EF BB BF', () {
      final b = csvBytes(buildCsv(['日期'], []));
      expect(b.take(3), [0xEF, 0xBB, 0xBF]);
    });
  });

  group('tripsCsv / fuelCsv', () {
    test('escapes addresses and sorts oldest first', () {
      final csv = tripsCsv([
        trip('2', DateTime(2026, 12, 5, 9, 30), from: 'Home, "No.1"', to: 'Office\nKL'),
        trip('1', DateTime(2026, 12, 1, 8, 0)),
      ]);
      final lines = csv.split('\r\n');
      expect(lines[0], contains('日期时间'));
      expect(lines[1], startsWith('2026-12-01 08:00,A,B,10.00,20'));
      expect(csv, contains('"Home, ""No.1"""'));
      expect(csv, contains('"Office\nKL"'));
      expect(csv.endsWith('\r\n'), isTrue);
    });

    test('date range is inclusive of both whole days', () {
      final list = [
        trip('a', DateTime(2026, 11, 30, 23, 59)),
        trip('b', DateTime(2026, 12, 1, 0, 0)),
        trip('c', DateTime(2026, 12, 31, 23, 59)),
        trip('d', DateTime(2027, 1, 1, 0, 0)),
      ];
      final csv = tripsCsv(list, from: DateTime(2026, 12, 1), to: DateTime(2026, 12, 31));
      expect(csv.split('\r\n').length, 4); // header + 2 rows + trailing ''
    });

    test('fuel records', () {
      final csv = fuelCsv([
        FuelRecord(
          id: '1',
          date: DateTime(2026, 12, 3, 18, 5),
          station: 'Shell, Bangsar',
          liters: 30,
          pricePerLiter: 2.05,
          total: 61.5,
          odometerKm: 12345.6,
          fullTank: false,
          source: 'car',
        ),
      ]);
      expect(csv.split('\r\n')[1],
          '2026-12-03 18:05,"Shell, Bangsar",30.00,2.05,61.50,12346,否,车机');
    });
  });

  test('maintenanceCsv lists oil, road tax and insurance', () {
    final s = MaintenanceStatus(
      oilEveryKm: 10000,
      oilEveryMon: 6,
      oilDate: DateTime(2026, 6, 1),
      oilSinceKm: 4000,
      roadTax: DateTime(2027, 1, 10),
    );
    final lines = maintenanceCsv(s, DateTime(2026, 12, 13)).split('\r\n');
    expect(lines[1], startsWith('机油,2026-06-01,2026-12-01,'));
    expect(lines[1], contains('每 10000 公里 / 每 6 个月'));
    expect(lines[2], startsWith('路税,,2027-01-10,'));
    expect(lines[3], startsWith('保险,,,'));
  });

  group('rangeDays', () {
    final now = DateTime(2026, 12, 13);
    test('quick ranges', () {
      expect(rangeDays(ExportRange.all, now), (null, null));
      expect(rangeDays(ExportRange.thisMonth, now),
          (DateTime(2026, 12, 1), DateTime(2026, 12, 31)));
      expect(rangeDays(ExportRange.last3Months, now),
          (DateTime(2026, 10, 1), DateTime(2026, 12, 31)));
      expect(rangeDays(ExportRange.thisYear, now),
          (DateTime(2026, 1, 1), DateTime(2026, 12, 31)));
    });

    test('custom', () {
      final r = DateTimeRange(start: DateTime(2026, 3, 1), end: DateTime(2026, 3, 9));
      expect(rangeDays(ExportRange.custom, now, custom: r),
          (DateTime(2026, 3, 1), DateTime(2026, 3, 9)));
    });
  });
}
