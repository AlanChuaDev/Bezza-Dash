import 'package:cloud_firestore/cloud_firestore.dart';
import '../models/maintenance_status.dart';
import 'cache_status.dart';
import 'car_bell.dart';

/// 车机「保养和路税」⇄ 手机：vehicles/{id}/status/maintenance
/// 一律用栏位遮罩（mergeFields）写入，不会整份覆盖；手机写的都带 updatedBy:'phone'。
class MaintenanceService {
  MaintenanceService(this.vehicleId);

  final String vehicleId;

  DocumentReference<Map<String, dynamic>> get _doc => FirebaseFirestore.instance
      .collection('vehicles')
      .doc(vehicleId)
      .collection('status')
      .doc('maintenance');

  /// 文件还不存在（车机没同步过）时回 null。
  Stream<MaintenanceStatus?> stream() => _doc
          .snapshots(includeMetadataChanges: true)
          .trackCache('maintenance')
          .map((s) {
        final d = s.data();
        return d == null ? null : MaintenanceStatus.fromMap(d);
      });

  /// One-off read (server, or the cache when offline); null when never synced.
  Future<MaintenanceStatus?> fetch() async {
    final s = await _doc.get().timeout(const Duration(seconds: 20));
    final d = s.data();
    return d == null ? null : MaintenanceStatus.fromMap(d);
  }

  Future<void> _write(Map<String, Object?> data) {
    final fields = <String>[...data.keys, 'updatedAt', 'updatedBy'];
    return _doc.set(
      <String, dynamic>{
        ...data,
        'updatedAt': FieldValue.serverTimestamp(),
        'updatedBy': 'phone',
      },
      SetOptions(mergeFields: fields),
    ).then((_) => CarBell.fire(vehicleId, 'maint'));   // 按「保养」门铃，车机收到才读
  }

  /// 机油设置：每多少公里、每几个月、上次换机油的日期（可空）。
  Future<void> saveOil({required double everyKm, required int everyMon, required DateTime? oilDate}) =>
      _write({
        'oilEveryKm': everyKm,
        'oilEveryMon': everyMon,
        'oilDate': oilDate == null ? '' : fmtDay(oilDate),
      });

  /// field = 'roadTax' | 'insurance'；date 为 null 表示清除。
  Future<void> saveExpiry(String field, DateTime? date) {
    assert(field == 'roadTax' || field == 'insurance');
    return _write({field: date == null ? '' : fmtDay(date)});
  }

  /// 「刚换了机油」：日期设成今天、已开 0 公里，并记下 oilChangedAt，车机收到后会做和它自己的按钮一样的事。
  Future<void> oilChangedNow() => _write({
        'oilDate': fmtDay(DateTime.now()),
        'oilSinceKm': 0,
        'oilChangedAt': FieldValue.serverTimestamp(),
      });
}
