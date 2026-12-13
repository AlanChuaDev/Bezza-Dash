import 'package:cloud_firestore/cloud_firestore.dart';

class TirePressureSnapshot {
  final DateTime recordedAt;
  final Map<String, double> pressuresPsi;

  const TirePressureSnapshot({
    required this.recordedAt,
    required this.pressuresPsi,
  });

  double get frontLeftPsi => pressuresPsi['FL'] ?? 0;
  double get frontRightPsi => pressuresPsi['FR'] ?? 0;
  double get rearLeftPsi => pressuresPsi['RL'] ?? 0;
  double get rearRightPsi => pressuresPsi['RR'] ?? 0;

  factory TirePressureSnapshot.fromFirestore(DocumentSnapshot doc) {
    final data = doc.data() as Map<String, dynamic>;
    final raw = data['pressuresPsi'] as Map<String, dynamic>? ?? {};
    return TirePressureSnapshot(
      recordedAt: data['recordedAt'] != null
          ? (data['recordedAt'] as Timestamp).toDate()
          : DateTime.now(),
      pressuresPsi:
          raw.map((k, v) => MapEntry(k, (v as num).toDouble())),
    );
  }

  Map<String, dynamic> toFirestore() => {
        'recordedAt': Timestamp.fromDate(recordedAt),
        'pressuresPsi': pressuresPsi,
      };
}
