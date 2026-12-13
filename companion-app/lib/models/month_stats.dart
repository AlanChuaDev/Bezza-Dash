import 'fuel_record.dart';
import 'fuel_stats.dart';
import 'trip.dart';

/// Everything the stats page shows for one calendar month.
class MonthStats {
  const MonthStats({
    required this.year,
    required this.month,
    required this.fuelSpent,
    required this.fuelLiters,
    required this.fills,
    required this.tripCount,
    required this.km,
    this.lPer100Km,
    this.costPerKm,
  });

  final int year;
  final int month;

  /// RM spent on fuel (sum of fuel records in the month).
  final double fuelSpent;
  final double fuelLiters;
  final int fills;
  final int tripCount;

  /// Distance driven: the car's trips, or - when it uploaded none - the
  /// distance between full tanks from the fuel records.
  final double km;

  /// L/100km: full-tank method from the fuel records, else from the trips'
  /// own fuel estimate. Null when neither has data.
  final double? lPer100Km;

  /// Fuel RM per km (fuelSpent / km); null when no distance is known.
  final double? costPerKm;

  bool get isEmpty => fills == 0 && tripCount == 0;
  DateTime get start => DateTime(year, month);
  String get label => '$month月';
}

/// The last [months] months ending with the month of [now], oldest first.
List<MonthStats> computeMonthlyStats({
  required List<Trip> trips,
  required List<FuelRecord> records,
  required DateTime now,
  int months = 6,
}) {
  final consumption = computeConsumption(records);
  final out = <MonthStats>[];
  for (var i = months - 1; i >= 0; i--) {
    final d = DateTime(now.year, now.month - i);
    out.add(_one(trips, records, consumption, d.year, d.month));
  }
  return out;
}

MonthStats _one(List<Trip> trips, List<FuelRecord> records,
    Map<String, FillConsumption> consumption, int year, int month) {
  final fuel = summarizeMonth(records, consumption, year, month);
  var tripKm = 0.0, tripLitres = 0.0;
  var tripCount = 0;
  for (final t in trips) {
    if (t.date.year != year || t.date.month != month) continue;
    tripCount++;
    tripKm += t.distanceKm;
    tripLitres += t.fuelUsedLitres;
  }
  var fuelKm = 0.0;
  for (final r in records) {
    if (r.date.year != year || r.date.month != month) continue;
    final c = consumption[r.id];
    if (c != null) fuelKm += c.km;
  }
  final km = tripKm > 0 ? tripKm : fuelKm;
  final l100 = fuel.lPer100Km ?? (tripKm > 0 && tripLitres > 0 ? tripLitres / tripKm * 100 : null);
  return MonthStats(
    year: year,
    month: month,
    fuelSpent: fuel.spent,
    fuelLiters: fuel.liters,
    fills: fuel.fills,
    tripCount: tripCount,
    km: km,
    lPer100Km: l100,
    costPerKm: km > 0 && fuel.spent > 0 ? fuel.spent / km : null,
  );
}
