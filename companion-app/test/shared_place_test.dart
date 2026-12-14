import 'package:bezza_companion/services/shared_place.dart';
import 'package:flutter_test/flutter_test.dart';

/// 假的短链：记下被问了哪些网址，回预先准备好的结果。
class FakeResolver {
  FakeResolver(this.answers);
  final Map<String, ResolvedLink?> answers;
  final List<String> asked = [];
  bool fail = false;

  Future<ResolvedLink?> call(Uri url) async {
    asked.add(url.toString());
    if (fail) throw Exception('offline');
    return answers[url.toString()];
  }
}

Future<SharedPlace?> parse(String text, [FakeResolver? r]) =>
    resolveSharedText(text, resolver: (r ?? FakeResolver({})).call);

void main() {
  group('google maps links', () {
    test('place link with @lat,lng', () async {
      final p = await parse(
          'https://www.google.com/maps/place/Pavilion+Kuala+Lumpur/@3.1490,101.7134,17z');
      expect(p!.name, 'Pavilion Kuala Lumpur');
      expect(p.lat, closeTo(3.1490, 1e-9));
      expect(p.lng, closeTo(101.7134, 1e-9));
    });

    test('the pin (!3d!4d) wins over the viewport (@)', () async {
      final p = await parse(
          'https://www.google.com/maps/place/KLCC/@3.2000,101.6000,15z/data=!3m1!4b1!4m6!3m5!1s0x31cc:0x9e!8m2!3d3.1579!4d101.7116!16s');
      expect(p!.name, 'KLCC');
      expect(p.lat, closeTo(3.1579, 1e-9));
      expect(p.lng, closeTo(101.7116, 1e-9));
    });

    test('percent-encoded Chinese name, address split off', () async {
      final p = await parse(
          'https://www.google.com/maps/place/%E8%8C%A8%E5%8E%82%E8%A1%97,+Kuala+Lumpur/@3.1440,101.6970,17z');
      expect(p!.name, '茨厂街');
      expect(p.address, 'Kuala Lumpur');
      expect(p.hasCoords, isTrue);
    });

    test('q=lat,lng and query=lat,lng', () async {
      final a = await parse('https://maps.google.com/?q=3.1579,101.7116');
      expect(a!.lat, closeTo(3.1579, 1e-9));
      expect(a.name, sharedPlaceFallbackName);
      final b = await parse(
          'https://www.google.com/maps/search/?api=1&query=3.1579%2C101.7116');
      expect(b!.lng, closeTo(101.7116, 1e-9));
      final c =
          await parse('https://maps.google.com/maps?q=loc:3.1579,101.7116');
      expect(c!.lat, closeTo(3.1579, 1e-9));
    });

    test('negative coordinates', () async {
      final p = await parse(
          'https://www.google.com/maps/place/Sydney/@-33.8688,151.2093,12z');
      expect(p!.lat, closeTo(-33.8688, 1e-9));
    });

    test('place link without coordinates gives a name only', () async {
      final p = await parse(
          'https://www.google.com/maps/place/Pavilion+Kuala+Lumpur,+168,+Jln+Bukit+Bintang/data=!4m2!3m1!1s0x31cc:0x9e');
      expect(p!.hasCoords, isFalse);
      expect(p.name, 'Pavilion Kuala Lumpur');
      expect(p.address, '168, Jln Bukit Bintang');
    });

    test('name from the shared text beats the name in the link', () async {
      final p = await parse(
          '我的最爱茶室\nhttps://www.google.com/maps/place/Kedai+Kopi/@3.1,101.6,17z');
      expect(p!.name, '我的最爱茶室');
      expect(p.lat, closeTo(3.1, 1e-9));
    });

    test('consent page wraps the real link', () async {
      final inner = Uri.encodeComponent(
          'https://www.google.com/maps/place/KLCC/@3.1579,101.7116,17z');
      final p =
          await parse('https://consent.google.com/m?continue=$inner&gl=MY');
      expect(p!.name, 'KLCC');
      expect(p.lat, closeTo(3.1579, 1e-9));
    });
  });

  group('short links', () {
    const short = 'https://maps.app.goo.gl/AbCdEf123';

    test('follows the redirect to the final address', () async {
      final r = FakeResolver({
        short: ResolvedLink(Uri.parse(
            'https://www.google.com/maps/place/Sunway+Pyramid/@3.07,101.60,17z/data=!8m2!3d3.0731!4d101.6078')),
      });
      final p = await parse('Sunway Pyramid\n$short', r);
      expect(r.asked, [short]);
      expect(p!.name, 'Sunway Pyramid');
      expect(p.lat, closeTo(3.0731, 1e-9));
      expect(p.lng, closeTo(101.6078, 1e-9));
    });

    test('final address without coordinates: look inside the page', () async {
      final r = FakeResolver({
        short: ResolvedLink(
          Uri.parse(
              'https://www.google.com/maps/place/Mid+Valley/data=!4m2!3m1!1s0x31:0x9?entry=gps'),
          '<meta content="https://maps.google.com/maps/api/staticmap?center=3.1177%2C101.6774&zoom=15">',
        ),
      });
      final p = await parse(short, r);
      expect(p!.name, 'Mid Valley');
      expect(p.lat, closeTo(3.1177, 1e-9));
      expect(p.lng, closeTo(101.6774, 1e-9));
    });

    test('nothing usable anywhere: name only, caller searches', () async {
      final r = FakeResolver({
        short: ResolvedLink(Uri.parse(
            'https://www.google.com/maps/place/Mid+Valley/data=!4m2')),
      });
      final p = await parse(short, r);
      expect(p!.hasCoords, isFalse);
      expect(p.name, 'Mid Valley');
    });

    test('offline: falls back to the name in the shared text', () async {
      final r = FakeResolver({})..fail = true;
      final p = await parse('Sunway Pyramid $short', r);
      expect(p!.name, 'Sunway Pyramid');
      expect(p.hasCoords, isFalse);
    });

    test('offline and no name: not recognised', () async {
      final r = FakeResolver({})..fail = true;
      expect(await parse(short, r), isNull);
    });

    test('normal links never hit the resolver', () async {
      final r = FakeResolver({});
      await parse('https://www.google.com/maps/place/KLCC/@3.1,101.7,17z', r);
      await parse('geo:3.1,101.7', r);
      await parse('KLCC', r);
      expect(r.asked, isEmpty);
    });

    test('trailing punctuation is not part of the link', () async {
      final r = FakeResolver({
        short: ResolvedLink(Uri.parse('https://maps.google.com/?q=3.1,101.7')),
      });
      final p = await parse('看这里：$short。', r);
      expect(r.asked, [short]);
      expect(p!.hasCoords, isTrue);
    });
  });

  group('geo and waze', () {
    test('geo:lat,lng', () async {
      final p = await parse('geo:3.1579,101.7116');
      expect(p!.lat, closeTo(3.1579, 1e-9));
      expect(p.lng, closeTo(101.7116, 1e-9));
    });

    test('geo:0,0?q=lat,lng(label)', () async {
      final p = await parse('geo:0,0?q=3.1579,101.7116(KLCC%20Park)');
      expect(p!.name, 'KLCC Park');
      expect(p.lat, closeTo(3.1579, 1e-9));
    });

    test('geo:0,0?q=address is a name only', () async {
      final p = await parse('geo:0,0?q=Jalan+Alor');
      expect(p!.name, 'Jalan Alor');
      expect(p.hasCoords, isFalse);
    });

    test('geo with ;u= accuracy', () async {
      final p = await parse('geo:3.1579,101.7116;u=35');
      expect(p!.lng, closeTo(101.7116, 1e-9));
    });

    test('waze ul?ll=', () async {
      final a =
          await parse('https://waze.com/ul?ll=3.1579,101.7116&navigate=yes');
      expect(a!.lat, closeTo(3.1579, 1e-9));
      final b = await parse(
          'https://www.waze.com/ul?ll=3.1579%2C101.7116&q=KLCC&navigate=yes');
      expect(b!.lng, closeTo(101.7116, 1e-9));
      expect(b.name, 'KLCC');
    });

    test('any link carrying q=lat,lng', () async {
      final p = await parse('https://example.com/open?q=3.1579,101.7116');
      expect(p!.hasCoords, isTrue);
    });
  });

  group('plain text', () {
    test('a place name', () async {
      final p = await parse('  Restoran Nasi Kandar Pelita  ');
      expect(p!.name, 'Restoran Nasi Kandar Pelita');
      expect(p.hasCoords, isFalse);
    });

    test('name, address', () async {
      final p = await parse('KLCC, Kuala Lumpur City Centre');
      expect(p!.name, 'KLCC');
      expect(p.address, 'Kuala Lumpur City Centre');
    });

    test('bare coordinates', () async {
      final p = await parse('3.1579, 101.7116');
      expect(p!.lat, closeTo(3.1579, 1e-9));
      expect(p.name, sharedPlaceFallbackName);
    });

    test('house numbers are not coordinates', () async {
      final p = await parse('12, 34');
      expect(p!.hasCoords, isFalse);
    });
  });

  group('bad input', () {
    test('empty and symbols', () async {
      expect(await parse(''), isNull);
      expect(await parse('   \n '), isNull);
      expect(await parse('!!! ...'), isNull);
    });

    test('a link that is not a map', () async {
      expect(await parse('https://example.com/article/123'), isNull);
      expect(await parse('看看这个 https://youtu.be/abc'), isNull);
    });

    test('out-of-range and 0,0 coordinates', () async {
      expect(await parse('https://maps.google.com/?q=123.4,567.8'), isNull);
      expect(await parse('geo:0,0'), isNull);
      expect(parseLatLng('91.0,10.0'), isNull);
      expect(parseLatLng('10.0,181.0'), isNull);
    });

    test('broken percent-encoding does not throw', () async {
      expect(
          await parse('https://www.google.com/maps/place/%E8%8C/@x'), isNull);
      await parse('https://maps.google.com/?q=%ZZ&ll=%');
      await parse('geo:%ZZ?q=%');
    });
  });
}
