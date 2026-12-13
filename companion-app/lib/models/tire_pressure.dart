import 'package:cloud_firestore/cloud_firestore.dart';

/// 单个轮胎的状态（颜色跟着车机的提醒线走）。
enum TireLevel { none, ok, low, veryLow, high }

/// 车机写的 vehicles/{id}/status/tirePressure：
///   pressuresPsi {FL FR RL RR}（psi）、temperaturesC {FL …}（有胎温才有）、lowPsi / highPsi（车机设置里的提醒线）、recordedAt。
class TirePressureSnapshot {
  final DateTime recordedAt;
  final Map<String, double> pressuresPsi;
  final Map<String, double> temperaturesC;
  final double lowPsi;
  final double highPsi;

  const TirePressureSnapshot({
    required this.recordedAt,
    required this.pressuresPsi,
    this.temperaturesC = const {},
    this.lowPsi = defaultLowPsi,
    this.highPsi = defaultHighPsi,
  });

  /// 车机设置的默认值：低于 30 psi、高于 42 psi 提醒。
  static const double defaultLowPsi = 30;
  static const double defaultHighPsi = 42;

  /// 超过这么久没更新就算旧数据。
  static const Duration staleAfter = Duration(minutes: 30);

  static const keys = ['FL', 'FR', 'RL', 'RR'];

  /// 没有读数的轮子回 null（不是 0）。
  double? psi(String key) => pressuresPsi[key];
  double? tempC(String key) => temperaturesC[key];

  double get frontLeftPsi => pressuresPsi['FL'] ?? 0;
  double get frontRightPsi => pressuresPsi['FR'] ?? 0;
  double get rearLeftPsi => pressuresPsi['RL'] ?? 0;
  double get rearRightPsi => pressuresPsi['RR'] ?? 0;

  bool get hasData => pressuresPsi.isNotEmpty;

  bool isStale(DateTime now) => now.difference(recordedAt) > staleAfter;

  TireLevel level(String key) {
    final v = pressuresPsi[key];
    if (v == null) return TireLevel.none;
    if (v < lowPsi - 6) return TireLevel.veryLow; // 和车机一样：低过提醒线 6 psi 以上算严重
    if (v < lowPsi) return TireLevel.low;
    if (v > highPsi) return TireLevel.high;
    return TireLevel.ok;
  }

  static Map<String, double> _numMap(Object? raw) {
    final out = <String, double>{};
    if (raw is Map) {
      raw.forEach((k, v) {
        if (k is String && v is num && v.isFinite) out[k.toUpperCase()] = v.toDouble();
      });
    }
    return out;
  }

  static double _threshold(Object? v, double fallback) => v is num && v.isFinite && v > 0 ? v.toDouble() : fallback;

  // Firestore 的 Timestamp 有 toDate()；测试里可以直接给 DateTime
  static DateTime? _ts(Object? v) {
    if (v is DateTime) return v;
    if (v == null) return null;
    try {
      final d = (v as dynamic).toDate();
      return d is DateTime ? d : null;
    } catch (_) {
      return null;
    }
  }

  factory TirePressureSnapshot.fromMap(Map<String, dynamic> data) {
    var low = _threshold(data['lowPsi'], defaultLowPsi), high = _threshold(data['highPsi'], defaultHighPsi);
    if (low >= high) {
      low = defaultLowPsi;
      high = defaultHighPsi;
    }
    return TirePressureSnapshot(
      // 没有 recordedAt 就当作很旧（epoch），不要假装是刚收到的
      recordedAt: _ts(data['recordedAt']) ?? DateTime.fromMillisecondsSinceEpoch(0),
      pressuresPsi: _numMap(data['pressuresPsi']),
      temperaturesC: _numMap(data['temperaturesC']),
      lowPsi: low,
      highPsi: high,
    );
  }

  factory TirePressureSnapshot.fromFirestore(DocumentSnapshot doc) =>
      TirePressureSnapshot.fromMap((doc.data() as Map<String, dynamic>?) ?? <String, dynamic>{});

  Map<String, dynamic> toFirestore() => {
        'recordedAt': Timestamp.fromDate(recordedAt),
        'pressuresPsi': pressuresPsi,
        'temperaturesC': temperaturesC,
        'lowPsi': lowPsi,
        'highPsi': highPsi,
      };
}
