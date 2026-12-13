import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import '../models/trip.dart';
import '../services/firestore_service.dart';
import '../services/trip_service.dart';
import 'trip_route_screen.dart';

const Color _kCard = Color(0xFF1A1A1A);
const Color _kBorder = Color(0xFF2A2A2A);
const Color _kAccent = Color(0xFFa78bfa);
const Color _kMuted = Color(0xFF8A8A8A);

class TripHistoryScreen extends StatefulWidget {
  const TripHistoryScreen({super.key});

  @override
  State<TripHistoryScreen> createState() => _TripHistoryScreenState();
}

class _TripHistoryScreenState extends State<TripHistoryScreen> {
  Stream<List<Trip>>? _stream;
  late DateTime _month;

  @override
  void initState() {
    super.initState();
    final now = DateTime.now();
    _month = DateTime(now.year, now.month);
  }

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    _stream ??= _open();
  }

  Stream<List<Trip>> _open() {
    final vehicleId = context.read<FirestoreService>().vehicleId;
    return TripService(vehicleId).tripsStream(limit: 200);
  }

  void _shiftMonth(int delta) {
    setState(() => _month = DateTime(_month.year, _month.month + delta));
  }

  bool _isCurrentMonth() {
    final now = DateTime.now();
    return _month.year == now.year && _month.month == now.month;
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('行程记录')),
      body: StreamBuilder<List<Trip>>(
        stream: _stream,
        builder: (context, snap) {
          if (snap.hasError) {
            return _MessageView(
              icon: Icons.cloud_off_outlined,
              title: '行程读取失败',
              message: '请检查网络后重试',
              actionLabel: '重试',
              onAction: () => setState(() => _stream = _open()),
            );
          }
          if (snap.connectionState == ConnectionState.waiting &&
              !snap.hasData) {
            return const Center(child: CircularProgressIndicator());
          }
          final all = snap.data ?? const <Trip>[];
          if (all.isEmpty) {
            return const _MessageView(
              icon: Icons.route_outlined,
              title: '暂无行程记录',
              message: '开车后车机会自动上传行程，需要车机已连接手机',
            );
          }
          final trips = all
              .where((t) =>
                  t.date.year == _month.year && t.date.month == _month.month)
              .toList()
            ..sort((a, b) => b.date.compareTo(a.date));
          final items = _buildItems(trips);
          return ListView.builder(
            padding: const EdgeInsets.fromLTRB(16, 16, 16, 24),
            itemCount: items.length + 1,
            itemBuilder: (context, i) {
              if (i == 0) {
                return _MonthSummary(
                  month: _month,
                  trips: trips,
                  canGoNext: !_isCurrentMonth(),
                  onPrev: () => _shiftMonth(-1),
                  onNext: () => _shiftMonth(1),
                );
              }
              final item = items[i - 1];
              if (item is DateTime) return _DayHeader(day: item);
              final trip = item as Trip;
              return _TripTile(trip: trip, onTap: () => _showDetail(trip));
            },
          );
        },
      ),
    );
  }

  /// Flattens trips (newest first) into day headers (DateTime) and trips.
  List<Object> _buildItems(List<Trip> trips) {
    final out = <Object>[];
    DateTime? day;
    for (final t in trips) {
      final d = DateTime(t.date.year, t.date.month, t.date.day);
      if (day == null || d != day) {
        day = d;
        out.add(d);
      }
      out.add(t);
    }
    return out;
  }

  void _showDetail(Trip trip) {
    showModalBottomSheet<void>(
      context: context,
      backgroundColor: _kCard,
      isScrollControlled: true,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(20)),
      ),
      builder: (_) => _TripDetail(trip: trip),
    );
  }
}

// ---------------------------------------------------------------------------
// Formatting helpers
// ---------------------------------------------------------------------------

String _two(int n) => n.toString().padLeft(2, '0');
String _clock(DateTime d) => '${_two(d.hour)}:${_two(d.minute)}';
String _place(String s) => s.trim().isEmpty ? '未知地点' : s.trim();

String _duration(int minutes) {
  if (minutes < 60) return '$minutes 分钟';
  final h = minutes ~/ 60, m = minutes % 60;
  return m == 0 ? '$h 小时' : '$h 小时 $m 分钟';
}

String _dayLabel(DateTime d) {
  const week = ['一', '二', '三', '四', '五', '六', '日'];
  final now = DateTime.now();
  final today = DateTime(now.year, now.month, now.day);
  final diff = today.difference(d).inDays;
  final base = '${d.month}月${d.day}日 周${week[d.weekday - 1]}';
  if (diff == 0) return '今天 · $base';
  if (diff == 1) return '昨天 · $base';
  return base;
}

// ---------------------------------------------------------------------------
// Widgets
// ---------------------------------------------------------------------------

class _MonthSummary extends StatelessWidget {
  final DateTime month;
  final List<Trip> trips;
  final bool canGoNext;
  final VoidCallback onPrev;
  final VoidCallback onNext;

  const _MonthSummary({
    required this.month,
    required this.trips,
    required this.canGoNext,
    required this.onPrev,
    required this.onNext,
  });

  @override
  Widget build(BuildContext context) {
    final km = trips.fold<double>(0, (s, t) => s + t.distanceKm);
    final litres = trips.fold<double>(0, (s, t) => s + t.fuelUsedLitres);
    final cost = trips.fold<double>(0, (s, t) => s + (t.costRM ?? 0));
    final hasCost = trips.any((t) => t.costRM != null);
    final avg = km > 0 ? litres / km * 100 : null;
    return Container(
      margin: const EdgeInsets.only(bottom: 8),
      padding: const EdgeInsets.fromLTRB(8, 8, 8, 16),
      decoration: BoxDecoration(
        color: _kCard,
        borderRadius: BorderRadius.circular(16),
        border: Border.all(color: _kBorder),
      ),
      child: Column(
        children: [
          Row(
            children: [
              IconButton(
                onPressed: onPrev,
                icon: const Icon(Icons.chevron_left),
                tooltip: '上个月',
              ),
              Expanded(
                child: Text(
                  '${month.year}年${month.month}月',
                  textAlign: TextAlign.center,
                  style: Theme.of(context).textTheme.titleMedium,
                ),
              ),
              IconButton(
                onPressed: canGoNext ? onNext : null,
                icon: const Icon(Icons.chevron_right),
                tooltip: '下个月',
              ),
            ],
          ),
          const SizedBox(height: 4),
          Row(
            children: [
              _StatCell(label: '行程', value: '${trips.length} 次'),
              _StatCell(label: '总里程', value: '${km.toStringAsFixed(1)} km'),
              _StatCell(label: '总油量', value: '${litres.toStringAsFixed(1)} L'),
            ],
          ),
          const SizedBox(height: 14),
          Row(
            children: [
              _StatCell(
                  label: '油费', value: hasCost ? 'RM ${cost.toStringAsFixed(2)}' : '--'),
              _StatCell(
                  label: '平均油耗',
                  value: avg == null ? '--' : '${avg.toStringAsFixed(1)} L/100km'),
            ],
          ),
        ],
      ),
    );
  }
}

class _StatCell extends StatelessWidget {
  final String label;
  final String value;
  const _StatCell({required this.label, required this.value});

  @override
  Widget build(BuildContext context) {
    return Expanded(
      child: Column(
        children: [
          FittedBox(
            fit: BoxFit.scaleDown,
            child: Text(
              value,
              style: Theme.of(context).textTheme.titleMedium?.copyWith(
                    color: _kAccent,
                    fontWeight: FontWeight.w700,
                  ),
            ),
          ),
          const SizedBox(height: 2),
          Text(label, style: Theme.of(context).textTheme.bodyMedium),
        ],
      ),
    );
  }
}

class _DayHeader extends StatelessWidget {
  final DateTime day;
  const _DayHeader({required this.day});

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.fromLTRB(4, 14, 4, 8),
      child: Text(
        _dayLabel(day),
        style: const TextStyle(
            color: _kMuted, fontSize: 13, fontWeight: FontWeight.w600),
      ),
    );
  }
}

class _TripTile extends StatelessWidget {
  final Trip trip;
  final VoidCallback onTap;
  const _TripTile({required this.trip, required this.onTap});

  @override
  Widget build(BuildContext context) {
    final style = Theme.of(context).textTheme.bodyMedium;
    return Padding(
      padding: const EdgeInsets.only(bottom: 10),
      child: Material(
        color: _kCard,
        borderRadius: BorderRadius.circular(16),
        child: InkWell(
          borderRadius: BorderRadius.circular(16),
          onTap: onTap,
          child: Container(
            padding: const EdgeInsets.all(14),
            decoration: BoxDecoration(
              borderRadius: BorderRadius.circular(16),
              border: Border.all(color: _kBorder),
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  children: [
                    const Icon(Icons.route, color: _kAccent, size: 18),
                    const SizedBox(width: 8),
                    Expanded(
                      child: Text(
                        '${_place(trip.startAddress)} → ${_place(trip.endAddress)}',
                        style: Theme.of(context).textTheme.titleMedium,
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 4),
                Text(_clock(trip.date), style: style),
                const SizedBox(height: 8),
                Wrap(
                  spacing: 14,
                  runSpacing: 4,
                  children: [
                    _chip(Icons.straighten, '${trip.distanceKm.toStringAsFixed(1)} km', style),
                    _chip(Icons.timer_outlined, '${trip.durationMinutes} 分钟', style),
                    _chip(Icons.local_gas_station_outlined,
                        '${trip.fuelUsedLitres.toStringAsFixed(2)} L', style),
                    if (trip.costRM != null)
                      _chip(Icons.payments_outlined,
                          'RM ${trip.costRM!.toStringAsFixed(2)}', style),
                  ],
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }

  Widget _chip(IconData icon, String text, TextStyle? style) {
    return Row(
      mainAxisSize: MainAxisSize.min,
      children: [
        Icon(icon, size: 14, color: const Color(0xFF666666)),
        const SizedBox(width: 4),
        Text(text, style: style),
      ],
    );
  }
}

class _TripDetail extends StatelessWidget {
  final Trip trip;
  const _TripDetail({required this.trip});

  @override
  Widget build(BuildContext context) {
    final d = trip.date;
    final end = d.add(Duration(minutes: trip.durationMinutes));
    final per100 = trip.litresPer100Km;
    final rows = <MapEntry<String, String>>[
      MapEntry('日期', '${d.year}/${_two(d.month)}/${_two(d.day)}'),
      MapEntry('时间', '${_clock(d)} – ${_clock(end)}'),
      MapEntry('行驶时间', _duration(trip.durationMinutes)),
      MapEntry('里程', '${trip.distanceKm.toStringAsFixed(1)} km'),
      MapEntry('用油', '${trip.fuelUsedLitres.toStringAsFixed(2)} L'),
      if (per100 != null) MapEntry('油耗', '${per100.toStringAsFixed(1)} L/100km'),
      if (trip.costRM != null)
        MapEntry('油费', 'RM ${trip.costRM!.toStringAsFixed(2)}'),
      if (trip.avgSpeedKmh != null)
        MapEntry('平均时速', '${trip.avgSpeedKmh!.toStringAsFixed(0)} km/h'),
      if (trip.maxSpeedKmh != null)
        MapEntry('最高时速', '${trip.maxSpeedKmh!.toStringAsFixed(0)} km/h'),
      if (trip.driveScore != null) MapEntry('驾驶评分', '${trip.driveScore} 分'),
      if (trip.startLat != null && trip.startLng != null)
        MapEntry('起点坐标',
            '${trip.startLat!.toStringAsFixed(5)}, ${trip.startLng!.toStringAsFixed(5)}'),
      if (trip.endLat != null && trip.endLng != null)
        MapEntry('终点坐标',
            '${trip.endLat!.toStringAsFixed(5)}, ${trip.endLng!.toStringAsFixed(5)}'),
    ];
    return SafeArea(
      child: SingleChildScrollView(
        padding: const EdgeInsets.fromLTRB(20, 12, 20, 20),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Center(
              child: Container(
                width: 40,
                height: 4,
                decoration: BoxDecoration(
                  color: _kBorder,
                  borderRadius: BorderRadius.circular(2),
                ),
              ),
            ),
            const SizedBox(height: 16),
            _endpoint(context, Icons.trip_origin, '起点', trip.startAddress),
            const SizedBox(height: 10),
            _endpoint(context, Icons.place, '终点', trip.endAddress),
            const SizedBox(height: 14),
            SizedBox(
              width: double.infinity,
              child: FilledButton.icon(
                onPressed: () => Navigator.of(context).push(
                  MaterialPageRoute(builder: (_) => TripRouteScreen(trip: trip)),
                ),
                icon: const Icon(Icons.map_outlined),
                label: const Text('查看路线'),
              ),
            ),
            const Divider(height: 28, color: _kBorder),
            for (final r in rows)
              Padding(
                padding: const EdgeInsets.symmetric(vertical: 6),
                child: Row(
                  mainAxisAlignment: MainAxisAlignment.spaceBetween,
                  children: [
                    Text(r.key, style: const TextStyle(color: _kMuted)),
                    Flexible(
                      child: Text(
                        r.value,
                        textAlign: TextAlign.right,
                        style: const TextStyle(fontWeight: FontWeight.w600),
                      ),
                    ),
                  ],
                ),
              ),
          ],
        ),
      ),
    );
  }

  Widget _endpoint(BuildContext context, IconData icon, String label, String text) {
    return Row(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Icon(icon, color: _kAccent, size: 18),
        const SizedBox(width: 10),
        Expanded(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(label, style: const TextStyle(color: _kMuted, fontSize: 12)),
              Text(_place(text), style: Theme.of(context).textTheme.titleMedium),
            ],
          ),
        ),
      ],
    );
  }
}

class _MessageView extends StatelessWidget {
  final IconData icon;
  final String title;
  final String message;
  final String? actionLabel;
  final VoidCallback? onAction;

  const _MessageView({
    required this.icon,
    required this.title,
    required this.message,
    this.actionLabel,
    this.onAction,
  });

  @override
  Widget build(BuildContext context) {
    return Center(
      child: Padding(
        padding: const EdgeInsets.symmetric(horizontal: 32),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Icon(icon, size: 48, color: _kAccent),
            const SizedBox(height: 12),
            Text(title, style: Theme.of(context).textTheme.titleMedium),
            const SizedBox(height: 6),
            Text(
              message,
              textAlign: TextAlign.center,
              style: const TextStyle(color: _kMuted),
            ),
            if (actionLabel != null && onAction != null) ...[
              const SizedBox(height: 16),
              OutlinedButton(onPressed: onAction, child: Text(actionLabel!)),
            ],
          ],
        ),
      ),
    );
  }
}
