import 'dart:async';

import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import 'package:url_launcher/url_launcher.dart';

import '../models/car_profile.dart';
import '../models/maintenance_status.dart';
import '../models/range_status.dart';
import '../models/tire_pressure.dart';
import '../services/car_location.dart';
import '../services/firestore_service.dart';
import '../services/maintenance_service.dart';
import '../services/reminder_service.dart';
import '../services/update_service.dart';
import '../widgets/avatar_view.dart';
import 'find_car_screen.dart';
import 'fuel_record_screen.dart';
import 'maintenance_screen.dart';
import 'more_screen.dart';
import 'notification_settings_screen.dart';
import 'profile_screen.dart';
import 'range_screen.dart';
import 'send_destination_screen.dart';
import 'tire_pressure_screen.dart';
import 'trip_history_screen.dart';

const _accent = Color(0xFFa78bfa);
const _card = Color(0xFF1A1A1A);
const _tile = Color(0xFF222222);
const _muted = Color(0xFF8A8A8A);
const _green = Color(0xFF4ADE80);
const _amber = Color(0xFFFBBF24);
const _red = Color(0xFFFF5A5F);

/// 首页：「我的车」总览卡片 + 功能入口网格。
class HomeScreen extends StatefulWidget {
  const HomeScreen({super.key});

  @override
  State<HomeScreen> createState() => _HomeScreenState();
}

class _HomeScreenState extends State<HomeScreen> with WidgetsBindingObserver {
  late final FirestoreService _fs;
  final _subs = <StreamSubscription<dynamic>>[];
  Timer? _clock;
  UpdateInfo? _update;

  CarProfile _profile = const CarProfile();
  RangeStatus? _range;
  CarLocation? _car;
  TirePressureSnapshot? _tire;
  MaintenanceStatus? _maint;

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
    listen(_fs.docsStream(), (v) => ReminderService.rescheduleDates(docs: v));

    // 相对时间（「停了 2 小时」「3 分钟前」）每半分钟刷新一次
    _clock = Timer.periodic(const Duration(seconds: 30), (_) {
      if (mounted) setState(() {});
    });

    UpdateService.check().then((u) {
      if (mounted && u != null) setState(() => _update = u);
    });
    ReminderService.checkStatus(_fs.vehicleId); // 打开 app 时也查一次状态类提醒
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.resumed) {
      ReminderService.checkStatus(_fs.vehicleId);
    }
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    _clock?.cancel();
    for (final s in _subs) {
      s.cancel();
    }
    super.dispose();
  }

  Future<void> _openUpdate() async {
    final u = _update;
    if (u == null) return;
    await launchUrl(Uri.parse(u.url), mode: LaunchMode.externalApplication);
  }

  /// 页面是从首页 push 出去的，要把 FirestoreService 一起带过去。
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
  _Conn _connection(DateTime now) {
    final r = _range;
    final c = _car;
    if (r == null && c == null) return const _Conn('还没连接车机', _muted);
    final live = (r != null && !r.isOffline(now)) || (c != null && c.statusAt(now) == CarStatus.driving);
    if (live) return const _Conn('车机在线', _green);
    final t = r?.at ?? c?.updatedAt;
    return _Conn(t == null ? '车机离线' : '车机离线 · 上次 ${formatSpan(now.difference(t))}前', _amber);
  }

  _Info _locationInfo(DateTime now) {
    final c = _car;
    if (c == null) return const _Info('还没有位置', _muted);
    switch (c.statusAt(now)) {
      case CarStatus.parked:
        final since = c.parkedSince;
        final note = c.note.isEmpty ? '' : ' · ${c.note}';
        return _Info(since == null ? '已停车$note' : '已停 ${formatSpan(now.difference(since))}$note', Colors.white);
      case CarStatus.driving:
        return const _Info('行驶中', _green);
      case CarStatus.offline:
        final u = c.updatedAt;
        return _Info(u == null ? '车机离线' : '离线 · 位置是 ${formatSpan(now.difference(u))}前的', _amber);
      case CarStatus.none:
        return const _Info('还没有位置', _muted);
    }
  }

  _Info _rangeInfo(DateTime now) {
    final r = _range;
    if (r == null || !r.hasData) return const _Info('等车机传来', _muted);
    final km = '${r.rangeKm!.round()} km';
    final f = r.fraction;
    final text = f == null ? km : '$km · ${(f * 100).round()}%';
    return r.isOffline(now) ? _Info('$text（离线）', _muted) : _Info(text, Colors.white);
  }

  _Info _tireInfo(DateTime now) {
    final t = _tire;
    if (t == null || !t.hasData) return const _Info('暂无数据', _muted);
    const names = {'FL': '左前', 'FR': '右前', 'RL': '左后', 'RR': '右后'};
    final bad = [
      for (final k in TirePressureSnapshot.keys)
        if (t.level(k) != TireLevel.ok && t.level(k) != TireLevel.none) names[k]!,
    ];
    if (bad.isNotEmpty) return _Info('有异常 · ${bad.join('、')}', _red);
    return t.isStale(now) ? const _Info('正常 · 数据较旧', _muted) : const _Info('正常', _green);
  }

  _Info _maintInfo(DateTime now) {
    final m = _maint;
    if (m == null) return const _Info('还没设置', _muted);
    final rep = oilReport(m, now);
    if (!rep.hasData) return const _Info('还没设置', _muted);
    if (rep.level == MaintLevel.bad) return const _Info('机油已超期', _red);
    final parts = [
      if (rep.kmLeft != null) '${rep.kmLeft!.round()} km',
      if (rep.daysLeft != null) '${rep.daysLeft} 天',
    ];
    return _Info('还剩 ${parts.join(' · ')}', rep.level == MaintLevel.warn ? _amber : Colors.white);
  }

  // ---------------------------------------------------------------- 界面

  @override
  Widget build(BuildContext context) {
    final now = DateTime.now();
    final conn = _connection(now);
    final loc = _locationInfo(now);
    final rng = _rangeInfo(now);
    final tire = _tireInfo(now);
    final maint = _maintInfo(now);

    return Scaffold(
      appBar: AppBar(
        title: const Text('Bezza'),
        actions: [
          IconButton(
            tooltip: '提醒设置',
            icon: const Icon(Icons.notifications_outlined),
            onPressed: () => _open(const NotificationSettingsScreen()),
          ),
        ],
      ),
      body: ListView(
        padding: const EdgeInsets.fromLTRB(16, 8, 16, 24),
        children: [
          _carCard(conn, loc, rng, tire, maint),
          const SizedBox(height: 20),
          _entryGrid(),
        ],
      ),
      bottomNavigationBar: _update == null ? null : SafeArea(child: _buildUpdateBar(_update!)),
    );
  }

  Widget _carCard(_Conn conn, _Info loc, _Info rng, _Info tire, _Info maint) {
    return Container(
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        color: _card,
        borderRadius: BorderRadius.circular(20),
        border: Border.all(color: const Color(0xFF2A2A2A)),
      ),
      child: Column(
        children: [
          InkWell(
            borderRadius: BorderRadius.circular(14),
            onTap: () => _open(const ProfileScreen()),
            child: Row(
              children: [
                AvatarView.profile(_profile, size: 56),
                const SizedBox(width: 14),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(_profile.name,
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: const TextStyle(color: Colors.white, fontSize: 20, fontWeight: FontWeight.w700)),
                      const SizedBox(height: 4),
                      Row(children: [
                        Container(
                            width: 8,
                            height: 8,
                            decoration: BoxDecoration(color: conn.color, shape: BoxShape.circle)),
                        const SizedBox(width: 6),
                        Flexible(
                          child: Text(conn.text,
                              maxLines: 1,
                              overflow: TextOverflow.ellipsis,
                              style: TextStyle(color: conn.color, fontSize: 12.5)),
                        ),
                      ]),
                    ],
                  ),
                ),
                const Icon(Icons.chevron_right, color: _muted),
              ],
            ),
          ),
          const SizedBox(height: 14),
          Row(children: [
            Expanded(child: _infoTile(Icons.local_parking, '车在哪', loc, () => _open(const FindCarScreen()))),
            const SizedBox(width: 10),
            Expanded(child: _infoTile(Icons.local_gas_station, '续航', rng, () => _open(const RangeScreen()))),
          ]),
          const SizedBox(height: 10),
          Row(children: [
            Expanded(child: _infoTile(Icons.tire_repair, '胎压', tire, () => _open(const TirePressureScreen()))),
            const SizedBox(width: 10),
            Expanded(child: _infoTile(Icons.build, '下次保养', maint, () => _open(const MaintenanceScreen()))),
          ]),
        ],
      ),
    );
  }

  Widget _infoTile(IconData icon, String label, _Info info, VoidCallback onTap) {
    return Material(
      color: _tile,
      borderRadius: BorderRadius.circular(14),
      child: InkWell(
        borderRadius: BorderRadius.circular(14),
        onTap: onTap,
        child: Container(
          height: 84,
          padding: const EdgeInsets.all(12),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(children: [
                Icon(icon, size: 15, color: _accent),
                const SizedBox(width: 6),
                Text(label, style: const TextStyle(color: _muted, fontSize: 12)),
              ]),
              const Spacer(),
              Text(info.text,
                  maxLines: 2,
                  overflow: TextOverflow.ellipsis,
                  style: TextStyle(color: info.color, fontSize: 14, fontWeight: FontWeight.w600, height: 1.25)),
            ],
          ),
        ),
      ),
    );
  }

  Widget _entryGrid() {
    final entries = <_Entry>[
      _Entry(Icons.my_location, '找车', () => _open(const FindCarScreen())),
      _Entry(Icons.navigation, '导航', () => _open(const SendDestinationScreen())),
      _Entry(Icons.route, '行程', () => _open(const TripHistoryScreen())),
      _Entry(Icons.local_gas_station, '加油', () => _open(const FuelRecordScreen())),
      _Entry(Icons.tire_repair, '胎压', () => _open(const TirePressureScreen())),
      _Entry(Icons.build, '保养', () => _open(const MaintenanceScreen())),
      _Entry(Icons.speed, '续航', () => _open(const RangeScreen())),
      _Entry(Icons.apps, '更多', () => _open(const MoreScreen())),
    ];
    return GridView.count(
      crossAxisCount: 4,
      shrinkWrap: true,
      physics: const NeverScrollableScrollPhysics(),
      mainAxisSpacing: 12,
      crossAxisSpacing: 12,
      childAspectRatio: 0.95,
      children: [
        for (final e in entries)
          Material(
            color: _card,
            borderRadius: BorderRadius.circular(16),
            child: InkWell(
              borderRadius: BorderRadius.circular(16),
              onTap: e.onTap,
              child: Column(
                mainAxisAlignment: MainAxisAlignment.center,
                children: [
                  Icon(e.icon, color: _accent, size: 26),
                  const SizedBox(height: 8),
                  Text(e.label, style: const TextStyle(color: Colors.white, fontSize: 13)),
                ],
              ),
            ),
          ),
      ],
    );
  }

  Widget _buildUpdateBar(UpdateInfo u) {
    return Material(
      color: const Color(0xFF2D1B69),
      child: InkWell(
        onTap: _openUpdate,
        child: Padding(
          padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 10),
          child: Row(
            children: [
              const Icon(Icons.system_update, color: Color(0xFFa78bfa), size: 20),
              const SizedBox(width: 10),
              Expanded(
                child: Text('有新版本（构建 ${u.build}），点这里下载更新',
                    style: const TextStyle(color: Colors.white, fontSize: 13)),
              ),
              IconButton(
                visualDensity: VisualDensity.compact,
                icon: const Icon(Icons.close, color: Colors.white54, size: 18),
                onPressed: () => setState(() => _update = null),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class _Conn {
  const _Conn(this.text, this.color);
  final String text;
  final Color color;
}

class _Info {
  const _Info(this.text, this.color);
  final String text;
  final Color color;
}

class _Entry {
  const _Entry(this.icon, this.label, this.onTap);
  final IconData icon;
  final String label;
  final VoidCallback onTap;
}
