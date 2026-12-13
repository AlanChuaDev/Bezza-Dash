import 'package:cloud_firestore/cloud_firestore.dart';

/// Domain model for a tyre pressure snapshot broadcast by the head unit.
class TirePressureSnapshot {
  /// Timestamp of the reading
  final DateTime recordedAt;

  /// Pressures in psi keyed by wheel position: FL, FR, RL, RR
  final Map<String, double> pressuresPsi;

  const TirePressureSnapshot({
    required this.recordedAt,
    required this.pressuresPsi,
  });

  factory TirePressureSnapshot.fromFirestore(DocumentSnapshot doc) {
    final data = doc.data() as Map<String, dynamic>;
    return TirePressureSnapshot(
      recordedAt: (data['recordedAt'] as Timestamp).toDate(),
      pressuresPsi: Map<String, double>.from(
        (data['pressuresPsi'] as Map<String, dynamic>)
            .map((k, v) => MapEntry(k, (v as num).toDouble())),
      ),
    );
  }

  Map<String, dynamic> toFirestore() => {
        'recordedAt': Timestamp.fromDate(recordedAt),
        'pressuresPsi': pressuresPsi,
      };
}
