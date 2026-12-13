import 'package:cloud_firestore/cloud_firestore.dart';

/// Domain model for a single trip recorded by the head unit.
///
/// The head unit writes `vehicles/{id}/trips/{driveId}`. Parsing is tolerant:
/// numbers may arrive as int or double (or numeric strings), optional fields
/// may be missing, and the date may be a Timestamp, DateTime or ISO string.
class Trip {
  final String id;
  final String startAddress;
  final String endAddress;
  final DateTime date;
  final double distanceKm;
  final int durationMinutes;
  final double fuelUsedLitres;

  // Optional extras (null when the head unit did not send them).
  final double? avgSpeedKmh;
  final double? maxSpeedKmh;
  final double? costRM;
  final double? startLat;
  final double? startLng;
  final double? endLat;
  final double? endLng;
  final int? driveScore;

  const Trip({
    required this.id,
    required this.startAddress,
    required this.endAddress,
    required this.date,
    required this.distanceKm,
    required this.durationMinutes,
    required this.fuelUsedLitres,
    this.avgSpeedKmh,
    this.maxSpeedKmh,
    this.costRM,
    this.startLat,
    this.startLng,
    this.endLat,
    this.endLng,
    this.driveScore,
  });

  static double? _num(dynamic v) {
    if (v is num) {
      final d = v.toDouble();
      return d.isFinite ? d : null;
    }
    if (v is String) {
      final d = double.tryParse(v);
      return d != null && d.isFinite ? d : null;
    }
    return null;
  }

  static DateTime _date(dynamic v) {
    if (v is Timestamp) return v.toDate();
    if (v is DateTime) return v;
    if (v is num) return DateTime.fromMillisecondsSinceEpoch(v.toInt());
    if (v is String) {
      final d = DateTime.tryParse(v);
      if (d != null) return d.toLocal();
    }
    return DateTime.fromMillisecondsSinceEpoch(0);
  }

  /// Builds a trip from a raw field map (used by [fromFirestore] and tests).
  factory Trip.fromMap(String id, Map<String, dynamic> data) {
    final km = _num(data['distanceKm']) ?? 0;
    return Trip(
      id: id,
      startAddress: (data['startAddress'] ?? '').toString(),
      endAddress: (data['endAddress'] ?? '').toString(),
      date: _date(data['date']),
      distanceKm: km,
      durationMinutes: (_num(data['durationMinutes']) ?? 0).round(),
      fuelUsedLitres: _num(data['fuelUsedLitres']) ?? 0,
      avgSpeedKmh: _num(data['avgSpeedKmh']),
      maxSpeedKmh: _num(data['maxSpeedKmh']),
      costRM: _num(data['costRM']),
      startLat: _num(data['startLat']),
      startLng: _num(data['startLng']),
      endLat: _num(data['endLat']),
      endLng: _num(data['endLng']),
      driveScore: _num(data['driveScore'])?.round(),
    );
  }

  factory Trip.fromFirestore(DocumentSnapshot doc) {
    final raw = doc.data();
    final data = raw is Map ? Map<String, dynamic>.from(raw) : <String, dynamic>{};
    return Trip.fromMap(doc.id, data);
  }

  /// Fuel consumption of this trip in L/100 km, or null when it cannot be
  /// computed (zero distance).
  double? get litresPer100Km =>
      distanceKm > 0 ? fuelUsedLitres / distanceKm * 100 : null;

  Map<String, dynamic> toFirestore() => {
        'startAddress': startAddress,
        'endAddress': endAddress,
        'date': Timestamp.fromDate(date),
        'distanceKm': distanceKm,
        'durationMinutes': durationMinutes,
        'fuelUsedLitres': fuelUsedLitres,
        if (avgSpeedKmh != null) 'avgSpeedKmh': avgSpeedKmh,
        if (maxSpeedKmh != null) 'maxSpeedKmh': maxSpeedKmh,
        if (costRM != null) 'costRM': costRM,
        if (startLat != null) 'startLat': startLat,
        if (startLng != null) 'startLng': startLng,
        if (endLat != null) 'endLat': endLat,
        if (endLng != null) 'endLng': endLng,
        if (driveScore != null) 'driveScore': driveScore,
      };
}
