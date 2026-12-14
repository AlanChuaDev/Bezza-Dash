import 'package:bezza_companion/screens/car_bt_screen.dart';
import 'package:bezza_companion/theme/app_theme.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  testWidgets('phone bluetooth page says it is optional', (tester) async {
    await tester.pumpWidget(MaterialApp(theme: buildDarkTheme(), home: const CarBtScreen()));
    await tester.pump();
    expect(find.text(carBtScreenTitle), findsOneWidget);
    expect(find.text(carBtOptionalNote), findsOneWidget);
    expect(carBtOptionalNote, contains('只有手机也连着你的车时才有用'));
    expect(carBtOptionalNote, contains('不用设置这里也能收到'));
    expect(carBtEntryTitle, startsWith('（可选）'));
    // 功能还在
    expect(find.text('选择'), findsOneWidget);
    expect(find.text('试一下通知'), findsOneWidget);
  });
}
