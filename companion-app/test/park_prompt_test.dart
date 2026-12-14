import 'package:bezza_companion/services/car_bt.dart';
import 'package:bezza_companion/services/car_location.dart';
import 'package:bezza_companion/services/launch_links.dart';
import 'package:bezza_companion/services/park_prompt.dart';
import 'package:bezza_companion/services/reminder_service.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';

void main() {
  final parkedAt = DateTime(2026, 12, 14, 18, 5);
  final key = parkedAt.millisecondsSinceEpoch;
  final now = parkedAt.add(const Duration(minutes: 15));

  Map<String, dynamic> loc({bool parked = true, DateTime? at, Object? prompt}) => {
        'lat': 3.139,
        'lng': 101.6869,
        'parked': parked,
        if (at != null) 'parkedAt': at,
        if (prompt != null) 'parkPromptAt': prompt,
      };

  ParkPromptDecision decide({
    Map<String, dynamic>? m,
    int car = 0,
    int link = 0,
    int bt = 0,
    int last = 0,
    DateTime? t,
  }) {
    final l = m ?? loc(at: parkedAt);
    return decideParkPrompt(
      loc: CarLocation.fromMap(l),
      carPromptAt: car == 0 ? parkPromptAtFrom(l) : car,
      linkOpenedAt: link,
      phoneBtAt: bt,
      lastKey: last,
      now: t ?? now,
    );
  }

  group('deep link', () {
    test('parse bezza://parking', () {
      expect(parseParkingLink('bezza://parking?at=$key'), key);
      expect(parseParkingLink(' BEZZA://parking '), 0);
      expect(parseParkingLink('bezza://parking?at=abc'), 0);
      expect(parseParkingLink('bezza:parking?at=5'), 5);
      expect(parseParkingLink('bezza://trips'), isNull);
      expect(parseParkingLink('https://parking'), isNull);
      expect(parseParkingLink(''), isNull);
      expect(parseParkingLink(null), isNull);
    });

    test('build link', () {
      expect(parkingLink(key), 'bezza://parking?at=$key');
      expect(parkingLink(), 'bezza://parking');
      expect(parseParkingLink(parkingLink(key)), key);
    });

    test('launch event from link (ntfy click / notification payload)', () {
      final e = LaunchEvent.fromMap({'link': 'bezza://parking?at=$key'});
      expect(e.route, LaunchEvent.parkingRoute);
      expect(e.parkAt, key);
      expect(e.isEmpty, isFalse);
      final other = LaunchEvent.fromMap({'link': 'bezza://nope'});
      expect(other.isEmpty, isTrue);
      final old = LaunchEvent.fromMap({'route': 'parking'});
      expect(old.route, LaunchEvent.parkingRoute);
      expect(old.parkAt, 0);
    });
  });

  group('decide', () {
    test('new parking, nobody reminded: notify with time and link', () {
      final d = decide();
      expect(d.notify, isTrue);
      expect(d.key, key);
      expect(d.title, parkingNotifyTitle);
      expect(d.body, '$parkingNotifyBody（${formatClock(parkedAt, now)} 停的）');
      expect(d.payload, 'bezza://parking?at=$key');
    });

    test('not parked / no time: nothing', () {
      expect(decide(m: loc(parked: false, at: parkedAt)).notify, isFalse);
      expect(decide(m: loc(parked: false, at: parkedAt)).key, 0);
      expect(decide(m: loc()).notify, isFalse);
      expect(decideParkPrompt(loc: null, carPromptAt: 0, linkOpenedAt: 0, phoneBtAt: 0, lastKey: 0, now: now).notify,
          isFalse);
    });

    test('car already sent ntfy for this parking (prompt just before parkedAt)', () {
      final prompt = key - 33000; // 12 s after disconnect vs 45 s
      expect(decide(m: loc(at: parkedAt, prompt: prompt)).notify, isFalse);
      expect(decide(m: loc(at: parkedAt, prompt: '$prompt')).notify, isFalse);
      expect(decide(m: loc(at: parkedAt, prompt: key + 600000)).notify, isFalse);
    });

    test('prompt from an older parking does not count', () {
      final old = key - const Duration(hours: 5).inMilliseconds;
      expect(decide(m: loc(at: parkedAt, prompt: old)).notify, isTrue);
      expect(decide(link: old).notify, isTrue);
    });

    test('link opened / phone bluetooth reminded: skip', () {
      expect(decide(link: key - 20000).notify, isFalse);
      expect(decide(bt: key + 1000).notify, isFalse);
    });

    test('same parking only once', () {
      expect(decide(last: key).notify, isFalse);
      expect(decide(last: key - 1).notify, isTrue);
    });

    test('too old: skip but still remembered', () {
      final d = decide(t: parkedAt.add(const Duration(hours: 4)));
      expect(d.notify, isFalse);
      expect(d.key, key);
    });
  });

  group('background check', () {
    setUp(() => SharedPreferences.setMockInitialValues({}));

    test('notifies once per parking, content and payload', () async {
      final shown = <List<Object>>[];
      Future<void> show(int id, String t, String b, String p) async => shown.add([id, t, b, p]);
      expect(await ReminderService.checkParking(loc(at: parkedAt), now, show: show), 1);
      expect(await ReminderService.checkParking(loc(at: parkedAt), now, show: show), 0);
      expect(shown, hasLength(1));
      expect(shown.first[0], parkPromptNotifyId);
      expect(shown.first[1], '已停好车？');
      expect((shown.first[2] as String).startsWith('点这里记录停车位置'), isTrue);
      expect(shown.first[3], 'bezza://parking?at=$key');

      // next parking later: notify again
      final next = parkedAt.add(const Duration(hours: 2));
      expect(await ReminderService.checkParking(loc(at: next), next.add(const Duration(minutes: 1)), show: show), 1);
      expect(shown, hasLength(2));
    });

    test('ntfy link already opened: no duplicate', () async {
      await ParkPromptStore.markLinkOpened(key - 30000);
      var n = 0;
      Future<void> show(int id, String t, String b, String p) async => n++;
      expect(await ReminderService.checkParking(loc(at: parkedAt), now, show: show), 0);
      expect(n, 0);
    });

    test('car wrote parkPromptAt: no duplicate', () async {
      var n = 0;
      Future<void> show(int id, String t, String b, String p) async => n++;
      expect(await ReminderService.checkParking(loc(at: parkedAt, prompt: key - 33000), now, show: show), 0);
      expect(n, 0);
    });

    test('phone bluetooth (native) already reminded: no duplicate', () async {
      SharedPreferences.setMockInitialValues({ParkPromptStore.kPhoneBtAt: key - 40000});
      var n = 0;
      Future<void> show(int id, String t, String b, String p) async => n++;
      expect(await ReminderService.checkParking(loc(at: parkedAt), now, show: show), 0);
      expect(n, 0);
    });

    test('no location doc: nothing', () async {
      var n = 0;
      Future<void> show(int id, String t, String b, String p) async => n++;
      expect(await ReminderService.checkParking(null, now, show: show), 0);
      expect(n, 0);
    });
  });
}
