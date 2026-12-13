import 'package:flutter/material.dart';

import '../services/cache_status.dart';
import '../theme/app_theme.dart';

/// Small "离线 · 显示上次的数据" tag in the top-left corner, shown while the
/// pages are running on cached data only. Never blocks touches.
class OfflineBadge extends StatelessWidget {
  const OfflineBadge({super.key, required this.child});

  final Widget? child;

  @override
  Widget build(BuildContext context) {
    return Stack(
      textDirection: TextDirection.ltr,
      children: [
        if (child != null) Positioned.fill(child: child!),
        Positioned(
          left: 10,
          top: MediaQuery.of(context).padding.top + 4,
          child: IgnorePointer(
            child: ValueListenableBuilder<bool>(
              valueListenable: CacheStatus.instance.offline,
              builder: (context, offline, _) => AnimatedOpacity(
                opacity: offline ? 1 : 0,
                duration: const Duration(milliseconds: 250),
                child: const _Tag(),
              ),
            ),
          ),
        ),
      ],
    );
  }
}

class _Tag extends StatelessWidget {
  const _Tag();

  @override
  Widget build(BuildContext context) {
    final c = context.appColors;
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
      decoration: BoxDecoration(
        color: Color.alphaBlend(c.warn.withOpacity(0.16),
            Theme.of(context).scaffoldBackgroundColor),
        borderRadius: BorderRadius.circular(10),
        border: Border.all(color: c.warn.withOpacity(0.5)),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        textDirection: TextDirection.ltr,
        children: [
          Icon(Icons.cloud_off, size: 12, color: c.warn),
          const SizedBox(width: 4),
          Text(
            '离线 · 显示上次的数据',
            textDirection: TextDirection.ltr,
            style: TextStyle(
              color: c.warn,
              fontSize: 11,
              fontWeight: FontWeight.w600,
              decoration: TextDecoration.none,
            ),
          ),
        ],
      ),
    );
  }
}
