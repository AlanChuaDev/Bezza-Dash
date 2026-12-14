import 'dart:ui' show ImageFilter;

import 'package:flutter/material.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'app_theme.dart';

/// 「夜空极光」的玻璃组件：背景光晕、磨砂卡片、药丸、渐变进度条。
/// 悬浮导航条在 widgets/floating_nav_bar.dart。

/// 「减少模糊效果」开关（存在手机上）。打开后所有 [GlassCard] 不再做背景模糊，
/// 只留半透明填充——旧手机会顺很多。
class GlassSettings {
  GlassSettings._();

  static final GlassSettings instance = GlassSettings._();
  static const prefsKey = 'ui_reduce_blur';

  final ValueNotifier<bool> reduceBlur = ValueNotifier<bool>(false);

  Future<void> load() async {
    try {
      final p = await SharedPreferences.getInstance();
      reduceBlur.value = p.getBool(prefsKey) ?? false;
    } catch (_) {
      // 读不到就用默认（不减少）
    }
  }

  Future<void> setReduceBlur(bool value) async {
    reduceBlur.value = value;
    try {
      final p = await SharedPreferences.getInstance();
      await p.setBool(prefsKey, value);
    } catch (_) {
      // 存不了也不影响这次使用
    }
  }
}

/// 深色底 + 三团彩色光晕。光晕是画出来的径向渐变（不是实时模糊），
/// 外面包了 RepaintBoundary，画一次就缓存住。浅色主题下只是普通底色。
class AuroraBackground extends StatelessWidget {
  const AuroraBackground({super.key, this.child});

  final Widget? child;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final base = theme.scaffoldBackgroundColor;
    if (theme.brightness != Brightness.dark) {
      return ColoredBox(color: base, child: child);
    }
    return Stack(
      fit: StackFit.expand,
      children: [
        RepaintBoundary(
          child: CustomPaint(painter: _AuroraPainter(base), isComplex: true),
        ),
        if (child != null) child!,
      ],
    );
  }
}

class _AuroraPainter extends CustomPainter {
  const _AuroraPainter(this.base);

  final Color base;

  static const _purple = Color(0xFF6D4AFF);
  static const _cyan = Color(0xFF17B6FF);
  static const _pink = Color(0xFFFF4FA3);

  @override
  void paint(Canvas canvas, Size size) {
    final rect = Offset.zero & size;
    canvas.drawRect(rect, Paint()..color = base);
    void blob(Color color, double fx, double fy, double fr, double alpha) {
      final center = Offset(size.width * fx, size.height * fy);
      final radius = size.width * fr;
      final shader = RadialGradient(
        colors: [
          color.withOpacity(alpha),
          color.withOpacity(alpha * 0.55),
          color.withOpacity(alpha * 0.16),
          color.withOpacity(0),
        ],
        stops: const [0, 0.4, 0.75, 1],
      ).createShader(Rect.fromCircle(center: center, radius: radius));
      canvas.drawCircle(center, radius, Paint()..shader = shader);
    }

    blob(_purple, 0.16, 0.22, 0.72, 0.62);
    blob(_cyan, 0.95, 0.56, 0.66, 0.42);
    blob(_pink, 0.38, 0.97, 0.66, 0.38);
  }

  @override
  bool shouldRepaint(_AuroraPainter old) => old.base != base;
}

/// 每个页面用它代替 Scaffold：极光背景 + 透明的 Scaffold。
/// 页面自己带背景，所以页面切换动画时不会透出上一页。
class AuroraScaffold extends StatelessWidget {
  const AuroraScaffold({
    super.key,
    this.appBar,
    this.body,
    this.floatingActionButton,
    this.floatingActionButtonLocation,
    this.bottomNavigationBar,
    this.resizeToAvoidBottomInset,
    this.extendBody = false,
  });

  final PreferredSizeWidget? appBar;
  final Widget? body;
  final Widget? floatingActionButton;
  final FloatingActionButtonLocation? floatingActionButtonLocation;
  final Widget? bottomNavigationBar;
  final bool? resizeToAvoidBottomInset;
  final bool extendBody;

  @override
  Widget build(BuildContext context) {
    return AuroraBackground(
      child: Scaffold(
        backgroundColor: Colors.transparent,
        appBar: appBar,
        body: body,
        floatingActionButton: floatingActionButton,
        floatingActionButtonLocation: floatingActionButtonLocation,
        bottomNavigationBar: bottomNavigationBar,
        resizeToAvoidBottomInset: resizeToAvoidBottomInset,
        extendBody: extendBody,
      ),
    );
  }
}

/// 磨砂玻璃卡片：白色半透明填充 + 1px 浅描边 + 背景模糊。
///
/// 模糊很吃 GPU：列表里的每一行请用 `blur: false`（只留半透明填充），
/// 一屏上真正模糊的卡片控制在几张以内。「减少模糊效果」打开时全部不模糊。
class GlassCard extends StatelessWidget {
  const GlassCard({
    super.key,
    required this.child,
    this.padding = const EdgeInsets.all(14),
    this.margin,
    this.radius = 20,
    this.blur = true,
    this.sigma = 16,
    this.onTap,
    this.color,
    this.borderColor,
    this.semanticLabel,
  });

  final Widget child;
  final EdgeInsetsGeometry padding;
  final EdgeInsetsGeometry? margin;
  final double radius;

  /// false = 不做背景模糊（列表行、很小的标签）。
  final bool blur;
  final double sigma;
  final VoidCallback? onTap;

  /// 默认用主题的玻璃色。
  final Color? color;
  final Color? borderColor;
  final String? semanticLabel;

  @override
  Widget build(BuildContext context) {
    final c = context.appColors;
    final dark = Theme.of(context).brightness == Brightness.dark;
    final shape = RoundedRectangleBorder(
      borderRadius: BorderRadius.circular(radius),
      side: BorderSide(color: borderColor ?? c.glassBorder),
    );

    Widget surface(Color fill) {
      Widget content = Padding(padding: padding, child: child);
      if (onTap != null) {
        content = InkWell(onTap: onTap, customBorder: shape, child: content);
      }
      return Material(
        color: fill,
        shape: shape,
        clipBehavior: Clip.antiAlias,
        child: content,
      );
    }

    Widget card;
    if (!blur || !dark) {
      card = surface(color ?? c.glass);
    } else {
      card = ValueListenableBuilder<bool>(
        valueListenable: GlassSettings.instance.reduceBlur,
        builder: (context, reduce, _) {
          final fill = color ?? c.glass;
          if (reduce) return surface(fill);
          return ClipRRect(
            borderRadius: BorderRadius.circular(radius),
            child: BackdropFilter(
              filter: ImageFilter.blur(sigmaX: sigma, sigmaY: sigma),
              child: surface(fill),
            ),
          );
        },
      );
    }
    if (semanticLabel != null) {
      card = Semantics(
        label: semanticLabel,
        button: onTap != null,
        container: true,
        child: card,
      );
    }
    return margin == null ? card : Padding(padding: margin!, child: card);
  }
}

/// 小药丸标签（「● 车机在线」）。默认不模糊：太小了，模糊不值得。
class GlassPill extends StatelessWidget {
  const GlassPill({
    super.key,
    required this.label,
    this.dotColor,
    this.icon,
    this.onTap,
    this.blur = false,
  });

  final String label;
  final Color? dotColor;
  final IconData? icon;
  final VoidCallback? onTap;
  final bool blur;

  @override
  Widget build(BuildContext context) {
    final onSurface = Theme.of(context).colorScheme.onSurface;
    return GlassCard(
      radius: 99,
      blur: blur,
      onTap: onTap,
      padding: const EdgeInsets.symmetric(horizontal: 11, vertical: 7),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          if (dotColor != null) ...[
            Container(
              width: 7,
              height: 7,
              decoration:
                  BoxDecoration(color: dotColor, shape: BoxShape.circle),
            ),
            const SizedBox(width: 6),
          ],
          if (icon != null) ...[
            Icon(icon, size: 14, color: onSurface),
            const SizedBox(width: 5),
          ],
          Flexible(
            child: Text(
              label,
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              style: TextStyle(
                  color: onSurface,
                  fontSize: 11.5,
                  fontWeight: FontWeight.w600),
            ),
          ),
        ],
      ),
    );
  }
}

/// 紫 → 青 的渐变进度条。[value] 0..1；null = 没数据，只画底槽。
class GradientBar extends StatelessWidget {
  const GradientBar({super.key, required this.value, this.height = 4});

  final double? value;
  final double height;

  @override
  Widget build(BuildContext context) {
    final c = context.appColors;
    final v = (value ?? 0).clamp(0.0, 1.0);
    return ClipRRect(
      borderRadius: BorderRadius.circular(height / 2),
      child: SizedBox(
        height: height,
        width: double.infinity,
        child: ColoredBox(
          color: c.cardAlt,
          child: FractionallySizedBox(
            alignment: Alignment.centerLeft,
            widthFactor: v,
            child: DecoratedBox(
              decoration: BoxDecoration(
                borderRadius: BorderRadius.circular(height / 2),
                gradient:
                    LinearGradient(colors: [c.gradientStart, c.gradientEnd]),
              ),
            ),
          ),
        ),
      ),
    );
  }
}

/// 列表行 / 不需要模糊的面板用的玻璃外观（半透明填充 + 描边）。
BoxDecoration glassDecoration(BuildContext context, {double radius = 18}) {
  final c = context.appColors;
  return BoxDecoration(
    color: c.glass,
    borderRadius: BorderRadius.circular(radius),
    border: Border.all(color: c.glassBorder),
  );
}
