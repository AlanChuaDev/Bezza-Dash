import 'package:flutter/foundation.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'firestore_service.dart';

/// 云端那一份：vehicles/{id}/status/searchkeys，手机和车机共用。
abstract class SearchKeysRemote {
  Future<Map<String, dynamic>?> read();
  Future<void> write(Map<String, dynamic> data);
}

class FirestoreSearchKeysRemote implements SearchKeysRemote {
  FirestoreSearchKeysRemote(this.fs);

  final FirestoreService fs;

  @override
  Future<Map<String, dynamic>?> read() =>
      fs.statusDocOnce('searchkeys').timeout(const Duration(seconds: 8));

  @override
  Future<void> write(Map<String, dynamic> data) => fs.saveSearchKeys(data);
}

/// 搜索用的密钥（TomTom、HERE）和 HERE 用了几次。和车机同步：
/// 密钥谁改得晚听谁的；HERE 的次数两边取大的，一天 / 一个月只算一份额度。
class SearchKeys extends ChangeNotifier {
  SearchKeys({DateTime Function()? clock}) : _clock = clock ?? DateTime.now;

  static final SearchKeys instance = SearchKeys();

  /// 每天 / 每个月 HERE 最多问几次（和车机的默认一样）。
  static const hereDayCap = 100;
  static const hereMonthCap = 2500;

  final DateTime Function() _clock;

  String _tomtom = '';
  String _here = '';
  int _at = 0;
  String _day = '';
  int _dayN = 0;
  String _month = '';
  int _monthN = 0;
  Future<void>? _loading;

  String get tomtomKey => _tomtom;
  String get hereKey => _here;
  bool get hasTomtom => _tomtom.isNotEmpty;
  bool get hasHere => _here.isNotEmpty;

  String get _today {
    final t = _clock();
    return '${t.year.toString().padLeft(4, '0')}-${t.month.toString().padLeft(2, '0')}-${t.day.toString().padLeft(2, '0')}';
  }

  // 车机用 UTC 算「这个月」，这里也一样，两边才对得上。
  String get _thisMonth => _clock().toUtc().toIso8601String().substring(0, 7);

  int get hereToday => _day == _today ? _dayN : 0;
  int get hereThisMonth => _month == _thisMonth ? _monthN : 0;
  bool get canHere =>
      hasHere && hereToday < hereDayCap && hereThisMonth < hereMonthCap;

  Future<void> load() => _loading ??= _load();

  Future<void> _load() async {
    try {
      final p = await SharedPreferences.getInstance();
      _tomtom = p.getString('sk_tomtom') ?? '';
      _here = p.getString('sk_here') ?? '';
      _at = p.getInt('sk_at') ?? 0;
      _day = p.getString('sk_day') ?? '';
      _dayN = p.getInt('sk_day_n') ?? 0;
      _month = p.getString('sk_month') ?? '';
      _monthN = p.getInt('sk_month_n') ?? 0;
    } catch (_) {}
  }

  Future<void> _store() async {
    try {
      final p = await SharedPreferences.getInstance();
      await p.setString('sk_tomtom', _tomtom);
      await p.setString('sk_here', _here);
      await p.setInt('sk_at', _at);
      await p.setString('sk_day', _day);
      await p.setInt('sk_day_n', _dayN);
      await p.setString('sk_month', _month);
      await p.setInt('sk_month_n', _monthN);
    } catch (_) {}
  }

  Map<String, dynamic> _doc() => {
        'tomtomKey': _tomtom,
        'hereKey': _here,
        'updatedAt': _at,
        'hereDay': _today,
        'hereDayN': hereToday,
        'hereMonth': _thisMonth,
        'hereMonthN': hereThisMonth,
      };

  /// 用户改了密钥：存在手机，再送到云端让车机也用。
  Future<void> setKeys(String tomtom, String here,
      [SearchKeysRemote? remote]) async {
    await load();
    _tomtom = _clean(tomtom);
    _here = _clean(here);
    _at = _clock().millisecondsSinceEpoch;
    notifyListeners();
    await _store();
    if (remote != null) {
      try {
        await remote.write(_doc());
      } catch (_) {}
    }
  }

  /// 贴了整条网址时只取 key= 后面那段；去掉空白。
  static String _clean(String v) {
    final m = RegExp(r'[?&]key=([A-Za-z0-9_-]{10,})').firstMatch(v);
    return (m != null ? m.group(1)! : v).replaceAll(RegExp(r'\s+'), '');
  }

  /// HERE 问了一次：次数 +1，记下来并送到云端。
  Future<void> countHere([SearchKeysRemote? remote]) async {
    await load();
    _roll();
    _dayN++;
    _monthN++;
    notifyListeners();
    await _store();
    if (remote != null) {
      try {
        await remote.write(_doc());
      } catch (_) {}
    }
  }

  void _roll() {
    if (_day != _today) {
      _day = _today;
      _dayN = 0;
    }
    if (_month != _thisMonth) {
      _month = _thisMonth;
      _monthN = 0;
    }
  }

  /// 和云端对一下。没网络时什么都不变。
  Future<void> sync(SearchKeysRemote remote) async {
    await load();
    try {
      final d = await remote.read() ?? <String, dynamic>{};
      final ra = (d['updatedAt'] as num?)?.toInt() ?? 0;
      var changed = false;
      var write = false;
      final rt = d['tomtomKey'];
      final rh = d['hereKey'];
      if (ra > _at && (rt is String || rh is String)) {
        _tomtom = rt is String ? rt : '';
        _here = rh is String ? rh : '';
        _at = ra;
        changed = true;
      } else if (_at > ra || (ra == 0 && _at == 0 && (hasTomtom || hasHere))) {
        if (_at == 0) _at = _clock().millisecondsSinceEpoch;
        write = true;
      }
      _roll();
      final dn =
          d['hereDay'] == _today ? (d['hereDayN'] as num?)?.toInt() ?? 0 : 0;
      final mn = d['hereMonth'] == _thisMonth
          ? (d['hereMonthN'] as num?)?.toInt() ?? 0
          : 0;
      if (dn > _dayN) {
        _dayN = dn;
        changed = true;
      }
      if (mn > _monthN) {
        _monthN = mn;
        changed = true;
      }
      if (_dayN > dn ||
          _monthN > mn ||
          d['hereDay'] != _today ||
          d['hereMonth'] != _thisMonth) {
        write = true;
      }
      if (changed) {
        await _store();
        notifyListeners();
      }
      if (write) {
        await _store();
        await remote.write(_doc());
      }
    } catch (_) {}
  }
}
