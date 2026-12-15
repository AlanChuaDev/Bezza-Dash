import 'package:cloud_firestore/cloud_firestore.dart';

/// One fill-up, stored at vehicles/{ownerUid}/fuelRecords/{id}.
/// Field names follow the phone <-> car contract: date, station, liters,
/// pricePerLiter, total (RM), odometerKm, fullTank, source, createdAt.
class FuelRecord {
  final String id;
  final DateTime date;
  final String station;
  final double liters;
  final double pricePerLiter;
  final double total;

  /// Odometer reading in km; null when the user left it out.
  final double? odometerKm;
  final bool fullTank;

  /// 'phone' or 'car'.
  final String source;
  final DateTime? createdAt;

  /// Set when a record is edited afterwards (phone or car); the car re-applies
  /// an edit of the newest fill-up when it sees a newer value.
  final DateTime? updatedAt;

  const FuelRecord({
    required this.id,
    required this.date,
    required this.station,
    required this.liters,
    required this.pricePerLiter,
    required this.total,
    this.odometerKm,
    this.fullTank = true,
    this.source = 'phone',
    this.createdAt,
    this.updatedAt,
  });

  /// Tolerant parser: a malformed document must never break the whole list.
  factory FuelRecord.fromFirestore(DocumentSnapshot doc) {
    final data = (doc.data() as Map<String, dynamic>?) ?? const {};
    double? numOf(dynamic v) => v is num ? v.toDouble() : null;
    DateTime? timeOf(dynamic v) => v is Timestamp ? v.toDate() : null;
    final created = timeOf(data['createdAt']);
    final liters = numOf(data['liters']) ?? 0;
    final price = numOf(data['pricePerLiter']) ?? 0;
    final odo = numOf(data['odometerKm']);
    return FuelRecord(
      id: doc.id,
      date: timeOf(data['date']) ?? created ?? DateTime.fromMillisecondsSinceEpoch(0),
      station: (data['station'] as String?)?.trim() ?? '',
      liters: liters,
      pricePerLiter: price,
      total: numOf(data['total']) ?? liters * price,
      odometerKm: (odo != null && odo > 0) ? odo : null,
      fullTank: data['fullTank'] is bool ? data['fullTank'] as bool : true,
      source: (data['source'] as String?) ?? 'phone',
      createdAt: created,
      updatedAt: timeOf(data['updatedAt']),
    );
  }

  /// Fields to write for a new record. createdAt is set by the server so the
  /// car can use it as a reliable "newer than" marker.
  Map<String, dynamic> toFirestore() => {
        'date': Timestamp.fromDate(date),
        'station': station,
        'liters': liters,
        'pricePerLiter': pricePerLiter,
        'total': total,
        if (odometerKm != null) 'odometerKm': odometerKm,
        'fullTank': fullTank,
        'source': source,
        'createdAt': FieldValue.serverTimestamp(),
      };

  /// Fields to write when an existing record is edited (createdAt / source stay).
  /// A cleared odometer is deleted from the document.
  Map<String, dynamic> toUpdate() => {
        'date': Timestamp.fromDate(date),
        'station': station,
        'liters': liters,
        'pricePerLiter': pricePerLiter,
        'total': total,
        'odometerKm': odometerKm ?? FieldValue.delete(),
        'fullTank': fullTank,
        'updatedAt': FieldValue.serverTimestamp(),
      };
}
