// 车机每约 60 秒写一次的 vehicles/{id}/status/range，以及手机和车机共用的 status/fuel（油量设定）。
// 纯 Dart，可以直接单元测试。手机不自己算油量。

DateTime? _ms(Object? v) {
  if (v == null) return null;
  if (v is DateTime) return v;
  if (v is num && v.isFinite && v > 0) return DateTime.fromMillisecondsSinceEpoch(v.toInt());
  try {
    final d = (v as dynamic).toDate(); // Firestore Timestamp
    return d is DateTime ? d : null;
  } catch (_) {
    return null;
  }
}

double? _num(Object? v) => v is num && v.isFinite ? v.toDouble() : null;

class RangeStatus {
  const RangeStatus({this.rangeKm, this.litres, this.pct, this.odoM, this.at});

  /// 超过这么久没更新，就当车机离线。
  static const offlineAfter = Duration(minutes: 10);

  final double? rangeKm;
  final double? litres;
  final double? pct;
  final double? odoM;
  final DateTime? at;

  factory RangeStatus.fromMap(Map<String, dynamic>? m) {
    if (m == null) return const RangeStatus();
    return RangeStatus(
      rangeKm: _num(m['rangeKm']),
      litres: _num(m['litres']),
      pct: _num(m['pct']),
      odoM: _num(m['odoM']),
      at: _ms(m['at']),
    );
  }

  bool get hasData => rangeKm != null;

  /// 没有 at、或 at 超过 10 分钟没更新 = 车机离线（时钟差一点点也不要紧）。
  bool isOffline(DateTime now) {
    final t = at;
    return t == null || now.difference(t) > offlineAfter;
  }

  /// 距离上次更新多久；没有 at 回 null。
  Duration? age(DateTime now) => at == null ? null : now.difference(at!);

  /// 油量百分比 0..100（没有 pct 就空）。
  double? get fraction {
    final p = pct;
    if (p == null) return null;
    return (p > 1 ? p / 100 : p).clamp(0.0, 1.0); // 容忍车机给 0..1 或 0..100
  }
}

/// 车机离线说明，例如「车机离线 · 上次更新 12 分钟前」。
String offlineLabel(RangeStatus? r, DateTime now) {
  final a = r?.age(now);
  if (a == null) return '车机离线 · 还没有收到过数据';
  return '车机离线 · 上次更新 ${_span(a)}前';
}

String _span(Duration d) {
  if (d.isNegative || d.inMinutes < 1) return '不到 1 分钟';
  if (d.inMinutes < 60) return '${d.inMinutes} 分钟';
  if (d.inHours < 24) return '${d.inHours} 小时';
  return '${d.inDays} 天';
}

/// status/fuel：油量状态 + 手机发给车机的设定请求。
class FuelState {
  const FuelState({
    this.tankL,
    this.consL100,
    this.warn1Km = defaultWarn1Km,
    this.warn2Km = defaultWarn2Km,
    this.by,
    this.setRangeKm,
    this.setAt,
    this.updatedAt,
  });

  static const defaultWarn1Km = 100.0;
  static const defaultWarn2Km = 50.0;

  final double? tankL;
  final double? consL100;
  final double warn1Km;
  final double warn2Km;
  final String? by;
  final double? setRangeKm;
  final DateTime? setAt;
  final DateTime? updatedAt;

  factory FuelState.fromMap(Map<String, dynamic>? m) {
    if (m == null) return const FuelState();
    double pos(Object? v, double fallback) {
      final n = _num(v);
      return n != null && n > 0 ? n : fallback;
    }

    double? posOrNull(Object? v) {
      final n = _num(v);
      return n != null && n > 0 ? n : null;
    }

    var w1 = pos(m['warn1Km'], defaultWarn1Km), w2 = pos(m['warn2Km'], defaultWarn2Km);
    if (w2 >= w1) {
      w1 = defaultWarn1Km;
      w2 = defaultWarn2Km;
    }
    return FuelState(
      tankL: posOrNull(m['tankL']),
      consL100: posOrNull(m['consL100']),
      warn1Km: w1,
      warn2Km: w2,
      by: m['by'] is String ? m['by'] as String : null,
      setRangeKm: posOrNull(m['setRangeKm']),
      setAt: _ms(m['setAt']),
      updatedAt: _ms(m['updatedAt']),
    );
  }

  /// 手机刚发了「设定续航」，车机还没用新的续航回应（status/range 的 at 还没超过 setAt）。
  bool setPending(RangeStatus? range) {
    final s = setAt;
    if (setRangeKm == null || s == null) return false;
    final a = range?.at;
    return a == null || a.isBefore(s);
  }
}

/// 设定续航的输入检查：1 – 2000 km，整数。不合法回 null。
double? parseRangeInput(String text) {
  final v = double.tryParse(text.trim().replaceAll(',', '.'));
  if (v == null || !v.isFinite || v < 1 || v > 2000) return null;
  return v.roundToDouble();
}
