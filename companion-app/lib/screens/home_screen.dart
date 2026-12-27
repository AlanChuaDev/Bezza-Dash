import 'dart:async';

import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../models/car_profile.dart';
import '../models/fuel_record.dart';
import '../models/fuel_stats.dart';
import '../models/maintenance_status.dart';
import '../models/odo_status.dart';
import '../models/range_status.dart';
import '../models/tire_pressure.dart';
import '../services/car_bt.dart';
import '../services/car_location.dart';
import '../services/firestore_service.dart';
import '../services/maintenance_service.dart';
import '../services/reminder_service.dart';
import '../services/fuel_service.dart';
import '../widgets/home_view.dart';
import 'find_car_screen.dart';
import 'add_fuel_screen.dart';
import 'fuel_record_screen.dart';
import 'maintenance_screen.dart';
import 'more_screen.dart';
import 'notification_settings_screen.dart';
import 'profile_screen.dart';
import 'range_screen.dart';
import 'send_destination_screen.dart';
import 'tire_pressure_screen.dart';
import 'trip_history_screen.dart';

/// 首页：问候 + 「车在哪」大卡 + 2×2 小卡 + 悬浮导航条（界面在 widgets/home_view.dart）。
class HomeScreen extends StatefulWidget {
  const HomeScreen({super.key});

  @override
  State<HomeScreen> createState() => _HomeScreenState();
}

class _HomeScreenState extends State<HomeScreen> with WidgetsBindingObserver {
  late final FirestoreService _fs;
  final _subs = <StreamSubscription<dynamic>>[];
  Timer? _clock;
  Timer? _btClock;

  CarProfile _profile = const CarProfile();
  RangeStatus? _range;
  CarLocation? _car;
  CarBtState _bt = const CarBtState();

  /// 手机自己的上车蓝牙已经断开 → 马上显示已停车（见 [CarLocation.withBtOff]）。
  CarLocation? get _carEff => _car?.withBtOff(_bt, DateTime.now());

  Future<void> _refreshBt() async {
    final s = await CarBt.state();
    if (!mounted) return;
    final changed = s.on != _bt.on || s.offAt != _bt.offAt || s.known != _bt.known || s.addr != _bt.addr;
    // 刚断开的 1 分钟里每次都重画一下：满 3 秒那一刻就显示「已停车」
    final justOff = !s.on && s.offAt > 0 && DateTime.now().millisecondsSinceEpoch - s.offAt < 60000;
    if (changed || justOff) setState(() => _bt = s);
  }
  TirePressureSnapshot? _tire;
  MaintenanceStatus? _maint;
  List<FuelRecord>? _fuel;
  OdoStatus? _odo;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    _fs = context.read<FirestoreService>();

    void listen<T>(Stream<T> s, void Function(T) onData) {
      _subs.add(s.listen((v) {
        if (mounted) setState(() => onData(v));
      }, onError: (_) {})); // 没权限 / 没网络时保持「暂无数据」，不要红屏
    }

    listen(_fs.profileStream(), (v) => _profile = v);
    listen(_fs.rangeStream(), (v) => _range = v);
    listen(CarLocationService(_fs.vehicleId).locationStream(), (v) => _car = v);
    listen(_fs.tirePressureStream(), (v) => _tire = v);
    listen(MaintenanceService(_fs.vehicleId).stream(), (v) {
      _maint = v;
      ReminderService.rescheduleDates(maintenance: v);
    });
    listen(FuelService(_fs.vehicleId).recordsStream(), (v) => _fuel = v);
    listen(_fs.odoStream(), (v) => _odo = v);
    listen(_fs.docsStream(), (v) => ReminderService.rescheduleDates(docs: v));

    // 相对时间（「停了 2 小时」「3 分钟前」）每半分钟刷新一次
    _clock = Timer.periodic(const Duration(seconds: 30), (_) {
      if (mounted) setState(() {});
    });

    _refreshBt();
    _btClock = Timer.periodic(const Duration(seconds: 3), (_) => _refreshBt());

    ReminderService.checkStatus(_fs.vehicleId); // 打开 app 时也查一次状态类提醒
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.resumed) {
      _refreshBt();
      ReminderService.checkStatus(_fs.vehicleId);
    }
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    _clock?.cancel();
    _btClock?.cancel();
    for (final s in _subs) {
      s.cancel();
    }
    super.dispose();
  }

  /// 页面是从首页 push 出去的，要把 FirestoreService 一起带过去。
  /// 主页「本月加油」右上角的 +：直接打开「记一笔加油」。
  Future<void> _addFuel() async {
    final svc = FuelService(_fs.vehicleId);
    double? price;
    try {
      price = (await svc.priceStream().first.timeout(const Duration(seconds: 2)))
          .price;
    } catch (_) {}
    final withOdo = (_fuel ?? const <FuelRecord>[])
        .where((r) => r.odometerKm != null)
        .toList()
      ..sort((a, b) => b.date.compareTo(a.date));
    if (!mounted) return;
    final msg = await Navigator.push<String>(
      context,
      MaterialPageRoute(
        builder: (_) => Provider<FirestoreService>.value(
          value: _fs,
          child: AddFuelScreen(
            service: svc,
            currentPrice: price,
            lastOdometerKm: withOdo.isEmpty ? null : withOdo.first.odometerKm,
          ),
        ),
      ),
    );
    if (msg != null && mounted) {
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(msg)));
    }
  }

  void _open(Widget screen) {
    Navigator.push(
      context,
      MaterialPageRoute(
        builder: (_) => Provider<FirestoreService>.value(value: _fs, child: screen),
      ),
    );
  }

  // ---------------------------------------------------------------- 总览数据

  /// 车机连接状态：续航文件够新，或者位置在实时更新。
  (String, HomeTone, String?) _connection(DateTime now) {
    final r = _range;
    final c = _carEff;
    if (r == null && c == null) return ('未连接', HomeTone.muted, '还没连接车机');
    final live = (r != null && !r.isOffline(now)) || (c != null && c.statusAt(now) == CarStatus.driving);
    if (live) return ('车机在线', HomeTone.good, null);
    final t = r?.at ?? c?.updatedAt;
    return ('车机离线', HomeTone.warn, t == null ? '车机离线' : '车机离线 · 上次 ${formatSpan(now.difference(t))}前');
  }

  (String, HomeTone) _locationInfo(DateTime now) {
    final c = _carEff;
    if (c == null) return ('还没有位置', HomeTone.muted);
    switch (c.statusAt(now)) {
      case CarStatus.parked:
        final since = c.parkedSince;
        final note = c.note.isEmpty ? '' : ' · ${c.note}';
        return (since == null ? '已停车$note' : '已停 ${formatSpan(now.difference(since))}$note', HomeTone.normal);
      case CarStatus.driving:
        return ('行驶中', HomeTone.good);
      case CarStatus.offline:
        final u = c.updatedAt;
        return (u == null ? '车机离线' : '离线 · 位置是 ${formatSpan(now.difference(u))}前的', HomeTone.warn);
      case CarStatus.none:
        return ('还没有位置', HomeTone.muted);
    }
  }

  HomeTile _rangeTile(DateTime now) {
    final r = _range;
    if (r == null || !r.hasData) return const HomeTile(value: '--', sub: '等车机传来', tone: HomeTone.muted);
    final f = r.fraction;
    final offline = r.isOffline(now);
    final pct = f == null ? '油量未知' : '油量 ${(f * 100).round()}%';
    return HomeTile(
      value: '${r.rangeKm!.round()} km',
      sub: offline ? '$pct（离线）' : pct,
      tone: offline ? HomeTone.muted : HomeTone.normal,
      progress: f ?? 0,
    );
  }

  HomeTile _tireTile(DateTime now) {
    final t = _tire;
    if (t == null || !t.hasData) return const HomeTile(value: '--', sub: '暂无数据', tone: HomeTone.muted);
    String v(String k) => t.psi(k)?.round().toString() ?? '--';
    const names = {'FL': '左前', 'FR': '右前', 'RL': '左后', 'RR': '右后'};
    final bad = [
      for (final k in TirePressureSnapshot.keys)
        if (t.level(k) != TireLevel.ok && t.level(k) != TireLevel.none) names[k]!,
    ];
    final front = '${v('FL')} · ${v('FR')}';
    final rear = '后 ${v('RL')} · ${v('RR')}';
    if (bad.isNotEmpty) {
      return HomeTile(value: front, sub: '$rear\n有异常 · ${bad.join('、')}', tone: HomeTone.bad, subTone: HomeTone.bad);
    }
    final stale = t.isStale(now);
    return HomeTile(
      value: front,
      sub: stale ? '$rear · 数据较旧' : '$rear · 正常',
      tone: stale ? HomeTone.muted : HomeTone.normal,
    );
  }

  HomeTile _maintTile(DateTime now) {
    const empty = HomeTile(value: '--', sub: '还没设置', tone: HomeTone.muted);
    final m = _maint;
    if (m == null) return empty;
    final rep = oilReport(m, now);
    if (!rep.hasData) return empty;
    if (rep.level == MaintLevel.bad) {
      return const HomeTile(value: '已超期', sub: '机油该换了', tone: HomeTone.bad, subTone: HomeTone.bad);
    }
    final km = rep.kmLeft == null ? null : '${rep.kmLeft!.round()} km';
    final days = rep.daysLeft == null ? null : '${rep.daysLeft} 天';
    // 大字显示先到的那个限制，另一个放在小字里
    final daysFirst = days != null && (km == null || rep.first == 'days');
    final big = daysFirst ? days : km!;
    final other = daysFirst ? km : days;
    final warn = rep.level == MaintLevel.warn;
    final state = warn ? '快到了' : '正常';
    return HomeTile(
      value: big,
      sub: other == null ? '机油 · $state' : '机油 · $state · 或 $other',
      tone: warn ? HomeTone.warn : HomeTone.normal,
      subTone: warn ? HomeTone.warn : HomeTone.muted,
    );
  }

  /// 本月加油：花了多少钱、加了几次。
  HomeTile _fuelTile(DateTime now) {
    final recs = _fuel;
    if (recs == null) return const HomeTile(value: '--', sub: '暂无数据', tone: HomeTone.muted);
    final m = summarizeMonth(recs, const {}, now.year, now.month);
    if (m.fills == 0) return const HomeTile(value: 'RM 0', sub: '这个月还没加油', tone: HomeTone.muted);
    return HomeTile(value: 'RM ${m.spent.round()}', sub: '${m.fills} 次 · ${m.liters.toStringAsFixed(1)} L');
  }

  /// 总里程：车机按 OBD / GPS 往上加，加油填里程表或手动对准时校正。
  HomeTile _odoTile(DateTime now) {
    final o = _odo;
    if (o == null || o.km == null) {
      return HomeTile(
          value: '--',
          sub: o?.pending == true ? '已发给车机，等车机对准' : '点这里填一次仪表上的总里程',
          tone: HomeTone.muted);
    }
    String n(double v) => v.round().toString().replaceAllMapped(RegExp(r'\B(?=(\d{3})+(?!\d))'), (m) => ',');
    final cal = o.calAt;
    final days = cal == null ? null : now.difference(cal).inDays;
    final calText = days == null ? '' : days <= 0 ? '今天对准' : '$days 天前对准';
    final old = o.at != null && now.difference(o.at!).inHours >= 12;
    final sub = [
      if (calText.isNotEmpty) calText,
      if (old) '数据是 ${formatSpan(now.difference(o.at!))}前的',
      if (o.pending) '等车机对准',
    ].join(' · ');
    return HomeTile(
      value: '${n(o.km!)} km',
      sub: sub.isEmpty ? '点这里对准' : sub,
      tone: old ? HomeTone.muted : HomeTone.normal,
      subTone: days != null && days > 60 ? HomeTone.warn : HomeTone.muted,
    );
  }

  /// 「对准总里程」：填仪表上的数字，发给车机。
  Future<void> _setOdo() async {
    final ctl = TextEditingController(text: _odo?.km == null ? '' : _odo!.km!.round().toString());
    final km = await showDialog<double>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('对准总里程'),
        content: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            const Text('填仪表板上的 ODO 总里程。车机会从这个数字继续往上加，并自动学习误差。\n记加油时填「里程表」也会自动对准。'),
            const SizedBox(height: 12),
            TextField(
              controller: ctl,
              autofocus: true,
              keyboardType: TextInputType.number,
              decoration: const InputDecoration(suffixText: 'km', hintText: '例如 48230'),
            ),
          ],
        ),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx), child: const Text('取消')),
          FilledButton(
            onPressed: () {
              final v = double.tryParse(ctl.text.trim().replaceAll(',', ''));
              if (v == null || v <= 0 || v > 2000000) return;
              Navigator.pop(ctx, v);
            },
            child: const Text('发给车机'),
          ),
        ],
      ),
    );
    if (km == null || !mounted) return;
    String msg;
    try {
      await _fs.setOdoKm(km);
      msg = '已发给车机，车机开着会马上对准';
    } catch (_) {
      msg = '没网络：连上网后会自动发给车机';
    }
    if (mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(msg)));
  }

  // ---------------------------------------------------------------- 界面

  void _onNav(HomeNav nav) {
    switch (nav) {
      case HomeNav.home:
        break; // 已经在首页
      case HomeNav.findCar:
        _open(const FindCarScreen());
      case HomeNav.navigate:
        _open(const SendDestinationScreen());
      case HomeNav.trips:
        _open(const TripHistoryScreen());
      case HomeNav.more:
        _open(const MoreScreen());
    }
  }

  @override
  Widget build(BuildContext context) {
    final now = DateTime.now();
    final (connLabel, connTone, connHint) = _connection(now);
    final (locText, locTone) = _locationInfo(now);

    return HomeView(
      data: HomeData(
        greeting: greetingFor(now),
        profile: _profile,
        connLabel: connLabel,
        connTone: connTone,
        connHint: connHint,
        locText: locText,
        locTone: locTone,
        hasLocation: _car != null,
        range: _rangeTile(now),
        maintenance: _maintTile(now),
        tire: _tireTile(now),
        fuel: _fuelTile(now),
        odo: _odoTile(now),
      ),
      onProfile: () => _open(const ProfileScreen()),
      onReminders: () => _open(const NotificationSettingsScreen()),
      onFindCar: () => _open(const FindCarScreen()),
      onRange: () => _open(const RangeScreen()),
      onMaintenance: () => _open(const MaintenanceScreen()),
      onTire: () => _open(const TirePressureScreen()),
      onFuel: () => _open(const FuelRecordScreen()),
      onAddFuel: _addFuel,
      onOdo: _setOdo,
      onNav: _onNav,
    );
  }
}
