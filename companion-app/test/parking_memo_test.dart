import 'dart:io';

import 'package:bezza_companion/services/parking_memo.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';

void main() {
  late Directory tmp;
  var clock = DateTime(2026, 12, 14, 9, 0);

  ParkingMemoStore store() =>
      ParkingMemoStore(dir: () async => tmp.path, now: () => clock);

  File shot(String name, [String bytes = 'jpeg']) =>
      File('${tmp.path}/$name')..writeAsStringSync(bytes);

  List<String> photos() {
    final d = Directory('${tmp.path}/parking');
    if (!d.existsSync()) return [];
    return d.listSync().map((e) => e.uri.pathSegments.last).toList()..sort();
  }

  setUp(() {
    SharedPreferences.setMockInitialValues({});
    tmp = Directory.systemTemp.createTempSync('parking_memo_test');
    clock = DateTime(2026, 12, 14, 9, 0);
  });

  tearDown(() => tmp.deleteSync(recursive: true));

  group('note', () {
    test('save, reload, overwrite', () async {
      expect((await store().load()).isEmpty, isTrue);
      final m = await store().saveNote('  B2 · 红色柱子 ·\n电梯旁 ');
      expect(m.note, 'B2 · 红色柱子 · 电梯旁');
      expect(m.savedAt, clock);

      final again = await store().load(); // 新的实例也读得到
      expect(again.note, 'B2 · 红色柱子 · 电梯旁');
      expect(again.savedAt, clock);

      await store().saveNote('L3 A区');
      expect((await store().load()).note, 'L3 A区');
    });

    test('empty note deletes it', () async {
      await store().saveNote('B2');
      final m = await store().saveNote('   ');
      expect(m.isEmpty, isTrue);
      expect((await store().load()).isEmpty, isTrue);
      final prefs = await SharedPreferences.getInstance();
      expect(prefs.getKeys(), isEmpty);
    });

    test('too long is cut to the limit', () async {
      final m = await store().saveNote('柱' * 200);
      expect(m.note.length, ParkingMemo.maxNote);
    });

    test('broken stored data reads as empty', () async {
      SharedPreferences.setMockInitialValues({'parking_memo_v1': '{not json'});
      expect((await store().load()).isEmpty, isTrue);
      SharedPreferences.setMockInitialValues({'parking_memo_v1': '[1,2]'});
      expect((await store().load()).isEmpty, isTrue);
    });
  });

  group('photo', () {
    test('copied into the private folder and found again', () async {
      final m = await store().savePhoto(shot('cam.jpg', 'first'));
      expect(m.photo, isNotEmpty);
      expect(photos(), [m.photo]);
      final f = await store().photoFile(await store().load());
      expect(f!.readAsStringSync(), 'first');
    });

    test('retake replaces the old file', () async {
      final a = await store().savePhoto(shot('a.jpg', 'first'));
      clock = clock.add(const Duration(minutes: 1));
      final b = await store().savePhoto(shot('b.jpg', 'second'));
      expect(b.photo, isNot(a.photo));
      expect(photos(), [b.photo]);
      expect((await store().photoFile(b))!.readAsStringSync(), 'second');
    });

    test('delete photo keeps the note; delete note keeps the photo', () async {
      await store().saveNote('B2');
      await store().savePhoto(shot('a.jpg'));
      var m = await store().removePhoto();
      expect(m.note, 'B2');
      expect(m.photo, isEmpty);
      expect(photos(), isEmpty);

      m = await store().savePhoto(shot('b.jpg'));
      m = await store().saveNote('');
      expect(m.note, isEmpty);
      expect(photos(), [m.photo]);
    });

    test('clear removes everything', () async {
      await store().saveNote('B2');
      await store().savePhoto(shot('a.jpg'));
      await store().clear();
      expect((await store().load()).isEmpty, isTrue);
      expect(photos(), isEmpty);
    });

    test('file gone from disk: no photo, no crash', () async {
      final m = await store().savePhoto(shot('a.jpg'));
      File('${tmp.path}/parking/${m.photo}').deleteSync();
      expect(await store().photoFile(m), isNull);
    });

    test('no storage folder: error, old record untouched', () async {
      await store().saveNote('B2');
      final s = ParkingMemoStore(dir: () async => null, now: () => clock);
      await expectLater(
          s.savePhoto(shot('a.jpg')), throwsA(isA<FileSystemException>()));
      expect((await s.load()).note, 'B2');
      expect(await s.photoFile(const ParkingMemo(photo: 'x.jpg')), isNull);
    });
  });

  group('stale', () {
    final saved = DateTime(2026, 12, 14, 9, 0);
    final memo = ParkingMemo(note: 'B2', savedAt: saved);

    test('written around the time the car parked: current', () {
      expect(memo.isStale(parkedAt: saved.subtract(const Duration(hours: 3))),
          isFalse);
      expect(memo.isStale(parkedAt: saved.add(const Duration(minutes: 5))),
          isFalse);
    });

    test('car parked again much later: from last time', () {
      expect(
          memo.isStale(parkedAt: saved.add(const Duration(hours: 2))), isTrue);
    });

    test('car driving long after the memo: from last time', () {
      expect(memo.isStale(drivingAt: saved.add(const Duration(minutes: 40))),
          isTrue);
      expect(memo.isStale(drivingAt: saved.add(const Duration(minutes: 2))),
          isFalse);
    });

    test('nothing to compare, or nothing saved', () {
      expect(memo.isStale(), isFalse);
      expect(const ParkingMemo().isStale(parkedAt: DateTime(2030)), isFalse);
    });
  });
}
