import 'dart:async';
import 'dart:convert';
import 'dart:io';
import 'package:geolocator/geolocator.dart';

/// A fuel station found near the phone.
class FuelStation {
  /// OpenStreetMap object id (e.g. `node/123`): two stations with the same
  /// name are still different stations.
  final String id;
  final String name;
  final double lat;
  final double lon;
  final double distanceM;

  /// Street / area from the map data, or from a reverse lookup later.
  final String address;

  const FuelStation({
    this.id = '',
    required this.name,
    required this.lat,
    required this.lon,
    required this.distanceM,
    this.address = '',
  });

  FuelStation withAddress(String a) => FuelStation(
      id: id, name: name, lat: lat, lon: lon, distanceM: distanceM, address: a);

  String get distanceLabel => distanceM < 1000
      ? '${distanceM.round()} m'
      : '${(distanceM / 1000).toStringAsFixed(1)} km';
}

enum LocationFailure { none, serviceOff, denied, deniedForever, noFix }

class PhonePosition {
  final double? lat;
  final double? lon;
  final double? accuracyM;
  final LocationFailure failure;

  const PhonePosition.ok(double this.lat, double this.lon, [this.accuracyM])
      : failure = LocationFailure.none;
  const PhonePosition.failed(this.failure)
      : lat = null,
        lon = null,
        accuracyM = null;

  bool get ok => failure == LocationFailure.none;
}

enum StationFailure { none, noNetwork, empty, error }

class StationSearch {
  final List<FuelStation> stations;
  final StationFailure failure;

  const StationSearch(this.stations, this.failure);
}

/// Finds the phone position and the nearest fuel stations (OpenStreetMap data
/// through the Overpass API).
class StationFinder {
  StationFinder._();

  static const _endpoints = [
    'https://overpass-api.de/api/interpreter',
    'https://overpass.kumi.systems/api/interpreter',
    'https://overpass.private.coffee/api/interpreter',
  ];
  static const fixWait = Duration(seconds: 6);
  static const radiusM = 2000;
  static const maxResults = 6;

  /// Ask for permission (if needed) and get one position fix within ~8 s.
  static Future<PhonePosition> locate() async {
    try {
      if (!await Geolocator.isLocationServiceEnabled()) {
        return const PhonePosition.failed(LocationFailure.serviceOff);
      }
      var perm = await Geolocator.checkPermission();
      if (perm == LocationPermission.denied) {
        perm = await Geolocator.requestPermission();
      }
      if (perm == LocationPermission.deniedForever) {
        return const PhonePosition.failed(LocationFailure.deniedForever);
      }
      if (perm == LocationPermission.denied) {
        return const PhonePosition.failed(LocationFailure.denied);
      }
      // The system's last position is instant and good enough to find
      // stations 2 km around (use it if it is under 3 minutes old).
      final last = await Geolocator.getLastKnownPosition();
      if (last != null &&
          DateTime.now().difference(last.timestamp).inMinutes < 3 &&
          last.accuracy <= 150) {
        return PhonePosition.ok(last.latitude, last.longitude, last.accuracy);
      }
      try {
        final p = await Geolocator.getCurrentPosition(
          locationSettings: const LocationSettings(
            accuracy: LocationAccuracy.medium,
            timeLimit: fixWait,
          ),
        ).timeout(fixWait + const Duration(seconds: 1));
        return PhonePosition.ok(p.latitude, p.longitude, p.accuracy);
      } catch (_) {
        if (last != null) {
          return PhonePosition.ok(last.latitude, last.longitude, last.accuracy);
        }
        rethrow;
      }
    } on TimeoutException {
      return const PhonePosition.failed(LocationFailure.noFix);
    } catch (_) {
      return const PhonePosition.failed(LocationFailure.noFix);
    }
  }

  /// Nearest stations within 2 km, closest first (at most 6). The Overpass
  /// mirrors are asked at the same time and the first answer wins (one slow
  /// mirror used to hold the whole search up for ~20 s).
  static Future<StationSearch> nearby(double lat, double lon) async {
    final query = '[out:json][timeout:8];('
        'node(around:$radiusM,$lat,$lon)[amenity=fuel];'
        'way(around:$radiusM,$lat,$lon)[amenity=fuel];'
        ');out center tags;';
    var sawNetworkError = false;
    final done = Completer<List<FuelStation>>();
    var pending = _endpoints.length;
    for (final url in _endpoints) {
      () async {
        try {
          final body = await _post(url, query);
          final list = parseOverpass(body, lat, lon);
          if (!done.isCompleted) done.complete(list);
        } on SocketException {
          sawNetworkError = true;
        } on TimeoutException {
          sawNetworkError = true;
        } on HandshakeException {
          sawNetworkError = true;
        } catch (_) {
          // try the other mirrors
        } finally {
          pending--;
          if (pending == 0 && !done.isCompleted) done.complete(const []);
        }
      }();
    }
    final list = await done.future;
    if (list.isNotEmpty) return StationSearch(list, StationFailure.none);
    // Empty can mean "no station" (a mirror answered) or "nobody answered".
    return StationSearch(
      const [],
      sawNetworkError && pending == 0 ? StationFailure.noNetwork : StationFailure.empty,
    );
  }

  /// Short street / area line for a place (OpenStreetMap Nominatim), or ''.
  static Future<String> reverse(double lat, double lon) async {
    final client = HttpClient()
      ..connectionTimeout = const Duration(seconds: 6);
    try {
      final req = await client.getUrl(Uri.parse(
          'https://nominatim.openstreetmap.org/reverse?format=jsonv2&zoom=18&addressdetails=1&accept-language=en&lat=$lat&lon=$lon'));
      req.headers.set('User-Agent', 'BezzaCompanion/1.0');
      final res = await req.close().timeout(const Duration(seconds: 8));
      final text = await res.transform(utf8.decoder).join();
      if (res.statusCode != 200) return '';
      final j = jsonDecode(text);
      final a = j is Map ? j['address'] : null;
      if (a is! Map) return '';
      String g(String k) => (a[k] is String) ? (a[k] as String).trim() : '';
      final parts = <String>[
        g('road'),
        if (g('suburb').isNotEmpty) g('suburb') else g('neighbourhood'),
        if (g('city').isNotEmpty) g('city') else if (g('town').isNotEmpty) g('town') else g('village'),
      ].where((e) => e.isNotEmpty).toList();
      return parts.take(3).join(', ');
    } catch (_) {
      return '';
    } finally {
      client.close(force: true);
    }
  }

  static Future<String> _post(String url, String query) async {
    final client = HttpClient()
      ..connectionTimeout = const Duration(seconds: 8);
    try {
      final req = await client.postUrl(Uri.parse(url));
      req.headers.contentType = ContentType(
        'application',
        'x-www-form-urlencoded',
        charset: 'utf-8',
      );
      req.headers.set('User-Agent', 'BezzaCompanion/1.0');
      req.write('data=${Uri.encodeQueryComponent(query)}');
      final res = await req.close().timeout(const Duration(seconds: 12));
      final text = await res.transform(utf8.decoder).join();
      if (res.statusCode != 200) {
        throw HttpException('HTTP ${res.statusCode}');
      }
      return text;
    } finally {
      client.close(force: true);
    }
  }

  /// Parses an Overpass JSON answer into stations sorted by distance from
  /// ([lat], [lon]). Nodes carry lat/lon, ways carry `center`. Name falls back
  /// from `name` to `brand` to `operator`. Duplicates (same name within 80 m,
  /// e.g. a node and the building outline of one station) are merged.
  static List<FuelStation> parseOverpass(String body, double lat, double lon) {
    final json = jsonDecode(body);
    final elements = (json is Map ? json['elements'] : null);
    if (elements is! List) return const [];
    final found = <FuelStation>[];
    for (final e in elements) {
      if (e is! Map) continue;
      final center = e['center'];
      final la = _num(e['lat'] ?? (center is Map ? center['lat'] : null));
      final lo = _num(e['lon'] ?? (center is Map ? center['lon'] : null));
      if (la == null || lo == null) continue;
      final tags = e['tags'];
      var address = '';
      if (tags is Map) {
        String g(String k) => tags[k] is String ? (tags[k] as String).trim() : '';
        address = g('addr:full');
        if (address.isEmpty) {
          final street = [g('addr:housenumber'), g('addr:street')]
              .where((x) => x.isNotEmpty)
              .join(' ');
          final area = g('addr:suburb').isNotEmpty
              ? g('addr:suburb')
              : (g('addr:city').isNotEmpty ? g('addr:city') : g('addr:town'));
          address = [street, area].where((x) => x.isNotEmpty).join(', ');
        }
      }
      var name = '';
      if (tags is Map) {
        for (final k in const ['name', 'brand', 'operator']) {
          final v = tags[k];
          if (v is String && v.trim().isNotEmpty) {
            name = v.trim();
            break;
          }
        }
      }
      if (name.isEmpty) name = '加油站';
      found.add(FuelStation(
        id: '${e['type'] ?? 'n'}/${e['id'] ?? '$la,$lo'}',
        address: address,
        name: name,
        lat: la,
        lon: lo,
        distanceM: Geolocator.distanceBetween(lat, lon, la, lo),
      ));
    }
    found.sort((a, b) => a.distanceM.compareTo(b.distanceM));
    final out = <FuelStation>[];
    for (final s in found) {
      final dup = out.any((o) =>
          o.name == s.name &&
          Geolocator.distanceBetween(o.lat, o.lon, s.lat, s.lon) < 80);
      if (!dup) out.add(s);
      if (out.length >= maxResults) break;
    }
    return out;
  }

  static double? _num(dynamic v) => v is num ? v.toDouble() : null;
}
