import 'package:cloud_firestore/cloud_firestore.dart';

import 'cache_status.dart';
import 'car_bt.dart';

/// What we can honestly say about the car, judged from `status/location`.
enum CarStatus {
  /// No location document (or no usable coordinates) at all.
  none,

  /// Fresh fix from a car that is on the move.
  driving,

  /// The car reported "parked" and stopped uploading.
  parked,

  /// Not parked, but the last upload is older than [CarLocation.staleAfter].
  offline,
}

/// Snapshot of the car's `status/location` document.
class CarLocation {
  CarLocation({
    required this.lat,
    required this.lng,
    this.speedMps,
    this.heading,
    this.accuracy,
    this.updatedAt,
    this.parked = false,
    this.parkedAt,
    this.note = '',
  });

  /// 蓝牙断开多久才在手机上显示「已停车」。
  static const Duration btParkAfter = Duration(seconds: 20);

  /// 断开之后车机又传了位置，超过这么久就当作还在开。
  static const Duration btParkSlack = Duration(minutes: 2);

  /// A non-parked fix older than this is "offline", never "live".
  static const Duration staleAfter = Duration(minutes: 15);

  final double lat;
  final double lng;
  final double? speedMps;
  final double? heading;
  final double? accuracy;
  final DateTime? updatedAt;
  final bool parked;
  final DateTime? parkedAt;
  final String note;

  static CarLocation? fromMap(Map<String, dynamic>? m) {
    if (m == null) return null;
    final lat = _num(m['lat']);
    final lng = _num(m['lng']);
    if (lat == null || lng == null) return null;
    return CarLocation(
      lat: lat,
      lng: lng,
      speedMps: _num(m['speed']),
      heading: _num(m['heading']),
      accuracy: _num(m['accuracy']),
      updatedAt: _date(m['updatedAt']),
      parked: m['parked'] == true,
      parkedAt: _date(m['parkedAt']),
      note: (m['note'] is String) ? (m['note'] as String).trim() : '',
    );
  }

  CarStatus statusAt(DateTime now) {
    if (parked) return CarStatus.parked;
    final u = updatedAt;
    if (u == null || now.difference(u) > staleAfter) return CarStatus.offline;
    return CarStatus.driving;
  }

  /// 手机自己的「上车蓝牙」（固定连车的那个）断开了，而车机还没来得及传「已停车」：
  /// 按蓝牙断开的那一刻算停车，不用等车机的网络。条件：
  /// · 选了蓝牙、系统确认没连着、断开已满 [btParkAfter]（蓝牙抖一下不算）
  /// · 车机最后一次上传不比断开晚 [btParkSlack] 以上（断开以后还在上传位置 = 其实还在开）
  CarLocation withBtOff(CarBtState bt, DateTime now) {
    if (parked || !bt.chosen || !bt.known || bt.on || bt.offAt <= 0) return this;
    final off = DateTime.fromMillisecondsSinceEpoch(bt.offAt);
    if (now.difference(off) < btParkAfter) return this;
    final u = updatedAt;
    if (u != null && u.isAfter(off.add(btParkSlack))) return this;
    return CarLocation(
      lat: lat,
      lng: lng,
      speedMps: 0,
      heading: heading,
      accuracy: accuracy,
      updatedAt: updatedAt,
      parked: true,
      parkedAt: off,
      note: note,
    );
  }

  /// Since when the car has been parked (falls back to the last upload).
  DateTime? get parkedSince => parkedAt ?? updatedAt;

  double? get speedKmh => speedMps == null ? null : speedMps! * 3.6;

  static double? _num(dynamic v) => v is num ? v.toDouble() : null;

  static DateTime? _date(dynamic v) {
    if (v is Timestamp) return v.toDate();
    if (v is DateTime) return v;
    if (v is num) return DateTime.fromMillisecondsSinceEpoch(v.toInt());
    return null;
  }
}

/// "刚刚" / "5 分钟" / "2 小时 10 分钟" / "3 天".
String formatSpan(Duration d) {
  if (d.isNegative || d.inSeconds < 45) return '不到 1 分钟';
  if (d.inMinutes < 60) return '${d.inMinutes} 分钟';
  if (d.inHours < 24) {
    final m = d.inMinutes % 60;
    return m == 0 ? '${d.inHours} 小时' : '${d.inHours} 小时 $m 分钟';
  }
  final h = d.inHours % 24;
  return h == 0 ? '${d.inDays} 天' : '${d.inDays} 天 $h 小时';
}

/// "12-13 14:05" (adds the year when it is not the current one).
String formatClock(DateTime t, DateTime now) {
  String two(int n) => n.toString().padLeft(2, '0');
  final l = t.toLocal();
  final y = l.year == now.year ? '' : '${l.year}-';
  return '$y${two(l.month)}-${two(l.day)} ${two(l.hour)}:${two(l.minute)}';
}

/// Reads / writes the car's `status/location` document from the phone side.
class CarLocationService {
  CarLocationService(this.vehicleId);

  final String vehicleId;

  DocumentReference<Map<String, dynamic>> get _statusDoc =>
      FirebaseFirestore.instance
          .collection('vehicles')
          .doc(vehicleId)
          .collection('status')
          .doc('location');

  DocumentReference<Map<String, dynamic>> get _destinationDoc =>
      FirebaseFirestore.instance
          .collection('vehicles')
          .doc(vehicleId)
          .collection('status')
          .doc('destinationQueue');

  Stream<CarLocation?> locationStream() => _statusDoc
      .snapshots(includeMetadataChanges: true)
      .trackCache('location')
      .map((s) => s.exists ? CarLocation.fromMap(s.data()) : null);

  /// Writes ONLY the `note` field (merge), so the car's own fields stay intact.
  /// An empty note removes the field.
  Future<void> saveNote(String note) {
    final text = note.trim();
    return _statusDoc.set(
      {'note': text.isEmpty ? FieldValue.delete() : text},
      SetOptions(merge: true),
    );
  }

  /// Live view of `status/destinationQueue` (the car flips status to 'received').
  Stream<Map<String, dynamic>?> destinationStream() => _destinationDoc
      .snapshots()
      .map((s) => s.exists ? s.data() : null);
}
