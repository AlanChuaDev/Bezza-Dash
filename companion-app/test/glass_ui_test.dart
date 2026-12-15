import 'package:bezza_companion/models/car_profile.dart';
import 'package:bezza_companion/theme/app_theme.dart';
import 'package:bezza_companion/theme/glass.dart';
import 'package:bezza_companion/widgets/floating_nav_bar.dart';
import 'package:bezza_companion/widgets/home_view.dart';
import 'package:flutter/material.dart';
import 'package:flutter/semantics.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';

Widget _app(Widget home, {double textScale = 1, ThemeData? theme}) => MaterialApp(
      theme: theme ?? buildDarkTheme(),
      builder: (context, child) => MediaQuery(
        data: MediaQuery.of(context).copyWith(textScaler: TextScaler.linear(textScale)),
        child: child!,
      ),
      home: home,
    );

HomeData _data({bool long = false}) => HomeData(
      greeting: '晚上好',
      profile: CarProfile(name: long ? '很长很长的名字啊' : '车主'),
      connLabel: long ? '车机离线' : '车机在线',
      connTone: long ? HomeTone.warn : HomeTone.good,
      connHint: long ? '车机离线 · 上次 3 天 12 小时前' : null,
      locText: long ? '离线 · 位置是 2 天 11 小时前的 · Mid Valley Megamall B2 C区 柱15 靠电梯' : '已停 2 小时 15 分钟 · Mid Valley',
      locTone: long ? HomeTone.warn : HomeTone.normal,
      hasLocation: true,
      range: HomeTile(value: long ? '1888 km' : '412 km', sub: long ? '油量 100%（离线）' : '油量 68%', progress: 0.68),
      maintenance: HomeTile(value: long ? '12345 km' : '45 天', sub: '机油 · 正常 · 或 3200 km'),
      tire: HomeTile(
        value: '36 · 35',
        sub: long ? '后 36 · 37\n有异常 · 左前、右前、左后、右后' : '后 36 · 37 · 正常',
        tone: long ? HomeTone.bad : HomeTone.normal,
        subTone: long ? HomeTone.bad : HomeTone.muted,
      ),
      fuel: HomeTile(value: long ? 'RM 12345' : 'RM 186', sub: '2 次 · 61.5 L'),
    );

void main() {
  setUp(() {
    SharedPreferences.setMockInitialValues({});
    GlassSettings.instance.reduceBlur.value = false;
  });

  group('GlassCard', () {
    testWidgets('blurs by default, plain translucent when 减少模糊 is on', (tester) async {
      await tester.pumpWidget(_app(const AuroraScaffold(
        body: Center(child: GlassCard(child: Text('内容'))),
      )));
      expect(find.text('内容'), findsOneWidget);
      expect(find.byType(BackdropFilter), findsOneWidget);

      await GlassSettings.instance.setReduceBlur(true);
      await tester.pump();
      expect(find.text('内容'), findsOneWidget);
      expect(find.byType(BackdropFilter), findsNothing);

      final prefs = await SharedPreferences.getInstance();
      expect(prefs.getBool(GlassSettings.prefsKey), isTrue);
    });

    testWidgets('blur: false never uses a BackdropFilter, tap still works', (tester) async {
      var taps = 0;
      await tester.pumpWidget(_app(Scaffold(
        body: GlassCard(blur: false, onTap: () => taps++, child: const Text('行')),
      )));
      expect(find.byType(BackdropFilter), findsNothing);
      await tester.tap(find.text('行'));
      expect(taps, 1);
    });

    testWidgets('the saved switch is read back at start', (tester) async {
      SharedPreferences.setMockInitialValues({GlassSettings.prefsKey: true});
      await GlassSettings.instance.load();
      expect(GlassSettings.instance.reduceBlur.value, isTrue);
    });

    testWidgets('builds in the light theme too (no blur, no aurora)', (tester) async {
      await tester.pumpWidget(_app(
        const AuroraScaffold(body: GlassCard(child: Text('浅色'))),
        theme: buildLightTheme(),
      ));
      expect(find.byType(BackdropFilter), findsNothing);
      expect(tester.takeException(), isNull);
    });
  });

  group('FloatingNavBar', () {
    const items = [
      FloatingNavItem(icon: Icons.home_rounded, label: '首页'),
      FloatingNavItem(icon: Icons.my_location, label: '找车'),
      FloatingNavItem(icon: Icons.navigation_rounded, label: '导航', primary: true),
      FloatingNavItem(icon: Icons.insights, label: '行程'),
      FloatingNavItem(icon: Icons.apps_rounded, label: '更多'),
    ];

    testWidgets('tapping an icon reports its index and moves the highlight', (tester) async {
      var current = 0;
      await tester.pumpWidget(_app(Scaffold(
        body: StatefulBuilder(
          builder: (context, setState) => Center(
            child: FloatingNavBar(
              items: items,
              currentIndex: current,
              onTap: (i) => setState(() => current = i),
            ),
          ),
        ),
      )));
      await tester.tap(find.byIcon(Icons.my_location));
      await tester.pump();
      expect(current, 1);
      await tester.tap(find.byIcon(Icons.navigation_rounded));
      await tester.pump();
      expect(current, 2);
      await tester.tap(find.byIcon(Icons.apps_rounded));
      await tester.pump();
      expect(current, 4);
      expect(tester.getSemantics(find.bySemanticsLabel('更多')).hasFlag(SemanticsFlag.isSelected), isTrue);
    });

    testWidgets('every icon has a tap target of at least 48dp, even at 320dp wide', (tester) async {
      tester.view.physicalSize = const Size(320, 568);
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.reset);
      await tester.pumpWidget(_app(Scaffold(
        body: Padding(
          padding: const EdgeInsets.symmetric(horizontal: 24),
          child: Center(child: FloatingNavBar(items: items, currentIndex: 0, onTap: (_) {})),
        ),
      )));
      expect(tester.takeException(), isNull);
      for (final item in items) {
        final size = tester.getSize(find.ancestor(of: find.byIcon(item.icon), matching: find.byType(InkResponse)));
        expect(size.width, greaterThanOrEqualTo(48));
        expect(size.height, greaterThanOrEqualTo(48));
      }
    });
  });

  group('HomeView', () {
    Future<List<String>> pumpHome(WidgetTester tester, Size size, double scale, {bool long = false}) async {
      final log = <String>[];
      tester.view.physicalSize = size;
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.reset);
      await tester.pumpWidget(_app(
        HomeView(
          data: _data(long: long),
          onProfile: () => log.add('profile'),
          onReminders: () => log.add('reminders'),
          onFindCar: () => log.add('find'),
          onRange: () => log.add('range'),
          onMaintenance: () => log.add('maint'),
          onTire: () => log.add('tire'),
          onFuel: () => log.add('fuel'),
          onAddFuel: () => log.add('addfuel'),
          onNav: (n) => log.add('nav:${n.name}'),
        ),
        textScale: scale,
      ));
      return log;
    }

    for (final (w, h) in [(320.0, 568.0), (360.0, 740.0), (430.0, 932.0)]) {
      for (final scale in [1.0, 1.3]) {
        for (final long in [false, true]) {
          testWidgets('no overflow at ${w.round()}dp, font x$scale${long ? ', long texts' : ''}', (tester) async {
            await pumpHome(tester, Size(w, h), scale, long: long);
            expect(tester.takeException(), isNull);
            // 往下滚到底也不能溢出
            await tester.drag(find.byType(ListView), const Offset(0, -600));
            await tester.pump();
            expect(tester.takeException(), isNull);
          });
        }
      }
    }

    testWidgets('every entry is reachable: hero, four tiles, bell, profile, nav bar', (tester) async {
      final log = await pumpHome(tester, const Size(390, 844), 1);
      expect(find.text('晚上好'), findsOneWidget);
      expect(find.text('我的车'), findsOneWidget);
      expect(find.text('车机在线'), findsOneWidget);
      expect(find.text('412 km'), findsOneWidget);
      expect(find.byType(GradientBar), findsOneWidget);

      await tester.tap(find.text('我的车'));
      await tester.tap(find.byTooltip('提醒设置'));
      await tester.tap(find.text('车在哪'));
      await tester.tap(find.text('续航'));
      await tester.tap(find.text('下次保养'));
      await tester.tap(find.text('胎压（psi）'));
      await tester.tap(find.text('本月加油'));
      await tester.tap(find.byIcon(Icons.my_location));
      await tester.tap(find.byIcon(Icons.navigation_rounded));
      await tester.tap(find.byIcon(Icons.insights));
      await tester.tap(find.byIcon(Icons.apps_rounded));
      expect(log, [
        'profile', 'reminders', 'find', 'range', 'maint', 'tire', 'fuel',
        'nav:findCar', 'nav:navigate', 'nav:trips', 'nav:more',
      ]);
    });

    testWidgets('offline hint line shows under the header', (tester) async {
      await pumpHome(tester, const Size(360, 740), 1, long: true);
      expect(find.text('车机离线'), findsOneWidget);
      expect(find.textContaining('上次 3 天'), findsOneWidget);
    });

    testWidgets('blur budget: at most 6 backdrop filters, none when reduced', (tester) async {
      await pumpHome(tester, const Size(390, 844), 1);
      expect(tester.widgetList(find.byType(BackdropFilter)).length, lessThanOrEqualTo(6));
      GlassSettings.instance.reduceBlur.value = true;
      await tester.pump();
      expect(find.byType(BackdropFilter), findsNothing);
    });
  });

  test('greeting follows the clock', () {
    expect(greetingFor(DateTime(2026, 1, 1, 7)), '早上好');
    expect(greetingFor(DateTime(2026, 1, 1, 12)), '下午好');
    expect(greetingFor(DateTime(2026, 1, 1, 17, 59)), '下午好');
    expect(greetingFor(DateTime(2026, 1, 1, 18)), '晚上好');
    expect(greetingFor(DateTime(2026, 1, 1, 2)), '晚上好');
  });
}
