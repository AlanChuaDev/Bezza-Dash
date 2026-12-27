// 车机「保养和路税」的云端镜像：vehicles/{id}/status/maintenance。
// 这个文件只用纯 Dart（不依赖 Flutter / Firestore），算法可以直接单元测试。
// 算法和车机（app.js 的 Service）一致：机油按里程（每 N 公里）和月份（每 N 个月）两个限制，先到的算；
// 路税、保险只看到期日；车机在到期前 30 天 / 机油剩 500 公里或 14 天开始提醒。

enum MaintLevel { none, ok, warn, bad }

/// 把 'YYYY-MM-DD' 变成当地日期；空字符串或格式不对回 null。
DateTime? parseDay(Object? v) {
  if (v is! String) return null;
  final m = RegExp(r'^(\d{4})-(\d{2})-(\d{2})$').firstMatch(v);
  if (m == null) return null;
  final y = int.parse(m.group(1)!), mo = int.parse(m.group(2)!), d = int.parse(m.group(3)!);
  final t = DateTime(y, mo, d);
  return t.month == mo && t.day == d ? t : null; // 2026-02-31 这种不存在的日期不要
}

String fmtDay(DateTime d) =>
    '${d.year.toString().padLeft(4, '0')}-${d.month.toString().padLeft(2, '0')}-${d.day.toString().padLeft(2, '0')}';

/// 日历天数差（to - from），只比日期，不受夏令时、几点钟影响。
int daysBetween(DateTime from, DateTime to) =>
    DateTime.utc(to.year, to.month, to.day).difference(DateTime.utc(from.year, from.month, from.day)).inDays;

/// 加 n 个月。和车机的 JS setMonth 一样：8 月 31 日 + 6 个月 = 2 月 31 日 = 3 月 3 日。
DateTime addMonths(DateTime d, int n) => DateTime(d.year, d.month + n, d.day);

class MaintenanceStatus {
  const MaintenanceStatus({
    this.oilEveryKm = 10000,
    this.oilEveryMon = 6,
    this.oilDate,
    this.oilSinceKm,
    this.oilNextKm,
    this.roadTax,
    this.insurance,
    this.oilChangedAt,
    this.updatedAt,
    this.updatedBy = '',
    this.carSyncedAt,
    this.appliedPhoneAt,
  });

  final double oilEveryKm;
  final int oilEveryMon;
  final DateTime? oilDate;
  final double? oilSinceKm; // 换机油后已开多少公里（车机算出来；对准过总里程就按总里程）
  final double? oilNextKm; // 下次换机油时仪表的总里程（车机对准过总里程才有）
  final DateTime? roadTax;
  final DateTime? insurance;
  final DateTime? oilChangedAt;
  final DateTime? updatedAt;
  final String updatedBy; // 'car' | 'phone'
  final DateTime? carSyncedAt; // 车机最后一次上传
  final DateTime? appliedPhoneAt; // 车机已经套用到哪一次手机修改

  static double? _num(Object? v) => v is num && v.isFinite ? v.toDouble() : null;

  // Firestore 的 Timestamp 有 toDate()；测试里可以直接给 DateTime
  static DateTime? _ts(Object? v) {
    if (v == null) return null;
    if (v is DateTime) return v;
    try {
      final d = (v as dynamic).toDate();
      return d is DateTime ? d : null;
    } catch (_) {
      return null;
    }
  }

  factory MaintenanceStatus.fromMap(Map<String, dynamic> m) {
    final km = _num(m['oilEveryKm']), mon = _num(m['oilEveryMon']);
    return MaintenanceStatus(
      oilEveryKm: km != null && km > 0 ? km : 10000,
      oilEveryMon: mon != null && mon >= 1 ? mon.round() : 6,
      oilDate: parseDay(m['oilDate']),
      oilSinceKm: _num(m['oilSinceKm']),
      oilNextKm: _num(m['oilNextKm']),
      roadTax: parseDay(m['roadTax']),
      insurance: parseDay(m['insurance']),
      oilChangedAt: _ts(m['oilChangedAt']),
      updatedAt: _ts(m['updatedAt']),
      updatedBy: m['updatedBy'] is String ? m['updatedBy'] as String : '',
      carSyncedAt: _ts(m['carSyncedAt']),
      appliedPhoneAt: _ts(m['appliedPhoneAt']),
    );
  }

  /// 车机最后一次和云端同步的时间；车机还没上传过就是 null。
  DateTime? get lastCarSync => carSyncedAt ?? (updatedBy == 'car' ? updatedAt : null);

  /// 手机刚改过、车机还没套用。
  bool get pendingOnCar {
    if (updatedBy != 'phone') return false;
    final at = updatedAt;
    if (at == null) return true; // 刚写入，服务器时间还没回来
    final done = appliedPhoneAt;
    return done == null || done.isBefore(at);
  }
}

/// 机油的算法结果。
class OilReport {
  const OilReport({
    required this.level,
    this.kmSince,
    required this.everyKm,
    this.kmLeft,
    this.monthsSince,
    required this.everyMon,
    this.daysLeft,
    this.dueDate,
    this.kmUsed,
    this.dayUsed,
    this.first,
  });

  final MaintLevel level;
  final double? kmSince; // 已开公里
  final double everyKm;
  final double? kmLeft; // 还能开多少公里（负数 = 超了）
  final double? monthsSince; // 距离上次换机油几个月
  final int everyMon;
  final int? daysLeft; // 距离「几个月」这条限制还有几天（负数 = 超了）
  final DateTime? dueDate;
  final double? kmUsed; // 里程用掉的比例 0..1+
  final double? dayUsed; // 时间用掉的比例 0..1+
  final String? first; // 'km' | 'days'：哪个限制先到

  bool get hasData => kmSince != null || daysLeft != null;
}

OilReport oilReport(MaintenanceStatus s, DateTime now) {
  final since = s.oilSinceKm;
  final kmLeft = since == null ? null : s.oilEveryKm - since;
  final kmUsed = since == null ? null : since / s.oilEveryKm;

  int? daysLeft;
  double? months, dayUsed;
  DateTime? due;
  final od = s.oilDate;
  if (od != null) {
    due = addMonths(od, s.oilEveryMon);
    daysLeft = daysBetween(now, due);
    final total = daysBetween(od, due), gone = daysBetween(od, now);
    months = gone / 30.4375;
    dayUsed = total > 0 ? gone / total : null;
  }

  var level = MaintLevel.none;
  if (kmLeft != null || daysLeft != null) {
    final bad = (kmLeft != null && kmLeft <= 0) || (daysLeft != null && daysLeft < 0);
    final warn = (kmLeft != null && kmLeft <= 500) || (daysLeft != null && daysLeft <= 14);
    level = bad ? MaintLevel.bad : (warn ? MaintLevel.warn : MaintLevel.ok);
  }

  String? first;
  if (kmUsed != null && dayUsed != null) {
    first = kmUsed >= dayUsed ? 'km' : 'days';
  } else if (kmUsed != null) {
    first = 'km';
  } else if (dayUsed != null) {
    first = 'days';
  }

  return OilReport(
    level: level,
    kmSince: since,
    everyKm: s.oilEveryKm,
    kmLeft: kmLeft,
    monthsSince: months,
    everyMon: s.oilEveryMon,
    daysLeft: daysLeft,
    dueDate: due,
    kmUsed: kmUsed,
    dayUsed: dayUsed,
    first: first,
  );
}

/// 路税 / 保险：只看到期日。
class DateReport {
  const DateReport(this.level, this.daysLeft);
  final MaintLevel level;
  final int? daysLeft; // null = 没填；负数 = 已过期
  bool get expired => daysLeft != null && daysLeft! < 0;
}

DateReport dateReport(DateTime? expiry, DateTime now) {
  if (expiry == null) return const DateReport(MaintLevel.none, null);
  final d = daysBetween(now, expiry);
  return DateReport(d < 0 ? MaintLevel.bad : (d <= 30 ? MaintLevel.warn : MaintLevel.ok), d);
}
