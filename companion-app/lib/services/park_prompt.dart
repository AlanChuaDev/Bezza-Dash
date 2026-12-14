import 'package:shared_preferences/shared_preferences.dart';

import 'car_bt.dart';
import 'car_location.dart';

/// 「已停好车？」的手机兜底（后台检查约 15 分钟一次，尽力而为）。
///
/// 正常是车机负责：车上的蓝牙断开约 12 秒，车机用 ntfy 推「已停好车？」，
/// 点开的链接是 `bezza://parking?at=<断开时间毫秒>`，同时把这个时间写进云端
/// `status/location.parkPromptAt`。这里只在车机没提醒到时补一条本地通知。
///
/// 去重：每次停车用 `parkedAt`（毫秒）当键。下面任何一个「提醒时间」落在这次停车
/// 开始前 [parkPromptLead] 以后，就算这次停车已经提醒过：
/// · 云端 parkPromptAt（车机 ntfy 发出去了）
/// · 点开过的 `bezza://parking?at=`（手机这边看到了）
/// · 手机自己的「上车蓝牙」弹过的那次断开（原生写进来的）
const parkPromptLink = 'bezza://parking';

/// 车机在停车判定之前就提醒（断开 12 秒 vs 45 秒写 parked），差一点也算同一次。
const parkPromptLead = Duration(minutes: 2);

/// 停了太久才看到（手机关机、刚装 app）就不提醒了。
const parkPromptMaxAge = Duration(hours: 3);

/// 本地通知的 id（状态类 3000 起、日期类 2000 起、原生上车蓝牙 4501）。
const parkPromptNotifyId = 4510;

/// `bezza://parking?at=123` → 停车页的链接；at 没有就不带。
String parkingLink([int? at]) => at == null || at <= 0 ? parkPromptLink : '$parkPromptLink?at=$at';

/// 解析停车深链接：不是 `bezza://parking` 回 null；是的话回 at（没有 / 不合法 = 0）。
int? parseParkingLink(String? link) {
  final u = Uri.tryParse((link ?? '').trim());
  if (u == null || u.scheme.toLowerCase() != 'bezza') return null;
  final target = u.host.isNotEmpty ? u.host : u.path.replaceAll('/', '');
  if (target.toLowerCase() != 'parking') return null;
  final at = int.tryParse(u.queryParameters['at'] ?? '') ?? 0;
  return at > 0 ? at : 0;
}

/// 云端 location 里的 parkPromptAt（毫秒）。
int parkPromptAtFrom(Map<String, dynamic>? m) {
  final v = m == null ? null : m['parkPromptAt'];
  if (v is num) return v.toInt();
  if (v is String) return int.tryParse(v) ?? 0;
  return 0;
}

class ParkPromptDecision {
  const ParkPromptDecision({this.key = 0, this.notify = false, this.title = '', this.body = '', this.payload = ''});

  /// 这次停车的键（parkedAt 毫秒）；0 = 现在没停车。
  final int key;
  final bool notify;
  final String title;
  final String body;
  final String payload;
}

/// 要不要补一条「停好车了？」。
/// [lastKey] 是上次已经处理过（提醒过 / 判定不用提醒）的停车键。
ParkPromptDecision decideParkPrompt({
  required CarLocation? loc,
  required int carPromptAt,
  required int linkOpenedAt,
  required int phoneBtAt,
  required int lastKey,
  required DateTime now,
}) {
  final at = loc != null && loc.parked ? loc.parkedAt : null;
  if (at == null) return const ParkPromptDecision();
  final key = at.millisecondsSinceEpoch;
  if (key <= lastKey) return ParkPromptDecision(key: key);
  final age = now.difference(at);
  if (age > parkPromptMaxAge) return ParkPromptDecision(key: key);
  final since = key - parkPromptLead.inMilliseconds;
  final covered = [carPromptAt, linkOpenedAt, phoneBtAt].any((t) => t > 0 && t >= since);
  if (covered) return ParkPromptDecision(key: key);
  return ParkPromptDecision(
    key: key,
    notify: true,
    title: parkingNotifyTitle,
    body: '$parkingNotifyBody（${formatClock(at, now)} 停的）',
    payload: parkingLink(key),
  );
}

/// 去重用的几个记录（shared_preferences；原生的上车蓝牙也写同一个文件）。
class ParkPromptStore {
  ParkPromptStore._();

  static const kLastKey = 'park_prompt_key';
  static const kLinkAt = 'park_link_at';

  /// 原生 CarBt.kt 弹过「已停好车？」就写这个（FlutterSharedPreferences 里的 flutter.park_bt_at）。
  static const kPhoneBtAt = 'park_bt_at';

  static int _int(SharedPreferences p, String k) {
    final v = p.get(k);
    return v is int ? v : 0;
  }

  /// 点开了停车链接（ntfy / 本地通知）：这次停车不用再提醒。
  static Future<void> markLinkOpened(int at) async {
    if (at <= 0) return;
    final p = await SharedPreferences.getInstance();
    if (at > _int(p, kLinkAt)) await p.setInt(kLinkAt, at);
  }

  /// 读一次 location，该提醒就回要发的内容并记下键；不该提醒回 null。
  static Future<ParkPromptDecision?> check(Map<String, dynamic>? location, DateTime now) async {
    final p = await SharedPreferences.getInstance();
    await p.reload();
    final d = decideParkPrompt(
      loc: CarLocation.fromMap(location),
      carPromptAt: parkPromptAtFrom(location),
      linkOpenedAt: _int(p, kLinkAt),
      phoneBtAt: _int(p, kPhoneBtAt),
      lastKey: _int(p, kLastKey),
      now: now,
    );
    if (d.key > _int(p, kLastKey)) await p.setInt(kLastKey, d.key);
    return d.notify ? d : null;
  }
}
