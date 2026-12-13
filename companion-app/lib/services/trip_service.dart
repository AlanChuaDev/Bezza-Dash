import 'package:cloud_firestore/cloud_firestore.dart';
import '../models/trip.dart';
import 'cache_status.dart';

/// Reads the trips the head unit uploads to `vehicles/{vehicleId}/trips`.
/// Kept separate from FirestoreService so the trip page owns its own query.
///
/// Firestore clients cannot read only some fields of a document, so the list
/// never asks for more than one month at a time, and anything big (a route)
/// is read for a single trip with [getTrip] when its detail opens.
class TripService {
  TripService(this.vehicleId);

  final String vehicleId;

  CollectionReference<Map<String, dynamic>> get _trips => FirebaseFirestore
      .instance
      .collection('vehicles')
      .doc(vehicleId)
      .collection('trips');

  /// Most recent trips first, at most [limit] (200 by default).
  Stream<List<Trip>> tripsStream({int limit = 200}) {
    return _trips
        .orderBy('date', descending: true)
        .limit(limit)
        .snapshots(includeMetadataChanges: true)
        .trackCache('trips')
        .map((snap) => snap.docs.map(Trip.fromFirestore).toList());
  }

  /// Trips that started in [month] (newest first). Listening to one month
  /// keeps the download small however many trips the car has uploaded.
  Stream<List<Trip>> monthStream(DateTime month, {int limit = 300}) => rangeStream(
        DateTime(month.year, month.month),
        DateTime(month.year, month.month + 1),
        limit: limit,
      );

  /// Trips that started in [from] <= date < [to], newest first.
  Stream<List<Trip>> rangeStream(DateTime from, DateTime to,
      {int limit = 1000}) {
    return _trips
        .where('date', isGreaterThanOrEqualTo: Timestamp.fromDate(from))
        .where('date', isLessThan: Timestamp.fromDate(to))
        .orderBy('date', descending: true)
        .limit(limit)
        .snapshots(includeMetadataChanges: true)
        .trackCache('trips')
        .map((snap) => snap.docs.map(Trip.fromFirestore).toList());
  }

  /// One-off read of the trips in [from] <= date < [to] (server, or the
  /// cache when offline), oldest first. For exports.
  Future<List<Trip>> fetchRange(DateTime? from, DateTime? to) async {
    Query<Map<String, dynamic>> q = _trips;
    if (from != null) {
      q = q.where('date', isGreaterThanOrEqualTo: Timestamp.fromDate(from));
    }
    if (to != null) q = q.where('date', isLessThan: Timestamp.fromDate(to));
    final snap = await q
        .orderBy('date')
        .get()
        .timeout(const Duration(seconds: 20));
    return snap.docs.map(Trip.fromFirestore).toList();
  }

  /// One whole trip document (use for the detail / route view).
  Future<Trip?> getTrip(String id) async {
    final snap = await _trips.doc(id).get();
    return snap.exists ? Trip.fromFirestore(snap) : null;
  }
}
