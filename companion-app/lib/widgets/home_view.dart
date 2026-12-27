import 'package:flutter/material.dart';

import '../models/car_profile.dart';
import '../theme/app_theme.dart';
import '../theme/glass.dart';
import 'avatar_view.dart';
import 'floating_nav_bar.dart';

/// 「早上好 / 下午好 / 晚上好」。
String greetingFor(DateTime now) {
  final h = now.hour;
  if (h >= 5 && h < 12) return '早上好';
  if (h >= 12 && h < 18) return '下午好';
  return '晚上好';
}

/// 状态的轻重，决定文字颜色。
enum HomeTone { normal, good, warn, bad, muted }

/// 首页 2×2 小卡里的一格。
class HomeTile {
  const HomeTile({
    required this.value,
    required this.sub,
    this.tone = HomeTone.normal,
    this.subTone = HomeTone.muted,
    this.progress,
  });

  final String value;
  final String sub;
  final HomeTone tone;
  final HomeTone subTone;

  /// 0..1，只有续航那格有（油量进度条）。
  final double? progress;
}

/// 首页要显示的全部内容（已经算好的文字）。
class HomeData {
  const HomeData({
    required this.greeting,
    required this.profile,
    required this.connLabel,
    required this.connTone,
    this.connHint,
    required this.locText,
    this.locTone = HomeTone.normal,
    this.hasLocation = false,
    required this.range,
    required this.maintenance,
    required this.tire,
    required this.fuel,
    this.odo,
  });

  final String greeting;
  final CarProfile profile;

  /// 药丸上的短字：车机在线 / 车机离线 / 未连接。
  final String connLabel;
  final HomeTone connTone;

  /// 车机不在线时，标题下面的一行说明（「车机离线 · 上次 12 分钟前」）。
  final String? connHint;

  final String locText;
  final HomeTone locTone;
  final bool hasLocation;

  final HomeTile range;
  final HomeTile maintenance;
  final HomeTile tire;
  final HomeTile fuel;

  /// 总里程（跟仪表对得上）；null = 不显示这一格。
  final HomeTile? odo;
}

/// 悬浮导航条上的 5 个位置。
enum HomeNav { home, findCar, navigate, trips, more }

Color _toneColor(BuildContext context, HomeTone t) {
  final c = context.appColors;
  switch (t) {
    case HomeTone.normal:
      return Theme.of(context).colorScheme.onSurface;
    case HomeTone.good:
      return c.success;
    case HomeTone.warn:
      return c.warn;
    case HomeTone.bad:
      return c.danger;
    case HomeTone.muted:
      return c.muted;
  }
}

/// 首页的界面（不碰数据库，所以可以直接做 widget 测试）。
class HomeView extends StatelessWidget {
  const HomeView({
    super.key,
    required this.data,
    required this.onProfile,
    required this.onReminders,
    required this.onFindCar,
    required this.onRange,
    required this.onMaintenance,
    required this.onTire,
    required this.onFuel,
    required this.onNav,
    this.onAddFuel,
    this.onOdo,
  });

  final HomeData data;
  final VoidCallback onProfile;
  final VoidCallback onReminders;
  final VoidCallback onFindCar;
  final VoidCallback onRange;
  final VoidCallback onMaintenance;
  final VoidCallback onTire;
  final VoidCallback onFuel;
  final ValueChanged<HomeNav> onNav;

  /// 「本月加油」格子右上角的 +：直接打开「记一笔加油」。
  final VoidCallback? onAddFuel;

  /// 点「总里程」那格：对准总里程。
  final VoidCallback? onOdo;

  static const _navItems = [
    FloatingNavItem(icon: Icons.home_rounded, label: '首页'),
    FloatingNavItem(icon: Icons.my_location, label: '找车'),
    FloatingNavItem(icon: Icons.navigation_rounded, label: '导航', primary: true),
    FloatingNavItem(icon: Icons.insights, label: '行程'),
    FloatingNavItem(icon: Icons.apps_rounded, label: '更多'),
  ];

  @override
  Widget build(BuildContext context) {
    final bottomInset = MediaQuery.of(context).padding.bottom;
    return AuroraScaffold(
      body: SafeArea(
        bottom: false,
        child: Stack(
          children: [
            ListView(
              padding: EdgeInsets.fromLTRB(
                  16, 28, 16, bottomInset + FloatingNavBar.height + 40),
              children: [
                _header(context),
                if (data.connHint != null) ...[
                  const SizedBox(height: 10),
                  _connHint(context),
                ],
                const SizedBox(height: 14),
                _hero(context),
                const SizedBox(height: 10),
                _row(
                  _tile(context, '续航', Icons.local_gas_station, data.range,
                      onRange),
                  _tile(context, '下次保养', Icons.build, data.maintenance,
                      onMaintenance),
                ),
                const SizedBox(height: 10),
                _row(
                  _tile(
                      context, '胎压（psi）', Icons.tire_repair, data.tire, onTire),
                  _tile(context, '本月加油', Icons.receipt_long, data.fuel, onFuel,
                      onAdd: onAddFuel),
                ),
                if (data.odo != null) ...[
                  const SizedBox(height: 10),
                  _tile(context, '总里程（仪表 ODO）', Icons.speed, data.odo!,
                      onOdo ?? () {}),
                ],
              ],
            ),
            Positioned(
              left: 24,
              right: 24,
              bottom: bottomInset + 14,
              child: Center(
                child: FloatingNavBar(
                  items: _navItems,
                  currentIndex: HomeNav.home.index,
                  onTap: (i) => onNav(HomeNav.values[i]),
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }

  Widget _header(BuildContext context) {
    final c = context.appColors;
    final onSurface = Theme.of(context).colorScheme.onSurface;
    return Row(
      children: [
        Expanded(
          child: InkWell(
            borderRadius: BorderRadius.circular(16),
            onTap: onProfile,
            child: ConstrainedBox(
              constraints: const BoxConstraints(minHeight: 48),
              child: Row(
                children: [
                  AvatarView.profile(data.profile, size: 42),
                  const SizedBox(width: 10),
                  Expanded(
                    child: Column(
                      mainAxisSize: MainAxisSize.min,
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(data.greeting,
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                            style: TextStyle(color: c.muted, fontSize: 12)),
                        Text(
                          data.profile.name == CarProfile.defaultName
                              ? '我的车'
                              : data.profile.name,
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: TextStyle(
                              color: onSurface,
                              fontSize: 20,
                              fontWeight: FontWeight.w700),
                        ),
                      ],
                    ),
                  ),
                ],
              ),
            ),
          ),
        ),
        const SizedBox(width: 8),
        GlassPill(
            label: data.connLabel,
            dotColor: _toneColor(context, data.connTone)),
        IconButton(
          tooltip: '提醒设置',
          icon: Icon(Icons.notifications_outlined, color: onSurface),
          onPressed: onReminders,
        ),
      ],
    );
  }

  Widget _connHint(BuildContext context) {
    final col = _toneColor(context, data.connTone);
    return Row(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Padding(
          padding: const EdgeInsets.only(top: 1),
          child: Icon(Icons.cloud_off_outlined, size: 15, color: col),
        ),
        const SizedBox(width: 6),
        Expanded(
          child: Text(data.connHint!,
              style: TextStyle(color: col, fontSize: 12.5)),
        ),
      ],
    );
  }

  Widget _hero(BuildContext context) {
    final c = context.appColors;
    return GlassCard(
      radius: 22,
      onTap: onFindCar,
      semanticLabel: '车在哪',
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Icon(Icons.local_parking, size: 15, color: c.muted),
              const SizedBox(width: 5),
              Expanded(
                child:
                    Text('车在哪', style: TextStyle(color: c.muted, fontSize: 12)),
              ),
              Icon(Icons.chevron_right, size: 18, color: c.muted),
            ],
          ),
          const SizedBox(height: 4),
          Text(
            data.locText,
            maxLines: 2,
            overflow: TextOverflow.ellipsis,
            style: TextStyle(
                color: _toneColor(context, data.locTone),
                fontSize: 17,
                fontWeight: FontWeight.w700,
                height: 1.25),
          ),
          const SizedBox(height: 10),
          ClipRRect(
            borderRadius: BorderRadius.circular(14),
            child: SizedBox(
              height: 78,
              width: double.infinity,
              child: CustomPaint(
                painter: _MapThumbPainter(showDot: data.hasLocation),
              ),
            ),
          ),
        ],
      ),
    );
  }

  Widget _row(Widget a, Widget b) => IntrinsicHeight(
        child: Row(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Expanded(child: a),
            const SizedBox(width: 10),
            Expanded(child: b),
          ],
        ),
      );

  Widget _tile(BuildContext context, String label, IconData icon, HomeTile t,
      VoidCallback onTap,
      {VoidCallback? onAdd}) {
    final c = context.appColors;
    final card = GlassCard(
      radius: 18,
      padding: const EdgeInsets.all(12),
      onTap: onTap,
      semanticLabel: label,
      child: ConstrainedBox(
        constraints: const BoxConstraints(minHeight: 86),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                Icon(icon, size: 14, color: c.muted),
                const SizedBox(width: 5),
                Expanded(
                  child: Text(label,
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: TextStyle(color: c.muted, fontSize: 12)),
                ),
              ],
            ),
            const SizedBox(height: 4),
            FittedBox(
              fit: BoxFit.scaleDown,
              alignment: Alignment.centerLeft,
              child: Text(
                t.value,
                maxLines: 1,
                style: TextStyle(
                    color: _toneColor(context, t.tone),
                    fontSize: 23,
                    fontWeight: FontWeight.w700),
              ),
            ),
            const SizedBox(height: 2),
            Text(
              t.sub,
              maxLines: 2,
              overflow: TextOverflow.ellipsis,
              style: TextStyle(
                  color: _toneColor(context, t.subTone),
                  fontSize: 11.5,
                  height: 1.3),
            ),
            if (t.progress != null) ...[
              const SizedBox(height: 8),
              GradientBar(value: t.progress),
            ],
          ],
        ),
      ),
    );
    if (onAdd == null) return card;
    return Stack(
      children: [
        card,
        Positioned(
          right: 2,
          top: 2,
          child: Semantics(
            button: true,
            label: '记一笔加油',
            child: GestureDetector(
              behavior: HitTestBehavior.opaque,
              onTap: onAdd,
              child: Container(
                margin: const EdgeInsets.all(8),
                width: 34,
                height: 34,
                decoration: BoxDecoration(
                  shape: BoxShape.circle,
                  gradient: LinearGradient(
                      colors: [c.gradientStart, c.gradientEnd]),
                ),
                child: const Icon(Icons.add, size: 22, color: Colors.black87),
              ),
            ),
          ),
        ),
      ],
    );
  }
}

/// 「车在哪」卡片里的地图小图：只是示意（深蓝底 + 街道线 + 一个发光的点），
/// 不下载地图。点卡片进「找车」页才是真地图。
class _MapThumbPainter extends CustomPainter {
  const _MapThumbPainter({required this.showDot});

  final bool showDot;

  @override
  void paint(Canvas canvas, Size size) {
    final rect = Offset.zero & size;
    canvas.drawRect(
      rect,
      Paint()
        ..shader = const LinearGradient(
          begin: Alignment.topLeft,
          end: Alignment.bottomRight,
          colors: [Color(0xFF25306A), Color(0xFF1A2150)],
        ).createShader(rect),
    );
    final line = Paint()
      ..color = const Color(0x14FFFFFF)
      ..strokeWidth = 1;
    for (var x = -size.height; x < size.width + size.height; x += 23) {
      canvas.drawLine(
          Offset(x, 0), Offset(x - size.height * 0.18, size.height), line);
    }
    for (var y = 6.0; y < size.height + 20; y += 19) {
      canvas.drawLine(
          Offset(0, y), Offset(size.width, y - size.width * 0.17), line);
    }
    if (!showDot) return;
    final p = Offset(size.width * 0.48, size.height * 0.46);
    canvas.drawCircle(
        p,
        18,
        Paint()
          ..shader = const RadialGradient(
            colors: [Color(0x66FFFFFF), Color(0x00FFFFFF)],
          ).createShader(Rect.fromCircle(center: p, radius: 18)));
    canvas.drawCircle(p, 11, Paint()..color = const Color(0x40FFFFFF));
    canvas.drawCircle(p, 6, Paint()..color = Colors.white);
  }

  @override
  bool shouldRepaint(_MapThumbPainter old) => old.showDot != showDot;
}
