import 'package:cloud_firestore/cloud_firestore.dart';
import '../models/fuel_record.dart';
import 'cache_status.dart';

/// The shared fuel price document: vehicles/{id}/status/vehicleSettings.
class FuelPriceInfo {
  /// RM per litre; null when nobody has set it yet (or it was cleared).
  final double? price;
  final DateTime? at;

  /// 'phone' or 'car'.
  final String? by;

  const FuelPriceInfo({this.price, this.at, this.by});
}

/// Reads and writes fuel records and the shared fuel price.
/// Other fields in status/vehicleSettings belong to other features, so every
/// write to that document is a merge that names only our own fields.
class FuelService {
  FuelService(this.vehicleId);

  final String vehicleId;
  final FirebaseFirestore _db = FirebaseFirestore.instance;

  /// Writes wait for the server; offline they would never finish, so callers
  /// stop waiting after this long (Firestore still delivers them later).
  static const writeWait = Duration(seconds: 6);

  DocumentReference<Map<String, dynamic>> get _vehicle =>
      _db.collection('vehicles').doc(vehicleId);

  CollectionReference<Map<String, dynamic>> get _records =>
      _vehicle.collection('fuelRecords');

  DocumentReference<Map<String, dynamic>> get _settings =>
      _vehicle.collection('status').doc('vehicleSettings');

  /// A tiny "doorbell" document: every fuel write also touches it, so the car
  /// can poll this one document every few seconds instead of the whole list.
  DocumentReference<Map<String, dynamic>> get _ping =>
      _vehicle.collection('status').doc('fuelPing');

  Map<String, dynamic> get _pingFields =>
      {'at': FieldValue.serverTimestamp(), 'by': 'phone'};

  Stream<List<FuelRecord>> recordsStream() =>
      _records
          .orderBy('date', descending: true)
          .snapshots(includeMetadataChanges: true)
          .trackCache('fuelRecords')
          .map(
            (snap) => snap.docs.map(FuelRecord.fromFirestore).toList(),
          );

  /// One-off read of every record (server, or the cache when offline).
  Future<List<FuelRecord>> fetchAll() async {
    final snap = await _records
        .orderBy('date')
        .get()
        .timeout(const Duration(seconds: 20));
    return snap.docs.map(FuelRecord.fromFirestore).toList();
  }

  Stream<FuelPriceInfo> priceStream() => _settings
          .snapshots(includeMetadataChanges: true)
          .trackCache('fuelPrice')
          .map((snap) {
        final d = snap.data();
        if (d == null) return const FuelPriceInfo();
        final p = d['fuelPrice'];
        final at = d['fuelPriceAt'];
        final by = d['fuelPriceBy'];
        return FuelPriceInfo(
          price: (p is num && p > 0) ? p.toDouble() : null,
          at: at is Timestamp ? at.toDate() : null,
          by: by is String ? by : null,
        );
      });

  Map<String, dynamic> _priceFields(double price) => {
        'fuelPrice': price,
        'fuelPriceAt': FieldValue.serverTimestamp(),
        'fuelPriceBy': 'phone',
      };

  /// Set the shared price. The car picks it up within about 30 seconds.
  Future<void> setPrice(double price) {
    final batch = _db.batch();
    batch.set(_settings, _priceFields(price), SetOptions(merge: true));
    batch.set(_ping, _pingFields);
    return batch.commit().timeout(writeWait);
  }

  /// Add a record; when [newPrice] is given (the user changed the price in the
  /// form) the shared price is updated in the same batch.
  Future<void> addRecord(FuelRecord record, {double? newPrice}) {
    final batch = _db.batch();
    batch.set(_records.doc(), record.toFirestore());
    batch.set(_ping, _pingFields);
    if (newPrice != null) {
      batch.set(_settings, _priceFields(newPrice), SetOptions(merge: true));
    }
    return batch.commit().timeout(writeWait);
  }

  /// Edit an existing record; the car picks the change up and re-applies it when
  /// it is the newest fill-up. [newPrice] updates the shared price in the same batch.
  Future<void> updateRecord(FuelRecord record, {double? newPrice}) {
    final batch = _db.batch();
    batch.update(_records.doc(record.id), record.toUpdate());
    batch.set(_ping, _pingFields);
    if (newPrice != null) {
      batch.set(_settings, _priceFields(newPrice), SetOptions(merge: true));
    }
    return batch.commit().timeout(writeWait);
  }

  Future<void> deleteRecord(String id) {
    final batch = _db.batch();
    batch.delete(_records.doc(id));
    batch.set(_ping, _pingFields);
    return batch.commit().timeout(writeWait);
  }
}
