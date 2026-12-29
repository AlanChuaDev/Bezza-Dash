import 'dart:async';

import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../models/fuel_record.dart';
import '../models/month_stats.dart';
import '../models/trip.dart';
import '../services/firestore_service.dart';
import '../services/fuel_service.dart';
import '../services/trip_service.dart';
import '../theme/app_theme.dart';
import '../widgets/mini_chart.dart';
import '../widgets/state_views.dart';
import '../theme/glass.dart';

enum _Metric { spent, km, consumption }

/// Monthly cost / distance / consumption for the last 6 months.
class StatsScreen extends StatefulWidget {
  const StatsScreen({super.key});

  @override
  State<StatsScreen> createState() => _StatsScreenState();
}

class _StatsScreenState extends State<StatsScreen> {
  static const _months = 6;

  StreamSubscription<List<Trip>>? _tripSub;
  StreamSubscription<List<FuelRecord>>? _fuelSub;
  List<Trip>? _trips;
  List<FuelRecord>? _fuel;
  Object? _error;

  _Metric _metric = _Metric.spent;
  int _selected = _months - 1;
  String? _vehicleId;

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    final id = context.read<FirestoreService>().vehicleId;
    if (_vehicleId != id) {
      _vehicleId = id;
      _open();
    }
  }

  void _open() {
    _tripSub?.cancel();
    _fuelSub?.cancel();
    setState(() {
      _trips = null;
      _fuel = null;
      _error = null;
    });
    final now = DateTime.now();
    final from = DateTime(now.year, now.month - (_months - 1));
    final to = DateTime(now.year, now.month + 1);
    _tripSub = TripService(_vehicleId!).rangeStream(from, to).listen(
          (t) => setState(() => _trips = t),
          onError: (Object e) => setState(() => _error = e),
        );
    _fuelSub = FuelService(_vehicleId!).recordsStream(since: from).listen(
          (f) => setState(() => _fuel = f),
          onError: (Object e) => setState(() => _error = e),
        );
  }

  @override
  void dispose() {
    _tripSub?.cancel();
    _fuelSub?.cancel();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return AuroraScaffold(
      appBar: AppBar(title: const Text('费用统计')),
      body: _body(),
    );
  }

  Widget _body() {
    if (_error != null) return ErrorView(error: _error, onRetry: _open);
    final trips = _trips, fuel = _fuel;
    if (trips == null || fuel == null) return const SkeletonList(count: 3, itemHeight: 140);
    final stats = computeMonthlyStats(
        trips: trips, records: fuel, now: DateTime.now(), months: _months);
    if (stats.every((m) => m.isEmpty)) {
      return const EmptyView(
        icon: Icons.bar_chart,
        title: '还没有数据',
        message: '加油记录和行程多起来之后，这里会按月统计',
      );
    }
    final sel = stats[_selected];
    final c = context.appColors;

    List<double?> values;
    String Function(double) fmt;
    switch (_metric) {
      case _Metric.spent:
        values = [for (final m in stats) m.fuelSpent > 0 ? m.fuelSpent : null];
        fmt = (v) => v.toStringAsFixed(0);
      case _Metric.km:
        values = [for (final m in stats) m.km > 0 ? m.km : null];
        fmt = (v) => v.toStringAsFixed(0);
      case _Metric.consumption:
        values = [for (final m in stats) m.lPer100Km];
        fmt = (v) => v.toStringAsFixed(1);
    }

    return ListView(
      padding: const EdgeInsets.fromLTRB(16, 8, 16, 24),
      children: [
        Wrap(
          spacing: 8,
          children: [
            for (final (m, label) in const [
              (_Metric.spent, '油钱 RM'),
              (_Metric.km, '里程 km'),
              (_Metric.consumption, '油耗 L/100km'),
            ])
              ChoiceChip(
                label: Text(label),
                selected: _metric == m,
                onSelected: (_) => setState(() => _metric = m),
              ),
          ],
        ),
        const SizedBox(height: 12),
        GlassCard(
          padding: const EdgeInsets.fromLTRB(8, 16, 8, 8),
          child: MiniChart(
            values: values,
            labels: [for (final m in stats) m.label],
            selected: _selected,
            line: _metric == _Metric.consumption,
            format: fmt,
            onSelect: (i) => setState(() => _selected = i),
          ),
        ),
        const SizedBox(height: 16),
        Padding(
          padding: const EdgeInsets.only(left: 4, bottom: 8),
          child: Text('${sel.year}年${sel.month}月',
              style: Theme.of(context).textTheme.titleMedium),
        ),
        _grid(sel, c),
        const SizedBox(height: 16),
        ..._details(sel, trips, fuel, c),
      ],
    );
  }

  Widget _grid(MonthStats m, AppColors c) {
    String or(double? v, String Function(double) f, String unit) =>
        v == null ? '--' : '${f(v)} $unit';
    final cells = [
      ('油钱', 'RM ${m.fuelSpent.toStringAsFixed(2)}'),
      ('总里程', or(m.km > 0 ? m.km : null, (v) => v.toStringAsFixed(1), 'km')),
      ('平均油耗', or(m.lPer100Km, (v) => v.toStringAsFixed(1), 'L/100km')),
      ('每公里成本', or(m.costPerKm, (v) => v.toStringAsFixed(2), 'RM')),
      ('加油次数', '${m.fills} 次'),
      ('行程', '${m.tripCount} 趟'),
    ];
    return GridView.count(
      crossAxisCount: 2,
      shrinkWrap: true,
      physics: const NeverScrollableScrollPhysics(),
      mainAxisSpacing: 10,
      crossAxisSpacing: 10,
      childAspectRatio: 2.3,
      children: [
        for (final (label, value) in cells)
          Container(
            padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
            decoration: BoxDecoration(
              color: c.glass,
              borderRadius: BorderRadius.circular(14),
              border: Border.all(color: c.border),
            ),
            child: Column(
              mainAxisAlignment: MainAxisAlignment.center,
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                FittedBox(
                  fit: BoxFit.scaleDown,
                  child: Text(value,
                      style: TextStyle(
                          color: Theme.of(context).colorScheme.onSurface,
                          fontSize: 17,
                          fontWeight: FontWeight.w700)),
                ),
                const SizedBox(height: 2),
                Text(label, style: TextStyle(color: c.muted, fontSize: 12)),
              ],
            ),
          ),
      ],
    );
  }

  List<Widget> _details(
      MonthStats m, List<Trip> trips, List<FuelRecord> fuel, AppColors c) {
    final fills = fuel
        .where((r) => r.date.year == m.year && r.date.month == m.month)
        .toList()
      ..sort((a, b) => b.date.compareTo(a.date));
    if (fills.isEmpty) {
      return [
        Padding(
          padding: const EdgeInsets.all(8),
          child: Text('这个月没有加油记录',
              style: TextStyle(color: c.muted, fontSize: 13)),
        ),
      ];
    }
    String two(int n) => n.toString().padLeft(2, '0');
    return [
      Padding(
        padding: const EdgeInsets.only(left: 4, bottom: 8),
        child: Text('这个月的加油',
            style: TextStyle(
                color: c.muted, fontSize: 13, fontWeight: FontWeight.w600)),
      ),
      for (final r in fills)
        Card(
          margin: const EdgeInsets.only(bottom: 8),
          child: ListTile(
            dense: true,
            leading: Icon(Icons.local_gas_station, color: c.accent),
            title: Text(r.station.isEmpty ? '加油站' : r.station,
                maxLines: 1, overflow: TextOverflow.ellipsis),
            subtitle: Text(
                '${two(r.date.month)}-${two(r.date.day)} · ${r.liters.toStringAsFixed(1)} L',
                style: TextStyle(color: c.muted, fontSize: 12)),
            trailing: Text('RM ${r.total.toStringAsFixed(2)}',
                style: TextStyle(color: c.accent, fontWeight: FontWeight.w700)),
          ),
        ),
    ];
  }
}
