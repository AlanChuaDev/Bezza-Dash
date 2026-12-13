import 'package:bezza_companion/services/place_search.dart';
import 'package:bezza_companion/services/saved_places.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';

class FakeRemote implements PlacesRemote {
  FakeRemote([List<SavedPlace> initial = const []]) {
    for (final p in initial) {
      docs[p.id] = p;
    }
  }

  final Map<String, SavedPlace> docs = {};
  bool failFetch = false;

  @override
  Future<List<SavedPlace>> fetch() async {
    if (failFetch) throw Exception('offline');
    return docs.values.toList();
  }

  @override
  Future<void> upsert(SavedPlace p) async => docs[p.id] = p;

  @override
  Future<void> delete(String id) async => docs.remove(id);
}

SavedPlace sp(String id, String name, double lat, double lng, int ms) =>
    SavedPlace(
      id: id,
      name: name,
      address: '',
      lat: lat,
      lng: lng,
      createdAt: DateTime.fromMillisecondsSinceEpoch(ms),
    );

const klcc = PlaceResult(name: 'KLCC', address: 'Kuala Lumpur', lat: 3.1579, lng: 101.7116);
const pavilion = PlaceResult(name: 'Pavilion', address: 'Bukit Bintang', lat: 3.1490, lng: 101.7134);

void main() {
  setUp(() => SharedPreferences.setMockInitialValues({}));

  group('SavedPlacesStore', () {
    test('add, persist and reload', () async {
      final a = SavedPlacesStore();
      final p = await a.add(klcc, name: '  公司 ');
      expect(p!.name, '公司');
      expect(a.places.length, 1);

      final b = SavedPlacesStore(); // fresh instance reads shared_preferences
      await b.load();
      expect(b.places.single.name, '公司');
      expect(b.places.single.lat, klcc.lat);
      expect(b.places.single.address, 'Kuala Lumpur');
    });

    test('the same spot cannot be saved twice', () async {
      final s = SavedPlacesStore();
      expect(await s.add(klcc), isNotNull);
      expect(await s.add(const PlaceResult(name: 'x', address: '', lat: 3.15791, lng: 101.71161)), isNull);
      expect(s.places.length, 1);
      expect(s.contains(klcc.lat, klcc.lng), isTrue);
      expect(s.contains(pavilion.lat, pavilion.lng), isFalse);
    });

    test('empty name falls back, rename and remove', () async {
      final s = SavedPlacesStore();
      final p = (await s.add(klcc, name: '   '))!;
      expect(p.name, '未命名地点');
      await s.rename(p.id, '家');
      expect(s.places.single.name, '家');
      await s.rename(p.id, '  '); // ignored
      expect(s.places.single.name, '家');
      await s.remove(p.id);
      expect(s.places, isEmpty);
      final again = SavedPlacesStore();
      await again.load();
      expect(again.places, isEmpty);
    });

    test('broken stored data does not crash', () async {
      SharedPreferences.setMockInitialValues({'saved_places_v1': 'not json'});
      final s = SavedPlacesStore();
      await s.load();
      expect(s.places, isEmpty);
      expect(s.loaded, isTrue);

      SharedPreferences.setMockInitialValues({
        'saved_places_v1':
            '[{"id":"1","name":"ok","lat":1.0,"lng":2.0,"createdAt":5},{"id":"2"},7]'
      });
      final t = SavedPlacesStore();
      await t.load();
      expect(t.places.map((p) => p.name), ['ok']);
    });

    test('notifies listeners', () async {
      final s = SavedPlacesStore();
      var n = 0;
      s.addListener(() => n++);
      await s.add(klcc);
      expect(n, greaterThan(0));
    });

    test('add and remove are mirrored to the cloud', () async {
      final remote = FakeRemote();
      final s = SavedPlacesStore(remote: remote);
      final p = (await s.add(klcc, name: '公司'))!;
      await Future<void>.delayed(Duration.zero);
      expect(remote.docs[p.id]!.name, '公司');
      await s.remove(p.id);
      await Future<void>.delayed(Duration.zero);
      expect(remote.docs, isEmpty);
    });

    test('sync merges the cloud list and pushes what it lacks', () async {
      final cloud = sp('c1', '家', 3.10, 101.60, 1000);
      final remote = FakeRemote([cloud]);
      final s = SavedPlacesStore(remote: remote);
      final mine = (await s.add(klcc, name: '公司'))!;
      await s.sync();
      await Future<void>.delayed(Duration.zero);
      expect(s.places.map((p) => p.name).toSet(), {'家', '公司'});
      expect(remote.docs.keys.toSet(), {'c1', mine.id});
    });

    test('a place deleted in the cloud (car) is dropped on the next sync', () async {
      final remote = FakeRemote([sp('c1', '家', 3.10, 101.60, 1000), sp('c2', '公司', 3.15, 101.70, 2000)]);
      final s = SavedPlacesStore(remote: remote);
      await s.sync();
      expect(s.places.length, 2);
      remote.docs.remove('c1'); // deleted on the car
      await s.sync();
      expect(s.places.map((p) => p.id), ['c2']);
    });

    test('a place added only on the phone is not mistaken for a deletion', () async {
      final remote = FakeRemote([sp('c1', '家', 3.10, 101.60, 1000)]);
      final s = SavedPlacesStore(remote: remote);
      await s.sync();
      await s.add(klcc, name: '公司');
      remote.docs.remove(s.places.firstWhere((p) => p.name == '公司').id); // push lost
      await s.sync();
      expect(s.places.map((p) => p.name).toSet(), {'家', '公司'});
    });

    test('sync offline keeps the local list', () async {
      final remote = FakeRemote()..failFetch = true;
      final s = SavedPlacesStore(remote: remote);
      await s.add(klcc);
      await s.sync(); // must not throw
      expect(s.places.length, 1);
    });
  });

  group('mergePlaces', () {
    test('union by id, same spot kept once (older wins)', () {
      final local = [sp('a', '家', 1, 1, 200), sp('l', 'L', 5, 5, 300)];
      final remote = [sp('b', '我家', 1.00001, 1.00001, 100), sp('r', 'R', 9, 9, 400)];
      final m = mergePlaces(local, remote);
      expect(m.merged.map((p) => p.id), ['b', 'l', 'r']);
      expect(m.toPush.map((p) => p.id), ['l']);
    });

    test('same id on both sides is not pushed again', () {
      final a = sp('a', 'x', 1, 1, 1);
      final m = mergePlaces([a], [a]);
      expect(m.merged.length, 1);
      expect(m.toPush, isEmpty);
    });
  });

  test('SavedPlace json round trip', () {
    final p = sp('1', '家', 3.1, 101.6, 12345);
    final q = SavedPlace.fromJson(p.toJson())!;
    expect(q.name, '家');
    expect(q.createdAt.millisecondsSinceEpoch, 12345);
    expect(SavedPlace.fromJson({'id': '', 'lat': 1, 'lng': 1}), isNull);
    expect(p.toPlaceResult().label, '家');
  });
}
