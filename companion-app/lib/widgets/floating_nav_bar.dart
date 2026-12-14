import 'package:flutter/material.dart';

import '../theme/app_theme.dart';
import '../theme/glass.dart';

class FloatingNavItem {
  const FloatingNavItem({
    required this.icon,
    required this.label,
    this.primary = false,
  });

  final IconData icon;

  /// 读屏和长按提示用的名字（图标下面不显示文字）。
  final String label;

  /// 中间那个高亮的白色圆形按钮。
  final bool primary;
}

/// 底部悬浮的圆角玻璃导航条。每个图标的点击区域都是 48dp 以上。
class FloatingNavBar extends StatelessWidget {
  const FloatingNavBar({
    super.key,
    required this.items,
    required this.currentIndex,
    required this.onTap,
  });

  final List<FloatingNavItem> items;
  final int currentIndex;
  final ValueChanged<int> onTap;

  static const double height = 60;

  @override
  Widget build(BuildContext context) {
    return ConstrainedBox(
      constraints: const BoxConstraints(maxWidth: 360),
      child: GlassCard(
        radius: 30,
        sigma: 18,
        padding: const EdgeInsets.symmetric(horizontal: 6),
        child: SizedBox(
          height: height - 2,
          child: Row(
            mainAxisAlignment: MainAxisAlignment.spaceAround,
            children: [
              for (var i = 0; i < items.length; i++)
                _NavButton(
                  item: items[i],
                  selected: i == currentIndex,
                  onTap: () => onTap(i),
                ),
            ],
          ),
        ),
      ),
    );
  }
}

class _NavButton extends StatelessWidget {
  const _NavButton({
    required this.item,
    required this.selected,
    required this.onTap,
  });

  final FloatingNavItem item;
  final bool selected;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final c = context.appColors;
    final dark = Theme.of(context).brightness == Brightness.dark;
    final onSurface = Theme.of(context).colorScheme.onSurface;

    final Widget face;
    if (item.primary) {
      face = Container(
        width: 44,
        height: 44,
        decoration: BoxDecoration(
          color: dark ? Colors.white : c.accent,
          shape: BoxShape.circle,
        ),
        child: Icon(item.icon,
            size: 22, color: dark ? const Color(0xFF111111) : c.onAccent),
      );
    } else {
      face = Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          Icon(item.icon, size: 23, color: selected ? onSurface : c.muted),
          const SizedBox(height: 4),
          Container(
            width: 4,
            height: 4,
            decoration: BoxDecoration(
              color: selected ? c.gradientEnd : Colors.transparent,
              shape: BoxShape.circle,
            ),
          ),
        ],
      );
    }

    return Semantics(
      label: item.label,
      button: true,
      selected: selected,
      excludeSemantics: true,
      child: Tooltip(
        message: item.label,
        child: InkResponse(
          onTap: onTap,
          radius: 28,
          child: SizedBox(width: 50, height: 52, child: Center(child: face)),
        ),
      ),
    );
  }
}
