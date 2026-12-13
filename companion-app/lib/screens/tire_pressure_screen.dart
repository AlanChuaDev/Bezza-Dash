import 'dart:async';
import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import '../models/tire_pressure.dart';
import '../services/firestore_service.dart';
import '../theme/app_theme.dart';
import '../widgets/state_views.dart';

const _names = {'FL': '左前', 'FR': '右前', 'RL': '左后', 'RR': '右后'};

Color _levelColor(AppColors c, TireLevel l) {
  switch (l) {
    case TireLevel.ok:
      return c.success;
    case TireLevel.low:
      return c.warn;
    case TireLevel.veryLow:
    case TireLevel.high:
      return c.danger;
    case TireLevel.none:
      return c.muted;
  }
}

String _ago(DateTime t, DateTime now) {
  final m = now.difference(t).inMinutes;
  if (m < 1) return '刚刚';
  if (m < 60) return '$m 分钟前';
  if (m < 60 * 24) return '${m ~/ 60} 小时 ${m % 60} 分钟前';
  return '${m ~/ (60 * 24)} 天前';
}

class TirePressureScreen extends StatefulWidget {
  const TirePressureScreen({super.key});

  @override
  State<TirePressureScreen> createState() => _TirePressureScreenState();
}

class _TirePressureScreenState extends State<TirePressureScreen> {
  late Stream<TirePressureSnapshot?> _stream;
  Timer? _timer;

  AppColors get ac => context.appColors;

  @override
  void initState() {
    super.initState();
    _stream = context.read<FirestoreService>().tirePressureStream();
    _timer = Timer.periodic(const Duration(seconds: 30), (_) {
      if (mounted) setState(() {}); // 刷新「X 分钟前」
    });
  }

  @override
  void dispose() {
    _timer?.cancel();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('胎压监控')),
      body: StreamBuilder<TirePressureSnapshot?>(
        stream: _stream,
        builder: (context, snap) {
          if (snap.hasError) {
            return ErrorView(
              error: snap.error,
              onRetry: () => setState(() => _stream =
                  context.read<FirestoreService>().tirePressureStream()),
            );
          }
          if (snap.connectionState == ConnectionState.waiting) {
            return const SkeletonList(count: 2, itemHeight: 200);
          }
          final data = snap.data;
          if (data == null || !data.hasData) return _empty();
          return _content(data, DateTime.now());
        },
      ),
    );
  }

  Widget _empty() {
    return const EmptyView(
      icon: Icons.tire_repair,
      message: '还没有胎压数据：车机需要装好胎压传感器并连接手机',
    );
  }

  Widget _content(TirePressureSnapshot d, DateTime now) {
    final stale = d.isStale(now);
    final bad = TirePressureSnapshot.keys.where((k) {
      final l = d.level(k);
      return l == TireLevel.low || l == TireLevel.veryLow || l == TireLevel.high;
    }).toList();
    return ListView(
      padding: const EdgeInsets.all(16),
      children: [
        Row(
          children: [
            Icon(Icons.access_time, size: 15, color: stale ? ac.warn : ac.muted),
            const SizedBox(width: 6),
            Text('更新于 ${_ago(d.recordedAt, now)}', style: TextStyle(color: stale ? ac.warn : ac.muted, fontSize: 12.5)),
          ],
        ),
        if (stale)
          Container(
            margin: const EdgeInsets.only(top: 10),
            padding: const EdgeInsets.all(12),
            decoration: BoxDecoration(
              color: ac.warn.withOpacity(0.12),
              borderRadius: BorderRadius.circular(12),
              border: Border.all(color: ac.warn.withOpacity(0.4)),
            ),
            child: Row(
              children: [
                Icon(Icons.warning_amber_rounded, color: ac.warn, size: 20),
                const SizedBox(width: 10),
                Expanded(
                  child: Text('数据已经超过 30 分钟没更新，下面的读数可能不是现在的。车机可能没开机、没网络，或传感器没讯号。',
                      style: TextStyle(color: ac.warn, fontSize: 12.5, height: 1.4)),
                ),
              ],
            ),
          ),
        const SizedBox(height: 12),
        _CarDiagram(data: d, dim: stale),
        const SizedBox(height: 14),
        _summary(d, bad),
        const SizedBox(height: 14),
        _thresholds(d),
        const SizedBox(height: 24),
      ],
    );
  }

  Widget _summary(TirePressureSnapshot d, List<String> bad) {
    final ok = bad.isEmpty;
    final color = ok ? ac.success : (bad.any((k) => d.level(k) != TireLevel.low) ? ac.danger : ac.warn);
    final text = ok
        ? '四条轮胎都在正常范围'
        : bad.map((k) {
            final l = d.level(k);
            return '${_names[k]}${l == TireLevel.high ? '偏高' : '偏低'} ${d.psi(k)!.toStringAsFixed(1)} psi';
          }).join('，');
    return Container(
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(
        color: ac.card,
        borderRadius: BorderRadius.circular(14),
        border: Border.all(color: color.withOpacity(0.4)),
      ),
      child: Row(
        children: [
          Icon(ok ? Icons.check_circle_outline : Icons.error_outline, color: color, size: 22),
          const SizedBox(width: 10),
          Expanded(child: Text(text, style: TextStyle(color: color, fontWeight: FontWeight.w600, fontSize: 14))),
        ],
      ),
    );
  }

  Widget _thresholds(TirePressureSnapshot d) {
    String f(double v) => v == v.roundToDouble() ? v.round().toString() : v.toStringAsFixed(1);
    return Container(
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        color: ac.card,
        borderRadius: BorderRadius.circular(16),
        border: Border.all(color: ac.border),
      ),
      child: Column(
        children: [
          Row(
            mainAxisAlignment: MainAxisAlignment.spaceAround,
            children: [
              _InfoItem(label: '低于这个提醒', value: '${f(d.lowPsi)} psi'),
              _InfoItem(label: '高于这个提醒', value: '${f(d.highPsi)} psi'),
            ],
          ),
          const SizedBox(height: 10),
          Text('提醒线跟车机的设置走（车机 设置 → 车辆 → 胎压）', style: TextStyle(color: ac.muted, fontSize: 11.5)),
        ],
      ),
    );
  }
}

class _CarDiagram extends StatelessWidget {
  const _CarDiagram({required this.data, required this.dim});

  final TirePressureSnapshot data;
  final bool dim;

  @override
  Widget build(BuildContext context) {
    final ac = context.appColors;
    return Container(
      height: 330,
      decoration: BoxDecoration(
        color: ac.card,
        borderRadius: BorderRadius.circular(20),
        border: Border.all(color: ac.border),
      ),
      child: LayoutBuilder(builder: (context, c) {
        // 车身约 100 宽，两边各留一个读数框；屏幕窄时读数框跟着变窄
        final bw = ((c.maxWidth - 100 - 36) / 2).clamp(72.0, 104.0);
        return Stack(
          children: [
            Positioned.fill(child: CustomPaint(painter: _CarPainter(dark: Theme.of(context).brightness == Brightness.dark))),
            Positioned(
              top: 10,
              left: 0,
              right: 0,
              child: Center(child: Text('车头', style: TextStyle(color: ac.subtle, fontSize: 11))),
            ),
            _wheel('FL', bw, left: 10, top: 70),
            _wheel('FR', bw, right: 10, top: 70),
            _wheel('RL', bw, left: 10, top: 200),
            _wheel('RR', bw, right: 10, top: 200),
          ],
        );
      }),
    );
  }

  Widget _wheel(String key, double width, {double? left, double? right, required double top}) {
    return Positioned(
      left: left,
      right: right,
      top: top,
      child: Opacity(
        opacity: dim ? 0.55 : 1,
        child: _WheelBadge(
            width: width, label: _names[key]!, psi: data.psi(key), tempC: data.tempC(key), level: data.level(key)),
      ),
    );
  }
}

class _WheelBadge extends StatelessWidget {
  const _WheelBadge({required this.width, required this.label, required this.psi, required this.tempC, required this.level});

  final double width;
  final String label;
  final double? psi;
  final double? tempC;
  final TireLevel level;

  @override
  Widget build(BuildContext context) {
    final ac = context.appColors;
    final color = _levelColor(ac, level);
    return Container(
      width: width,
      padding: const EdgeInsets.symmetric(vertical: 8, horizontal: 6),
      decoration: BoxDecoration(
        color: color.withOpacity(0.12),
        borderRadius: BorderRadius.circular(12),
        border: Border.all(color: color.withOpacity(0.55)),
      ),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          Text(label, style: TextStyle(color: ac.muted, fontSize: 11)),
          const SizedBox(height: 2),
          Text(psi == null ? '--' : psi!.toStringAsFixed(1),
              style: TextStyle(color: color, fontSize: 22, fontWeight: FontWeight.w700)),
          Text('psi', style: TextStyle(color: color.withOpacity(0.8), fontSize: 10.5)),
          if (tempC != null)
            Padding(
              padding: const EdgeInsets.only(top: 2),
              child: Text('${tempC!.round()}°C', style: TextStyle(color: ac.muted, fontSize: 11.5)),
            ),
        ],
      ),
    );
  }
}

/// 简单的车子俯视轮廓（车头朝上），四个轮子画在车身两侧。
class _CarPainter extends CustomPainter {
  _CarPainter({required this.dark});

  final bool dark;

  @override
  void paint(Canvas canvas, Size size) {
    final cx = size.width / 2, cy = size.height / 2;
    final w = 80.0, h = size.height * 0.78;
    final body = RRect.fromRectAndRadius(Rect.fromCenter(center: Offset(cx, cy), width: w, height: h), const Radius.circular(34));
    canvas.drawRRect(body, Paint()..color = dark ? const Color(0xFF222222) : const Color(0xFFE6E3EF));
    canvas.drawRRect(
        body,
        Paint()
          ..color = dark ? const Color(0xFF3A3A3A) : const Color(0xFFC4C0D3)
          ..style = PaintingStyle.stroke
          ..strokeWidth = 2);
    final glass = Paint()..color = dark ? const Color(0xFF111111) : const Color(0xFFC9C5D8);
    canvas.drawRRect(RRect.fromRectAndRadius(Rect.fromCenter(center: Offset(cx, cy - h * 0.2), width: w - 22, height: h * 0.16), const Radius.circular(10)), glass);
    canvas.drawRRect(RRect.fromRectAndRadius(Rect.fromCenter(center: Offset(cx, cy + h * 0.27), width: w - 26, height: h * 0.11), const Radius.circular(8)), glass);
    final tyre = Paint()..color = dark ? const Color(0xFF2E2E2E) : const Color(0xFFB1ADC2);
    for (final dx in [-w / 2 - 2, w / 2 + 2]) {
      for (final dy in [-h * 0.27, h * 0.28]) {
        canvas.drawRRect(RRect.fromRectAndRadius(Rect.fromCenter(center: Offset(cx + dx, cy + dy), width: 12, height: 44), const Radius.circular(5)), tyre);
      }
    }
  }

  @override
  bool shouldRepaint(covariant _CarPainter oldDelegate) => oldDelegate.dark != dark;
}

class _InfoItem extends StatelessWidget {
  const _InfoItem({required this.label, required this.value});

  final String label;
  final String value;

  @override
  Widget build(BuildContext context) {
    final ac = context.appColors;
    return Column(
      children: [
        Text(value, style: TextStyle(color: Theme.of(context).colorScheme.onSurface, fontWeight: FontWeight.w600, fontSize: 15)),
        const SizedBox(height: 2),
        Text(label, style: TextStyle(color: ac.muted, fontSize: 12)),
      ],
    );
  }
}
