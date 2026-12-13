import 'package:flutter/foundation.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'firestore_service.dart';

/// 搜地方时只留哪个国家的结果。和车机的「搜索的国家」是同一份设置。
class SearchLand {
  const SearchLand(this.name, this.cc, {this.box, this.holes = const []});

  final String name;

  /// ISO 国家代码（小写），给 Photon / Nominatim 用。
  final List<String> cc;

  /// 粗略范围 [南, 北, 西, 东]；null = 不再按坐标过滤。
  final List<double>? box;

  /// 范围里要扣掉的小块 [南, 北, 西, 东]（例：马来西亚要扣掉新加坡）。
  final List<List<double>> holes;
}

const Map<String, SearchLand> searchLands = {
  'my': SearchLand('马来西亚', ['my'],
      box: [0.8, 7.5, 99.5, 119.4],
      holes: [
        [0, 1.46, 103.55, 104.1],
        [6.75, 90, 0, 103],
        [4.4, 5.05, 114.2, 115.1],
      ]),
  'sg': SearchLand('新加坡', ['sg'], box: [1.15, 1.48, 103.6, 104.1]),
  'th': SearchLand('泰国', ['th'], box: [5.6, 20.6, 97.3, 105.7]),
  'bn': SearchLand('文莱', ['bn'], box: [4.0, 5.1, 114.0, 115.4]),
  'id': SearchLand('印尼', ['id']),
  'all': SearchLand('附近几国', ['my', 'sg', 'bn', 'th']),
};

SearchLand landOf(String? key) => searchLands[key] ?? searchLands['my']!;

/// 这个坐标算不算在 [key] 这个国家里（没有范围的国家一律算）。
bool pointInLand(String? key, double lat, double lng) {
  final b = landOf(key).box;
  if (b == null) return true;
  if (lat < b[0] || lat > b[1] || lng < b[2] || lng > b[3]) return false;
  for (final h in landOf(key).holes) {
    if (lat >= h[0] && lat <= h[1] && lng >= h[2] && lng <= h[3]) return false;
  }
  return true;
}

/// 云端那一份：vehicles/{id}/status/search {country, updatedAt(毫秒)}。
abstract class SearchSettingRemote {
  Future<Map<String, dynamic>?> read();
  Future<void> write(String country, int at);
}

class FirestoreSearchRemote implements SearchSettingRemote {
  FirestoreSearchRemote(this.fs);

  final FirestoreService fs;

  @override
  Future<Map<String, dynamic>?> read() => fs
      .statusDocOnce('search')
      .timeout(const Duration(seconds: 8));

  @override
  Future<void> write(String country, int at) =>
      fs.saveSearchCountry(country, at);
}

class SearchCountry extends ChangeNotifier {
  SearchCountry();

  static final SearchCountry instance = SearchCountry();

  static const _kKey = 'search_country';
  static const _kAt = 'search_country_at';

  String _key = 'my';
  int _at = 0;
  Future<void>? _loading;

  String get key => _key;
  SearchLand get land => landOf(_key);

  Future<void> load() => _loading ??= _load();

  Future<void> _load() async {
    try {
      final prefs = await SharedPreferences.getInstance();
      final k = prefs.getString(_kKey);
      if (k != null && searchLands.containsKey(k)) _key = k;
      _at = prefs.getInt(_kAt) ?? 0;
    } catch (_) {}
  }

  Future<void> _store() async {
    try {
      final prefs = await SharedPreferences.getInstance();
      await prefs.setString(_kKey, _key);
      await prefs.setInt(_kAt, _at);
    } catch (_) {}
  }

  /// 用户选了一个国家：存在手机，再送到云端让车机也用同一个。
  Future<void> choose(String key, [SearchSettingRemote? remote]) async {
    if (!searchLands.containsKey(key)) return;
    await load();
    _key = key;
    _at = DateTime.now().millisecondsSinceEpoch;
    notifyListeners();
    await _store();
    if (remote != null) {
      try {
        await remote.write(_key, _at);
      } catch (_) {}
    }
  }

  /// 和云端对一下：谁改得比较晚听谁的。没网络时什么都不变。
  Future<void> sync(SearchSettingRemote remote) async {
    await load();
    try {
      final d = await remote.read();
      final rk = d == null ? null : d['country'];
      final ra = d == null ? 0 : ((d['updatedAt'] as num?)?.toInt() ?? 0);
      if (rk is String && searchLands.containsKey(rk) && ra > _at) {
        final changed = rk != _key;
        _key = rk;
        _at = ra;
        await _store();
        if (changed) notifyListeners();
      } else if (_at > ra) {
        await remote.write(_key, _at);
      }
    } catch (_) {}
  }
}
