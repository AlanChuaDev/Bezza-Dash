import 'dart:async';
import 'dart:convert';

import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:flutter/foundation.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'place_search.dart';

/// A place the user keeps: home, work, a favourite shop.
class SavedPlace {
  const SavedPlace({
    required this.id,
    required this.name,
    required this.address,
    required this.lat,
    required this.lng,
    required this.createdAt,
  });

  final String id;
  final String name;
  final String address;
  final double lat;
  final double lng;
  final DateTime createdAt;

  PlaceResult toPlaceResult() =>
      PlaceResult(name: name, address: address, lat: lat, lng: lng);

  SavedPlace copyWith({String? name}) => SavedPlace(
        id: id,
        name: name ?? this.name,
        address: address,
        lat: lat,
        lng: lng,
        createdAt: createdAt,
      );

  Map<String, dynamic> toJson() => {
        'id': id,
        'name': name,
        'address': address,
        'lat': lat,
        'lng': lng,
        'createdAt': createdAt.millisecondsSinceEpoch,
      };

  /// Tolerant: a broken entry returns null instead of breaking the list.
  static SavedPlace? fromJson(dynamic j) {
    if (j is! Map) return null;
    final lat = j['lat'], lng = j['lng'];
    final id = j['id'];
    if (lat is! num || lng is! num || id is! String || id.isEmpty) return null;
    final c = j['createdAt'];
    DateTime created = DateTime.fromMillisecondsSinceEpoch(0);
    if (c is num) {
      created = DateTime.fromMillisecondsSinceEpoch(c.toInt());
    } else if (c is Timestamp) {
      created = c.toDate();
    }
    final name = (j['name'] ?? '').toString().trim();
    return SavedPlace(
      id: id,
      name: name.isEmpty ? '未命名地点' : name,
      address: (j['address'] ?? '').toString(),
      lat: lat.toDouble(),
      lng: lng.toDouble(),
      createdAt: created,
    );
  }

  /// Document fields in `vehicles/{id}/places/{id}`.
  Map<String, dynamic> toFirestore() => {
        'id': id,
        'name': name,
        'address': address,
        'lat': lat,
        'lng': lng,
        'createdAt': Timestamp.fromDate(createdAt),
      };
}

bool sameSpot(double lat1, double lng1, double lat2, double lng2) =>
    (lat1 - lat2).abs() < 0.00005 && (lng1 - lng2).abs() < 0.00005;

/// Result of merging the phone's list with the cloud's list.
class PlacesMerge {
  const PlacesMerge(this.merged, this.toPush);

  /// Everything, oldest first.
  final List<SavedPlace> merged;

  /// Places the cloud does not have yet.
  final List<SavedPlace> toPush;
}

/// Union by id, then drop entries that are the same spot (the older one wins).
PlacesMerge mergePlaces(List<SavedPlace> local, List<SavedPlace> remote) {
  final remoteIds = remote.map((p) => p.id).toSet();
  final byId = <String, SavedPlace>{};
  for (final p in [...remote, ...local]) {
    byId.putIfAbsent(p.id, () => p);
  }
  final all = byId.values.toList()
    ..sort((a, b) => a.createdAt.compareTo(b.createdAt));
  final kept = <SavedPlace>[];
  for (final p in all) {
    if (!kept.any((k) => sameSpot(k.lat, k.lng, p.lat, p.lng))) kept.add(p);
  }
  return PlacesMerge(
      kept, kept.where((p) => !remoteIds.contains(p.id)).toList());
}

/// The cloud copy of the list. A fake one is used in tests.
abstract class PlacesRemote {
  Future<List<SavedPlace>> fetch();
  Future<void> upsert(SavedPlace p);
  Future<void> delete(String id);
}

class FirestorePlacesRemote implements PlacesRemote {
  FirestorePlacesRemote(this.vehicleId);

  final String vehicleId;

  CollectionReference<Map<String, dynamic>> get _col => FirebaseFirestore
      .instance
      .collection('vehicles')
      .doc(vehicleId)
      .collection('places');

  @override
  Future<List<SavedPlace>> fetch() async {
    final snap = await _col.get().timeout(const Duration(seconds: 8));
    final out = <SavedPlace>[];
    for (final d in snap.docs) {
      final p = SavedPlace.fromJson({...d.data(), 'id': d.id});
      if (p != null) out.add(p);
    }
    return out;
  }

  // Offline these futures only finish when the network is back, so the
  // store never waits for them (Firestore queues the write on its own).
  @override
  Future<void> upsert(SavedPlace p) => _col.doc(p.id).set(p.toFirestore());

  @override
  Future<void> delete(String id) => _col.doc(id).delete();
}

/// Saved places: kept on the phone (shared_preferences) and mirrored to
/// Firestore. Pages listen to it, so a place added in one page shows up in
/// the others straight away.
class SavedPlacesStore extends ChangeNotifier {
  SavedPlacesStore({PlacesRemote? remote}) : _remote = remote;

  static final SavedPlacesStore instance = SavedPlacesStore();

  static const _key = 'saved_places_v1';
  static const _seenKey = 'saved_places_seen_v1';
  static const maxPlaces = 50;

  PlacesRemote? _remote;
  List<SavedPlace> _places = const [];

  /// 云端出现过的地点编号。以前在云端、现在不见了 = 在别处（车机）删掉了。
  Set<String> _seen = {};
  bool _loaded = false;
  Future<void>? _loading;

  List<SavedPlace> get places => _places;
  bool get loaded => _loaded;

  /// Point the store at an account's cloud copy (null = phone only).
  void attach(String? vehicleId) {
    _remote = vehicleId == null ? null : FirestorePlacesRemote(vehicleId);
  }

  Future<void> load() => _loading ??= _load();

  Future<void> _load() async {
    try {
      final prefs = await SharedPreferences.getInstance();
      final raw = prefs.getString(_key);
      if (raw != null) {
        final list = jsonDecode(raw);
        if (list is List) {
          _places = list.map(SavedPlace.fromJson).whereType<SavedPlace>().toList();
        }
      }
      final seen = prefs.getStringList(_seenKey);
      if (seen != null) _seen = seen.toSet();
    } catch (_) {
      _places = const [];
    }
    _loaded = true;
    notifyListeners();
  }

  Future<void> _save() async {
    try {
      final prefs = await SharedPreferences.getInstance();
      await prefs.setString(
          _key, jsonEncode(_places.map((p) => p.toJson()).toList()));
    } catch (_) {}
  }

  bool contains(double lat, double lng) =>
      _places.any((p) => sameSpot(p.lat, p.lng, lat, lng));

  /// Adds [place] as [name] (default: the place's own name). Returns null
  /// when that spot is already saved or the list is full.
  Future<SavedPlace?> add(PlaceResult place, {String? name}) async {
    await load();
    if (contains(place.lat, place.lng) || _places.length >= maxPlaces) {
      return null;
    }
    final label = (name ?? place.name).trim();
    final now = DateTime.now();
    final p = SavedPlace(
      id: now.microsecondsSinceEpoch.toString(),
      name: label.isEmpty ? '未命名地点' : label,
      address: place.address,
      lat: place.lat,
      lng: place.lng,
      createdAt: now,
    );
    _places = [..._places, p];
    notifyListeners();
    await _save();
    _fire(_remote?.upsert(p));
    return p;
  }

  Future<void> rename(String id, String name) async {
    final label = name.trim();
    if (label.isEmpty) return;
    SavedPlace? changed;
    _places = [
      for (final p in _places)
        if (p.id == id) (changed = p.copyWith(name: label)) else p
    ];
    if (changed == null) return;
    notifyListeners();
    await _save();
    _fire(_remote?.upsert(changed));
  }

  Future<void> remove(String id) async {
    if (!_places.any((p) => p.id == id)) return;
    _places = _places.where((p) => p.id != id).toList();
    notifyListeners();
    await _save();
    _fire(_remote?.delete(id));
  }

  /// Pull the cloud list, merge it with ours and push what the cloud lacks.
  /// Never throws: with no network the phone's list simply stays as it is.
  Future<void> sync() async {
    final remote = _remote;
    if (remote == null) return;
    await load();
    try {
      final theirs = await remote.fetch();
      final theirIds = theirs.map((p) => p.id).toSet();
      // 车机上删掉的：以前在云端、现在没有了，这里也删。
      final kept = _places
          .where((p) => !_seen.contains(p.id) || theirIds.contains(p.id))
          .toList();
      final result = mergePlaces(kept, theirs);
      final changed = result.merged.length != _places.length ||
          result.merged.any((m) => !_places.any((p) => p.id == m.id));
      _places = result.merged;
      _seen = theirIds;
      try {
        final prefs = await SharedPreferences.getInstance();
        await prefs.setStringList(_seenKey, _seen.toList());
      } catch (_) {}
      if (changed) {
        notifyListeners();
        await _save();
      }
      for (final p in result.toPush) {
        _fire(remote.upsert(p));
      }
    } catch (_) {}
  }

  void _fire(Future<void>? f) {
    if (f != null) unawaited(f.catchError((_) {}));
  }
}
