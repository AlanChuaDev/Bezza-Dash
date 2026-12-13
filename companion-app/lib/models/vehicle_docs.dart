import 'maintenance_status.dart' show parseDay, fmtDay;

/// 证件到期日：vehicles/{id}/status/docs（手机和车机都能写，以 updatedAt 新的为准）。
class VehicleDocs {
  const VehicleDocs({this.roadTax, this.insurance, this.license, this.updatedAt});

  final DateTime? roadTax;
  final DateTime? insurance;
  final DateTime? license;
  final DateTime? updatedAt;

  factory VehicleDocs.fromMap(Map<String, dynamic>? m) {
    if (m == null) return const VehicleDocs();
    DateTime? ts(Object? v) {
      if (v == null) return null;
      if (v is DateTime) return v;
      if (v is num && v > 0) return DateTime.fromMillisecondsSinceEpoch(v.toInt());
      try {
        final d = (v as dynamic).toDate();
        return d is DateTime ? d : null;
      } catch (_) {
        return null;
      }
    }

    return VehicleDocs(
      roadTax: parseDay(m['roadTaxDate']),
      insurance: parseDay(m['insuranceDate']),
      license: parseDay(m['licenseDate']),
      updatedAt: ts(m['updatedAt']),
    );
  }

  /// field = 'roadTaxDate' | 'insuranceDate' | 'licenseDate'；没填写成空字符串。
  static Map<String, Object?> fieldMap(String field, DateTime? date) => {field: date == null ? '' : fmtDay(date)};
}
