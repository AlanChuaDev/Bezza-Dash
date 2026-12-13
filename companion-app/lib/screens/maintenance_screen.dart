import 'dart:async';
import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import '../models/maintenance_status.dart';
import '../services/firestore_service.dart';
import '../services/maintenance_service.dart';

const _cGreen = Color(0xFF34d399);
const _cOrange = Color(0xFFffb020);
const _cRed = Color(0xFFff5a5f);
const _cGrey = Color(0xFF8A8A8A);

Color _levelColor(MaintLevel l) {
  switch (l) {
    case MaintLevel.ok:
      return _cGreen;
    case MaintLevel.warn:
      return _cOrange;
    case MaintLevel.bad:
      return _cRed;
    case MaintLevel.none:
      return _cGrey;
  }
}

String _levelText(MaintLevel l) {
  switch (l) {
    case MaintLevel.ok:
      return '正常';
    case MaintLevel.warn:
      return '快到了';
    case MaintLevel.bad:
      return '已超过';
    case MaintLevel.none:
      return '没资料';
  }
}

String _num(double v) => v.round().toString().replaceAllMapped(RegExp(r'\B(?=(\d{3})+(?!\d))'), (m) => ',');

String _ago(DateTime t) {
  final m = DateTime.now().difference(t).inMinutes;
  if (m < 1) return '刚刚';
  if (m < 60) return '$m 分钟前';
  if (m < 60 * 24) return '${m ~/ 60} 小时前';
  return '${m ~/ (60 * 24)} 天前';
}

class MaintenanceScreen extends StatefulWidget {
  const MaintenanceScreen({super.key});

  @override
  State<MaintenanceScreen> createState() => _MaintenanceScreenState();
}

class _MaintenanceScreenState extends State<MaintenanceScreen> {
  late final MaintenanceService _svc;
  late final Stream<MaintenanceStatus?> _stream;
  Timer? _timer;
  bool _startBlank = false;

  @override
  void initState() {
    super.initState();
    _svc = MaintenanceService(context.read<FirestoreService>().vehicleId);
    _stream = _svc.stream();
    _timer = Timer.periodic(const Duration(seconds: 30), (_) {
      if (mounted) setState(() {}); // 刷新「X 分钟前」和剩余天数
    });
  }

  @override
  void dispose() {
    _timer?.cancel();
    super.dispose();
  }

  Future<void> _run(Future<void> Function() job, String ok) async {
    final messenger = ScaffoldMessenger.of(context);
    try {
      await job();
      messenger.showSnackBar(SnackBar(content: Text(ok)));
    } catch (e) {
      messenger.showSnackBar(SnackBar(content: Text('保存失败：$e')));
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('保养提醒')),
      body: StreamBuilder<MaintenanceStatus?>(
        stream: _stream,
        builder: (context, snap) {
          if (snap.hasError) {
            return Center(
              child: Padding(
                padding: const EdgeInsets.all(24),
                child: Text('读取失败：${snap.error}', style: const TextStyle(color: _cGrey)),
              ),
            );
          }
          if (snap.connectionState == ConnectionState.waiting) {
            return const Center(child: CircularProgressIndicator());
          }
          final s = snap.data ?? (_startBlank ? const MaintenanceStatus() : null);
          if (s == null) return _empty();
          return _body(s);
        },
      ),
    );
  }

  Widget _empty() {
    return Center(
      child: Padding(
        padding: const EdgeInsets.all(28),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            const Icon(Icons.build_circle_outlined, size: 56, color: Color(0xFF333333)),
            const SizedBox(height: 14),
            const Text('车机还没有同步保养资料',
                style: TextStyle(color: Colors.white, fontSize: 16, fontWeight: FontWeight.w600)),
            const SizedBox(height: 8),
            const Text(
              '车机连上手机后，会把「设置 → 保养和路税」里的机油、路税、保险同步过来。\n也可以先在手机上填，车机连上后会自动套用。',
              textAlign: TextAlign.center,
              style: TextStyle(color: _cGrey, fontSize: 13, height: 1.5),
            ),
            const SizedBox(height: 18),
            OutlinedButton(
              onPressed: () => setState(() => _startBlank = true),
              child: const Text('先在手机上填'),
            ),
          ],
        ),
      ),
    );
  }

  Widget _body(MaintenanceStatus s) {
    final now = DateTime.now();
    final sync = s.lastCarSync;
    return ListView(
      padding: const EdgeInsets.all(16),
      children: [
        Row(
          children: [
            Icon(Icons.sync, size: 15, color: sync == null ? _cOrange : _cGrey),
            const SizedBox(width: 6),
            Expanded(
              child: Text(
                sync == null ? '车机还没有同步过' : '车机最后同步 ${_ago(sync)}',
                style: TextStyle(color: sync == null ? _cOrange : _cGrey, fontSize: 12),
              ),
            ),
          ],
        ),
        if (s.pendingOnCar)
          const Padding(
            padding: EdgeInsets.only(top: 6),
            child: Text('手机的修改在等车机套用（车机开着、有网络就会同步）',
                style: TextStyle(color: _cOrange, fontSize: 12)),
          ),
        const SizedBox(height: 12),
        _oilCard(s, oilReport(s, now)),
        const SizedBox(height: 12),
        _dateCard(
          title: '路税',
          icon: Icons.receipt_long,
          date: s.roadTax,
          report: dateReport(s.roadTax, now),
          onSave: (d) => _run(() => _svc.saveExpiry('roadTax', d), '已保存路税，车机会在 30 秒内同步'),
        ),
        const SizedBox(height: 12),
        _dateCard(
          title: '保险',
          icon: Icons.shield_outlined,
          date: s.insurance,
          report: dateReport(s.insurance, now),
          onSave: (d) => _run(() => _svc.saveExpiry('insurance', d), '已保存保险，车机会在 30 秒内同步'),
        ),
        const SizedBox(height: 24),
      ],
    );
  }

  // ---------- 机油 ----------

  Widget _oilCard(MaintenanceStatus s, OilReport r) {
    final color = _levelColor(r.level);
    String headline;
    if (!r.hasData) {
      headline = '还没有机油资料';
    } else if (r.first == 'days' && r.daysLeft != null) {
      headline = r.daysLeft! < 0 ? '已超过 ${-r.daysLeft!} 天' : '还有 ${r.daysLeft} 天';
    } else if (r.kmLeft != null) {
      headline = r.kmLeft! <= 0 ? '已超过 ${_num(-r.kmLeft!)} 公里' : '还能开 ${_num(r.kmLeft!)} 公里';
    } else {
      headline = r.daysLeft! < 0 ? '已超过 ${-r.daysLeft!} 天' : '还有 ${r.daysLeft} 天';
    }
    final firstNote = r.first == null || !(r.kmUsed != null && r.dayUsed != null)
        ? null
        : (r.first == 'km' ? '里程先到' : '时间先到');

    return _Shell(
      title: '机油',
      icon: Icons.oil_barrel_outlined,
      color: color,
      chip: _levelText(r.level),
      headline: headline,
      sub: firstNote,
      actions: [
        OutlinedButton(onPressed: () => _editOil(s), child: const Text('编辑')),
        FilledButton(onPressed: () => _confirmOilChanged(), child: const Text('刚换了机油')),
      ],
      children: [
        _meter(
          label: '里程',
          used: r.kmUsed,
          color: color,
          text: r.kmSince == null
              ? '车机还没算出已开公里（换完机油点「刚换了机油」）'
              : '已开 ${_num(r.kmSince!)} / ${_num(r.everyKm)} 公里 · ${r.kmLeft! <= 0 ? '超过 ${_num(-r.kmLeft!)}' : '还剩 ${_num(r.kmLeft!)}'} 公里',
        ),
        const SizedBox(height: 12),
        _meter(
          label: '时间',
          used: r.dayUsed,
          color: color,
          text: r.daysLeft == null
              ? '没填上次换机油的日期'
              : '已过 ${r.monthsSince!.toStringAsFixed(1)} / ${r.everyMon} 个月 · ${r.daysLeft! < 0 ? '超过 ${-r.daysLeft!} 天' : '还有 ${r.daysLeft} 天'}（${fmtDay(r.dueDate!)}）',
        ),
      ],
    );
  }

  Widget _meter({required String label, required double? used, required Color color, required String text}) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text('$label  $text', style: const TextStyle(color: Color(0xFFCCCCCC), fontSize: 12.5)),
        const SizedBox(height: 6),
        LinearProgressIndicator(
          value: used == null ? 0 : used.clamp(0.0, 1.0),
          backgroundColor: const Color(0xFF2A2A2A),
          valueColor: AlwaysStoppedAnimation<Color>(used == null ? _cGrey : color),
          minHeight: 6,
          borderRadius: BorderRadius.circular(4),
        ),
      ],
    );
  }

  Future<void> _confirmOilChanged() async {
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        backgroundColor: const Color(0xFF1A1A1A),
        title: const Text('刚换了机油？'),
        content: const Text('会把上次换机油的日期设成今天，已开公里归零。车机连上网后会同步。'),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('取消')),
          FilledButton(onPressed: () => Navigator.pop(ctx, true), child: const Text('确定')),
        ],
      ),
    );
    if (ok == true) await _run(_svc.oilChangedNow, '已记下：今天换了机油，车机会在 30 秒内同步');
  }

  void _editOil(MaintenanceStatus s) {
    showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      backgroundColor: const Color(0xFF1A1A1A),
      shape: const RoundedRectangleBorder(borderRadius: BorderRadius.vertical(top: Radius.circular(20))),
      builder: (ctx) => _OilSheet(
        status: s,
        onSave: (km, mon, date) => _run(
          () => _svc.saveOil(everyKm: km, everyMon: mon, oilDate: date),
          '已保存机油设置，车机会在 30 秒内同步',
        ),
      ),
    );
  }

  // ---------- 路税 / 保险 ----------

  Widget _dateCard({
    required String title,
    required IconData icon,
    required DateTime? date,
    required DateReport report,
    required Future<void> Function(DateTime?) onSave,
  }) {
    final color = _levelColor(report.level);
    final d = report.daysLeft;
    final headline = d == null
        ? '没填到期日'
        : d < 0
            ? '已过期 ${-d} 天'
            : d == 0
                ? '今天到期'
                : '还有 $d 天';
    return _Shell(
      title: title,
      icon: icon,
      color: color,
      chip: report.level == MaintLevel.bad ? '已过期' : _levelText(report.level),
      headline: headline,
      sub: date == null ? null : '到期日 ${fmtDay(date)}',
      actions: [
        OutlinedButton(
          onPressed: () => showModalBottomSheet<void>(
            context: context,
            isScrollControlled: true,
            backgroundColor: const Color(0xFF1A1A1A),
            shape: const RoundedRectangleBorder(borderRadius: BorderRadius.vertical(top: Radius.circular(20))),
            builder: (ctx) => _DateSheet(title: '$title到期日', initial: date, onSave: onSave),
          ),
          child: Text(date == null ? '填写到期日' : '修改到期日'),
        ),
      ],
      children: const [],
    );
  }
}

/// 三张卡共用的外框：图标 + 名称 + 状态标签，大字剩余，内容，按钮。
class _Shell extends StatelessWidget {
  const _Shell({
    required this.title,
    required this.icon,
    required this.color,
    required this.chip,
    required this.headline,
    required this.children,
    required this.actions,
    this.sub,
  });

  final String title;
  final IconData icon;
  final Color color;
  final String chip;
  final String headline;
  final String? sub;
  final List<Widget> children;
  final List<Widget> actions;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        color: const Color(0xFF1A1A1A),
        borderRadius: BorderRadius.circular(16),
        border: Border.all(color: color.withOpacity(0.35)),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Container(
                width: 38,
                height: 38,
                decoration: BoxDecoration(color: color.withOpacity(0.12), borderRadius: BorderRadius.circular(10)),
                child: Icon(icon, color: color, size: 20),
              ),
              const SizedBox(width: 12),
              Expanded(child: Text(title, style: Theme.of(context).textTheme.titleMedium)),
              Container(
                padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 3),
                decoration: BoxDecoration(color: color.withOpacity(0.15), borderRadius: BorderRadius.circular(20)),
                child: Text(chip, style: TextStyle(color: color, fontSize: 12, fontWeight: FontWeight.w600)),
              ),
            ],
          ),
          const SizedBox(height: 14),
          Text(headline, style: TextStyle(color: color, fontSize: 24, fontWeight: FontWeight.w700)),
          if (sub != null)
            Padding(
              padding: const EdgeInsets.only(top: 2),
              child: Text(sub!, style: const TextStyle(color: _cGrey, fontSize: 12.5)),
            ),
          if (children.isNotEmpty) ...[const SizedBox(height: 14), ...children],
          const SizedBox(height: 14),
          Wrap(spacing: 10, runSpacing: 8, children: actions),
        ],
      ),
    );
  }
}

Widget _sheetFrame(BuildContext ctx, String title, List<Widget> children) {
  return SingleChildScrollView(
    padding: EdgeInsets.only(left: 24, right: 24, top: 24, bottom: MediaQuery.of(ctx).viewInsets.bottom + 24),
    child: Column(
      mainAxisSize: MainAxisSize.min,
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Text(title, style: Theme.of(ctx).textTheme.titleLarge),
        const SizedBox(height: 16),
        ...children,
      ],
    ),
  );
}

Future<DateTime?> _pickDay(BuildContext ctx, DateTime? initial) {
  final now = DateTime.now();
  return showDatePicker(
    context: ctx,
    initialDate: initial ?? now,
    firstDate: DateTime(2000),
    lastDate: DateTime(2100),
  );
}

class _DateField extends StatelessWidget {
  const _DateField({required this.label, required this.value, required this.onTap, this.onClear});

  final String label;
  final DateTime? value;
  final VoidCallback onTap;
  final VoidCallback? onClear;

  @override
  Widget build(BuildContext context) {
    return InkWell(
      onTap: onTap,
      child: InputDecorator(
        decoration: InputDecoration(
          labelText: label,
          suffixIcon: value != null && onClear != null
              ? IconButton(icon: const Icon(Icons.clear, size: 18), onPressed: onClear)
              : const Icon(Icons.calendar_today, size: 18),
        ),
        child: Text(value == null ? '没填' : fmtDay(value!), style: TextStyle(color: value == null ? _cGrey : Colors.white)),
      ),
    );
  }
}

class _DateSheet extends StatefulWidget {
  const _DateSheet({required this.title, required this.initial, required this.onSave});

  final String title;
  final DateTime? initial;
  final Future<void> Function(DateTime?) onSave;

  @override
  State<_DateSheet> createState() => _DateSheetState();
}

class _DateSheetState extends State<_DateSheet> {
  DateTime? _date;
  bool _busy = false;

  @override
  void initState() {
    super.initState();
    _date = widget.initial;
  }

  @override
  Widget build(BuildContext context) {
    return _sheetFrame(context, widget.title, [
      _DateField(
        label: widget.title,
        value: _date,
        onTap: () async {
          final d = await _pickDay(context, _date);
          if (d != null) setState(() => _date = d);
        },
        onClear: () => setState(() => _date = null),
      ),
      const SizedBox(height: 20),
      FilledButton(
        onPressed: _busy
            ? null
            : () async {
                setState(() => _busy = true);
                final nav = Navigator.of(context);
                await widget.onSave(_date);
                nav.pop();
              },
        child: const Text('保存'),
      ),
    ]);
  }
}

class _OilSheet extends StatefulWidget {
  const _OilSheet({required this.status, required this.onSave});

  final MaintenanceStatus status;
  final Future<void> Function(double km, int mon, DateTime? date) onSave;

  @override
  State<_OilSheet> createState() => _OilSheetState();
}

class _OilSheetState extends State<_OilSheet> {
  late final TextEditingController _km;
  late final TextEditingController _mon;
  DateTime? _date;
  String? _err;
  bool _busy = false;

  @override
  void initState() {
    super.initState();
    _km = TextEditingController(text: widget.status.oilEveryKm.round().toString());
    _mon = TextEditingController(text: widget.status.oilEveryMon.toString());
    _date = widget.status.oilDate;
  }

  @override
  void dispose() {
    _km.dispose();
    _mon.dispose();
    super.dispose();
  }

  Future<void> _save() async {
    final km = double.tryParse(_km.text.trim()), mon = int.tryParse(_mon.text.trim());
    if (km == null || km < 100 || km > 100000) {
      setState(() => _err = '换机油的公里数请填 100 到 100000');
      return;
    }
    if (mon == null || mon < 1 || mon > 60) {
      setState(() => _err = '换机油的月数请填 1 到 60');
      return;
    }
    setState(() {
      _err = null;
      _busy = true;
    });
    final nav = Navigator.of(context);
    await widget.onSave(km, mon, _date);
    nav.pop();
  }

  @override
  Widget build(BuildContext context) {
    return _sheetFrame(context, '机油设置', [
      TextField(
        controller: _km,
        keyboardType: TextInputType.number,
        decoration: const InputDecoration(labelText: '每多少公里换（Bezza 一般 10000，半合成 5000）'),
      ),
      const SizedBox(height: 12),
      TextField(
        controller: _mon,
        keyboardType: TextInputType.number,
        decoration: const InputDecoration(labelText: '或每几个月换（一般 6）'),
      ),
      const SizedBox(height: 12),
      _DateField(
        label: '上次换机油日期',
        value: _date,
        onTap: () async {
          final d = await _pickDay(context, _date);
          if (d != null) setState(() => _date = d);
        },
        onClear: () => setState(() => _date = null),
      ),
      if (_err != null)
        Padding(
          padding: const EdgeInsets.only(top: 10),
          child: Text(_err!, style: const TextStyle(color: _cRed, fontSize: 12.5)),
        ),
      const SizedBox(height: 20),
      FilledButton(onPressed: _busy ? null : _save, child: const Text('保存')),
    ]);
  }
}
