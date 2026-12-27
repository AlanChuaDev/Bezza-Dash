/// 总里程（跟仪表 ODO 对得上）：vehicles/{id}/status/odo
/// 车机写 km（公里）、at、calKm / calAt（上次对准）、k（误差系数）、n（学了几次）；
/// 手机写 setKm / setAt（毫秒）请车机对准。
class OdoStatus {
  const OdoStatus({this.km, this.at, this.calKm, this.calAt, this.setKm, this.setAt});

  final double? km;
  final DateTime? at;
  final double? calKm;
  final DateTime? calAt;
  final double? setKm;
  final DateTime? setAt;

  static double? _num(Object? v) => v is num && v.isFinite ? v.toDouble() : null;

  static DateTime? _ts(Object? v) {
    if (v == null) return null;
    if (v is DateTime) return v;
    if (v is num) return DateTime.fromMillisecondsSinceEpoch(v.toInt());
    try {
      final d = (v as dynamic).toDate();
      return d is DateTime ? d : null;
    } catch (_) {
      return null;
    }
  }

  factory OdoStatus.fromMap(Map<String, dynamic>? m) {
    if (m == null) return const OdoStatus();
    final km = _num(m['km']);
    return OdoStatus(
      km: km != null && km > 0 ? km : null,
      at: _ts(m['at']),
      calKm: _num(m['calKm']),
      calAt: _ts(m['calAt']),
      setKm: _num(m['setKm']),
      setAt: _ts(m['setAt']),
    );
  }

  /// 手机按了「对准」但车机还没处理（车机上一次上传比请求早）。
  bool get pending => setAt != null && (at == null || at!.isBefore(setAt!));
}
