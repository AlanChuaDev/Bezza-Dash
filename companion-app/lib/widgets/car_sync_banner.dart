import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../services/car_bell.dart';
import '../services/firestore_service.dart';
import '../theme/app_theme.dart';

/// 顶部中间的小条：「同步中…」；车机没回应时「车机没回应，显示 X 点的资料」，3 秒后收起。不挡触摸。
class CarSyncBanner extends StatelessWidget {
  const CarSyncBanner({super.key, required this.child});

  final Widget? child;

  @override
  Widget build(BuildContext context) {
    return Stack(
      textDirection: TextDirection.ltr,
      children: [
        if (child != null) Positioned.fill(child: child!),
        Positioned(
          left: 0,
          right: 0,
          top: MediaQuery.of(context).padding.top + 4,
          child: IgnorePointer(
            child: Center(
              child: ValueListenableBuilder<CarSyncState>(
                valueListenable: CarBell.instance.state,
                builder: (context, s, _) => AnimatedOpacity(
                  opacity: s == CarSyncState.idle ? 0 : 1,
                  duration: const Duration(milliseconds: 250),
                  child: _Pill(state: s),
                ),
              ),
            ),
          ),
        ),
      ],
    );
  }
}

class _Pill extends StatelessWidget {
  const _Pill({required this.state});

  final CarSyncState state;

  String _text() {
    if (state != CarSyncState.noReply) return '同步中…';
    final t = CarBell.instance.lastAck;
    if (t == null) return '车机没回应，显示上次的资料';
    String two(int n) => n.toString().padLeft(2, '0');
    final now = DateTime.now();
    final day = t.year == now.year && t.month == now.month && t.day == now.day ? '' : '${t.month}/${t.day} ';
    return '车机没回应，显示 $day${two(t.hour)}:${two(t.minute)} 的资料';
  }

  @override
  Widget build(BuildContext context) {
    final c = context.appColors;
    final color = state == CarSyncState.noReply ? c.warn : Theme.of(context).colorScheme.primary;
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
      decoration: BoxDecoration(
        color: Color.alphaBlend(color.withOpacity(0.16), Theme.of(context).scaffoldBackgroundColor),
        borderRadius: BorderRadius.circular(12),
        border: Border.all(color: color.withOpacity(0.5)),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        textDirection: TextDirection.ltr,
        children: [
          if (state == CarSyncState.syncing)
            SizedBox(width: 10, height: 10, child: CircularProgressIndicator(strokeWidth: 1.6, color: color))
          else
            Icon(Icons.sync_problem, size: 12, color: color),
          const SizedBox(width: 6),
          Text(
            _text(),
            textDirection: TextDirection.ltr,
            style: TextStyle(color: color, fontSize: 11, fontWeight: FontWeight.w600, decoration: TextDecoration.none),
          ),
        ],
      ),
    );
  }
}

/// 打开 app、或从背景回到前台时，请车机传一次最新的资料（30 秒内不重复）。
class CarSyncOnOpen extends StatefulWidget {
  const CarSyncOnOpen({super.key, required this.child});

  final Widget child;

  @override
  State<CarSyncOnOpen> createState() => _CarSyncOnOpenState();
}

class _CarSyncOnOpenState extends State<CarSyncOnOpen> with WidgetsBindingObserver {
  DateTime? _last;

  void _sync() {
    final now = DateTime.now();
    if (_last != null && now.difference(_last!) < const Duration(seconds: 30)) return;
    _last = now;
    CarBell.instance.openSync(context.read<FirestoreService>().vehicleId);
  }

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (mounted) _sync();
    });
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState s) {
    if (s == AppLifecycleState.resumed && mounted) _sync();
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => widget.child;
}
