import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import '../models/fuel_record.dart';
import '../models/fuel_stats.dart';
import '../services/firestore_service.dart';
import '../services/fuel_service.dart';
import '../theme/app_theme.dart';
import '../widgets/state_views.dart';
import 'add_fuel_screen.dart';
import '../theme/glass.dart';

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

  /// 读多少：null = 最近 30 笔；否则读这天以后的全部。_all = 全部。
  DateTime? _since;
  bool _all = false;
  String _rangeKey = '30';
  DateTime? _oldestLoaded;

  AppColors get ac => context.appColors;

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
    _records = _service!.recordsStream(since: _all ? null : _since, limit: _all ? 0 : 30);
    _price = _service!.priceStream();
  }

  void _retry() => setState(_connect);

  /// 「查看更多」：按了才去云端读那段时间的记录。
  void _setRange(String key) {
    final now = DateTime.now();
    final since = switch (key) {
      '7d' => now.subtract(const Duration(days: 7)),
      '1m' => DateTime(now.year, now.month - 1, now.day),
      '3m' => DateTime(now.year, now.month - 3, now.day),
      '1y' => DateTime(now.year - 1, now.month, now.day),
      _ => null,
    };
    setState(() {
      _rangeKey = key;
      _all = key == 'all';
      _since = since;
      _connect();
    });
  }

  /// 月份往前翻到还没读的月份：自动多读到那个月（不用先按「查看更多」）。
  void _ensureMonthLoaded(DateTime month) {
    if (_all) return;
    final covered = _since != null
        ? !_since!.isAfter(month)
        : (_oldestLoaded != null && !_oldestLoaded!.isAfter(month));
    if (covered) return;
    _rangeKey = 'month';
    _since = month;
    _connect();
  }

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

  Future<void> _edit(FuelRecord r) async {
    final msg = await Navigator.push<String>(
      context,
      MaterialPageRoute(
        builder: (_) => AddFuelScreen(
          service: _service!,
          currentPrice: _priceInfo.price,
          editing: r,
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
        backgroundColor: ac.card,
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
            Text('手机和车机共用同一个油价，在哪边改都会同步。',
                style: TextStyle(color: ac.muted, fontSize: 12)),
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
            : '保存失败了，请检查网络后再试');
      }
    }
  }

  Future<bool> _confirmDelete(FuelRecord r) async {
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        backgroundColor: ac.card,
        title: const Text('删除这笔加油记录？'),
        content: Text('${_dateText(r.date)} · ${r.station}\n'
            '${r.liters.toStringAsFixed(1)} L · RM ${r.total.toStringAsFixed(2)}'),
        actions: [
          TextButton(
              onPressed: () => Navigator.pop(ctx, false),
              child: const Text('取消')),
          TextButton(
            onPressed: () => Navigator.pop(ctx, true),
            child: Text('删除', style: TextStyle(color: ac.danger)),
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
        _toast('删除失败了，请检查网络后再试');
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
            if (snap.hasData) {
              _oldestLoaded = records.isEmpty
                  ? null
                  : records.map((r) => r.date).reduce((a, b) => a.isBefore(b) ? a : b);
            }
            return AuroraScaffold(
              appBar: AppBar(title: const Text('加油记录')),
              floatingActionButton: FloatingActionButton.extended(
                onPressed: snap.hasData || snap.hasError
                    ? () => _add(records)
                    : null,
                backgroundColor: ac.accent,
                foregroundColor: ac.onAccent,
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
          SizedBox(
            height: 240,
            child: ErrorView(error: snap.error, onRetry: _retry),
          ),
        ],
      );
    }
    if (!snap.hasData) {
      return ListView(
        padding: const EdgeInsets.all(16),
        children: [
          _priceCard(),
          const SizedBox(height: 220, child: SkeletonList(count: 3, itemHeight: 72)),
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
          const SizedBox(
            height: 260,
            child: EmptyView(
              icon: Icons.local_gas_station_outlined,
              title: '还没有加油记录',
              message: '加油后点右下角的「加油」记一笔，车机会自动同步',
            ),
          )
        else ...[
          Padding(
            padding: const EdgeInsets.only(left: 4, bottom: 8),
            child: Text('历史 · 点一笔可以修改，左滑删除',
                style: TextStyle(color: ac.muted, fontSize: 13)),
          ),
          for (final r in sorted) _historyItem(r, consumption[r.id]),
          _moreBar(sorted.length),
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
    return GlassCard(
      onTap: _editPrice,
      padding: const EdgeInsets.all(16),
      child: Row(
        children: [
          Icon(Icons.local_offer_outlined, color: ac.accent),
          const SizedBox(width: 14),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text('当前油价',
                    style: TextStyle(color: ac.muted, fontSize: 12)),
                const SizedBox(height: 2),
                Text(
                  p == null ? '还没设置' : 'RM ${p.toStringAsFixed(2)} / 升',
                  style: TextStyle(
                      color: Theme.of(context).colorScheme.onSurface,
                      fontSize: 22,
                      fontWeight: FontWeight.w700),
                ),
                if (by != null && at != null)
                  Text('${_dateText(at)} 由$by修改 · 手机和车机共用',
                      style: TextStyle(color: ac.muted, fontSize: 12))
                else
                  Text('手机和车机共用，点这里修改',
                      style: TextStyle(color: ac.muted, fontSize: 12)),
              ],
            ),
          ),
          Icon(Icons.edit_outlined, color: ac.muted, size: 20),
        ],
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
                      () {
                        _month = DateTime(_month.year, _month.month - 1);
                        _ensureMonthLoaded(_month);
                      }),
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

  /// 列表最下面：现在显示多少 + 「最近一周 / 一个月 / 三个月 / 一年 / 全部」。
  Widget _moreBar(int count) {
    final shown = _all
        ? '全部 $count 笔'
        : _since == null
            ? '最近 $count 笔'
            : '${_dateText(_since!)} 以后的 $count 笔';
    const opts = [('30', '最近 30 笔'), ('7d', '一周'), ('1m', '一个月'), ('3m', '三个月'), ('1y', '一年'), ('all', '全部')];
    return Padding(
      padding: const EdgeInsets.only(top: 12),
      child: Column(
        children: [
          Text('显示$shown · 要看更早的？',
              style: TextStyle(color: ac.muted, fontSize: 13)),
          const SizedBox(height: 8),
          Wrap(
            spacing: 8,
            runSpacing: 8,
            alignment: WrapAlignment.center,
            children: [
              for (final o in opts)
                ChoiceChip(
                  label: Text(o.$2),
                  selected: _rangeKey == o.$1,
                  onSelected: (_) => _setRange(o.$1),
                ),
            ],
          ),
        ],
      ),
    );
  }

  Widget _stat(String label, String value) => Expanded(
        child: Column(
          children: [
            Text(value,
                style: TextStyle(
                    color: ac.accent, fontSize: 15, fontWeight: FontWeight.w700)),
            const SizedBox(height: 4),
            Text(label, style: TextStyle(color: ac.muted, fontSize: 12)),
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
          color: ac.danger.withOpacity(0.25),
          borderRadius: BorderRadius.circular(16),
        ),
        child: Icon(Icons.delete_outline, color: ac.danger),
      ),
      child: Card(
        margin: const EdgeInsets.only(bottom: 10),
        child: InkWell(
          borderRadius: BorderRadius.circular(16),
          onTap: () => _edit(r),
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
                    color: ac.accent.withOpacity(0.12),
                    borderRadius: BorderRadius.circular(12),
                  ),
                  child: Icon(Icons.local_gas_station, color: ac.accent),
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
                          style: TextStyle(color: ac.muted, fontSize: 12)),
                      Text(
                        '${_dateText(r.date)}${r.fullTank ? '' : ' · 没加满'}'
                        '${r.source == 'car' ? ' · 车机记录' : ''}',
                        style: TextStyle(color: ac.muted, fontSize: 12),
                      ),
                    ],
                  ),
                ),
                Column(
                  crossAxisAlignment: CrossAxisAlignment.end,
                  children: [
                    Text('RM ${r.total.toStringAsFixed(2)}',
                        style: TextStyle(
                            color: ac.accent,
                            fontWeight: FontWeight.w700,
                            fontSize: 15)),
                    if (c != null)
                      Text('${c.lPer100Km.toStringAsFixed(1)} L/100km',
                          style: TextStyle(color: ac.muted, fontSize: 12)),
                  ],
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }

  static String _dateText(DateTime d) {
    String two(int n) => n.toString().padLeft(2, '0');
    return '${d.year}-${two(d.month)}-${two(d.day)}';
  }
}
