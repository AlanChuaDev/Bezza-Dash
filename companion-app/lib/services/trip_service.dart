import 'package:cloud_firestore/cloud_firestore.dart';
import '../models/trip.dart';

/// Reads the trips the head unit uploads to `vehicles/{vehicleId}/trips`.
/// Kept separate from FirestoreService so the trip page owns its own query.
class TripService {
  TripService(this.vehicleId);

  final String vehicleId;

  /// Most recent trips first, at most [limit] (200 by default).
  Stream<List<Trip>> tripsStream({int limit = 200}) {
    return FirebaseFirestore.instance
        .collection('vehicles')
        .doc(vehicleId)
        .collection('trips')
        .orderBy('date', descending: true)
        .limit(limit)
        .snapshots()
        .map((snap) => snap.docs.map(Trip.fromFirestore).toList());
  }
}
