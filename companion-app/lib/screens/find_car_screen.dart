import 'dart:async';

import 'package:firebase_auth/firebase_auth.dart';
import 'package:flutter/material.dart';
import 'package:flutter_map/flutter_map.dart';
import 'package:latlong2/latlong.dart';
import 'package:provider/provider.dart';
import 'package:url_launcher/url_launcher.dart';

import '../services/car_bt.dart';
import '../services/car_location.dart';
import '../services/firestore_service.dart';
import 'connect_car_screen.dart';
import '../theme/app_theme.dart';
import '../widgets/osm_layers.dart';
import '../widgets/parking_memo_card.dart';
import '../theme/glass.dart';

/// 盖在地图上的玻璃要深一点，浅色地图上白字才看得清。
const _overlayTint = Color(0xB814152A);

class FindCarScreen extends StatefulWidget {
  const FindCarScreen({super.key});

  @override
  State<FindCarScreen> createState() => _FindCarScreenState();
}

class _FindCarScreenState extends State<FindCarScreen> {
  static const LatLng _kualaLumpur = LatLng(3.1390, 101.6869);

  final MapController _map = MapController();
  CarLocationService? _service;
  Stream<CarLocation?>? _stream;
  Timer? _clock;
  Timer? _btClock;
  CarBtState _bt = const CarBtState();
  bool _mapReady = false;
  bool _follow = true;
  LatLng? _lastPoint;
  int _tileGen = 0; // bumping it rebuilds the tile layer = every tile is asked for again
  final List<Timer> _tileTimers = [];

  AppColors get c => context.appColors;

  @override
  void initState() {
    super.initState();
    // Ages ("停了 2 小时", "5 分钟前") are recomputed from the clock.
    _clock = Timer.periodic(const Duration(seconds: 30), (_) {
      if (mounted) setState(() {});
    });
    // 手机自己的上车蓝牙断开了 → 马上显示已停车，不等车机上传（见 CarLocation.withBtOff）
    _refreshBt();
    _btClock = Timer.periodic(const Duration(seconds: 3), (_) => _refreshBt());
  }

  Future<void> _refreshBt() async {
    final s = await CarBt.state();
    if (!mounted) return;
    final changed = s.on != _bt.on || s.offAt != _bt.offAt || s.known != _bt.known || s.addr != _bt.addr;
    final justOff = !s.on && s.offAt > 0 && DateTime.now().millisecondsSinceEpoch - s.offAt < 60000;
    if (changed || justOff) setState(() => _bt = s);
  }

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    final id = context.read<FirestoreService>().vehicleId;
    if (_service?.vehicleId != id) {
      _service = CarLocationService(id);
      _stream = _service!.locationStream();
    }
  }

  /// The first tile requests often fail or stall right after the screen opens
  /// (the map showed grey until it was moved); ask again as fast as possible:
  /// a few early timers, plus an immediate retry whenever a tile reports an error.
  void _reloadTiles() {
    for (final d in const [250, 700, 1500, 4000]) {
      _tileTimers.add(Timer(Duration(milliseconds: d), () {
        if (mounted) setState(() => _tileGen++);
      }));
    }
  }

  int _tileRetries = 0;
  Timer? _errTimer;

  /// A tile failed: rebuild the tile layer ~0.3 s later (several failing tiles
  /// in one burst only cause one rebuild), at most 8 times per screen visit.
  void _onTileError() {
    if (_errTimer != null || _tileRetries >= 8) return;
    _errTimer = Timer(const Duration(milliseconds: 300), () {
      _errTimer = null;
      if (!mounted) return;
      _tileRetries++;
      setState(() => _tileGen++);
    });
  }

  @override
  void dispose() {
    for (final t in _tileTimers) {
      t.cancel();
    }
    _errTimer?.cancel();
    _btClock?.cancel();
    _clock?.cancel();
    _map.dispose();
    super.dispose();
  }

  void _centerOn(LatLng p, {double? zoom}) {
    if (!_mapReady) return;
    _map.move(p, zoom ?? _map.camera.zoom);
  }

  void _zoomBy(double delta) {
    if (!_mapReady) return;
    final cam = _map.camera;
    _map.move(cam.center, (cam.zoom + delta).clamp(3.0, 19.0));
  }

  Future<void> _confirmSignOut(BuildContext context) async {
    final email = FirebaseAuth.instance.currentUser?.email ?? '';
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('退出登录'),
        content: Text(email.isEmpty ? '确定要退出吗？' : '当前账号：$email\n确定要退出吗？'),
        actions: [
          TextButton(
              onPressed: () => Navigator.pop(ctx, false),
              child: const Text('取消')),
          TextButton(
              onPressed: () => Navigator.pop(ctx, true),
              child: const Text('退出')),
        ],
      ),
    );
    if (ok == true) await FirebaseAuth.instance.signOut();
  }

  Future<void> _navigateToCar(CarLocation car) async {
    final uri = Uri.parse(
        'https://www.google.com/maps/dir/?api=1&destination=${car.lat},${car.lng}&travelmode=walking');
    var opened = false;
    try {
      opened = await launchUrl(uri, mode: LaunchMode.externalApplication);
    } catch (_) {}
    if (!opened && mounted) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('打不开地图 app')),
      );
    }
  }

  /// 备注也写进云端那份位置记录（只动 note 一栏），车机和别的手机看得到。
  Future<void> _syncNote(String note) async {
    if (_service == null || _lastPoint == null) return; // 还没有位置记录就只存手机
    await _service!.saveNote(note).timeout(FirestoreService.writeWait);
  }

  @override
  Widget build(BuildContext context) {
    final fs = context.read<FirestoreService>();
    return AuroraScaffold(
      appBar: AppBar(
        title: const Text('找我的车'),
        actions: [
          IconButton(
            icon: const Icon(Icons.link),
            tooltip: '连接车机',
            onPressed: () => Navigator.push(
              context,
              MaterialPageRoute(
                builder: (_) => Provider<FirestoreService>.value(
                  value: fs,
                  child: const ConnectCarScreen(),
                ),
              ),
            ),
          ),
          IconButton(
            icon: const Icon(Icons.logout),
            tooltip: '退出登录',
            onPressed: () => _confirmSignOut(context),
          ),
        ],
      ),
      body: StreamBuilder<CarLocation?>(
        stream: _stream,
        builder: (context, snap) {
          final car = snap.data?.withBtOff(_bt, DateTime.now());
          final waiting = snap.connectionState == ConnectionState.waiting;
          final now = DateTime.now();
          final status = car?.statusAt(now) ?? CarStatus.none;

          if (car != null) {
            final p = LatLng(car.lat, car.lng);
            if (_lastPoint != p) {
              final first = _lastPoint == null;
              _lastPoint = p;
              if (_follow || first) {
                WidgetsBinding.instance.addPostFrameCallback((_) {
                  if (mounted) _centerOn(p, zoom: first ? 16 : null);
                });
              }
            }
          }

          // 下面那块最多占七成高度，键盘弹出来时自己能滚
          return LayoutBuilder(
            builder: (context, box) => Column(
              children: [
                Expanded(child: _buildMap(car, status, waiting)),
                ConstrainedBox(
                  constraints: BoxConstraints(maxHeight: box.maxHeight * 0.7),
                  child: SingleChildScrollView(
                    child:
                        _buildPanel(car, status, now, waiting, snap.hasError),
                  ),
                ),
              ],
            ),
          );
        },
      ),
    );
  }

  Widget _buildMap(CarLocation? car, CarStatus status, bool waiting) {
    final point = car == null ? _kualaLumpur : LatLng(car.lat, car.lng);
    final color = status == CarStatus.offline || status == CarStatus.none
        ? c.muted
        : c.accent;
    final acc = car?.accuracy;
    return Stack(
      children: [
        FlutterMap(
          mapController: _map,
          options: MapOptions(
            initialCenter: point,
            initialZoom: car == null ? 11 : 16,
            minZoom: 3,
            maxZoom: 19,
            onMapReady: () {
              _mapReady = true;
              if (car != null) _centerOn(point, zoom: 16);
              _reloadTiles();
            },
            onPositionChanged: (camera, hasGesture) {
              if (hasGesture) _follow = false;
            },
          ),
          children: [
            osmTileLayer(key: ValueKey(_tileGen), onTileError: _onTileError),
            if (car != null && acc != null && acc > 5)
              CircleLayer(circles: [
                CircleMarker(
                  point: point,
                  radius: acc.clamp(5.0, 500.0),
                  useRadiusInMeter: true,
                  color: const Color(0x26a78bfa),
                  borderColor: const Color(0x80a78bfa),
                  borderStrokeWidth: 1,
                ),
              ]),
            if (car != null)
              MarkerLayer(markers: [
                Marker(
                  point: point,
                  width: 48,
                  height: 48,
                  child: Container(
                    decoration: BoxDecoration(
                      color: color,
                      shape: BoxShape.circle,
                      border: Border.all(color: Colors.white, width: 2),
                    ),
                    child: const Icon(Icons.directions_car,
                        color: Colors.black, size: 26),
                  ),
                ),
              ]),
            osmAttribution(),
          ],
        ),
        if (waiting)
          const Positioned(
            top: 0,
            left: 0,
            right: 0,
            child: LinearProgressIndicator(),
          ),
        Positioned(
          right: 12,
          top: 12,
          // 三个按钮合成一块玻璃：地图上只做一次背景模糊
          child: GlassCard(
            radius: 26,
            padding: const EdgeInsets.symmetric(vertical: 2),
            color: _overlayTint,
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                _MapButton(icon: Icons.add, tooltip: '放大', onTap: () => _zoomBy(1)),
                _MapButton(
                    icon: Icons.remove, tooltip: '缩小', onTap: () => _zoomBy(-1)),
                _MapButton(
                  icon: Icons.my_location,
                  tooltip: '回到车的位置',
                  onTap: car == null
                      ? null
                      : () {
                          _follow = true;
                          _centerOn(point, zoom: 16);
                        },
                ),
              ],
            ),
          ),
        ),
      ],
    );
  }

  Widget _buildPanel(CarLocation? car, CarStatus status, DateTime now,
      bool waiting, bool hasError) {
    final (badge, badgeColor) = switch (status) {
      CarStatus.driving => ('行驶中 · 实时', c.success),
      CarStatus.parked => ('已停车', c.accent),
      CarStatus.offline => ('车机离线', c.warn),
      CarStatus.none => ('暂无车辆位置', c.muted),
    };

    final lines = <String>[];
    if (car != null) {
      switch (status) {
        case CarStatus.driving:
          final kmh = car.speedKmh;
          lines.add(
              '${kmh == null ? '' : '时速 ${kmh.round()} km/h · '}${_ago(car.updatedAt, now)}更新');
        case CarStatus.parked:
          final since = car.parkedSince;
          lines.add(since == null
              ? '已停车'
              : '已停车 · 停了 ${formatSpan(now.difference(since))}');
          if (since != null) lines.add('停车时间 ${formatClock(since, now)}');
        case CarStatus.offline:
          final u = car.updatedAt;
          lines.add(u == null
              ? '车机离线，只有一个很久以前的位置'
              : '车机离线 · 最后位置是 ${formatSpan(now.difference(u))}前（${formatClock(u, now)}）');
          lines.add('下面是最后已知的位置，不是现在的位置');
        case CarStatus.none:
          break;
      }
      final acc = car.accuracy;
      if (acc != null && status != CarStatus.driving) {
        lines.add('定位精度 ±${acc.round()} 米');
      }
    } else if (!waiting) {
      lines.add(hasError
          ? '网络不太好，暂时读不到车的位置'
          : '车机还没上传过位置：先在车机设置里连接手机，开车后就会出现');
    }

    return GlassCard(
      margin: const EdgeInsets.fromLTRB(16, 12, 16, 16),
      padding: const EdgeInsets.all(16),
      radius: 22,
      child: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Container(
                width: 10,
                height: 10,
                decoration:
                    BoxDecoration(color: badgeColor, shape: BoxShape.circle),
              ),
              const SizedBox(width: 8),
              Text(badge,
                  style: TextStyle(
                      color: badgeColor,
                      fontSize: 15,
                      fontWeight: FontWeight.w600)),
            ],
          ),
          for (final l in lines) ...[
            const SizedBox(height: 6),
            Text(l, style: TextStyle(color: c.muted, fontSize: 13)),
          ],
          const SizedBox(height: 12),
          ParkingMemoCard(
            carNote: car?.note ?? '',
            parkedAt: status == CarStatus.parked ? car?.parkedSince : null,
            drivingAt: status == CarStatus.driving ? car?.updatedAt : null,
            onNote: _syncNote,
          ),
          const SizedBox(height: 14),
          SizedBox(
            width: double.infinity,
            child: ElevatedButton.icon(
              onPressed: car == null ? null : () => _navigateToCar(car),
              icon: const Icon(Icons.directions_walk),
              label: const Text('导航到车'),
            ),
          ),
        ],
      ),
    );
  }

  String _ago(DateTime? t, DateTime now) =>
      t == null ? '刚刚' : '${formatSpan(now.difference(t))}前';
}

class _MapButton extends StatelessWidget {
  const _MapButton({required this.icon, required this.tooltip, this.onTap});

  final IconData icon;
  final String tooltip;
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) {
    final c = context.appColors;
    return IconButton(
      tooltip: tooltip,
      onPressed: onTap,
      icon: Icon(icon,
          color: onTap == null
              ? c.subtle
              : Theme.of(context).colorScheme.onSurface),
    );
  }
}
