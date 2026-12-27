import 'package:cloud_firestore/cloud_firestore.dart';
import '../models/trip.dart';
import '../models/fuel_record.dart';
import '../models/tire_pressure.dart';
import '../models/maintenance_item.dart';
import '../models/car_profile.dart';
import '../models/range_status.dart';
import '../models/vehicle_docs.dart';
import '../models/odo_status.dart';
import 'cache_status.dart';
import 'car_bell.dart';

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

  /// 写完按门铃：车机收到才读那一项（不再定时读）
  Future<void> _rang(Future<void> f, String kind) => f.then((_) => CarBell.fire(vehicleId, kind));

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
    CarBell.fire(vehicleId, 'dest');
  }

  /// 把别的 app 分享来的原始文字 / 链接直接交给车机，车机自己解析
  /// （和以前用 ntfy 一样）。没有坐标：车机看到 `text` 就走分享解析。
  Future<void> sendSharedLink(String text) async {
    final t = text.trim();
    final first = t
        .split(RegExp(r'\n+'))
        .map((l) => l.trim())
        .firstWhere((l) => l.isNotEmpty && !l.startsWith('http'),
            orElse: () => '');
    await _vehicleDoc.collection('status').doc('destinationQueue').set({
      'text': t.length > 1500 ? t.substring(0, 1500) : t,
      'address': first.length > 80 ? first.substring(0, 80) : first,
      'sentAt': FieldValue.serverTimestamp(),
      'status': 'pending',
    });
    CarBell.fire(vehicleId, 'dest');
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

  // ---- 我的资料 / 续航 / 证件（手机 ⇄ 车机共用的 status 文件） ----

  /// 写入等服务器确认；没网络时一直等不到，所以调用方在这个时间后就不等了（数据仍会在联网后送出）。
  static const writeWait = Duration(seconds: 6);

  DocumentReference<Map<String, dynamic>> _statusDoc(String name) =>
      _vehicleDoc.collection('status').doc(name);

  /// 读一次 status/{name}（后台检查用）；文件不存在回 null。
  Future<Map<String, dynamic>?> statusDocOnce(String name) async {
    final snap = await _statusDoc(name).get();
    return snap.data();
  }

  /// 「搜索的国家」，手机和车机共用；updatedAt 是毫秒，谁晚听谁的。
  Future<void> saveSearchCountry(String country, int at) => _rang(_statusDoc('search')
      .set({'country': country, 'updatedAt': at}, SetOptions(merge: true))
      .timeout(writeWait), 'shared');

  /// 搜索密钥（TomTom、HERE）和 HERE 的用量，手机和车机共用。
  Future<void> saveSearchKeys(Map<String, dynamic> data) => _rang(_statusDoc('searchkeys')
      .set(data, SetOptions(merge: true))
      .timeout(writeWait), 'shared');

  /// 常去的地方（自动记的），手机和车机合并后共用。
  Future<void> saveFrequent(Map<String, dynamic> data) =>
      _rang(_statusDoc('freq').set(data).timeout(writeWait), 'shared');

  Stream<CarProfile> profileStream() =>
      _statusDoc('profile').snapshots().map((s) => CarProfile.fromMap(s.data()));

  /// 手机写、车机读。内置头像时把旧的 avatarImg 清掉。
  Future<void> saveProfile(CarProfile p) => _rang(_statusDoc('profile')
      .set(
        {
          ...p.toMap(),
          if (!p.isCustom) 'avatarImg': FieldValue.delete(),
          'updatedAt': FieldValue.serverTimestamp(),
        },
        SetOptions(merge: true),
      )
      .timeout(writeWait), 'profile');

  /// 车机写的续航（手机打开 app 时车机传一次）；还没写过回 null。
  Stream<RangeStatus?> rangeStream() => _statusDoc('range')
      .snapshots()
      .map((s) => s.exists ? RangeStatus.fromMap(s.data()) : null);

  Stream<FuelState> fuelStateStream() =>
      _statusDoc('fuel').snapshots().map((s) => FuelState.fromMap(s.data()));

  /// 「现在还能跑多少公里」：只发请求，由车机自己换算（不覆盖别的栏位）。
  Future<void> setRangeKm(double km) => _rang(_statusDoc('fuel')
      .set(
        {
          'setRangeKm': km,
          'setAt': DateTime.now().millisecondsSinceEpoch,
          'by': 'phone',
          'updatedAt': FieldValue.serverTimestamp(),
        },
        SetOptions(merge: true),
      )
      .timeout(writeWait), 'fuel');

  /// 提醒阈值 / 油箱容量 / 平均油耗：只写传进来的栏位。
  Future<void> saveFuelSettings({double? warn1Km, double? warn2Km, double? tankL, double? consL100}) =>
      _rang(_statusDoc('fuel')
          .set(
            {
              if (warn1Km != null) 'warn1Km': warn1Km,
              if (warn2Km != null) 'warn2Km': warn2Km,
              if (tankL != null) 'tankL': tankL,
              if (consL100 != null) 'consL100': consL100,
              'by': 'phone',
              'updatedAt': FieldValue.serverTimestamp(),
            },
            SetOptions(merge: true),
          )
          .timeout(writeWait), 'fuel');

  /// 总里程（车机算、手机看）；没网时显示上次同步的。
  Stream<OdoStatus> odoStream() =>
      _statusDoc('odo').snapshots().map((s) => OdoStatus.fromMap(s.data()));

  /// 「对准总里程」：填仪表上的数字，车机收到门铃就对准（只写这几格，不盖车机的栏位）。
  Future<void> setOdoKm(double km) => _rang(_statusDoc('odo')
      .set(
        {
          'setKm': km,
          'setAt': DateTime.now().millisecondsSinceEpoch,
          'setBy': 'phone',
        },
        SetOptions(merge: true),
      )
      .timeout(writeWait), 'odo');

  Stream<VehicleDocs> docsStream() =>
      _statusDoc('docs').snapshots().map((s) => VehicleDocs.fromMap(s.data()));

  /// field = 'roadTaxDate' | 'insuranceDate' | 'licenseDate'；date 为 null 表示清除。
  Future<void> saveDocDate(String field, DateTime? date) => _rang(_statusDoc('docs')
      .set(
        {
          ...VehicleDocs.fieldMap(field, date),
          'updatedAt': FieldValue.serverTimestamp(),
        },
        SetOptions(merge: true),
      )
      .timeout(writeWait), 'docs');
}
