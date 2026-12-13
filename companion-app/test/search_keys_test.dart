import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'package:bezza_companion/services/place_search.dart';
import 'package:bezza_companion/services/search_keys.dart';

class FakeRemote implements SearchKeysRemote {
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
  final now = DateTime(2026, 12, 13, 10);
  String day() => '2026-12-13';
  String mon() => now.toUtc().toIso8601String().substring(0, 7);

  setUp(() => SharedPreferences.setMockInitialValues({}));

  test('密钥谁晚听谁的，并且推到云端', () async {
    final k = SearchKeys(clock: () => now);
    final r = FakeRemote({'tomtomKey': 'CAR_TT', 'hereKey': 'CAR_HERE', 'updatedAt': 5});
    await k.sync(r);
    expect(k.tomtomKey, 'CAR_TT');
    expect(k.hereKey, 'CAR_HERE');
    await k.setKeys('https://x/?key=PHONE_TT_123456', ' PH ERE ', r);
    expect(r.doc!['tomtomKey'], 'PHONE_TT_123456');
    expect(r.doc!['hereKey'], 'PHERE');
  });

  test('HERE 次数两边取大的，用完就不能再问', () async {
    final k = SearchKeys(clock: () => now);
    await k.setKeys('', 'h');
    final r = FakeRemote({
      'updatedAt': 1,
      'hereDay': day(),
      'hereDayN': 99,
      'hereMonth': mon(),
      'hereMonthN': 400,
    });
    await k.sync(r);
    expect(k.hereToday, 99);
    expect(k.canHere, true);
    await k.countHere(r);
    expect(k.hereToday, 100);
    expect(k.canHere, false);
    expect(r.doc!['hereDayN'], 100);
    expect(r.doc!['hereMonthN'], 401);
  });

  test('昨天的次数不算今天', () async {
    final k = SearchKeys(clock: () => now);
    await k.setKeys('', 'h');
    await k.sync(FakeRemote({
      'updatedAt': 1,
      'hereDay': '2026-12-12',
      'hereDayN': 100,
      'hereMonth': mon(),
      'hereMonthN': 100,
    }));
    expect(k.hereToday, 0);
    expect(k.canHere, true);
  });

  group('PlaceSearch', () {
    Map<String, dynamic> tt(String name) => {
          'results': [
            {
              'poi': {'name': name},
              'address': {'freeformAddress': 'Jalan Kuchai Lama, Kuala Lumpur'},
              'position': {'lat': 3.09, 'lon': 101.69}
            }
          ]
        };

    test('有 TomTom 密钥：TomTom 和 Photon 合并，HERE 不被问', () async {
      final k = SearchKeys(clock: () => now);
      await k.setKeys('ttkey1234567', 'h');
      final calls = <String>[];
      final s = PlaceSearch(
        keys: k,
        getJson: (u) async {
          calls.add(u.host);
          if (u.host == 'api.tomtom.com') return tt('Restoran Mama Love');
          if (u.host == 'photon.komoot.io') return {'features': []};
          return {};
        },
      );
      final r = await s.search('Restoran Mama Love');
      expect(r.single.name, 'Restoran Mama Love');
      expect(r.single.source, 'TomTom');
      expect(calls.contains('discover.search.hereapi.com'), false);
      expect(PlaceSearch.needsMore('Restoran Mama Love', r), false);
    });

    test('没找到：needsMore，按了才问 HERE 并记一次', () async {
      final k = SearchKeys(clock: () => now);
      await k.setKeys('', 'herekey');
      final r0 = FakeRemote();
      final s = PlaceSearch(
        keys: k,
        remote: r0,
        getJson: (u) async {
          if (u.host == 'discover.search.hereapi.com') {
            return {
              'items': [
                {
                  'title': 'Restoran Mama Love',
                  'position': {'lat': 3.09, 'lng': 101.69},
                  'address': {'label': 'Restoran Mama Love, Kuchai Lama'}
                }
              ]
            };
          }
          return {'features': [], 'results': []};
        },
      );
      final first = await s.search('Restoran Mama Love');
      expect(first, isEmpty);
      expect(PlaceSearch.needsMore('Restoran Mama Love', first), true);
      final h = await s.hereSearch('Restoran Mama Love');
      expect(h.single.source, 'HERE');
      expect(h.single.address, 'Kuchai Lama');
      expect(k.hereToday, 1);
      expect(r0.doc!['hereDayN'], 1);
    });

    test('额度用完不再问 HERE', () async {
      final k = SearchKeys(clock: () => now);
      await k.setKeys('', 'herekey');
      await k.sync(FakeRemote({
        'updatedAt': 1,
        'hereDay': day(),
        'hereDayN': 100,
        'hereMonth': mon(),
        'hereMonthN': 100,
      }));
      var asked = 0;
      final s = PlaceSearch(keys: k, getJson: (u) async {
        asked++;
        return {};
      });
      expect(() => s.hereSearch('x'), throwsA(isA<PlaceSearchException>()));
      expect(asked, 0);
    });
  });
}
