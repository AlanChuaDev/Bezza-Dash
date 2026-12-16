import 'package:bezza_companion/services/car_bt.dart';
import 'package:bezza_companion/services/car_location.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  final t0 = DateTime(2026, 12, 16, 8, 0, 0);
  CarLocation car({bool parked = false, DateTime? updatedAt}) => CarLocation(lat: 3.1, lng: 101.6, speedMps: 10, updatedAt: updatedAt ?? t0, parked: parked);
  CarBtState bt({bool on = false, int? offAt, bool known = true, String addr = 'AA:BB'}) =>
      CarBtState(addr: addr, name: 'car', on: on, known: known, offAt: offAt ?? t0.millisecondsSinceEpoch);

  test('蓝牙断开满 20 秒、车机还说在开 → 显示已停车，停车时间 = 断开那一刻', () {
    final c = car().withBtOff(bt(), t0.add(const Duration(seconds: 25)));
    expect(c.parked, true);
    expect(c.parkedAt, t0);
    expect(c.statusAt(t0.add(const Duration(seconds: 25))), CarStatus.parked);
  });

  test('断开不到 20 秒（蓝牙抖一下）不算', () {
    expect(car().withBtOff(bt(), t0.add(const Duration(seconds: 10))).parked, false);
  });

  test('蓝牙连着 / 没选 / 还不确定 → 不改', () {
    final now = t0.add(const Duration(minutes: 5));
    expect(car().withBtOff(bt(on: true), now).parked, false);
    expect(car().withBtOff(bt(addr: ''), now).parked, false);
    expect(car().withBtOff(bt(known: false), now).parked, false);
  });

  test('断开以后车机还在传位置（超过 2 分钟）→ 其实还在开，不改', () {
    final u = t0.add(const Duration(minutes: 3));
    expect(car(updatedAt: u).withBtOff(bt(), u.add(const Duration(seconds: 5))).parked, false);
  });

  test('车机已经说停了 → 原样', () {
    final c = car(parked: true);
    expect(identical(c.withBtOff(bt(), t0.add(const Duration(minutes: 5))), c), true);
  });
}
