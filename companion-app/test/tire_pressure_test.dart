import 'package:flutter_test/flutter_test.dart';
import 'package:bezza_companion/models/tire_pressure.dart';

void main() {
  final now = DateTime(2026, 3, 10, 12);

  test('fromMap reads what the car writes (REST ints and doubles, FL FR RL RR)', () {
    final s = TirePressureSnapshot.fromMap({
      'pressuresPsi': {'FL': 33, 'FR': 33.5, 'RR': 26.0},
      'temperaturesC': {'FL': 32},
      'lowPsi': 30,
      'highPsi': 42,
      'recordedAt': DateTime(2026, 3, 10, 11, 50),
    });
    expect(s.psi('FL'), 33);
    expect(s.psi('FR'), 33.5);
    expect(s.psi('RL'), isNull);
    expect(s.tempC('FL'), 32);
    expect(s.tempC('FR'), isNull);
    expect(s.hasData, isTrue);
    expect(s.isStale(now), isFalse);
  });

  test('levels follow the car thresholds', () {
    final s = TirePressureSnapshot.fromMap({
      'pressuresPsi': {'FL': 36, 'FR': 29.9, 'RL': 23.9, 'RR': 42.5},
      'lowPsi': 30,
      'highPsi': 42,
      'recordedAt': now,
    });
    expect(s.level('FL'), TireLevel.ok);
    expect(s.level('FR'), TireLevel.low);
    expect(s.level('RL'), TireLevel.veryLow);
    expect(s.level('RR'), TireLevel.high);
    final custom = TirePressureSnapshot.fromMap({
      'pressuresPsi': {'FL': 31},
      'lowPsi': 32,
      'highPsi': 40,
      'recordedAt': now,
    });
    expect(custom.level('FL'), TireLevel.low);
    expect(custom.level('RR'), TireLevel.none);
  });

  test('stale after 30 minutes', () {
    final fresh = TirePressureSnapshot(recordedAt: now.subtract(const Duration(minutes: 30)), pressuresPsi: const {'FL': 33});
    final old = TirePressureSnapshot(recordedAt: now.subtract(const Duration(minutes: 31)), pressuresPsi: const {'FL': 33});
    expect(fresh.isStale(now), isFalse);
    expect(old.isStale(now), isTrue);
  });

  test('missing or broken fields fall back safely', () {
    final s = TirePressureSnapshot.fromMap({'pressuresPsi': {'FL': 'x', 'FR': null}, 'lowPsi': 50, 'highPsi': 40});
    expect(s.hasData, isFalse);
    expect(s.lowPsi, 30);
    expect(s.highPsi, 42);
    expect(s.isStale(now), isTrue); // 没有 recordedAt = 很旧
    expect(TirePressureSnapshot.fromMap({}).hasData, isFalse);
  });
}
