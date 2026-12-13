import 'package:flutter/material.dart';
import 'package:cloud_firestore/cloud_firestore.dart';

/// Domain model for a recurring vehicle maintenance task.
class MaintenanceItem {
  final String id;
  final String name;
  final double lastDoneKm;
  final double intervalKm;
  final double currentOdometerKm;
  final IconData icon;

  const MaintenanceItem({
    required this.id,
    required this.name,
    required this.lastDoneKm,
    required this.intervalKm,
    required this.currentOdometerKm,
    this.icon = Icons.build,
  });

  /// Returns true when the vehicle has exceeded the service interval.
  bool get isDue =>
      (currentOdometerKm - lastDoneKm) >= intervalKm;

  /// Kilometres remaining until next service (negative when overdue).
  double get remainingKm =>
      intervalKm - (currentOdometerKm - lastDoneKm);

  factory MaintenanceItem.fromFirestore(
      DocumentSnapshot doc, double currentOdometer) {
    final data = doc.data() as Map<String, dynamic>;
    return MaintenanceItem(
      id: doc.id,
      name: data['name'] as String,
      lastDoneKm: (data['lastDoneKm'] as num).toDouble(),
      intervalKm: (data['intervalKm'] as num).toDouble(),
      currentOdometerKm: currentOdometer,
    );
  }

  Map<String, dynamic> toFirestore() => {
        'name': name,
        'lastDoneKm': lastDoneKm,
        'intervalKm': intervalKm,
      };

  /// Returns a copy with updated lastDoneKm (after marking done).
  MaintenanceItem copyWithDone(double doneAtKm) => MaintenanceItem(
        id: id,
        name: name,
        lastDoneKm: doneAtKm,
        intervalKm: intervalKm,
        currentOdometerKm: currentOdometerKm,
        icon: icon,
      );
}
