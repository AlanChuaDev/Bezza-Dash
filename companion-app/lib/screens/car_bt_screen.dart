import 'package:flutter/material.dart';

import '../services/car_bt.dart';
import '../services/notification_service.dart';
import '../theme/app_theme.dart';

/// 页面标题和入口的字（入口在「更多」）。
const carBtScreenTitle = '（可选）手机蓝牙';
const carBtEntryTitle = '（可选）手机蓝牙 · 上车提醒';
const carBtEntrySubtitle = '只有手机也连着车子蓝牙才用得上；停车通知由车机负责';
const carBtOptionalNote = '这是手机自己的蓝牙，只有手机也连着你的车时才有用。'
    '停车通知已经由车机负责（车机蓝牙一断开就推到手机），不用设置这里也能收到。';

/// （可选）手机蓝牙 · 上车提醒：选车上的音响 / 主机。它和「手机」断开（几秒没连回来），
/// 手机就弹「已停好车？」，点进去记停车位置。
/// 只有手机也连着车子的蓝牙时才有用；停车通知平常由车机负责（车机蓝牙断开 → ntfy 推到手机）。
class CarBtScreen extends StatefulWidget {
  const CarBtScreen({super.key});

  @override
  State<CarBtScreen> createState() => _CarBtScreenState();
}

class _CarBtScreenState extends State<CarBtScreen> with WidgetsBindingObserver {
  CarBtState _state = const CarBtState();
  bool _notifyOk = true;
  bool _fullOk = true;
  bool _overlayOk = true;
  bool _batteryOk = false;
  bool _busy = false;

  AppColors get c => context.appColors;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    _refresh();
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    super.dispose();
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    // 从系统设置回来（给了权限、改了电池）要重新看一次
    if (state == AppLifecycleState.resumed) _refresh();
  }

  Future<void> _refresh() async {
    final s = await CarBt.state();
    final n = await NotificationService.instance.enabled();
    final b = await CarBt.batteryUnrestricted();
    final f = await CarBt.canFullScreen();
    final o = await CarBt.canOverlay();
    if (!mounted) return;
    setState(() {
      _state = s;
      _fullOk = f;
      _overlayOk = o;
      _notifyOk = n;
      _batteryOk = b;
    });
  }

  void _toast(String text) {
    if (!mounted) return;
    ScaffoldMessenger.of(context)
      ..hideCurrentSnackBar()
      ..showSnackBar(SnackBar(content: Text(text)));
  }

  Future<void> _pick() async {
    if (_busy) return;
    setState(() => _busy = true);
    try {
      if (!await CarBt.hasPermission() && !await CarBt.requestPermission()) {
        _toast('要先允许「附近的设备」权限，才看得到已配对的蓝牙');
        return;
      }
      if (!await CarBt.bluetoothOn()) {
        _toast('先打开手机的蓝牙');
        await CarBt.openBluetoothSettings();
        return;
      }
      final list = await CarBt.bondedDevices();
      if (!mounted) return;
      final picked = await showDialog<BtDevice>(
        context: context,
        builder: (ctx) => SimpleDialog(
          title: const Text('选择上车蓝牙'),
          children: [
            Padding(
              padding: const EdgeInsets.fromLTRB(24, 0, 24, 8),
              child: Text(
                list.isEmpty
                    ? '没找到已配对的蓝牙：先去蓝牙设置，和车子配对一次'
                    : '选车上的音响 / 主机。每次上车它会自动连上，下车关车后断开',
                style: TextStyle(color: c.muted, fontSize: 13),
              ),
            ),
            for (final d in list)
              ListTile(
                leading: const Icon(Icons.bluetooth),
                title: Text(d.label),
                subtitle: Text('${d.addr} · 已配对'),
                trailing: sameBtAddress(d.addr, _state.addr)
                    ? Icon(Icons.check, color: c.accent)
                    : null,
                onTap: () => Navigator.pop(ctx, d),
              ),
            ListTile(
              leading: const Icon(Icons.settings_bluetooth),
              title: const Text('去蓝牙设置配对'),
              onTap: () {
                Navigator.pop(ctx);
                CarBt.openBluetoothSettings();
              },
            ),
          ],
        ),
      );
      if (picked == null) return;
      await CarBt.choose(picked.addr, picked.name);
      if (!await NotificationService.instance.requestPermission()) {
        _toast('通知没打开，停好车不会弹出来');
      }
      _toast('已选择：${picked.label}');
      await _refresh();
      // 原生要问一下系统「现在连着吗」，晚一点再看一次
      Future.delayed(const Duration(milliseconds: 1500), _refresh);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _clear() async {
    await CarBt.clear();
    _toast('已清除');
    await _refresh();
  }

  Future<void> _allowNotify() async {
    await NotificationService.instance.requestPermission();
    await _refresh();
  }

  /// 8 秒后再弹：点完马上按电源键锁屏，才能看到锁屏时的全屏弹窗。
  Future<void> _testLater() async {
    if (!await NotificationService.instance.requestPermission()) {
      _toast('通知没打开：到系统设置里允许本 app 发通知');
      await _refresh();
      return;
    }
    await CarBt.testNotify(delayMs: 8000);
    _toast('8 秒后弹出：现在马上按电源键锁屏');
  }

  Future<void> _test() async {
    if (!await NotificationService.instance.requestPermission()) {
      _toast('通知没打开：到系统设置里允许本 app 发通知');
      await _refresh();
      return;
    }
    _toast(await CarBt.testNotify() ? '已弹出一条，点它看看会不会到停车记录页' : '弹不出来，请检查通知权限');
  }

  @override
  Widget build(BuildContext context) {
    final chosen = _state.chosen;
    return Scaffold(
      appBar: AppBar(title: const Text(carBtScreenTitle)),
      body: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          _optionalNote(),
          const SizedBox(height: 12),
          Card(
            child: Padding(
              padding: const EdgeInsets.all(16),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Row(
                    children: [
                      Icon(Icons.bluetooth, color: c.accent),
                      const SizedBox(width: 10),
                      Expanded(
                        child: Text(_state.summary,
                            style: const TextStyle(
                                fontSize: 16, fontWeight: FontWeight.w600)),
                      ),
                    ],
                  ),
                  if (chosen) ...[
                    const SizedBox(height: 4),
                    Text(_state.addr,
                        style: TextStyle(color: c.muted, fontSize: 12)),
                  ],
                  const SizedBox(height: 12),
                  Row(
                    children: [
                      Expanded(
                        child: ElevatedButton(
                          onPressed: _busy ? null : _pick,
                          child: Text(chosen ? '换一个' : '选择'),
                        ),
                      ),
                      if (chosen) ...[
                        const SizedBox(width: 10),
                        OutlinedButton(
                            onPressed: _clear, child: const Text('清除')),
                      ],
                    ],
                  ),
                ],
              ),
            ),
          ),
          const SizedBox(height: 12),
          Text(
            '手机和车上的蓝牙一断开，几秒后手机会弹「$parkingNotifyTitle$parkingNotifyBody」，'
            '锁屏时会整屏弹出（亮屏时要允许「显示在其他应用上层」才会整屏），点「拍照 / 记楼层」就能记停车位。几秒内又连上就不弹。',
            style: TextStyle(color: c.muted, fontSize: 13, height: 1.5),
          ),
          if (!_notifyOk) ...[
            const SizedBox(height: 12),
            _hint(Icons.notifications_off_outlined, '通知没打开，停好车不会弹出来', '允许通知',
                _allowNotify),
          ],
          if (_notifyOk && !_fullOk) ...[
            const SizedBox(height: 12),
            _hint(Icons.fullscreen, '没开「全屏通知」，锁屏时只有一条小通知，不会整屏弹出', '去打开', CarBt.openFullScreenSettings),
          ],
          const SizedBox(height: 12),
          _hint(
            _overlayOk ? Icons.layers : Icons.layers_outlined,
            _overlayOk
                ? '已允许「显示在其他应用上层」：亮着屏在用 Grab 时，也会整屏弹出'
                : '亮着屏在用 Grab 等别的 app 时，系统只给顶部横幅。允许「显示在其他应用上层」后，会整屏盖上来',
            '去允许',
            CarBt.openOverlaySettings,
            ok: _overlayOk,
          ),
          const SizedBox(height: 12),
          _hint(
            _batteryOk ? Icons.battery_full : Icons.battery_alert,
            _batteryOk ? '电池已经是「不限制」，每次都会弹' : '要让它每次都弹出来，请把本 app 的电池设成「不限制」',
            '去电池设置',
            CarBt.openBatterySettings,
            ok: _batteryOk,
          ),
          const SizedBox(height: 12),
          OutlinedButton.icon(
            onPressed: _test,
            icon: const Icon(Icons.notifications_active_outlined),
            label: const Text('试一下通知'),
          ),
          const SizedBox(height: 8),
          OutlinedButton.icon(
            onPressed: _testLater,
            icon: const Icon(Icons.lock_clock_outlined),
            label: const Text('8 秒后试（锁屏试全屏；或留在 Grab 里试盖上来）'),
          ),
        ],
      ),
    );
  }

  /// 顶部说明：这是手机自己的蓝牙，可选。
  Widget _optionalNote() => Container(
        padding: const EdgeInsets.all(12),
        decoration: BoxDecoration(
          color: c.card,
          borderRadius: BorderRadius.circular(12),
          border: Border.all(color: c.border),
        ),
        child: Row(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Icon(Icons.info_outline, color: c.accent, size: 20),
            const SizedBox(width: 10),
            const Expanded(
              child: Text(carBtOptionalNote, style: TextStyle(fontSize: 13, height: 1.5)),
            ),
          ],
        ),
      );

  Widget _hint(IconData icon, String text, String action, VoidCallback onTap,
      {bool ok = false}) {
    final color = ok ? c.success : c.warn;
    return Container(
      padding: const EdgeInsets.fromLTRB(12, 8, 4, 8),
      decoration: BoxDecoration(
        color: c.card,
        borderRadius: BorderRadius.circular(12),
        border: Border.all(color: c.border),
      ),
      child: Row(
        children: [
          Icon(icon, color: color, size: 20),
          const SizedBox(width: 10),
          Expanded(child: Text(text, style: const TextStyle(fontSize: 13))),
          TextButton(onPressed: onTap, child: Text(action)),
        ],
      ),
    );
  }
}
