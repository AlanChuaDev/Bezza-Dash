import 'dart:async';
import 'dart:convert';
import 'dart:io';

/// 从别的 app「分享」过来的地点：一定有名字或坐标，坐标可能没有。
class SharedPlace {
  const SharedPlace({
    required this.name,
    this.address = '',
    this.lat,
    this.lng,
  });

  final String name;
  final String address;
  final double? lat;
  final double? lng;

  bool get hasCoords => lat != null && lng != null;

  @override
  String toString() => 'SharedPlace($name, $address, $lat, $lng)';
}

/// 短链跟完重定向后的结果：最终网址 + 网页内容（可以是空的）。
class ResolvedLink {
  const ResolvedLink(this.url, [this.body = '']);
  final Uri url;
  final String body;
}

/// 跟随短链的重定向。测试里换成假的。
typedef LinkResolver = Future<ResolvedLink?> Function(Uri url);

const sharedPlaceFallbackName = '分享的地点';

const _shortHosts = {'maps.app.goo.gl', 'goo.gl', 'g.co', 'app.goo.gl'};

final _urlRe = RegExp(
  r'''(?:https?://|geo:|waze://)[^\s<>"']+''',
  caseSensitive: false,
);

final _pairRe = RegExp(
    r'^\s*(?:loc:)?\s*(-?\d{1,3}(?:\.\d+)?)\s*,\s*(-?\d{1,3}(?:\.\d+)?)\s*$');
final _pinRe = RegExp(r'!3d(-?\d{1,3}(?:\.\d+)?)!4d(-?\d{1,3}(?:\.\d+)?)');
final _atRe = RegExp(r'/@(-?\d{1,3}\.\d+),(-?\d{1,3}\.\d+)');
final _centerRe = RegExp(r'center=(-?\d{1,3}\.\d+)(?:%2C|,)(-?\d{1,3}\.\d+)',
    caseSensitive: false);
final _geoQRe = RegExp(
    r'^\s*(-?\d{1,3}(?:\.\d+)?)\s*,\s*(-?\d{1,3}(?:\.\d+)?)\s*(?:\((.*)\))?\s*$');

/// "3.14, 101.7" → 坐标。[needDecimals]：纯文字时两个数都要带小数点，免得把门牌号当坐标。
({double lat, double lng})? parseLatLng(String? s,
    {bool needDecimals = false}) {
  if (s == null) return null;
  final m = _pairRe.firstMatch(s);
  if (m == null) return null;
  if (needDecimals && !(m[1]!.contains('.') && m[2]!.contains('.'))) {
    return null;
  }
  return _valid(m[1]!, m[2]!);
}

({double lat, double lng})? _valid(String a, String b) {
  final lat = double.tryParse(a);
  final lng = double.tryParse(b);
  if (lat == null || lng == null) return null;
  if (lat.abs() > 90 || lng.abs() > 180) return null;
  if (lat == 0 && lng == 0) return null;
  return (lat: lat, lng: lng);
}

bool isShortMapLink(Uri uri) =>
    (uri.scheme == 'http' || uri.scheme == 'https') &&
    _shortHosts.contains(uri.host.toLowerCase());

bool _isMapHost(Uri uri) {
  final h = uri.host.toLowerCase();
  if (uri.scheme == 'geo' || uri.scheme == 'waze') return true;
  if (_shortHosts.contains(h)) return true;
  if (h == 'waze.com' || h.endsWith('.waze.com')) return true;
  if (h == 'maps.apple.com') return true;
  final google = h.contains('google.');
  return google && (h.startsWith('maps.') || uri.path.startsWith('/maps'));
}

Map<String, String> _query(Uri uri) {
  try {
    return uri.queryParameters;
  } catch (_) {
    return const {};
  }
}

List<String> _segments(Uri uri) {
  try {
    return uri.pathSegments.map((s) => s.replaceAll('+', ' ')).toList();
  } catch (_) {
    return const [];
  }
}

/// 网址里的坐标。图钉（!3d!4d）最准，其次是参数，最后才是 @（那只是画面中心）。
({double lat, double lng})? coordsFromUrl(Uri uri) {
  final s = uri.toString();
  final pin = _pinRe.firstMatch(s);
  if (pin != null) {
    final v = _valid(pin[1]!, pin[2]!);
    if (v != null) return v;
  }
  final q = _query(uri);
  for (final k in const [
    'll',
    'q',
    'query',
    'destination',
    'daddr',
    'center'
  ]) {
    final v = parseLatLng(q[k]);
    if (v != null) return v;
  }
  final segs = _segments(uri);
  for (final seg in segs.reversed) {
    final v = parseLatLng(seg, needDecimals: true);
    if (v != null) return v;
  }
  final at = _atRe.firstMatch(s);
  if (at != null) return _valid(at[1]!, at[2]!);
  return null;
}

/// 短链打开的网页里找坐标（只认地图自己的写法）。
({double lat, double lng})? coordsFromBody(String body) {
  if (body.isEmpty) return null;
  for (final re in [_pinRe, _centerRe, _atRe]) {
    final m = re.firstMatch(body);
    if (m != null) {
      final v = _valid(m[1]!, m[2]!);
      if (v != null) return v;
    }
  }
  return null;
}

/// 网址里的地名：/place/名字/、/search/名字、q=名字。
String nameFromUrl(Uri uri) {
  final segs = _segments(uri);
  for (var i = 0; i < segs.length - 1; i++) {
    if (segs[i] == 'place' || segs[i] == 'search') {
      final n = segs[i + 1].trim();
      if (n.isNotEmpty && !n.startsWith('@') && !_pairRe.hasMatch(n)) {
        return n;
      }
    }
  }
  final q = _query(uri);
  for (final k in const ['q', 'query', 'destination', 'daddr']) {
    final v = (q[k] ?? '').trim();
    if (v.isNotEmpty && !_pairRe.hasMatch(v)) return v;
  }
  return '';
}

/// 分享的文字里、网址以外的部分当名字（Google 地图会把地点名放在第一行）。
String _hintOutside(String text, Match url) {
  final rest = '${text.substring(0, url.start)}\n${text.substring(url.end)}';
  for (final line in rest.split(RegExp(r'[\r\n]+'))) {
    final t = line.trim();
    if (t.isNotEmpty) return _clip(t);
  }
  return '';
}

String _clip(String s) => s.length > 120 ? s.substring(0, 120) : s;

SharedPlace _named(String raw, {double? lat, double? lng}) {
  final t = raw.trim();
  final i = t.indexOf(',');
  final name = _clip(i > 0 ? t.substring(0, i).trim() : t);
  final address = i > 0 ? _clip(t.substring(i + 1).trim()) : '';
  return SharedPlace(
    name: name.isEmpty ? sharedPlaceFallbackName : name,
    address: address,
    lat: lat,
    lng: lng,
  );
}

SharedPlace? _fromGeo(Uri uri, String hint) {
  final q = _query(uri)['q'] ?? '';
  final m = _geoQRe.firstMatch(q);
  var label = hint;
  ({double lat, double lng})? c;
  if (m != null) {
    c = _valid(m[1]!, m[2]!);
    if (label.isEmpty) label = (m[3] ?? '').trim();
  }
  c ??= parseLatLng(uri.path.split(';').first);
  if (c != null) return _named(label, lat: c.lat, lng: c.lng);
  final name = hint.isNotEmpty ? hint : (m == null ? q.trim() : '');
  return name.isEmpty ? null : _named(name);
}

/// 一个网址（已经不是短链）→ 地点。认不出回 null。
SharedPlace? placeFromUri(Uri uri, {String hint = '', String body = ''}) {
  if (uri.scheme == 'geo') return _fromGeo(uri, hint);
  // 同意页：真正的网址在 continue 里
  if (uri.host.toLowerCase().startsWith('consent.')) {
    final inner = Uri.tryParse(_query(uri)['continue'] ?? '');
    if (inner != null && inner.hasScheme) {
      return placeFromUri(inner, hint: hint, body: body);
    }
  }
  final map = _isMapHost(uri);
  final c = coordsFromUrl(uri) ?? (map ? coordsFromBody(body) : null);
  final name = hint.isNotEmpty ? hint : nameFromUrl(uri);
  if (c != null) return _named(name, lat: c.lat, lng: c.lng);
  if (map && name.isNotEmpty) return _named(name);
  return null;
}

/// 分享进来的文字 → 地点。
/// 认得：maps.app.goo.gl 短链（跟随重定向）、google.com/maps/place/…/@lat,lng、
/// !3d..!4d..、geo:lat,lng、waze.com/ul?ll=、任何带 q=lat,lng 的网址、纯坐标、纯文字（地名）。
/// 回 null = 认不出。只有名字没有坐标时 [SharedPlace.hasCoords] 是 false，由调用方去搜。
Future<SharedPlace?> resolveSharedText(String text,
    {LinkResolver? resolver}) async {
  final t = text.trim();
  if (t.isEmpty) return null;
  final m = _urlRe.firstMatch(t);
  if (m == null) {
    final c = parseLatLng(t, needDecimals: true);
    if (c != null) return _named('', lat: c.lat, lng: c.lng);
    final first = t.split(RegExp(r'[\r\n]+')).first.trim();
    // 纯文字要像个地名：有字母或文字，不是一串符号
    if (!RegExp(r'[\p{L}\p{N}]', unicode: true).hasMatch(first)) return null;
    return _named(first);
  }
  final hint = _hintOutside(t, m);
  var raw = m[0]!.replaceFirst(RegExp(r'[.,，。;；!！]+$'), '');
  // 句子里的右括号不算网址的一部分；geo 的 (名字) 才算
  if (raw.endsWith(')') && !raw.contains('(')) {
    raw = raw.substring(0, raw.length - 1);
  }
  final parsed = Uri.tryParse(raw);
  if (parsed == null) return null;
  var uri = parsed;
  var body = '';
  if (isShortMapLink(uri)) {
    try {
      final r = await (resolver ?? followShortLink)(uri);
      if (r != null) {
        uri = r.url;
        body = r.body;
      }
    } catch (_) {
      // 跟不到：下面还能靠分享文字里的名字去搜
    }
  }
  return placeFromUri(uri, hint: hint, body: body);
}

const _userAgent = 'Mozilla/5.0 (Linux; Android 14) BezzaCompanion/1.0';
const _hopTimeout = Duration(seconds: 8);
const _maxBody = 400 * 1024;

/// 真的去跟短链：一跳一跳看 Location，网址里一出现坐标就停；
/// 到头还没有坐标就把网页读回来（最多 400 KB）给 [coordsFromBody] 找。
Future<ResolvedLink?> followShortLink(Uri url, {int maxHops = 6}) async {
  final client = HttpClient()..connectionTimeout = _hopTimeout;
  try {
    var u = url;
    for (var i = 0; i < maxHops; i++) {
      if (u.scheme != 'http' && u.scheme != 'https') return ResolvedLink(u);
      final req = await client.getUrl(u).timeout(_hopTimeout);
      req.followRedirects = false;
      req.headers.set(HttpHeaders.userAgentHeader, _userAgent);
      final res = await req.close().timeout(_hopTimeout);
      final loc = res.headers.value(HttpHeaders.locationHeader);
      if (res.statusCode >= 300 && res.statusCode < 400 && loc != null) {
        await res.drain<void>().timeout(_hopTimeout);
        u = u.resolve(loc);
        if (coordsFromUrl(u) != null) return ResolvedLink(u);
        continue;
      }
      if (res.statusCode != 200) {
        await res.drain<void>().timeout(_hopTimeout);
        return ResolvedLink(u);
      }
      final bytes = <int>[];
      await for (final chunk in res.timeout(_hopTimeout)) {
        bytes.addAll(chunk);
        if (bytes.length >= _maxBody) break;
      }
      return ResolvedLink(u, utf8.decode(bytes, allowMalformed: true));
    }
    return ResolvedLink(u);
  } finally {
    client.close(force: true);
  }
}
