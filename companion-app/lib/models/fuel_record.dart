import 'package:cloud_firestore/cloud_firestore.dart';

/// Domain model for a single fuel fill-up event.
class FuelRecord {
  final String id;
  final DateTime date;
  final double litresFilled;
  final double pricePerLitre;
  final double odometerKm;
  final String station;

  const FuelRecord({
    required this.id,
    required this.date,
    required this.litresFilled,
    required this.pricePerLitre,
    required this.odometerKm,
    required this.station,
  });

  double get totalCost => litresFilled * pricePerLitre;

  factory FuelRecord.fromFirestore(DocumentSnapshot doc) {
    final data = doc.data() as Map<String, dynamic>;
    return FuelRecord(
      id: doc.id,
      date: (data['date'] as Timestamp).toDate(),
      litresFilled: (data['litresFilled'] as num).toDouble(),
      pricePerLitre: (data['pricePerLitre'] as num).toDouble(),
      odometerKm: (data['odometerKm'] as num).toDouble(),
      station: data['station'] as String? ?? '',
    );
  }

  Map<String, dynamic> toFirestore() => {
        'date': Timestamp.fromDate(date),
        'litresFilled': litresFilled,
        'pricePerLitre': pricePerLitre,
        'odometerKm': odometerKm,
        'station': station,
      };
}
