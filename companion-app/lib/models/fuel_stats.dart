import 'fuel_record.dart';

/// Consumption of one full-tank interval (previous full tank -> this full tank).
class FillConsumption {
  /// Litres burned over the interval: this fill plus any partial fills since
  /// the previous full tank.
  final double liters;
  final double km;

  /// RM spent on those litres.
  final double cost;

  const FillConsumption({
    required this.liters,
    required this.km,
    required this.cost,
  });

  double get lPer100Km => liters / km * 100;
  double get rmPerKm => cost / km;
}

/// Totals for one calendar month.
class MonthSummary {
  final double spent;
  final double liters;
  final int fills;

  /// Null when the month has no usable full-tank interval.
  final double? lPer100Km;
  final double? rmPerKm;

  const MonthSummary({
    required this.spent,
    required this.liters,
    required this.fills,
    this.lPer100Km,
    this.rmPerKm,
  });
}

/// Full-tank method. Records may come in any order. Returns the consumption of
/// each full-tank record (keyed by record id) that closes a valid interval.
///
/// * Only a full-tank record with a positive odometer can start an interval.
/// * Litres of partial fills between two full tanks are added to the later
///   full fill.
/// * A pair whose odometer is missing or not increasing is ignored. A later
///   full tank without odometer cannot serve as the next reference, so the
///   chain restarts at the next full tank that has one.
Map<String, FillConsumption> computeConsumption(List<FuelRecord> records) {
  final sorted = [...records]..sort((a, b) {
      final c = a.date.compareTo(b.date);
      if (c != 0) return c;
      return (a.odometerKm ?? 0).compareTo(b.odometerKm ?? 0);
    });
  final out = <String, FillConsumption>{};
  FuelRecord? ref;
  var liters = 0.0;
  var cost = 0.0;
  for (final r in sorted) {
    final odo = r.odometerKm;
    final odoOk = odo != null && odo > 0;
    if (ref == null) {
      if (r.fullTank && odoOk) {
        ref = r;
        liters = 0;
        cost = 0;
      }
      continue;
    }
    liters += r.liters;
    cost += r.total;
    if (!r.fullTank) continue;
    if (odoOk && odo > ref.odometerKm!) {
      out[r.id] = FillConsumption(
        liters: liters,
        km: odo - ref.odometerKm!,
        cost: cost,
      );
      ref = r;
    } else {
      ref = odoOk ? r : null; // pair ignored
    }
    liters = 0;
    cost = 0;
  }
  return out;
}

/// Summary of the calendar month [year]/[month]. Consumption intervals count
/// towards the month of the full-tank record that closes them.
MonthSummary summarizeMonth(
  List<FuelRecord> records,
  Map<String, FillConsumption> consumption,
  int year,
  int month,
) {
  var spent = 0.0, liters = 0.0, fills = 0;
  var cLiters = 0.0, cKm = 0.0, cCost = 0.0;
  for (final r in records) {
    if (r.date.year != year || r.date.month != month) continue;
    spent += r.total;
    liters += r.liters;
    fills++;
    final c = consumption[r.id];
    if (c != null) {
      cLiters += c.liters;
      cKm += c.km;
      cCost += c.cost;
    }
  }
  return MonthSummary(
    spent: spent,
    liters: liters,
    fills: fills,
    lPer100Km: cKm > 0 ? cLiters / cKm * 100 : null,
    rmPerKm: cKm > 0 ? cCost / cKm : null,
  );
}
