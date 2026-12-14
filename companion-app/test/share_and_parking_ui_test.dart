import 'dart:io';

import 'package:bezza_companion/screens/shared_place_screen.dart';
import 'package:bezza_companion/services/parking_memo.dart';
import 'package:bezza_companion/theme/app_theme.dart';
import 'package:bezza_companion/widgets/parking_memo_card.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';

Widget app(Widget child) => MaterialApp(theme: buildDarkTheme(), home: child);

void main() {
  setUp(() => SharedPreferences.setMockInitialValues({}));

  testWidgets('shared link goes straight to the car, no place lookup',
      (tester) async {
    final sent = <String>[];
    const link = '十美传统肉骨茶\nhttps://maps.app.goo.gl/7NrjsnPdZFzUX5S86';
    await tester.pumpWidget(app(SharedPlaceScreen(
        text: link, sender: (t) async => sent.add(t))));
    await tester.pump();
    await tester.pump();
    expect(sent, [link]);
    expect(find.text('已发送到车机'), findsOneWidget);
    expect(find.text('改成自己搜地点'), findsOneWidget);
  });

  testWidgets('send failure shows retry', (tester) async {
    await tester.pumpWidget(app(SharedPlaceScreen(
        text: 'x', sender: (t) async => throw Exception('offline'))));
    await tester.pump();
    await tester.pump();
    expect(find.text('发送失败，检查网络后再试'), findsOneWidget);
    expect(find.text('重试'), findsOneWidget);
  });

  group('ParkingMemoCard', () {
    late Directory tmp;
    late ParkingMemoStore store;

    setUp(() {
      tmp = Directory.systemTemp.createTempSync('parking_card_test');
      store = ParkingMemoStore(dir: () async => tmp.path);
    });
    tearDown(() => tmp.deleteSync(recursive: true));

    Future<void> show(WidgetTester tester, Widget card) async {
      await tester.pumpWidget(app(Scaffold(body: card)));
      await tester.runAsync(
          () => Future<void>.delayed(const Duration(milliseconds: 50)));
      await tester.pump();
    }

    testWidgets('photo button and note box are there', (tester) async {
      await show(tester, ParkingMemoCard(store: store));
      expect(find.text('拍照'), findsOneWidget);
      expect(find.text('楼层 / 位置备注'), findsOneWidget);
      expect(find.text('重拍'), findsNothing);
    });

    testWidgets('typing a note saves it on the phone and hands it on',
        (tester) async {
      final synced = <String>[];
      await show(tester,
          ParkingMemoCard(store: store, onNote: (n) async => synced.add(n)));
      await tester.enterText(find.byType(TextField), 'B2 · 红色柱子 · 电梯旁');
      await tester.runAsync(() async {
        await tester.testTextInput.receiveAction(TextInputAction.done);
        await Future<void>.delayed(const Duration(milliseconds: 50));
      });
      await tester.pump();
      final saved = await tester.runAsync(store.load);
      expect(saved!.note, 'B2 · 红色柱子 · 电梯旁');
      expect(synced, ['B2 · 红色柱子 · 电梯旁']);
    });

    testWidgets('shows the cloud note when the phone has none', (tester) async {
      await show(tester, ParkingMemoCard(store: store, carNote: 'L3 A区'));
      expect(find.text('L3 A区'), findsOneWidget);
    });

    testWidgets('a memo from the last parking can be cleared', (tester) async {
      SharedPreferences.setMockInitialValues({
        'parking_memo_v1':
            '{"note":"B2","photo":"","savedAt":${DateTime(2026, 12, 1).millisecondsSinceEpoch}}'
      });
      final synced = <String>[];
      await show(
          tester,
          ParkingMemoCard(
            store: store,
            parkedAt: DateTime(2026, 12, 14),
            onNote: (n) async => synced.add(n),
          ));
      expect(find.text('这是上次停车记的'), findsOneWidget);
      await tester.runAsync(() async {
        await tester.tap(find.text('清除'));
        await Future<void>.delayed(const Duration(milliseconds: 50));
      });
      await tester.pump();
      expect(find.text('这是上次停车记的'), findsNothing);
      expect((await tester.runAsync(store.load))!.isEmpty, isTrue);
      expect(synced, ['']);
    });
  });
}
