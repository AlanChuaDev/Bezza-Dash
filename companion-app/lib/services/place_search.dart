import 'dart:async';
import 'dart:convert';
import 'dart:io';

import 'search_country.dart';

/// One search hit.
class PlaceResult {
  const PlaceResult({
    required this.name,
    required this.address,
    required this.lat,
    required this.lng,
  });

  final String name;
  final String address;
  final double lat;
  final double lng;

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
  static const _userAgent =
      'BezzaDashCompanion/1.0 (com.bezza.dash.companion; personal use)';
  static const _timeout = Duration(seconds: 8);

  /// Throws [PlaceSearchException] when both services fail.
  Future<List<PlaceResult>> search(String query) async {
    final q = query.trim();
    if (q.isEmpty) return const [];
    await SearchCountry.instance.load();
    final land = SearchCountry.instance.key;

    List<PlaceResult>? photon;
    Object? photonError;
    try {
      photon = await _photon(q, land);
    } catch (e) {
      photonError = e;
    }
    if (photon != null && photon.isNotEmpty) return photon;

    try {
      return await _nominatim(q, land);
    } catch (e) {
      // Photon answered (with nothing) while Nominatim is down: an empty
      // result is still the honest answer.
      if (photon != null) return photon;
      throw PlaceSearchException(
          '搜索服务连不上（${photonError ?? e}）');
    }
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
      final coords = (f['geometry'] is Map) ? f['geometry']['coordinates'] : null;
      final props = f['properties'];
      if (coords is! List || coords.length < 2 || props is! Map) continue;
      final lng = coords[0];
      final lat = coords[1];
      if (lat is! num || lng is! num) continue;
      String s(String k) => (props[k] ?? '').toString().trim();
      final code = s('countrycode').toLowerCase();
      if (code.isNotEmpty && !landOf(land).cc.contains(code)) continue;
      if (!pointInLand(land, lat.toDouble(), lng.toDouble())) continue;
      final street = [s('housenumber'), s('street')]
          .where((e) => e.isNotEmpty)
          .join(' ');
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
        address = address.substring(name.length).replaceFirst(RegExp(r'^[,\s]+'), '');
      }
      out.add(PlaceResult(name: name, address: address, lat: lat, lng: lng));
    }
    return out;
  }

  Future<dynamic> _getJson(Uri uri) async {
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
