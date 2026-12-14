import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:provider/provider.dart';
import 'package:share_plus/share_plus.dart';

import '../services/csv_export.dart';
import '../services/firestore_service.dart';
import '../services/fuel_service.dart';
import '../services/maintenance_service.dart';
import '../services/trip_service.dart';
import '../theme/app_theme.dart';
import '../theme/glass.dart';

enum ExportRange { all, thisMonth, last3Months, thisYear, custom }

/// The [from, to] days (inclusive; null = open ended) of a quick range.
(DateTime?, DateTime?) rangeDays(ExportRange r, DateTime now,
    {DateTimeRange? custom}) {
  switch (r) {
    case ExportRange.all:
      return (null, null);
    case ExportRange.thisMonth:
      return (DateTime(now.year, now.month), DateTime(now.year, now.month + 1, 0));
    case ExportRange.last3Months:
      return (DateTime(now.year, now.month - 2), DateTime(now.year, now.month + 1, 0));
    case ExportRange.thisYear:
      return (DateTime(now.year), DateTime(now.year, 12, 31));
    case ExportRange.custom:
      return (custom?.start, custom?.end);
  }
}

enum _Kind { trips, fuel, maintenance }

/// Export trips, fuel and maintenance as CSV (opens fine in Excel) and send
/// them through the system share sheet.
class ExportScreen extends StatefulWidget {
  const ExportScreen({super.key});

  @override
  State<ExportScreen> createState() => _ExportScreenState();
}

class _ExportScreenState extends State<ExportScreen> {
  ExportRange _range = ExportRange.thisMonth;
  DateTimeRange? _custom;
  _Kind? _busy;

  String get _rangeText {
    final (from, to) = rangeDays(_range, DateTime.now(), custom: _custom);
    if (from == null && to == null) return '全部时间';
    return '${csvDate(from ?? to!)} 至 ${csvDate(to ?? from!)}';
  }

  Future<void> _pickCustom() async {
    final now = DateTime.now();
    final r = await showDateRangePicker(
      context: context,
      firstDate: DateTime(now.year - 6),
      lastDate: now,
      initialDateRange: _custom,
    );
    if (r != null && mounted) {
      setState(() {
        _custom = r;
        _range = ExportRange.custom;
      });
    }
  }

  void _toast(String msg) {
    if (!mounted) return;
    ScaffoldMessenger.of(context)
      ..hideCurrentSnackBar()
      ..showSnackBar(SnackBar(content: Text(msg)));
  }

  Future<void> _export(_Kind kind) async {
    if (_busy != null) return;
    final id = context.read<FirestoreService>().vehicleId;
    final now = DateTime.now();
    final (from, to) = rangeDays(_range, now, custom: _custom);
    setState(() => _busy = kind);
    try {
      late final String csv;
      late final String name;
      late final int count;
      final stamp = '${now.year}${now.month.toString().padLeft(2, '0')}${now.day.toString().padLeft(2, '0')}';
      switch (kind) {
        case _Kind.trips:
          final list = await TripService(id).fetchRange(
              from, to == null ? null : DateTime(to.year, to.month, to.day + 1));
          csv = tripsCsv(list, from: from, to: to);
          count = list.where((t) => inRange(t.date, from, to)).length;
          name = 'bezza-trips-$stamp.csv';
        case _Kind.fuel:
          final list = await FuelService(id).fetchAll();
          csv = fuelCsv(list, from: from, to: to);
          count = list.where((r) => inRange(r.date, from, to)).length;
          name = 'bezza-fuel-$stamp.csv';
        case _Kind.maintenance:
          final s = await MaintenanceService(id).fetch();
          if (s == null) {
            _toast('车机还没有同步过保养资料，没有可导出的内容');
            return;
          }
          csv = maintenanceCsv(s, now);
          count = 3;
          name = 'bezza-maintenance-$stamp.csv';
      }
      if (count == 0) {
        _toast('这个时间范围里没有记录');
        return;
      }
      await _share(csv, name);
    } on TimeoutException {
      _toast('网络不太好，读不到数据，请稍后再试');
    } catch (_) {
      _toast('导出没成功，请稍后再试');
    } finally {
      if (mounted) setState(() => _busy = null);
    }
  }

  Future<void> _share(String csv, String name) async {
    try {
      await Share.shareXFiles(
        [
          XFile.fromData(Uint8List.fromList(csvBytes(csv)),
              mimeType: 'text/csv', name: name)
        ],
        subject: name,
      );
    } catch (_) {
      // No share sheet available: keep the data reachable on the clipboard.
      await Clipboard.setData(ClipboardData(text: csv.replaceFirst(csvBom, '')));
      _toast('打不开分享菜单，已把 CSV 内容复制到剪贴板');
    }
  }

  @override
  Widget build(BuildContext context) {
    final c = context.appColors;
    return AuroraScaffold(
      appBar: AppBar(title: const Text('导出数据')),
      body: ListView(
        padding: const EdgeInsets.fromLTRB(16, 8, 16, 24),
        children: [
          Text('时间范围', style: TextStyle(color: c.muted, fontSize: 13)),
          const SizedBox(height: 8),
          Wrap(
            spacing: 8,
            runSpacing: 4,
            children: [
              for (final (r, label) in const [
                (ExportRange.thisMonth, '本月'),
                (ExportRange.last3Months, '近 3 个月'),
                (ExportRange.thisYear, '今年'),
                (ExportRange.all, '全部'),
              ])
                ChoiceChip(
                  label: Text(label),
                  selected: _range == r,
                  onSelected: (_) => setState(() => _range = r),
                ),
              ChoiceChip(
                avatar: const Icon(Icons.date_range, size: 16),
                label: const Text('自定义'),
                selected: _range == ExportRange.custom,
                onSelected: (_) => _pickCustom(),
              ),
            ],
          ),
          const SizedBox(height: 6),
          Text(_rangeText, style: TextStyle(color: c.muted, fontSize: 12)),
          const SizedBox(height: 16),
          _tile(c, _Kind.trips, Icons.route, '行程记录', '起终点、里程、用油、油费、时速'),
          _tile(c, _Kind.fuel, Icons.local_gas_station, '加油记录', '加油站、升数、油价、金额、里程表'),
          _tile(c, _Kind.maintenance, Icons.build, '保养记录', '机油、路税、保险的现状（不分时间范围）'),
          const SizedBox(height: 8),
          Text('文件是 CSV，用 Excel 或 Google 表格直接打开，中文不会乱码。',
              style: TextStyle(color: c.muted, fontSize: 12, height: 1.4)),
        ],
      ),
    );
  }

  Widget _tile(AppColors c, _Kind kind, IconData icon, String title, String sub) {
    final busy = _busy == kind;
    return Card(
      margin: const EdgeInsets.only(bottom: 10),
      child: ListTile(
        contentPadding: const EdgeInsets.fromLTRB(14, 6, 10, 6),
        leading: Icon(icon, color: c.accent),
        title: Text(title, style: const TextStyle(fontWeight: FontWeight.w600)),
        subtitle: Text(sub, style: TextStyle(color: c.muted, fontSize: 12)),
        trailing: busy
            ? const SizedBox(
                width: 22, height: 22, child: CircularProgressIndicator(strokeWidth: 2))
            : FilledButton.tonal(
                onPressed: _busy == null ? () => _export(kind) : null,
                child: const Text('导出'),
              ),
      ),
    );
  }
}
