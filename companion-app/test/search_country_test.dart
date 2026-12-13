import 'package:bezza_companion/services/search_country.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';

class FakeSetting implements SearchSettingRemote {
  FakeSetting([this.doc]);
  Map<String, dynamic>? doc;
  bool fail = false;

  @override
  Future<Map<String, dynamic>?> read() async {
    if (fail) throw Exception('offline');
    return doc;
  }

  @override
  Future<void> write(String country, int at) async =>
      doc = {'country': country, 'updatedAt': at};
}

void main() {
  setUp(() => SharedPreferences.setMockInitialValues({}));

  group('pointInLand', () {
    test('Malaysia keeps KL, JB, Penang, Kuching and drops the neighbours', () {
      expect(pointInLand('my', 3.14, 101.69), isTrue);
      expect(pointInLand('my', 1.49, 103.74), isTrue); // Johor Bahru
      expect(pointInLand('my', 5.41, 100.33), isTrue);
      expect(pointInLand('my', 1.55, 110.35), isTrue);
      expect(pointInLand('my', 1.30, 103.83), isFalse); // Singapore
      expect(pointInLand('my', 13.7, 100.5), isFalse); // Bangkok
      expect(pointInLand('my', 7.0, 100.47), isFalse); // Hat Yai
      expect(pointInLand('my', 4.89, 114.94), isFalse); // Bandar Seri Begawan
    });

    test('other choices', () {
      expect(pointInLand('sg', 1.30, 103.83), isTrue);
      expect(pointInLand('sg', 3.14, 101.69), isFalse);
      expect(pointInLand('th', 13.7, 100.5), isTrue);
      expect(pointInLand('id', -6.2, 106.8), isTrue);
      expect(pointInLand('all', 13.7, 100.5), isTrue);
      expect(pointInLand('nonsense', 3.14, 101.69), isTrue); // falls back to my
    });
  });

  group('SearchCountry', () {
    test('default is Malaysia', () async {
      final c = SearchCountry();
      await c.load();
      expect(c.key, 'my');
    });

    test('choose saves it and pushes it to the cloud', () async {
      final remote = FakeSetting();
      final c = SearchCountry();
      await c.choose('sg', remote);
      expect(c.key, 'sg');
      expect(remote.doc!['country'], 'sg');
      final again = SearchCountry();
      await again.load();
      expect(again.key, 'sg');
    });

    test('a newer cloud value (changed on the car) wins', () async {
      final c = SearchCountry();
      await c.choose('sg');
      final remote = FakeSetting({
        'country': 'th',
        'updatedAt': DateTime.now().millisecondsSinceEpoch + 5000,
      });
      await c.sync(remote);
      expect(c.key, 'th');
    });

    test('a newer phone value is pushed up', () async {
      final remote = FakeSetting({'country': 'th', 'updatedAt': 1});
      final c = SearchCountry();
      await c.choose('bn');
      await c.sync(remote);
      expect(remote.doc!['country'], 'bn');
    });

    test('offline sync changes nothing and does not throw', () async {
      final c = SearchCountry();
      await c.choose('sg');
      await c.sync(FakeSetting()..fail = true);
      expect(c.key, 'sg');
    });
  });
}
