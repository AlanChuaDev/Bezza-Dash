import 'package:cloud_firestore/cloud_firestore.dart';
import '../models/fuel_record.dart';
import 'cache_status.dart';
import 'car_bell.dart';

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

  /// 写完按「加油」门铃（ntfy），车机收到才读加油记录和油价（以前是车机每几秒读 status/fuelPing）
  Future<void> _commit(WriteBatch batch) =>
      batch.commit().timeout(writeWait).then((_) => CarBell.fire(vehicleId, 'fuel'));

  /// 平时只读最近 [limit] 笔（默认 30，以前是全部）；[since] 给了就读那天以后的全部；limit 0 = 全部。
  Stream<List<FuelRecord>> recordsStream({DateTime? since, int limit = 30}) {
    Query<Map<String, dynamic>> q = _records.orderBy('date', descending: true);
    if (since != null) {
      q = q.where('date', isGreaterThanOrEqualTo: Timestamp.fromDate(since));
    } else if (limit > 0) {
      q = q.limit(limit);
    }
    return q
          .snapshots(includeMetadataChanges: true)
          .trackCache('fuelRecords')
          .map(
            (snap) => snap.docs.map(FuelRecord.fromFirestore).toList(),
          );
  }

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

  /// Set the shared price. The car picks it up when the doorbell rings.
  Future<void> setPrice(double price) {
    final batch = _db.batch();
    batch.set(_settings, _priceFields(price), SetOptions(merge: true));
    return _commit(batch);
  }

  /// Add a record; when [newPrice] is given (the user changed the price in the
  /// form) the shared price is updated in the same batch.
  Future<void> addRecord(FuelRecord record, {double? newPrice}) {
    final batch = _db.batch();
    batch.set(_records.doc(), record.toFirestore());
    if (newPrice != null) {
      batch.set(_settings, _priceFields(newPrice), SetOptions(merge: true));
    }
    return _commit(batch);
  }

  /// Edit an existing record; the car picks the change up and re-applies it when
  /// it is the newest fill-up. [newPrice] updates the shared price in the same batch.
  Future<void> updateRecord(FuelRecord record, {double? newPrice}) {
    final batch = _db.batch();
    batch.update(_records.doc(record.id), record.toUpdate());
    if (newPrice != null) {
      batch.set(_settings, _priceFields(newPrice), SetOptions(merge: true));
    }
    return _commit(batch);
  }

  Future<void> deleteRecord(String id) {
    final batch = _db.batch();
    batch.delete(_records.doc(id));
    return _commit(batch);
  }
}
