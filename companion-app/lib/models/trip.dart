import 'package:cloud_firestore/cloud_firestore.dart';

/// Domain model for a single trip recorded by the head unit.
class Trip {
  final String id;
  final String startAddress;
  final String endAddress;
  final DateTime date;
  final double distanceKm;
  final int durationMinutes;
  final double fuelUsedLitres;

  const Trip({
    required this.id,
    required this.startAddress,
    required this.endAddress,
    required this.date,
    required this.distanceKm,
    required this.durationMinutes,
    required this.fuelUsedLitres,
  });

  factory Trip.fromFirestore(DocumentSnapshot doc) {
    final data = doc.data() as Map<String, dynamic>;
    return Trip(
      id: doc.id,
      startAddress: data['startAddress'] as String? ?? '',
      endAddress: data['endAddress'] as String? ?? '',
      date: (data['date'] as Timestamp).toDate(),
      distanceKm: (data['distanceKm'] as num).toDouble(),
      durationMinutes: (data['durationMinutes'] as num).toInt(),
      fuelUsedLitres: (data['fuelUsedLitres'] as num).toDouble(),
    );
  }

  Map<String, dynamic> toFirestore() => {
        'startAddress': startAddress,
        'endAddress': endAddress,
        'date': Timestamp.fromDate(date),
        'distanceKm': distanceKm,
        'durationMinutes': durationMinutes,
        'fuelUsedLitres': fuelUsedLitres,
      };
}
