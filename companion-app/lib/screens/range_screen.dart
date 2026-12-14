import 'dart:async';
import 'dart:math' as math;

import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../models/maintenance_status.dart' show daysBetween, fmtDay;
import '../models/range_status.dart';
import '../models/vehicle_docs.dart';
import '../services/firestore_service.dart';
import '../theme/glass.dart';

const _accent = Color(0xFFa78bfa);
const _card = Color(0x17FFFFFF); // 玻璃：白 9%
const _glassBorder = Color(0x29FFFFFF);
const _field = Color(0x1AFFFFFF);
const _muted = Color(0xFFC8C9E4);
const _amber = Color(0xFFFBBF24);
const _green = Color(0xFF4ADE80);
const _red = Color(0xFFFF5A5F);

/// 续航：车机传来的续航 / 油量、校准续航、提醒阈值、油箱和油耗、证件到期日。
class RangeScreen extends StatefulWidget {
  const RangeScreen({super.key});

  @override
  State<RangeScreen> createState() => _RangeScreenState();
}

class _RangeScreenState extends State<RangeScreen> {
  late final FirestoreService _fs;
  final _setKm = TextEditingController();
  final _warn1 = TextEditingController();
  final _warn2 = TextEditingController();
  final _tank = TextEditingController();
  final _cons = TextEditingController();

  RangeStatus? _range;
  FuelState _fuel = const FuelState();
  VehicleDocs _docs = const VehicleDocs();
  bool _seeded = false;
  Timer? _clock;
  final _subs = <StreamSubscription<dynamic>>[];

  @override
  void initState() {
    super.initState();
    _fs = context.read<FirestoreService>();
    _subs.add(_fs.rangeStream().listen((r) {
      if (mounted) setState(() => _range = r);
    }, onError: (_) {}));
    _subs.add(_fs.fuelStateStream().listen((f) {
      if (!mounted) return;
      setState(() {
        _fuel = f;
        if (!_seeded) {
          _seeded = true;
          _warn1.text = _fmt(f.warn1Km);
          _warn2.text = _fmt(f.warn2Km);
          if (f.tankL != null) _tank.text = _fmt(f.tankL!);
          if (f.consL100 != null) _cons.text = _fmt(f.consL100!);
        }
      });
    }, onError: (_) {}));
    _subs.add(_fs.docsStream().listen((d) {
      if (mounted) setState(() => _docs = d);
    }, onError: (_) {}));
    _clock = Timer.periodic(const Duration(seconds: 20), (_) {
      if (mounted) setState(() {});
    });
  }

  @override
  void dispose() {
    _clock?.cancel();
    for (final s in _subs) {
      s.cancel();
    }
    for (final c in [_setKm, _warn1, _warn2, _tank, _cons]) {
      c.dispose();
    }
    super.dispose();
  }

  String _fmt(double v) => v == v.roundToDouble() ? v.round().toString() : v.toStringAsFixed(1);

  double? _pos(String s, {double max = 100000}) {
    final v = double.tryParse(s.trim().replaceAll(',', '.'));
    return (v != null && v.isFinite && v > 0 && v <= max) ? v : null;
  }

  void _toast(String msg) => ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(msg)));

  /// 写入；没网络时 6 秒后算「已排队」。
  Future<void> _write(Future<void> Function() job, String okMsg) async {
    FocusScope.of(context).unfocus();
    try {
      await job();
      if (mounted) _toast(okMsg);
    } on TimeoutException {
      if (mounted) _toast('没有网络，已记在手机上，联网后自动同步');
    } catch (e) {
      if (mounted) _toast('保存失败：$e');
    }
  }

  Future<void> _applySetRange() async {
    final km = parseRangeInput(_setKm.text);
    if (km == null) {
      _toast('请填 1 到 2000 之间的公里数');
      return;
    }
    await _write(() => _fs.setRangeKm(km), '已发给车机，车机会按 ${km.round()} km 重新计算');
    if (mounted) _setKm.clear();
  }

  Future<void> _saveThresholds() async {
    final w1 = _pos(_warn1.text, max: 2000), w2 = _pos(_warn2.text, max: 2000);
    if (w1 == null || w2 == null) {
      _toast('两个阈值都要填大于 0 的公里数');
      return;
    }
    if (w2 >= w1) {
      _toast('第二次提醒要比第一次小（例如 100 和 50）');
      return;
    }
    await _write(() => _fs.saveFuelSettings(warn1Km: w1, warn2Km: w2), '提醒阈值已保存');
  }

  Future<void> _saveTank() async {
    final tank = _pos(_tank.text, max: 300), cons = _pos(_cons.text, max: 60);
    if (tank == null || cons == null) {
      _toast('油箱容量（升）和平均油耗（升/100 公里）都要填');
      return;
    }
    await _write(() => _fs.saveFuelSettings(tankL: tank, consL100: cons), '油箱和油耗已保存，车机会按新数据算续航');
  }

  Future<void> _pickDoc(String field, DateTime? current) async {
    final now = DateTime.now();
    final d = await showDatePicker(
      context: context,
      initialDate: current ?? now,
      firstDate: DateTime(now.year - 1),
      lastDate: DateTime(now.year + 10),
    );
    if (d == null || !mounted) return;
    await _write(() => _fs.saveDocDate(field, d), '已保存');
  }

  @override
  Widget build(BuildContext context) {
    final now = DateTime.now();
    final r = _range;
    final offline = r == null || r.isOffline(now);
    return AuroraScaffold(
      appBar: AppBar(title: const Text('续航')),
      body: ListView(
        padding: const EdgeInsets.fromLTRB(16, 8, 16, 32),
        children: [
          _ringCard(r, offline, now),
          const SizedBox(height: 16),
          _section('现在还能跑多少公里', [
            const Text('看一眼仪表上的续航，填进来，车机会据此校准油量。',
                style: TextStyle(color: _muted, fontSize: 12, height: 1.4)),
            const SizedBox(height: 10),
            Row(children: [
              Expanded(child: _input(_setKm, '例如 320', suffix: 'km')),
              const SizedBox(width: 10),
              FilledButton(onPressed: _applySetRange, child: const Text('设定')),
            ]),
            if (_fuel.setPending(r))
              Padding(
                padding: const EdgeInsets.only(top: 8),
                child: Text('已发送 ${_fuel.setRangeKm!.round()} km，等车机确认…',
                    style: const TextStyle(color: _accent, fontSize: 12)),
              ),
          ]),
          const SizedBox(height: 16),
          _section('续航提醒', [
            const Text('续航低于下面的公里数时通知你（第二次要比第一次小）。',
                style: TextStyle(color: _muted, fontSize: 12, height: 1.4)),
            const SizedBox(height: 10),
            Row(children: [
              Expanded(child: _input(_warn1, '第一次', suffix: 'km')),
              const SizedBox(width: 10),
              Expanded(child: _input(_warn2, '第二次', suffix: 'km')),
            ]),
            const SizedBox(height: 10),
            Align(
              alignment: Alignment.centerRight,
              child: FilledButton(onPressed: _saveThresholds, child: const Text('保存')),
            ),
          ]),
          const SizedBox(height: 16),
          _section('油箱和油耗', [
            Row(children: [
              Expanded(child: _input(_tank, '油箱容量', suffix: 'L')),
              const SizedBox(width: 10),
              Expanded(child: _input(_cons, '平均油耗', suffix: 'L/100km')),
            ]),
            const SizedBox(height: 10),
            Align(
              alignment: Alignment.centerRight,
              child: FilledButton(onPressed: _saveTank, child: const Text('保存')),
            ),
          ]),
          const SizedBox(height: 16),
          _section('证件到期日', [
            _docTile('路税', 'roadTaxDate', _docs.roadTax, now),
            _docTile('保险', 'insuranceDate', _docs.insurance, now),
            _docTile('驾照', 'licenseDate', _docs.license, now),
            const Padding(
              padding: EdgeInsets.only(top: 6),
              child: Text('到期前 30 天、7 天、1 天早上 9 点会提醒（可在「我的资料 → 提醒设置」关闭）',
                  style: TextStyle(color: _muted, fontSize: 12, height: 1.4)),
            ),
          ]),
        ],
      ),
    );
  }

  Widget _ringCard(RangeStatus? r, bool offline, DateTime now) {
    final has = r != null && r.hasData;
    final frac = r?.fraction;
    final Color ring = !has
        ? _muted
        : (frac != null && frac < 0.15)
            ? _red
            : (frac != null && frac < 0.3)
                ? _amber
                : _accent;
    return GlassCard(
      radius: 22,
      padding: const EdgeInsets.fromLTRB(16, 20, 16, 16),
      child: Column(children: [
        SizedBox(
          width: 210,
          height: 210,
          child: CustomPaint(
            painter: _RingPainter(fraction: has ? (frac ?? 0) : 0, color: ring, dim: offline),
            child: Center(
              child: Column(mainAxisSize: MainAxisSize.min, children: [
                Text(has ? r.rangeKm!.round().toString() : '--',
                    style: TextStyle(
                        color: offline ? _muted : Colors.white,
                        fontSize: 52,
                        fontWeight: FontWeight.w700,
                        height: 1.0)),
                const SizedBox(height: 4),
                const Text('km 还能跑', style: TextStyle(color: _muted, fontSize: 13)),
                if (has && (r.litres != null || r.pct != null))
                  Padding(
                    padding: const EdgeInsets.only(top: 6),
                    child: Text(
                      [
                        if (r.litres != null) '约 ${r.litres!.toStringAsFixed(1)} L',
                        if (frac != null) '${(frac * 100).round()}%',
                      ].join(' · '),
                      style: const TextStyle(color: Colors.white70, fontSize: 14),
                    ),
                  ),
              ]),
            ),
          ),
        ),
        const SizedBox(height: 12),
        if (r == null)
          const Text('还没有收到车机的数据（车机开机并连上网络后会自动出现）',
              textAlign: TextAlign.center, style: TextStyle(color: _muted, fontSize: 12, height: 1.4))
        else if (offline)
          _chip(offlineLabel(r, now), _amber)
        else
          _chip('车机在线 · ${_agoText(r.age(now))}更新', _green),
      ]),
    );
  }

  String _agoText(Duration? d) {
    if (d == null || d.inSeconds < 45) return '刚刚';
    return '${d.inMinutes < 1 ? 1 : d.inMinutes} 分钟前';
  }

  Widget _chip(String text, Color c) => Container(
        padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 6),
        decoration: BoxDecoration(color: c.withOpacity(0.14), borderRadius: BorderRadius.circular(20)),
        child: Text(text, style: TextStyle(color: c, fontSize: 12.5)),
      );

  Widget _section(String title, List<Widget> children) => Container(
        padding: const EdgeInsets.all(16),
        decoration: BoxDecoration(color: _card, borderRadius: BorderRadius.circular(16), border: Border.all(color: _glassBorder)),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(title, style: const TextStyle(color: Colors.white, fontSize: 15, fontWeight: FontWeight.w600)),
            const SizedBox(height: 8),
            ...children,
          ],
        ),
      );

  Widget _input(TextEditingController c, String hint, {String? suffix}) => TextField(
        controller: c,
        keyboardType: const TextInputType.numberWithOptions(decimal: true),
        style: const TextStyle(color: Colors.white),
        decoration: InputDecoration(
          hintText: hint,
          hintStyle: const TextStyle(color: Color(0xFF9597B8), fontSize: 13),
          suffixText: suffix,
          filled: true,
          fillColor: _field,
          isDense: true,
          contentPadding: const EdgeInsets.symmetric(horizontal: 14, vertical: 14),
          border: OutlineInputBorder(borderRadius: BorderRadius.circular(12), borderSide: BorderSide.none),
        ),
      );

  Widget _docTile(String label, String field, DateTime? date, DateTime now) {
    String sub = '还没填';
    Color color = _muted;
    if (date != null) {
      final d = daysBetween(now, date);
      sub = d < 0 ? '${fmtDay(date)} · 已过期 ${-d} 天' : (d == 0 ? '${fmtDay(date)} · 今天到期' : '${fmtDay(date)} · 还有 $d 天');
      color = d < 0 ? _red : (d <= 30 ? _amber : Colors.white70);
    }
    return ListTile(
      contentPadding: EdgeInsets.zero,
      dense: true,
      title: Text(label, style: const TextStyle(color: Colors.white)),
      subtitle: Text(sub, style: TextStyle(color: color, fontSize: 12.5)),
      trailing: Row(mainAxisSize: MainAxisSize.min, children: [
        if (date != null)
          IconButton(
            tooltip: '清除',
            icon: const Icon(Icons.close, size: 18, color: _muted),
            onPressed: () => _write(() => _fs.saveDocDate(field, null), '已清除'),
          ),
        const Icon(Icons.event, color: _accent, size: 20),
      ]),
      onTap: () => _pickDoc(field, date),
    );
  }
}

class _RingPainter extends CustomPainter {
  _RingPainter({required this.fraction, required this.color, required this.dim});
  final double fraction;
  final Color color;
  final bool dim;

  @override
  void paint(Canvas canvas, Size size) {
    const stroke = 14.0;
    final rect = Rect.fromLTWH(stroke / 2, stroke / 2, size.width - stroke, size.height - stroke);
    final bg = Paint()
      ..color = const Color(0x26FFFFFF)
      ..style = PaintingStyle.stroke
      ..strokeWidth = stroke
      ..strokeCap = StrokeCap.round;
    canvas.drawArc(rect, -math.pi / 2, 2 * math.pi, false, bg);
    if (fraction > 0) {
      final fg = Paint()
        ..color = dim ? color.withOpacity(0.4) : color
        // 正常状态用紫 → 青的渐变（和首页进度条一样）；低油量时保持警示色
        ..shader = (!dim && color == _accent)
            ? const SweepGradient(
                startAngle: -math.pi / 2,
                endAngle: 3 * math.pi / 2,
                colors: [Color(0xFF8B6BFF), Color(0xFF4FD1FF), Color(0xFF8B6BFF)],
                transform: GradientRotation(-math.pi / 2),
              ).createShader(rect)
            : null
        ..style = PaintingStyle.stroke
        ..strokeWidth = stroke
        ..strokeCap = StrokeCap.round;
      canvas.drawArc(rect, -math.pi / 2, 2 * math.pi * fraction.clamp(0.0, 1.0), false, fg);
    }
  }

  @override
  bool shouldRepaint(covariant _RingPainter old) =>
      old.fraction != fraction || old.color != color || old.dim != dim;
}
