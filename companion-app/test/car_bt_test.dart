import 'package:bezza_companion/services/car_bt.dart';
import 'package:bezza_companion/services/launch_links.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  const addr = 'AA:BB:CC:DD:EE:FF';
  const t0 = 1000000;
  final grace = carBtGrace.inMilliseconds;

  bool ask({
    String chosen = addr,
    bool on = false,
    int offAt = t0,
    int? alarmOffAt,
    int handled = 0,
    required int now,
  }) =>
      shouldNotifyParked(
        chosen: chosen,
        on: on,
        offAt: offAt,
        alarmOffAt: alarmOffAt ?? offAt,
        handledOffAt: handled,
        now: now,
      );

  group('address', () {
    test('case and spaces do not matter', () {
      expect(sameBtAddress(addr, 'aa:bb:cc:dd:ee:ff'), isTrue);
      expect(sameBtAddress(' $addr ', addr), isTrue);
    });

    test('different, empty or missing never match', () {
      expect(sameBtAddress(addr, 'AA:BB:CC:DD:EE:00'), isFalse);
      expect(sameBtAddress('', ''), isFalse);
      expect(sameBtAddress(null, null), isFalse);
      expect(sameBtAddress(addr, null), isFalse);
    });
  });

  group('debounce', () {
    test('grace is 45 seconds, like the head unit', () {
      expect(carBtGrace, const Duration(seconds: 45));
    });

    test('still disconnected after the grace: notify', () {
      expect(ask(now: t0 + grace), isTrue);
      expect(ask(now: t0 + grace + 600000), isTrue); // 闹钟晚到也照弹
    });

    test('alarm a little early still counts, much too early does not', () {
      expect(ask(now: t0 + grace - 2000), isTrue);
      expect(ask(now: t0 + 10000), isFalse);
    });

    test('reconnected within the grace: nothing', () {
      expect(ask(on: true, now: t0 + grace), isFalse);
    });

    test('flapped: the old alarm is ignored, the new one fires', () {
      const second = t0 + 20000;
      expect(ask(offAt: second, alarmOffAt: t0, now: t0 + grace), isFalse);
      expect(
          ask(offAt: second, alarmOffAt: second, now: second + grace), isTrue);
    });

    test('one notification per disconnect', () {
      expect(ask(handled: t0, now: t0 + grace), isFalse);
      expect(ask(offAt: t0 + 900000, handled: t0, now: t0 + 900000 + grace),
          isTrue);
    });

    test('no device chosen or never disconnected: nothing', () {
      expect(ask(chosen: '', now: t0 + grace), isFalse);
      expect(ask(chosen: '  ', now: t0 + grace), isFalse);
      expect(ask(offAt: 0, now: t0 + grace), isFalse);
    });
  });

  group('notification text', () {
    test('what the user asked for', () {
      expect('$parkingNotifyTitle$parkingNotifyBody', '已停好车？点这里记录停车位置');
    });
  });

  group('state from native', () {
    test('full map', () {
      final s = CarBtState.fromMap({
        'addr': addr,
        'name': 'Bezza Audio',
        'on': true,
        'onAt': 5,
        'offAt': 3,
        'known': true,
      });
      expect(s.chosen, isTrue);
      expect(s.on, isTrue);
      expect(s.onAt, 5);
      expect(s.summary, 'Bezza Audio · 在车上');
    });

    test('summary for each case', () {
      expect(const CarBtState().summary, '还没选');
      expect(const CarBtState(addr: addr, name: 'X').summary, 'X');
      expect(const CarBtState(addr: addr, name: 'X', known: true).summary,
          'X · 不在车上');
      expect(const CarBtState(addr: addr, known: true, on: true).summary,
          '未命名 · 在车上');
    });

    test('garbage reads as nothing chosen', () {
      expect(CarBtState.fromMap(null).chosen, isFalse);
      expect(CarBtState.fromMap('x').chosen, isFalse);
      expect(CarBtState.fromMap({'on': 'yes', 'offAt': 'x'}).on, isFalse);
    });
  });

  group('paired devices', () {
    test('sorted, cleaned, no duplicates', () {
      final l = BtDevice.listFrom([
        {'name': 'Zebra', 'addr': '11:11:11:11:11:11'},
        {'name': '', 'addr': '22:22:22:22:22:22'},
        {'name': 'bezza audio', 'addr': addr},
        {'name': 'dup', 'addr': addr.toLowerCase()},
        {'name': 'no address', 'addr': ''},
        'junk',
      ]);
      expect(l.map((d) => d.label).toList(), ['bezza audio', 'Zebra', '未命名']);
      expect(BtDevice.listFrom(null), isEmpty);
    });
  });

  group('launch event', () {
    test('share and route', () {
      final e = LaunchEvent.fromMap({'shared': ' KLCC ', 'route': 'parking'});
      expect(e.sharedText, 'KLCC');
      expect(e.route, LaunchEvent.parkingRoute);
      expect(e.isEmpty, isFalse);
    });

    test('nothing pending', () {
      expect(LaunchEvent.fromMap(null).isEmpty, isTrue);
      expect(
          LaunchEvent.fromMap({'shared': '  ', 'route': null}).isEmpty, isTrue);
      expect(LaunchEvent.fromMap({'shared': 5}).isEmpty, isTrue);
    });
  });
}
