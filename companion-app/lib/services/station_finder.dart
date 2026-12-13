import 'dart:async';
import 'dart:convert';
import 'dart:io';
import 'package:geolocator/geolocator.dart';

/// A fuel station found near the phone.
class FuelStation {
  final String name;
  final double lat;
  final double lon;
  final double distanceM;

  const FuelStation({
    required this.name,
    required this.lat,
    required this.lon,
    required this.distanceM,
  });

  String get distanceLabel => distanceM < 1000
      ? '${distanceM.round()} m'
      : '${(distanceM / 1000).toStringAsFixed(1)} km';
}

enum LocationFailure { none, serviceOff, denied, deniedForever, noFix }

class PhonePosition {
  final double? lat;
  final double? lon;
  final LocationFailure failure;

  const PhonePosition.ok(double this.lat, double this.lon)
      : failure = LocationFailure.none;
  const PhonePosition.failed(this.failure)
      : lat = null,
        lon = null;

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
  ];
  static const fixWait = Duration(seconds: 8);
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
      final p = await Geolocator.getCurrentPosition(
        locationSettings: const LocationSettings(
          accuracy: LocationAccuracy.high,
          timeLimit: fixWait,
        ),
      ).timeout(fixWait + const Duration(seconds: 2));
      return PhonePosition.ok(p.latitude, p.longitude);
    } on TimeoutException {
      return const PhonePosition.failed(LocationFailure.noFix);
    } catch (_) {
      return const PhonePosition.failed(LocationFailure.noFix);
    }
  }

  /// Nearest stations within 2 km, closest first (at most 6).
  static Future<StationSearch> nearby(double lat, double lon) async {
    final query = '[out:json][timeout:10];('
        'node(around:$radiusM,$lat,$lon)[amenity=fuel];'
        'way(around:$radiusM,$lat,$lon)[amenity=fuel];'
        ');out center;';
    var sawNetworkError = false;
    for (final url in _endpoints) {
      try {
        final body = await _post(url, query);
        final list = parseOverpass(body, lat, lon);
        return StationSearch(
          list,
          list.isEmpty ? StationFailure.empty : StationFailure.none,
        );
      } on SocketException {
        sawNetworkError = true;
      } on TimeoutException {
        sawNetworkError = true;
      } on HandshakeException {
        sawNetworkError = true;
      } catch (_) {
        // try the next mirror
      }
    }
    return StationSearch(
      const [],
      sawNetworkError ? StationFailure.noNetwork : StationFailure.error,
    );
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
      final res = await req.close();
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
