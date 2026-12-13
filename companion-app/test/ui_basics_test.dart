import 'dart:async';
import 'dart:io';
import 'dart:math' as math;

import 'package:bezza_companion/services/cache_status.dart';
import 'package:bezza_companion/theme/app_theme.dart';
import 'package:bezza_companion/widgets/mini_chart.dart';
import 'package:bezza_companion/widgets/offline_badge.dart';
import 'package:bezza_companion/widgets/state_views.dart';
import 'package:firebase_core/firebase_core.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

double _lum(Color c) {
  double ch(double v) => v <= 0.03928 ? v / 12.92 : math.pow((v + 0.055) / 1.055, 2.4).toDouble();
  return 0.2126 * ch(c.red / 255) + 0.7152 * ch(c.green / 255) + 0.0722 * ch(c.blue / 255);
}

double contrast(Color a, Color b) {
  final la = _lum(a), lb = _lum(b);
  final hi = math.max(la, lb), lo = math.min(la, lb);
  return (hi + 0.05) / (lo + 0.05);
}

Widget app(Widget child, {ThemeData? theme}) =>
    MaterialApp(theme: theme ?? buildDarkTheme(), home: Scaffold(body: child));

void main() {
  group('friendlyError', () {
    test('network-ish errors', () {
      expect(friendlyError(const SocketException('x')), contains('网络'));
      expect(friendlyError(TimeoutException('x')), contains('网络'));
      expect(friendlyError(FirebaseException(plugin: 'p', code: 'unavailable')), contains('网络'));
    });

    test('permission and unknown', () {
      expect(friendlyError(FirebaseException(plugin: 'p', code: 'permission-denied')), contains('权限'));
      expect(friendlyError(StateError('boom')), '出了点问题，请稍后再试');
      expect(friendlyError(null), '出了点问题，请稍后再试');
    });

    test('never leaks the raw text', () {
      expect(friendlyError(Exception('secret stack text')), isNot(contains('secret')));
    });
  });

  group('state views', () {
    testWidgets('ErrorView: human sentence, retry, details hidden until asked', (tester) async {
      var retried = 0;
      await tester.pumpWidget(app(ErrorView(
        error: Exception('PERMISSION_DENIED raw text'),
        onRetry: () => retried++,
      )));
      expect(find.text('出了点问题，请稍后再试'), findsOneWidget);
      expect(find.textContaining('PERMISSION_DENIED'), findsNothing);

      await tester.tap(find.text('详情'));
      await tester.pump();
      expect(find.textContaining('PERMISSION_DENIED'), findsOneWidget);

      await tester.tap(find.text('重试'));
      expect(retried, 1);
    });

    testWidgets('ErrorView without retry or error shows only the sentence', (tester) async {
      await tester.pumpWidget(app(const ErrorView(message: '连不上')));
      expect(find.text('连不上'), findsOneWidget);
      expect(find.text('重试'), findsNothing);
      expect(find.text('详情'), findsNothing);
    });

    testWidgets('EmptyView with action', (tester) async {
      var n = 0;
      await tester.pumpWidget(app(EmptyView(
        icon: Icons.route,
        message: '还没有',
        actionLabel: '去添加',
        onAction: () => n++,
      )));
      await tester.tap(find.text('去添加'));
      expect(n, 1);
    });

    testWidgets('LoadingView and SkeletonList build and dispose', (tester) async {
      await tester.pumpWidget(app(const Column(children: [
        SizedBox(height: 100, child: LoadingView(label: '加载中')),
        Expanded(child: SkeletonList()),
      ])));
      expect(find.text('加载中'), findsOneWidget);
      await tester.pump(const Duration(milliseconds: 300));
      await tester.pumpWidget(const SizedBox());
    });
  });

  group('CacheStatus (离线标签)', () {
    setUp(() => CacheStatus.instance.reset());

    testWidgets('only a stretch of cache-only answers counts as offline', (tester) async {
      final s = CacheStatus.instance;
      s.report('trips', true);
      expect(s.offline.value, isFalse);
      await tester.pump(const Duration(seconds: 2));
      expect(s.offline.value, isFalse);
      await tester.pump(const Duration(seconds: 3));
      expect(s.offline.value, isTrue);

      s.report('trips', false);
      expect(s.offline.value, isFalse);
    });

    testWidgets('server answer within the grace period never shows the tag', (tester) async {
      final s = CacheStatus.instance;
      s.report('fuel', true);
      await tester.pump(const Duration(seconds: 1));
      s.report('fuel', false);
      await tester.pump(const Duration(seconds: 10));
      expect(s.offline.value, isFalse);
    });

    testWidgets('a closed stream no longer counts', (tester) async {
      final s = CacheStatus.instance;
      s.report('a', true);
      s.report('b', true);
      s.clear('a');
      await tester.pump(const Duration(seconds: 5));
      expect(s.offline.value, isTrue);
      s.clear('b');
      expect(s.offline.value, isFalse);
    });

    testWidgets('badge text appears when offline', (tester) async {
      await tester.pumpWidget(MaterialApp(
        theme: buildDarkTheme(),
        home: const OfflineBadge(child: Scaffold(body: Text('content'))),
      ));
      final op = find.byType(AnimatedOpacity);
      expect(tester.widget<AnimatedOpacity>(op).opacity, 0);
      CacheStatus.instance.offline.value = true;
      await tester.pump();
      expect(tester.widget<AnimatedOpacity>(op).opacity, 1);
      expect(find.text('离线 · 显示上次的数据'), findsOneWidget);
    });
  });

  group('theme', () {
    test('both themes carry the app colours with the same accent hue', () {
      expect(buildDarkTheme().extension<AppColors>(), isNotNull);
      expect(buildLightTheme().extension<AppColors>(), isNotNull);
      expect(buildLightTheme().brightness, Brightness.light);
      expect(buildDarkTheme().brightness, Brightness.dark);
      final d = HSLColor.fromColor(AppColors.dark.accent).hue;
      final l = HSLColor.fromColor(AppColors.light.accent).hue;
      expect((d - l).abs(), lessThan(15));
    });

    test('text and status colours are readable on the card (WCAG AA 4.5)', () {
      for (final (name, c, text) in [
        ('dark', AppColors.dark, Colors.white),
        ('light', AppColors.light, const Color(0xFF17161F)),
      ]) {
        for (final (what, fg) in [
          ('text', text),
          ('muted', c.muted),
          ('accent', c.accent),
          ('success', c.success),
          ('warn', c.warn),
          ('danger', c.danger),
        ]) {
          expect(contrast(fg, c.card), greaterThanOrEqualTo(4.5),
              reason: '$name $what on card');
        }
        expect(contrast(c.onAccent, c.accent), greaterThanOrEqualTo(4.5),
            reason: '$name onAccent on accent');
      }
    });
  });

  group('chart scale', () {
    test('headroom and empty data', () {
      expect(ChartPainter.scaleMax([null, 0, 0]), 1);
      expect(ChartPainter.scaleMax([10, null, 40]), closeTo(46, 1e-9));
    });

    testWidgets('tapping a slot selects it', (tester) async {
      var picked = -1;
      await tester.pumpWidget(app(Center(
        child: SizedBox(
          width: 300,
          child: MiniChart(
            values: const [1, 2, 3, null, 5, 6],
            labels: const ['7月', '8月', '9月', '10月', '11月', '12月'],
            selected: 5,
            format: (v) => v.toStringAsFixed(0),
            onSelect: (i) => picked = i,
          ),
        ),
      )));
      final box = tester.getRect(find.byType(MiniChart));
      await tester.tapAt(Offset(box.left + 10, box.center.dy));
      expect(picked, 0);
      await tester.tapAt(Offset(box.right - 10, box.center.dy));
      expect(picked, 5);
      await tester.tapAt(Offset(box.left + 160, box.center.dy));
      expect(picked, 3);
    });
  });
}
