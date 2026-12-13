import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'package:bezza_companion/services/frequent_places.dart';
import 'package:bezza_companion/services/place_search.dart';

class FakeRemote implements FrequentRemote {
  FakeRemote([this.doc]);
  Map<String, dynamic>? doc;
  int writes = 0;
  @override
  Future<Map<String, dynamic>?> read() async => doc;
  @override
  Future<void> write(Map<String, dynamic> data) async {
    writes++;
    doc = Map.of(data);
  }
}

void main() {
  var now = DateTime(2026, 12, 13, 10);
  setUp(() {
    SharedPreferences.setMockInitialValues({});
    now = DateTime(2026, 12, 13, 10);
  });

  PlaceResult place(String name, double lat, double lng, {String source = ''}) =>
      PlaceResult(name: name, address: 'KL', lat: lat, lng: lng, source: source);

  test('HERE 找到的永远记住，不随时间变淡；学到的打法下次直接出现', () async {
    final f = FrequentPlaces(clock: () => now);
    final p = place('Restoran Mama Love', 3.09, 101.69, source: 'HERE');
    await f.bump(p, 1, keep: true);
    await f.learn(p, 'mama lov');
    await f.bump(place('Other', 3.5, 101.9), 1);
    now = now.add(const Duration(days: 600));
    final mama = f.items.firstWhere((e) => e.name.contains('Mama'));
    expect(mama.keep, true);
    expect(f.weight(mama), greaterThan(1));
    expect(f.weight(f.items.firstWhere((e) => e.name == 'Other')), lessThan(0.01));
    expect(f.mine('mama lov').single.name, 'Restoran Mama Love');
    expect(f.mine('mama lov').single.source, '常去');
  });

  test('和车机合并：次数取大、永远记住有一边有就算、学到的打法两边都留', () async {
    final f = FrequentPlaces(clock: () => now);
    await f.bump(place('Mama', 3.0901, 101.6901), 1);
    await f.learn(place('Mama', 3.0901, 101.6901), 'mama');
    final t = now.millisecondsSinceEpoch;
    final r = FakeRemote({
      'items': [
        {'name': 'Restoran Mama Love', 'sub': 'KL', 'la': 3.09, 'ln': 101.69, 'n': 3, 't': t - 1000, 'k': 1, 'a': ['mama lov']},
        {'name': 'Old Shop', 'sub': '', 'la': 3.5, 'ln': 101.9, 'n': 2, 't': t - 5000, 'k': 0},
      ],
      'gone': [],
      'clr': 0,
    });
    await f.sync(r);
    expect(f.items.length, 2);
    final m = f.items.firstWhere((e) => e.name.contains('Mama'));
    expect(m.n, 3);
    expect(m.keep, true);
    expect(m.al.toSet(), {'mama', 'mama lov'});
    expect(r.writes, 1);
    await f.sync(r);
    expect(r.writes, 1);
  });

  test('删掉的不会被另一边加回来', () async {
    final f = FrequentPlaces(clock: () => now);
    final t = now.millisecondsSinceEpoch;
    final r = FakeRemote({
      'items': [
        {'name': 'Old Shop', 'sub': '', 'la': 3.5, 'ln': 101.9, 'n': 2, 't': t - 5000, 'k': 0},
      ],
      'gone': [],
      'clr': 0,
    });
    await f.sync(r);
    expect(f.items.length, 1);
    await f.forget(3.5, 101.9);
    now = now.add(const Duration(seconds: 5));
    await f.sync(r);
    expect(f.items, isEmpty);
    expect((r.doc!['items'] as List), isEmpty);
    expect((r.doc!['gone'] as List).length, 1);
  });
}
