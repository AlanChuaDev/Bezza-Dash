import 'dart:convert';
import 'dart:math' as math;

import 'package:flutter/foundation.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'firestore_service.dart';
import 'place_search.dart';

/// 云端那一份：vehicles/{id}/status/freq {items, gone, clr, updatedAt}，手机和车机共用。
abstract class FrequentRemote {
  Future<Map<String, dynamic>?> read();
  Future<void> write(Map<String, dynamic> data);
}

class FirestoreFrequentRemote implements FrequentRemote {
  FirestoreFrequentRemote(this.fs);

  final FirestoreService fs;

  @override
  Future<Map<String, dynamic>?> read() =>
      fs.statusDocOnce('freq').timeout(const Duration(seconds: 8));

  @override
  Future<void> write(Map<String, dynamic> data) => fs.saveFrequent(data);
}

class FreqPlace {
  FreqPlace({
    required this.name,
    this.sub = '',
    required this.lat,
    required this.lng,
    this.n = 1,
    this.t = 0,
    this.keep = false,
    List<String>? al,
  }) : al = al ?? [];

  String name;
  String sub;
  double lat;
  double lng;
  double n;
  int t;

  /// 永远记住（用 HERE 找到的）：不随时间变淡，也不会被挤掉。
  bool keep;

  /// 学到的打法：你打过这几个字、选了这个地方。
  List<String> al;

  Map<String, dynamic> toMap() => {
        'name': name,
        'sub': sub,
        'la': lat,
        'ln': lng,
        'n': (n * 100).round() / 100,
        't': t,
        'k': keep ? 1 : 0,
        'a': al.take(6).toList(),
      };

  static FreqPlace? fromMap(dynamic m) {
    if (m is! Map) return null;
    final la = m['la'];
    final ln = m['ln'];
    if (la is! num || ln is! num) return null;
    final a = m['a'];
    return FreqPlace(
      name: (m['name'] ?? '').toString(),
      sub: (m['sub'] ?? '').toString(),
      lat: la.toDouble(),
      lng: ln.toDouble(),
      n: math.max(1, (m['n'] as num?)?.toDouble() ?? 1),
      t: (m['t'] as num?)?.toInt() ?? 0,
      keep: (m['k'] is num && m['k'] != 0) || m['k'] == true,
      al: a is List ? a.map((e) => e.toString()).toList() : [],
    );
  }
}

/// 常去的地方（自动记的）：搜过 / 发送过 +1、+2，越常去越近期去的分数越高（60 天减半）。
/// 用 HERE 找到的地方永远记住；打过的字也学起来，下次打同样的字它直接出现。
/// 和车机同步：同一个地方次数取大、时间取新；删掉的记在 gone，清空记在 clr。
class FrequentPlaces extends ChangeNotifier {
  FrequentPlaces({DateTime Function()? clock}) : _clock = clock ?? DateTime.now;

  static final FrequentPlaces instance = FrequentPlaces();

  static const _kItems = 'freq_items_v1';
  static const _kGone = 'freq_gone_v1';
  static const _kClr = 'freq_clr_v1';
  static const _near = 120.0; // 米
  static const maxNormal = 150;
  static const maxKeep = 300;

  final DateTime Function() _clock;
  List<FreqPlace> _items = [];
  List<Map<String, num>> _gone = [];
  int _clr = 0;
  Future<void>? _loading;

  List<FreqPlace> get items => List.unmodifiable(_items);

  int get _now => _clock().millisecondsSinceEpoch;

  Future<void> load() => _loading ??= _load();

  Future<void> _load() async {
    try {
      final p = await SharedPreferences.getInstance();
      final raw = p.getString(_kItems);
      if (raw != null) {
        final l = jsonDecode(raw);
        if (l is List) {
          _items = l.map(FreqPlace.fromMap).whereType<FreqPlace>().toList();
        }
      }
      final g = p.getString(_kGone);
      if (g != null) {
        final l = jsonDecode(g);
        if (l is List) {
          _gone = [
            for (final e in l)
              if (e is Map && e['la'] is num && e['ln'] is num)
                {'la': e['la'] as num, 'ln': e['ln'] as num, 't': (e['t'] as num?) ?? 0}
          ];
        }
      }
      _clr = p.getInt(_kClr) ?? 0;
    } catch (_) {}
  }

  Future<void> _store() async {
    try {
      final p = await SharedPreferences.getInstance();
      await p.setString(_kItems, jsonEncode(_items.map((e) => e.toMap()).toList()));
      await p.setString(_kGone, jsonEncode(_gone));
      await p.setInt(_kClr, _clr);
    } catch (_) {}
  }

  static double _meters(double la1, double ln1, double la2, double ln2) {
    const r = 6371000.0;
    double rad(double d) => d * math.pi / 180;
    final dLa = rad(la2 - la1);
    final dLn = rad(ln2 - ln1);
    final a = math.pow(math.sin(dLa / 2), 2) +
        math.cos(rad(la1)) * math.cos(rad(la2)) * math.pow(math.sin(dLn / 2), 2);
    return 2 * r * math.asin(math.sqrt(a.toDouble()));
  }

  bool _isNear(FreqPlace a, double lat, double lng) =>
      _meters(a.lat, a.lng, lat, lng) < _near;

  double weight(FreqPlace x) => x.keep
      ? x.n + 1
      : x.n * math.pow(0.5, (_now - x.t) / (60 * 86400000.0));

  static String norm(String s) => s
      .toLowerCase()
      .replaceAll(RegExp(r'[^a-z0-9一-鿿]+'), ' ')
      .trim();

  void _trim() {
    _items.sort((a, b) => weight(b).compareTo(weight(a)));
    final keep = _items.where((e) => e.keep).take(maxKeep);
    final rest = _items.where((e) => !e.keep).take(maxNormal);
    _items = [...keep, ...rest]..sort((a, b) => weight(b).compareTo(weight(a)));
  }

  /// 选了 / 发送了一个地方：次数 +k；[keep] = true（用 HERE 找到的）就永远记住。
  Future<void> bump(PlaceResult p, double k, {bool keep = false}) async {
    await load();
    var x = _items.where((e) => _isNear(e, p.lat, p.lng)).firstOrNull;
    if (x == null) {
      x = FreqPlace(name: p.name, sub: p.address, lat: p.lat, lng: p.lng, n: 0);
      _items.add(x);
    } else if (p.name.isNotEmpty) {
      x.name = p.name;
      if (p.address.isNotEmpty) x.sub = p.address;
    }
    x.n = math.min(500, x.n + k);
    x.t = _now;
    if (keep) x.keep = true;
    _trim();
    notifyListeners();
    await _store();
  }

  /// 学起来：你打这几个字、选了这个地方 → 下次打同样的字它直接出现（最多记 6 种打法）。
  Future<void> learn(PlaceResult p, String query) async {
    await load();
    final nq = norm(query);
    if (nq.length < 2) return;
    final x = _items.where((e) => _isNear(e, p.lat, p.lng)).firstOrNull;
    if (x == null) return;
    x.al = [nq, ...x.al.where((a) => a != nq)].take(6).toList();
    await _store();
  }

  /// 打字时：名字 / 地址 / 学到的打法对得上的，最多 4 个，排最前面。
  List<PlaceResult> mine(String q) {
    final nq = norm(q);
    if (nq.isEmpty) return const [];
    final ws = nq.split(' ').where((w) => w.isNotEmpty).toList();
    final hits = _items.where((p) {
      final t = '${norm(p.name)} ${norm(p.sub)} ${p.al.join(' ')}';
      return ws.every(t.contains);
    }).toList()
      ..sort((a, b) => weight(b).compareTo(weight(a)));
    return [
      for (final p in hits.take(4))
        PlaceResult(
            name: p.name, address: p.sub, lat: p.lat, lng: p.lng, source: '常去')
    ];
  }

  /// 删掉一个：记在 gone，同步时车机也删。
  Future<void> forget(double lat, double lng) async {
    await load();
    _items.removeWhere((e) => _isNear(e, lat, lng));
    _gone.add({'la': lat, 'ln': lng, 't': _now});
    if (_gone.length > 100) _gone = _gone.sublist(_gone.length - 100);
    notifyListeners();
    await _store();
  }

  Future<void> clearAll() async {
    await load();
    _items = [];
    _clr = _now;
    notifyListeners();
    await _store();
  }

  /// 和云端合并。没网络时什么都不变。
  Future<void> sync(FrequentRemote remote) async {
    await load();
    try {
      final d = await remote.read() ?? <String, dynamic>{};
      final clr = math.max((d['clr'] as num?)?.toInt() ?? 0, _clr);
      final gone = <Map<String, num>>[];
      for (final g in [
        ...((d['gone'] is List) ? d['gone'] as List : const []),
        ..._gone,
      ]) {
        if (g is! Map || g['la'] is! num || g['ln'] is! num) continue;
        final la = (g['la'] as num).toDouble();
        final ln = (g['ln'] as num).toDouble();
        final t = (g['t'] as num?) ?? 0;
        final o = gone.where((e) => _meters(e['la']!.toDouble(), e['ln']!.toDouble(), la, ln) < _near).firstOrNull;
        if (o != null) {
          if (t > o['t']!) o['t'] = t;
        } else {
          gone.add({'la': la, 'ln': ln, 't': t});
        }
      }
      gone.sort((a, b) => b['t']!.compareTo(a['t']!));
      if (gone.length > 100) gone.length = 100;

      bool dead(FreqPlace x) =>
          x.t <= clr ||
          gone.any((g) =>
              g['t']! >= x.t &&
              _meters(g['la']!.toDouble(), g['ln']!.toDouble(), x.lat, x.lng) < _near);

      final out = <FreqPlace>[];
      final t0 = <FreqPlace, int>{};
      void add(FreqPlace x) {
        if (dead(x)) return;
        final o = out.where((y) => _isNear(y, x.lat, x.lng)).firstOrNull;
        if (o == null) {
          out.add(FreqPlace(
              name: x.name, sub: x.sub, lat: x.lat, lng: x.lng, n: x.n, t: x.t,
              keep: x.keep, al: [...x.al]));
          t0[out.last] = x.t;
          return;
        }
        final newer = x.t > o.t;
        final alNewer = x.t > (t0[o] ?? 0);
        if (newer) {
          o.name = x.name;
          if (x.sub.isNotEmpty) o.sub = x.sub;
          o.lat = x.lat;
          o.lng = x.lng;
        }
        o.n = math.max(o.n, x.n);
        o.t = math.max(o.t, x.t);
        if (x.keep) o.keep = true;
        final merged = alNewer ? [...x.al, ...o.al] : [...o.al, ...x.al];
        o.al = merged.toSet().where((a) => a.isNotEmpty).take(6).toList();
      }

      final ri = d['items'];
      if (ri is List) {
        ri.map(FreqPlace.fromMap).whereType<FreqPlace>().forEach(add);
      }
      _items.forEach(add);
      _items = out;
      _gone = gone;
      _clr = clr;
      _trim();
      await _store();
      notifyListeners();

      String sig(List l) => jsonEncode(l);
      final mine = _items
          .map((e) => [e.lat, e.lng, (e.n * 100).round(), e.t, e.keep ? 1 : 0, e.al.take(6).join('|')])
          .toList();
      final theirs = (ri is List ? ri : const [])
          .map(FreqPlace.fromMap)
          .whereType<FreqPlace>()
          .map((e) => [e.lat, e.lng, (e.n * 100).round(), e.t, e.keep ? 1 : 0, e.al.take(6).join('|')])
          .toList();
      final goneChanged = jsonEncode(gone.map((g) => [g['la'], g['ln'], g['t']]).toList()) !=
          jsonEncode(((d['gone'] is List) ? d['gone'] as List : const [])
              .whereType<Map>()
              .map((g) => [g['la'], g['ln'], g['t']])
              .toList());
      if (sig(mine) != sig(theirs) || goneChanged || clr != ((d['clr'] as num?)?.toInt() ?? 0)) {
        await remote.write({
          'items': _items.map((e) => e.toMap()).toList(),
          'gone': gone.map((g) => {'la': g['la'], 'ln': g['ln'], 't': g['t']}).toList(),
          'clr': clr,
          'updatedAt': _now,
        });
      }
    } catch (_) {}
  }
}
