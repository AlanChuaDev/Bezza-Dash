import 'dart:async';
import 'dart:convert';
import 'dart:io';

import 'frequent_places.dart';
import 'search_country.dart';
import 'search_keys.dart';

/// One search hit.
class PlaceResult {
  const PlaceResult({
    required this.name,
    required this.address,
    required this.lat,
    required this.lng,
    this.source = '',
  });

  final String name;
  final String address;
  final double lat;
  final double lng;

  /// 哪个来源找到的（TomTom / HERE / OSM），只用来显示小标签。
  final String source;

  /// Text that goes into `destinationQueue.address` and shows on the car.
  String get label => address.isEmpty ? name : '$name, $address';

  Map<String, dynamic> toJson() =>
      {'name': name, 'address': address, 'lat': lat, 'lng': lng};

  static PlaceResult? fromJson(dynamic j) {
    if (j is! Map) return null;
    final lat = j['lat'];
    final lng = j['lng'];
    if (lat is! num || lng is! num) return null;
    return PlaceResult(
      name: (j['name'] ?? '').toString(),
      address: (j['address'] ?? '').toString(),
      lat: lat.toDouble(),
      lng: lng.toDouble(),
    );
  }
}

/// Place search: Photon (biased to Kuala Lumpur), falling back to Nominatim.
/// Plain dart:io, no extra packages.
class PlaceSearch {
  PlaceSearch({
    Future<dynamic> Function(Uri uri)? getJson,
    SearchKeys? keys,
    SearchKeysRemote? remote,
    FrequentPlaces? frequent,
  })  : _get = getJson,
        _freq = frequent ?? FrequentPlaces.instance,
        _keys = keys ?? SearchKeys.instance,
        _remote = remote;

  final Future<dynamic> Function(Uri uri)? _get;
  final SearchKeys _keys;
  final SearchKeysRemote? _remote;
  final FrequentPlaces _freq;

  static const _userAgent =
      'BezzaDashCompanion/1.0 (com.bezza.dash.companion; personal use)';
  static const _timeout = Duration(seconds: 8);

  /// TomTom（有密钥时）和 Photon 一起找，合并去重；都没有才用 Nominatim。
  /// HERE 不在这里问：没找到时由界面出按钮，按了才问（见 [hereSearch]）。
  /// Throws [PlaceSearchException] when every service fails.
  Future<List<PlaceResult>> search(String query) async {
    final q = query.trim();
    if (q.isEmpty) return const [];
    await SearchCountry.instance.load();
    await _keys.load();
    await _freq.load();
    final land = SearchCountry.instance.key;

    Object? error;
    Future<List<PlaceResult>> safe(Future<List<PlaceResult>> f) =>
        f.catchError((Object e) {
          error ??= e;
          return <PlaceResult>[];
        });
    var ok = 0;
    final tt = _keys.hasTomtom
        ? _tomtom(q, land).then((r) {
            ok++;
            return r;
          })
        : Future.value(<PlaceResult>[]);
    final ph = _photon(q, land).then((r) {
      ok++;
      return r;
    });
    final res = await Future.wait([safe(tt), safe(ph)]);
    var merged = mergePlaces([...res[0], ...res[1]]);
    if (merged.isEmpty) {
      try {
        merged = await _nominatim(q, land);
        ok++;
      } catch (e) {
        error ??= e;
      }
    }
    // 常去的、学过的先出来（不用等网络，也不花 HERE 次数）
    final mine = _freq.mine(q);
    if (ok == 0 && mine.isEmpty) {
      throw PlaceSearchException('搜索服务连不上（$error）');
    }
    return mergePlaces([...mine, ...rankPlaces(q, merged)]);
  }

  /// 要不要出「用 HERE 再找一次」：没结果，或者结果里没有一个名字对得上。
  static bool needsMore(String query, List<PlaceResult> list) {
    if (list.isEmpty) return true;
    final kw = _keywords(query);
    if (kw.isEmpty) return false;
    return !list.any((p) {
      final t = '${p.name} ${p.address}'.toLowerCase();
      return kw.every(t.contains);
    });
  }

  static const _stop = {
    'restoran',
    'restaurant',
    'resto',
    'kedai',
    'cafe',
    'kopitiam',
    'gerai',
    'stall',
    'the',
    'jalan',
    'jln',
    'taman',
    'tmn',
    'sdn',
    'bhd',
  };

  static List<String> _keywords(String q) => q
      .toLowerCase()
      .replaceAll(RegExp(r'[^0-9a-z\u00c0-\u024f\u4e00-\u9fff\s]'), ' ')
      .split(RegExp(r'\s+'))
      .where((w) => w.length > 1 && !_stop.contains(w))
      .toList();

  /// 名字最像你打的字的排前面（全部关键字都对上的最前）。稳定排序。
  static List<PlaceResult> rankPlaces(String q, List<PlaceResult> list) {
    final kw = _keywords(q);
    if (kw.isEmpty) return list;
    int score(PlaceResult p) {
      final t = '${p.name} ${p.address}'.toLowerCase();
      final n = p.name.toLowerCase();
      final all = kw.every(t.contains);
      final inName = kw.every(n.contains);
      return inName ? 2 : (all ? 1 : 0);
    }

    final idx = {for (var i = 0; i < list.length; i++) list[i]: i};
    final out = [...list];
    out.sort((a, b) {
      final d = score(b) - score(a);
      return d != 0 ? d : idx[a]!.compareTo(idx[b]!);
    });
    return out;
  }

  /// 合并去重：离得很近（约 60 米）、名字互相包含的算同一个，留先出现的。
  static List<PlaceResult> mergePlaces(List<PlaceResult> all) {
    final out = <PlaceResult>[];
    for (final p in all) {
      final pn = p.name.toLowerCase();
      final dup = out.any((o) {
        if ((o.lat - p.lat).abs() > 0.0006 || (o.lng - p.lng).abs() > 0.0006) {
          return false;
        }
        final on = o.name.toLowerCase();
        return on == pn || on.contains(pn) || pn.contains(on);
      });
      if (!dup) out.add(p);
    }
    return out;
  }

  /// 按了「用 HERE 再找一次」才会走到这里。每问一次记一次（手机和车机共用额度）。
  /// 用完额度会抛 [PlaceSearchException]。
  Future<List<PlaceResult>> hereSearch(String query) async {
    final q = query.trim();
    await SearchCountry.instance.load();
    await _keys.load();
    if (!_keys.hasHere) throw PlaceSearchException('还没填 HERE 密钥');
    if (!_keys.canHere) {
      throw PlaceSearchException(_keys.hereToday >= SearchKeys.hereDayCap
          ? '今天 HERE 已用完，明天再试'
          : '这个月 HERE 已用完，下个月再试');
    }
    final land = SearchCountry.instance.key;
    await _keys.countHere(_remote);
    final uri = Uri.https('discover.search.hereapi.com', '/v1/discover', {
      'at': '3.139,101.687',
      'limit': '10',
      'lang': 'zh-CN',
      'q': q,
      'apiKey': _keys.hereKey,
    });
    final json = await _getJson(uri);
    final items = json is Map ? json['items'] : null;
    final out = <PlaceResult>[];
    if (items is! List) return out;
    for (final x in items) {
      if (x is! Map) continue;
      final pos = x['position'];
      if (pos is! Map || pos['lat'] is! num || pos['lng'] is! num) continue;
      final lat = (pos['lat'] as num).toDouble();
      final lng = (pos['lng'] as num).toDouble();
      if (!pointInLand(land, lat, lng)) continue;
      final name = (x['title'] ?? '').toString().trim();
      if (name.isEmpty) continue;
      final addr =
          x['address'] is Map ? (x['address']['label'] ?? '').toString() : '';
      out.add(PlaceResult(
          name: name,
          address: addr.startsWith(name)
              ? addr.substring(name.length).replaceFirst(RegExp(r'^[,\s]+'), '')
              : addr,
          lat: lat,
          lng: lng,
          source: 'HERE'));
    }
    return out;
  }

  Future<List<PlaceResult>> _tomtom(String q, String land) async {
    final uri = Uri.https(
        'api.tomtom.com', '/search/2/search/${Uri.encodeComponent(q)}.json', {
      'key': _keys.tomtomKey,
      'limit': '10',
      'countrySet': landOf(land).cc.map((e) => e.toUpperCase()).join(','),
      'language': 'en-GB',
      'lat': '3.139',
      'lon': '101.687',
    });
    final json = await _getJson(uri);
    final rs = json is Map ? json['results'] : null;
    final out = <PlaceResult>[];
    if (rs is! List) return out;
    for (final r in rs) {
      if (r is! Map) continue;
      final pos = r['position'];
      if (pos is! Map || pos['lat'] is! num || pos['lon'] is! num) continue;
      final lat = (pos['lat'] as num).toDouble();
      final lng = (pos['lon'] as num).toDouble();
      if (!pointInLand(land, lat, lng)) continue;
      final poi = r['poi'];
      final addr = r['address'] is Map
          ? (r['address']['freeformAddress'] ?? '').toString()
          : '';
      var name = poi is Map ? (poi['name'] ?? '').toString().trim() : '';
      if (name.isEmpty) name = addr.split(',').first.trim();
      if (name.isEmpty) continue;
      out.add(PlaceResult(
          name: name,
          address: addr.startsWith(name)
              ? addr.substring(name.length).replaceFirst(RegExp(r'^[,\s]+'), '')
              : addr,
          lat: lat,
          lng: lng,
          source: 'TomTom'));
    }
    return out;
  }

  Future<List<PlaceResult>> _photon(String q, String land) async {
    final uri = Uri.https('photon.komoot.io', '/api/', {
      'q': q,
      'limit': '8',
      'lat': '3.139',
      'lon': '101.687',
    });
    final json = await _getJson(uri);
    final features = json is Map ? json['features'] : null;
    final out = <PlaceResult>[];
    if (features is! List) return out;
    for (final f in features) {
      if (f is! Map) continue;
      final coords =
          (f['geometry'] is Map) ? f['geometry']['coordinates'] : null;
      final props = f['properties'];
      if (coords is! List || coords.length < 2 || props is! Map) continue;
      final lng = coords[0];
      final lat = coords[1];
      if (lat is! num || lng is! num) continue;
      String s(String k) => (props[k] ?? '').toString().trim();
      final code = s('countrycode').toLowerCase();
      if (code.isNotEmpty && !landOf(land).cc.contains(code)) continue;
      if (!pointInLand(land, lat.toDouble(), lng.toDouble())) continue;
      final street =
          [s('housenumber'), s('street')].where((e) => e.isNotEmpty).join(' ');
      final name = s('name').isNotEmpty
          ? s('name')
          : (street.isNotEmpty ? street : s('city'));
      if (name.isEmpty) continue;
      final parts = <String>[];
      for (final p in [
        street,
        s('district'),
        s('locality'),
        s('city'),
        s('state'),
        s('country'),
      ]) {
        if (p.isNotEmpty && p != name && !parts.contains(p)) parts.add(p);
      }
      out.add(PlaceResult(
        name: name,
        address: parts.join(', '),
        lat: lat.toDouble(),
        lng: lng.toDouble(),
      ));
    }
    return out;
  }

  Future<List<PlaceResult>> _nominatim(String q, String land) async {
    final uri = Uri.https('nominatim.openstreetmap.org', '/search', {
      'format': 'jsonv2',
      'countrycodes': landOf(land).cc.join(','),
      'limit': '8',
      'q': q,
    });
    final json = await _getJson(uri);
    final out = <PlaceResult>[];
    if (json is! List) return out;
    for (final r in json) {
      if (r is! Map) continue;
      final lat = double.tryParse((r['lat'] ?? '').toString());
      final lng = double.tryParse((r['lon'] ?? '').toString());
      if (lat == null || lng == null) continue;
      if (!pointInLand(land, lat, lng)) continue;
      final display = (r['display_name'] ?? '').toString();
      var name = (r['name'] ?? '').toString().trim();
      if (name.isEmpty) name = display.split(',').first.trim();
      if (name.isEmpty) continue;
      var address = display;
      if (address.startsWith(name)) {
        address =
            address.substring(name.length).replaceFirst(RegExp(r'^[,\s]+'), '');
      }
      out.add(PlaceResult(name: name, address: address, lat: lat, lng: lng));
    }
    return out;
  }

  Future<dynamic> _getJson(Uri uri) async {
    if (_get != null) return _get!(uri);
    final client = HttpClient()..connectionTimeout = _timeout;
    try {
      final req = await client.getUrl(uri).timeout(_timeout);
      req.headers.set(HttpHeaders.userAgentHeader, _userAgent);
      req.headers.set(HttpHeaders.acceptHeader, 'application/json');
      final res = await req.close().timeout(_timeout);
      if (res.statusCode != 200) {
        await res.drain<void>();
        throw HttpException('HTTP ${res.statusCode}');
      }
      final body = await res.transform(utf8.decoder).join().timeout(_timeout);
      return jsonDecode(body);
    } finally {
      client.close(force: true);
    }
  }
}

class PlaceSearchException implements Exception {
  PlaceSearchException(this.message);
  final String message;
  @override
  String toString() => message;
}
