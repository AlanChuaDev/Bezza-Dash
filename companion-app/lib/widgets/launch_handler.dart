import 'dart:async';

import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../screens/find_car_screen.dart';
import '../screens/shared_place_screen.dart';
import '../services/firestore_service.dart';
import '../services/launch_links.dart';
import '../services/park_prompt.dart';

/// 包在首页外面：别的 app 分享地点进来、或者点了「已停好车？」通知（含 bezza://parking 深链接），
/// 就在这里打开对应的页面。冷启动（[LaunchLinks.take]）和 app 已经开着
/// （[LaunchLinks.changes]）走同一条路。没登录时不在树里，原生那边会一直留着等。
class LaunchHandler extends StatefulWidget {
  const LaunchHandler({super.key, required this.child});

  final Widget child;

  @override
  State<LaunchHandler> createState() => _LaunchHandlerState();
}

class _LaunchHandlerState extends State<LaunchHandler> {
  StreamSubscription<void>? _sub;

  @override
  void initState() {
    super.initState();
    _sub = LaunchLinks.changes.listen((_) => _check());
    WidgetsBinding.instance.addPostFrameCallback((_) => _check());
  }

  @override
  void dispose() {
    _sub?.cancel();
    super.dispose();
  }

  Future<void> _check() async {
    final e = await LaunchLinks.take();
    if (!mounted || e.isEmpty) return;
    final Widget page;
    if (e.sharedText != null) {
      page = SharedPlaceScreen(text: e.sharedText!);
    } else if (e.route == LaunchEvent.parkingRoute) {
      page = const FindCarScreen();
      // 点开了这次停车的提醒：后台兜底就不再补一条
      if (e.parkAt > 0) unawaited(ParkPromptStore.markLinkOpened(e.parkAt));
    } else {
      return;
    }
    final fs = context.read<FirestoreService>();
    final nav = Navigator.of(context);
    nav.popUntil((r) => r.isFirst); // 回到首页再开，免得同一页叠好几层
    nav.push(MaterialPageRoute<void>(
      builder: (_) => Provider<FirestoreService>.value(value: fs, child: page),
    ));
  }

  @override
  Widget build(BuildContext context) => widget.child;
}
