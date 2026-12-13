import 'package:cloud_firestore/cloud_firestore.dart';
import '../models/trip.dart';
import '../models/fuel_record.dart';
import '../models/tire_pressure.dart';
import '../models/maintenance_item.dart';
import 'cache_status.dart';

/// FirestoreService — single access point for all Firestore read/write operations.
/// The head unit and companion app share the same document structure under
/// /vehicles/{vehicleId}/, enabling real-time bidirectional sync.
///
/// Collection layout:
///   vehicles/{vehicleId}/
///     location          (Document)  — latest GPS fix
///     tirePressure      (Document)  — latest TPMS snapshot
///     destinationQueue  (Document)  — pending navigation destination
///     trips/            (Subcollection)
///     fuelRecords/      (Subcollection)
///     maintenanceItems/ (Subcollection)
class PairingException implements Exception {
  const PairingException(this.message);
  final String message;
}

class FirestoreService {
  FirestoreService({required this.vehicleId});

  final String vehicleId;
  final FirebaseFirestore _db = FirebaseFirestore.instance;

  // ---- Collection / Document references ----

  DocumentReference get _vehicleDoc =>
      _db.collection('vehicles').doc(vehicleId);

  CollectionReference get _tripsCollection =>
      _vehicleDoc.collection('trips');

  CollectionReference get _fuelCollection =>
      _vehicleDoc.collection('fuelRecords');

  CollectionReference get _maintenanceCollection =>
      _vehicleDoc.collection('maintenanceItems');

  // ---- Pairing the head unit ----

  /// Claim the pairing code shown on the head unit: register the car's
  /// anonymous uid as a member of this vehicle, then mark the code claimed.
  /// Throws a [PairingException] with a message that can be shown to the user.
  Future<void> pairCar(String code) async {
    final ref = _db.collection('pairings').doc(code);
    try {
      final snap = await ref.get();
      final d = snap.data();
      if (d == null) throw const PairingException('找不到这组配对码，请看车机屏幕上的数字');
      if (d['status'] != 'waiting') {
        throw const PairingException('这组配对码已经用过了，请让车机换一组');
      }
      final exp = (d['expiresAt'] as Timestamp).toDate();
      if (exp.isBefore(DateTime.now())) {
        throw const PairingException('配对码已过期，请让车机换一组');
      }
      await _vehicleDoc
          .collection('members')
          .doc(d['carUid'] as String)
          .set({'addedAt': FieldValue.serverTimestamp()});
      await ref.update({'status': 'claimed', 'ownerUid': vehicleId});
    } on FirebaseException catch (e) {
      if (e.code == 'permission-denied') {
        throw const PairingException('没有权限：请先在 Firebase 发布最新的 Firestore 规则');
      }
      throw PairingException('连接失败（${e.code}）');
    }
  }

  // ---- Vehicle location ----

  /// Stream of the vehicle's latest GPS location.
  Stream<Map<String, dynamic>?> locationStream() =>
      _vehicleDoc.collection('status').doc('location').snapshots().map(
            (snap) => snap.exists ? snap.data() : null,
          );

  // ---- Destination queue ----

  /// Push a navigation destination to the head unit.
  Future<void> sendDestination({
    required String address,
    required double lat,
    required double lng,
  }) async {
    await _vehicleDoc.collection('status').doc('destinationQueue').set({
      'address': address,
      'lat': lat,
      'lng': lng,
      'sentAt': FieldValue.serverTimestamp(),
      'status': 'pending',
    });
  }

  // ---- Trips ----

  /// Stream of all trips, ordered by most recent first.
  Stream<List<Trip>> tripsStream() =>
      _tripsCollection
          .orderBy('date', descending: true)
          .snapshots()
          .map((snap) => snap.docs.map(Trip.fromFirestore).toList());

  // ---- Fuel records ----

  /// Stream of fuel records, ordered by most recent fill-up first.
  Stream<List<FuelRecord>> fuelRecordsStream() =>
      _fuelCollection
          .orderBy('date', descending: true)
          .snapshots()
          .map((snap) => snap.docs.map(FuelRecord.fromFirestore).toList());

  /// Add a new fuel record.
  Future<void> addFuelRecord(FuelRecord record) =>
      _fuelCollection.add(record.toFirestore());

  // ---- Tyre pressure ----

  /// Stream of the most recent TPMS snapshot pushed by the head unit.
  Stream<TirePressureSnapshot?> tirePressureStream() =>
      _vehicleDoc
          .collection('status')
          .doc('tirePressure')
          .snapshots(includeMetadataChanges: true)
          .trackCache('tirePressure')
          .map(
            (snap) =>
                snap.exists ? TirePressureSnapshot.fromFirestore(snap) : null,
          );

  // ---- Maintenance ----

  /// Stream of all maintenance items.
  Stream<List<MaintenanceItem>> maintenanceStream(double currentOdometer) =>
      _maintenanceCollection.snapshots().map((snap) => snap.docs
          .map((doc) =>
              MaintenanceItem.fromFirestore(doc, currentOdometer))
          .toList());

  /// Mark a maintenance item as completed at the given odometer reading.
  Future<void> markMaintenanceDone(
      String itemId, double doneAtKm) async {
    await _maintenanceCollection.doc(itemId).update({
      'lastDoneKm': doneAtKm,
      'lastDoneAt': FieldValue.serverTimestamp(),
    });
  }

  /// Add or update a maintenance item.
  Future<void> saveMaintenanceItem(MaintenanceItem item) async {
    if (item.id.isEmpty) {
      await _maintenanceCollection.add(item.toFirestore());
    } else {
      await _maintenanceCollection.doc(item.id).set(item.toFirestore());
    }
  }

  // ---- Remote commands ----

  /// Send a one-shot command to the head unit (flash lights, honk, lock).
  Future<void> sendCommand(String command) =>
      _vehicleDoc.collection('status').doc('commands').set({
        'command': command,
        'sentAt': FieldValue.serverTimestamp(),
        'status': 'pending',
      });
}
