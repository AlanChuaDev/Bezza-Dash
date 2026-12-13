import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import '../models/fuel_record.dart';
import '../models/fuel_stats.dart';
import '../services/firestore_service.dart';
import '../services/fuel_service.dart';
import 'add_fuel_screen.dart';

const _accent = Color(0xFFa78bfa);
const _card = Color(0xFF1A1A1A);
const _muted = Color(0xFF8A8A8A);

/// FuelRecordScreen — the fuel page: shared price, monthly summary and the
/// fill-up history. Data lives in Firestore and is shared with the car.
class FuelRecordScreen extends StatefulWidget {
  const FuelRecordScreen({super.key});

  @override
  State<FuelRecordScreen> createState() => _FuelRecordScreenState();
}

class _FuelRecordScreenState extends State<FuelRecordScreen> {
  FuelService? _service;
  Stream<List<FuelRecord>>? _records;
  Stream<FuelPriceInfo>? _price;
  FuelPriceInfo _priceInfo = const FuelPriceInfo();
  late DateTime _month;
  final Set<String> _deleted = {};

  @override
  void initState() {
    super.initState();
    final now = DateTime.now();
    _month = DateTime(now.year, now.month);
  }

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    if (_service == null) _connect();
  }

  void _connect() {
    final id = context.read<FirestoreService>().vehicleId;
    _service = FuelService(id);
    _records = _service!.recordsStream();
    _price = _service!.priceStream();
  }

  void _retry() => setState(_connect);

  void _toast(String msg) =>
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(msg)));

  Future<void> _add(List<FuelRecord> records) async {
    final withOdo = records.where((r) => r.odometerKm != null).toList()
      ..sort((a, b) => b.date.compareTo(a.date));
    final msg = await Navigator.push<String>(
      context,
      MaterialPageRoute(
        builder: (_) => AddFuelScreen(
          service: _service!,
          currentPrice: _priceInfo.price,
          lastOdometerKm: withOdo.isEmpty ? null : withOdo.first.odometerKm,
        ),
      ),
    );
    if (msg != null && mounted) _toast(msg);
  }

  Future<void> _editPrice() async {
    final ctrl = TextEditingController(
        text: _priceInfo.price?.toStringAsFixed(2) ?? '');
    final v = await showDialog<double>(
      context: context,
      builder: (ctx) => AlertDialog(
        backgroundColor: _card,
        title: const Text('油价（RM / 升）'),
        content: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            TextField(
              controller: ctrl,
              autofocus: true,
              keyboardType:
                  const TextInputType.numberWithOptions(decimal: true),
              decoration: const InputDecoration(hintText: '例如 1.99'),
            ),
            const SizedBox(height: 10),
            const Text('手机和车机共用同一个油价，在哪边改都会同步。',
                style: TextStyle(color: _muted, fontSize: 12)),
          ],
        ),
        actions: [
          TextButton(
              onPressed: () => Navigator.pop(ctx), child: const Text('取消')),
          TextButton(
            onPressed: () {
              final p = double.tryParse(ctrl.text.trim().replaceAll(',', '.'));
              if (p == null || p <= 0 || p > 20) return;
              Navigator.pop(ctx, double.parse(p.toStringAsFixed(2)));
            },
            child: const Text('保存'),
          ),
        ],
      ),
    );
    ctrl.dispose();
    if (v == null || !mounted) return;
    try {
      await _service!.setPrice(v);
      if (mounted) _toast('油价已更新，车机很快会同步');
    } catch (e) {
      if (mounted) {
        _toast(e.toString().contains('Timeout')
            ? '没有网络，已记在手机上，联网后自动同步'
            : '保存失败：$e');
      }
    }
  }

  Future<bool> _confirmDelete(FuelRecord r) async {
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        backgroundColor: _card,
        title: const Text('删除这笔加油记录？'),
        content: Text('${_dateText(r.date)} · ${r.station}\n'
            '${r.liters.toStringAsFixed(1)} L · RM ${r.total.toStringAsFixed(2)}'),
        actions: [
          TextButton(
              onPressed: () => Navigator.pop(ctx, false),
              child: const Text('取消')),
          TextButton(
            onPressed: () => Navigator.pop(ctx, true),
            child: const Text('删除', style: TextStyle(color: Colors.redAccent)),
          ),
        ],
      ),
    );
    return ok == true;
  }

  Future<void> _delete(FuelRecord r) async {
    setState(() => _deleted.add(r.id));
    try {
      await _service!.deleteRecord(r.id);
    } catch (e) {
      if (!mounted) return;
      if (!e.toString().contains('Timeout')) {
        setState(() => _deleted.remove(r.id));
        _toast('删除失败：$e');
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    return StreamBuilder<FuelPriceInfo>(
      stream: _price,
      builder: (context, priceSnap) {
        if (priceSnap.hasData) _priceInfo = priceSnap.data!;
        return StreamBuilder<List<FuelRecord>>(
          stream: _records,
          builder: (context, snap) {
            final records = (snap.data ?? const <FuelRecord>[])
                .where((r) => !_deleted.contains(r.id))
                .toList();
            return Scaffold(
              appBar: AppBar(title: const Text('加油记录')),
              floatingActionButton: FloatingActionButton.extended(
                onPressed: snap.hasData || snap.hasError
                    ? () => _add(records)
                    : null,
                backgroundColor: _accent,
                foregroundColor: Colors.black,
                icon: const Icon(Icons.add),
                label: const Text('加油'),
              ),
              body: _body(snap, records),
            );
          },
        );
      },
    );
  }

  Widget _body(AsyncSnapshot<List<FuelRecord>> snap, List<FuelRecord> records) {
    if (snap.hasError) {
      return ListView(
        padding: const EdgeInsets.all(16),
        children: [
          _priceCard(),
          const SizedBox(height: 24),
          _message(
            Icons.cloud_off,
            '读取加油记录失败',
            '${snap.error}',
            action: TextButton(onPressed: _retry, child: const Text('重试')),
          ),
        ],
      );
    }
    if (!snap.hasData) {
      return ListView(
        padding: const EdgeInsets.all(16),
        children: [
          _priceCard(),
          const SizedBox(height: 48),
          const Center(child: CircularProgressIndicator()),
        ],
      );
    }
    final consumption = computeConsumption(records);
    final sorted = [...records]..sort((a, b) => b.date.compareTo(a.date));
    return ListView(
      padding: const EdgeInsets.fromLTRB(16, 8, 16, 96),
      children: [
        _priceCard(),
        const SizedBox(height: 12),
        _monthCard(records, consumption),
        const SizedBox(height: 16),
        if (sorted.isEmpty)
          _message(Icons.local_gas_station_outlined, '还没有加油记录',
              '加油后点右下角的「加油」，记一笔。车机会自动同步。')
        else ...[
          const Padding(
            padding: EdgeInsets.only(left: 4, bottom: 8),
            child: Text('历史', style: TextStyle(color: _muted, fontSize: 13)),
          ),
          for (final r in sorted) _historyItem(r, consumption[r.id]),
        ],
      ],
    );
  }

  Widget _priceCard() {
    final p = _priceInfo.price;
    final by = _priceInfo.by == 'car'
        ? '车机'
        : _priceInfo.by == 'phone'
            ? '手机'
            : null;
    final at = _priceInfo.at;
    return Card(
      child: InkWell(
        borderRadius: BorderRadius.circular(16),
        onTap: _editPrice,
        child: Padding(
          padding: const EdgeInsets.all(16),
          child: Row(
            children: [
              const Icon(Icons.local_offer_outlined, color: _accent),
              const SizedBox(width: 14),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    const Text('当前油价',
                        style: TextStyle(color: _muted, fontSize: 12)),
                    const SizedBox(height: 2),
                    Text(
                      p == null ? '还没设置' : 'RM ${p.toStringAsFixed(2)} / 升',
                      style: const TextStyle(
                          fontSize: 22, fontWeight: FontWeight.w700),
                    ),
                    if (by != null && at != null)
                      Text('${_dateText(at)} 由$by修改 · 手机和车机共用',
                          style: const TextStyle(color: _muted, fontSize: 12))
                    else
                      const Text('手机和车机共用，点这里修改',
                          style: TextStyle(color: _muted, fontSize: 12)),
                  ],
                ),
              ),
              const Icon(Icons.edit_outlined, color: _muted, size: 20),
            ],
          ),
        ),
      ),
    );
  }

  Widget _monthCard(
      List<FuelRecord> records, Map<String, FillConsumption> consumption) {
    final s = summarizeMonth(records, consumption, _month.year, _month.month);
    final now = DateTime.now();
    final isCurrent = _month.year == now.year && _month.month == now.month;
    String or(double? v, String unit, int d) =>
        v == null ? '--' : '${v.toStringAsFixed(d)} $unit';
    return Card(
      child: Padding(
        padding: const EdgeInsets.fromLTRB(8, 8, 8, 16),
        child: Column(
          children: [
            Row(
              mainAxisAlignment: MainAxisAlignment.center,
              children: [
                IconButton(
                  icon: const Icon(Icons.chevron_left),
                  onPressed: () => setState(
                      () => _month = DateTime(_month.year, _month.month - 1)),
                ),
                Text(isCurrent ? '本月 · ${_month.year}年${_month.month}月'
                    : '${_month.year}年${_month.month}月',
                    style: const TextStyle(fontWeight: FontWeight.w600)),
                IconButton(
                  icon: const Icon(Icons.chevron_right),
                  onPressed: isCurrent
                      ? null
                      : () => setState(() =>
                          _month = DateTime(_month.year, _month.month + 1)),
                ),
              ],
            ),
            Row(
              children: [
                _stat('花费', 'RM ${s.spent.toStringAsFixed(2)}'),
                _stat('加油量', '${s.liters.toStringAsFixed(1)} L'),
                _stat('次数', '${s.fills}'),
              ],
            ),
            const SizedBox(height: 14),
            Row(
              children: [
                _stat('平均油耗', or(s.lPer100Km, 'L/100km', 1)),
                _stat('每公里', or(s.rmPerKm, 'RM', 2)),
              ],
            ),
          ],
        ),
      ),
    );
  }

  Widget _stat(String label, String value) => Expanded(
        child: Column(
          children: [
            Text(value,
                style: const TextStyle(
                    color: _accent, fontSize: 15, fontWeight: FontWeight.w700)),
            const SizedBox(height: 4),
            Text(label, style: const TextStyle(color: _muted, fontSize: 12)),
          ],
        ),
      );

  Widget _historyItem(FuelRecord r, FillConsumption? c) {
    final line2 = <String>[
      '${r.liters.toStringAsFixed(1)} L',
      '@ ${r.pricePerLiter.toStringAsFixed(2)}',
      if (r.odometerKm != null) '${r.odometerKm!.round()} km',
    ].join(' · ');
    return Dismissible(
      key: ValueKey(r.id),
      direction: DismissDirection.endToStart,
      confirmDismiss: (_) => _confirmDelete(r),
      onDismissed: (_) => _delete(r),
      background: Container(
        margin: const EdgeInsets.only(bottom: 10),
        padding: const EdgeInsets.only(right: 24),
        alignment: Alignment.centerRight,
        decoration: BoxDecoration(
          color: Colors.redAccent.withOpacity(0.25),
          borderRadius: BorderRadius.circular(16),
        ),
        child: const Icon(Icons.delete_outline, color: Colors.redAccent),
      ),
      child: Card(
        margin: const EdgeInsets.only(bottom: 10),
        child: InkWell(
          borderRadius: BorderRadius.circular(16),
          onLongPress: () async {
            if (await _confirmDelete(r)) _delete(r);
          },
          child: Padding(
            padding: const EdgeInsets.all(14),
            child: Row(
              children: [
                Container(
                  width: 44,
                  height: 44,
                  decoration: BoxDecoration(
                    color: _accent.withOpacity(0.12),
                    borderRadius: BorderRadius.circular(12),
                  ),
                  child: const Icon(Icons.local_gas_station, color: _accent),
                ),
                const SizedBox(width: 12),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        r.station.isEmpty ? '加油站' : r.station,
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: const TextStyle(
                            fontSize: 15, fontWeight: FontWeight.w600),
                      ),
                      const SizedBox(height: 2),
                      Text(line2,
                          style: const TextStyle(color: _muted, fontSize: 12)),
                      Text(
                        '${_dateText(r.date)}${r.fullTank ? '' : ' · 没加满'}'
                        '${r.source == 'car' ? ' · 车机记录' : ''}',
                        style: const TextStyle(color: _muted, fontSize: 12),
                      ),
                    ],
                  ),
                ),
                Column(
                  crossAxisAlignment: CrossAxisAlignment.end,
                  children: [
                    Text('RM ${r.total.toStringAsFixed(2)}',
                        style: const TextStyle(
                            color: _accent,
                            fontWeight: FontWeight.w700,
                            fontSize: 15)),
                    if (c != null)
                      Text('${c.lPer100Km.toStringAsFixed(1)} L/100km',
                          style: const TextStyle(color: _muted, fontSize: 12)),
                  ],
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }

  Widget _message(IconData icon, String title, String body, {Widget? action}) {
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 32, horizontal: 24),
      child: Column(
        children: [
          Icon(icon, size: 48, color: _muted),
          const SizedBox(height: 12),
          Text(title,
              style:
                  const TextStyle(fontSize: 16, fontWeight: FontWeight.w600)),
          const SizedBox(height: 6),
          Text(body,
              textAlign: TextAlign.center,
              style: const TextStyle(color: _muted, height: 1.4)),
          if (action != null) action,
        ],
      ),
    );
  }

  static String _dateText(DateTime d) {
    String two(int n) => n.toString().padLeft(2, '0');
    return '${d.year}-${two(d.month)}-${two(d.day)}';
  }
}
