import 'package:flutter/services.dart';

/// 「上车蓝牙」的纯逻辑（和车机的 carbt.js / CarBt.java 同一套规矩）：
/// 选一个每次上车都会连上的蓝牙；它断开超过 [carBtGrace] 还没连回来 = 停好车了。
/// app 关着的时候真正做判断的是原生的 CarBtLogic.kt，两边写法一样，这里的由单测看着。
const carBtGrace = Duration(seconds: 3);

/// 闹钟可能早到一点点，差这么多以内都算到点。
const carBtSlack = Duration(seconds: 1);

const parkingNotifyTitle = '已停好车？';
const parkingNotifyBody = '点这里记录停车位置';

/// 蓝牙地址比较：不分大小写，空的永远不相等。
bool sameBtAddress(String? a, String? b) {
  final x = (a ?? '').trim().toUpperCase();
  final y = (b ?? '').trim().toUpperCase();
  return x.isNotEmpty && x == y;
}

/// 到点了（[now]），要不要弹「已停好车？」。
/// · 没选设备、又连上了：不弹。
/// · [alarmOffAt]（排这个闹钟的那次断开）不是最后一次断开：中间抖过，等新的闹钟。
/// · 这次断开已经弹过（[handledOffAt]）：不重复。
/// · 还没到 [grace]：不弹。
bool shouldNotifyParked({
  required String chosen,
  required bool on,
  required int offAt,
  required int alarmOffAt,
  required int handledOffAt,
  required int now,
  Duration grace = carBtGrace,
  Duration slack = carBtSlack,
}) {
  if (chosen.trim().isEmpty || on) return false;
  if (offAt <= 0 || offAt != alarmOffAt) return false;
  if (offAt <= handledOffAt) return false;
  return now - offAt >= grace.inMilliseconds - slack.inMilliseconds;
}

class BtDevice {
  const BtDevice({required this.name, required this.addr});
  final String name;
  final String addr;

  String get label => name.isEmpty ? '未命名' : name;

  /// 原生回来的清单 → 干净的、按名字排好的清单（没有地址的丢掉，重复的只留一个）。
  static List<BtDevice> listFrom(dynamic raw) {
    if (raw is! List) return const [];
    final out = <BtDevice>[];
    for (final e in raw) {
      if (e is! Map) continue;
      final addr = (e['addr'] ?? '').toString().trim();
      if (addr.isEmpty || out.any((d) => sameBtAddress(d.addr, addr))) continue;
      out.add(BtDevice(name: (e['name'] ?? '').toString().trim(), addr: addr));
    }
    out.sort((a, b) => a.label.toLowerCase().compareTo(b.label.toLowerCase()));
    return out;
  }
}

/// 原生记下的状态（和车机的 carBtState 同样的栏位）。
class CarBtState {
  const CarBtState({
    this.addr = '',
    this.name = '',
    this.on = false,
    this.onAt = 0,
    this.offAt = 0,
    this.known = false,
  });

  final String addr;
  final String name;
  final bool on;
  final int onAt;
  final int offAt;
  final bool known;

  bool get chosen => addr.isNotEmpty;

  static CarBtState fromMap(dynamic m) {
    if (m is! Map) return const CarBtState();
    int ms(dynamic v) => v is num ? v.toInt() : 0;
    return CarBtState(
      addr: (m['addr'] ?? '').toString(),
      name: (m['name'] ?? '').toString(),
      on: m['on'] == true,
      onAt: ms(m['onAt']),
      offAt: ms(m['offAt']),
      known: m['known'] == true,
    );
  }

  /// 设置页上那一行字。
  String get summary {
    if (!chosen) return '还没选';
    final n = name.isEmpty ? '未命名' : name;
    if (!known) return n;
    return on ? '$n · 在车上' : '$n · 不在车上';
  }
}

/// 和原生 CarBtChannel.kt 之间的通道。
class CarBt {
  CarBt._();

  static const _channel = MethodChannel('com.bezza.dash.companion/carbt');

  static Future<T?> _call<T>(String method, [dynamic args]) async {
    try {
      return await _channel.invokeMethod<T>(method, args);
    } catch (_) {
      return null;
    }
  }

  static Future<CarBtState> state() async =>
      CarBtState.fromMap(await _call<dynamic>('state'));

  /// 选好 / 清掉（[addr] 空 = 清掉）。防抖时间和通知的字也一起交给原生。
  static Future<void> choose(String addr, String name) => _call<void>('set', {
        'addr': addr,
        'name': name,
        'graceMs': carBtGrace.inMilliseconds,
        'title': parkingNotifyTitle,
        'body': parkingNotifyBody,
      });

  static Future<void> clear() => choose('', '');

  /// 有没有「附近的设备」权限（Android 12+；旧系统一直有）。
  static Future<bool> hasPermission() async =>
      await _call<bool>('hasPermission') ?? false;

  /// 弹系统的权限框，回有没有给。
  static Future<bool> requestPermission() async =>
      await _call<bool>('requestPermission') ?? false;

  static Future<bool> bluetoothOn() async => await _call<bool>('btOn') ?? false;

  /// 已配对的（不含纯 BLE 的手环之类）。
  static Future<List<BtDevice>> bondedDevices() async =>
      BtDevice.listFrom(await _call<dynamic>('devices'));

  static Future<bool> batteryUnrestricted() async =>
      await _call<bool>('batteryUnrestricted') ?? false;

  /// 能不能全屏弹出（Android 14 起要在系统里允许「全屏通知」）。
  static Future<bool> canFullScreen() async =>
      await _call<bool>('canFullScreen') ?? true;

  /// 能不能在别的 app（Grab）上层弹窗（系统里的「显示在其他应用上层」）。
  static Future<bool> canOverlay() async => await _call<bool>('canOverlay') ?? true;

  static Future<void> openOverlaySettings() => _call<void>('openOverlay');

  static Future<void> openFullScreenSettings() => _call<void>('openFullScreen');

  static Future<void> openBatterySettings() => _call<void>('openBattery');
  static Future<void> openBluetoothSettings() => _call<void>('openBluetooth');

  /// 马上弹一次停车通知，用来试通知和「点进去」对不对。回有没有弹出来。
  static Future<bool> testNotify({int delayMs = 0}) async =>
      await _call<bool>('testNotify', {'delayMs': delayMs}) ?? false;
}
