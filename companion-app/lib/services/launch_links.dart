import 'dart:async';

import 'package:flutter/services.dart';

import 'park_prompt.dart';

/// 从外面进来的「打开方式」：别的 app 分享过来的文字，或者点了停车通知
/// （手机自己的上车蓝牙通知、车机经 ntfy 推来的 `bezza://parking?at=…`、后台兜底的本地通知）。
class LaunchEvent {
  const LaunchEvent({this.sharedText, this.route, this.parkAt = 0});

  /// 分享进来的文字（Google 地图的链接、地名…）。
  final String? sharedText;

  /// 要直接打开的页面，目前只有 [parkingRoute]。
  final String? route;

  static const parkingRoute = 'parking';

  /// 停车链接带的时间（那次蓝牙断开 / 停车的毫秒），0 = 没带。用来去重。
  final int parkAt;

  bool get isEmpty => sharedText == null && route == null;

  static LaunchEvent fromMap(dynamic m) {
    if (m is! Map) return const LaunchEvent();
    String? str(dynamic v) {
      if (v is! String) return null;
      final t = v.trim();
      return t.isEmpty ? null : t;
    }

    // 深链接（ntfy 的 Click、本地通知的 payload）：原生原样交过来，这里解析
    final at = parseParkingLink(str(m['link']));
    if (at != null) {
      return LaunchEvent(sharedText: str(m['shared']), route: parkingRoute, parkAt: at);
    }
    return LaunchEvent(sharedText: str(m['shared']), route: str(m['route']));
  }
}

/// 和 MainActivity 之间的通道。原生那边把还没处理的分享 / 通知记着，
/// 这里 [take] 取走一次就清掉；app 开着时又来新的，[changes] 会响一下。
class LaunchLinks {
  LaunchLinks._();

  static const _channel = MethodChannel('com.bezza.dash.companion/launch');
  static final _changes = StreamController<void>.broadcast();
  static bool _wired = false;

  static Stream<void> get changes {
    if (!_wired) {
      _wired = true;
      _channel.setMethodCallHandler((call) async {
        if (call.method == 'changed') _changes.add(null);
      });
    }
    return _changes.stream;
  }

  static Future<LaunchEvent> take() async {
    try {
      return LaunchEvent.fromMap(await _channel.invokeMethod<dynamic>('take'));
    } catch (_) {
      return const LaunchEvent();
    }
  }

  /// app 私有目录（停车照片放这里）；拿不到回 null。
  static Future<String?> filesDir() async {
    try {
      return await _channel.invokeMethod<String>('filesDir');
    } catch (_) {
      return null;
    }
  }
}
