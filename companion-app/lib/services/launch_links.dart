import 'dart:async';

import 'package:flutter/services.dart';

/// 从外面进来的「打开方式」：别的 app 分享过来的文字，或者点了停车通知。
class LaunchEvent {
  const LaunchEvent({this.sharedText, this.route});

  /// 分享进来的文字（Google 地图的链接、地名…）。
  final String? sharedText;

  /// 要直接打开的页面，目前只有 [parkingRoute]。
  final String? route;

  static const parkingRoute = 'parking';

  bool get isEmpty => sharedText == null && route == null;

  static LaunchEvent fromMap(dynamic m) {
    if (m is! Map) return const LaunchEvent();
    String? str(dynamic v) {
      if (v is! String) return null;
      final t = v.trim();
      return t.isEmpty ? null : t;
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
