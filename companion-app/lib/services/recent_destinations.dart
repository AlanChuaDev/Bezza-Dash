import 'dart:convert';

import 'package:shared_preferences/shared_preferences.dart';

import 'place_search.dart';

/// Destinations the user sent recently, kept on the phone only.
class RecentDestinations {
  static const _key = 'recent_destinations_v1';
  static const _max = 10;

  Future<List<PlaceResult>> load() async {
    try {
      final prefs = await SharedPreferences.getInstance();
      final raw = prefs.getString(_key);
      if (raw == null) return [];
      final list = jsonDecode(raw);
      if (list is! List) return [];
      return list.map(PlaceResult.fromJson).whereType<PlaceResult>().toList();
    } catch (_) {
      return [];
    }
  }

  /// Puts [place] first; the same place is not listed twice.
  Future<List<PlaceResult>> add(PlaceResult place) async {
    final list = await load();
    list.removeWhere((p) =>
        (p.lat - place.lat).abs() < 0.00005 &&
        (p.lng - place.lng).abs() < 0.00005);
    list.insert(0, place);
    if (list.length > _max) list.length = _max;
    await _save(list);
    return list;
  }

  Future<void> clear() async {
    try {
      final prefs = await SharedPreferences.getInstance();
      await prefs.remove(_key);
    } catch (_) {}
  }

  Future<void> _save(List<PlaceResult> list) async {
    try {
      final prefs = await SharedPreferences.getInstance();
      await prefs.setString(
          _key, jsonEncode(list.map((p) => p.toJson()).toList()));
    } catch (_) {}
  }
}
