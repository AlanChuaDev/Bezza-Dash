import 'dart:async';

import 'package:bezza_companion/services/update_service.dart';
import 'package:bezza_companion/theme/app_theme.dart';
import 'package:bezza_companion/widgets/update_dialog.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

class FakeActions extends UpdateActions {
  FakeActions();

  int downloads = 0;
  int snoozed = 0;
  int installs = 0;
  String installResult = 'started';
  Completer<void>? gate;
  bool failNext = false;
  void Function(int, int)? progress;

  @override
  Future<String> download(
    UpdateInfo info, {
    required void Function(int received, int total) onProgress,
    required bool Function() isCancelled,
  }) async {
    downloads++;
    progress = onProgress;
    onProgress(0, 1000);
    if (gate != null) await gate!.future;
    if (failNext) {
      failNext = false;
      throw Exception('boom');
    }
    onProgress(1000, 1000);
    return '/tmp/x.apk';
  }

  @override
  Future<String> install(String path, UpdateInfo info) async {
    installs++;
    return installResult;
  }

  @override
  Future<void> snooze(int build) async => snoozed = build;
}

const info = UpdateInfo(15, 'https://x/a.apk', notes: '新增费用统计\n修了 bug', sizeBytes: 1000);

Future<FakeActions> open(WidgetTester tester, {FakeActions? actions}) async {
  final fake = actions ?? FakeActions();
  await tester.pumpWidget(MaterialApp(
    theme: buildDarkTheme(),
    home: Builder(
      builder: (context) => Scaffold(
        body: TextButton(
          onPressed: () => showUpdateDialog(context, info, actions: fake),
          child: const Text('open'),
        ),
      ),
    ),
  ));
  await tester.tap(find.text('open'));
  await tester.pumpAndSettle();
  return fake;
}

void main() {
  setUp(resetUpdateDialogGuard);

  testWidgets('shows the build, size and release notes', (tester) async {
    await open(tester);
    expect(find.text('发现新版本'), findsOneWidget);
    expect(find.textContaining('构建 15'), findsOneWidget);
    expect(find.textContaining('新增费用统计'), findsOneWidget);
    expect(find.text('立即更新'), findsOneWidget);
    expect(find.text('下次再说'), findsOneWidget);
  });

  testWidgets('下次再说 remembers the build and closes', (tester) async {
    final fake = await open(tester);
    await tester.tap(find.text('下次再说'));
    await tester.pumpAndSettle();
    expect(fake.snoozed, 15);
    expect(find.text('发现新版本'), findsNothing);
  });

  testWidgets('download shows percent, then installs and closes', (tester) async {
    final fake = FakeActions()..gate = Completer<void>();
    await open(tester, actions: fake);
    await tester.tap(find.text('立即更新'));
    await tester.pump();
    expect(find.byType(LinearProgressIndicator), findsOneWidget);
    expect(find.text('0%'), findsOneWidget);

    fake.progress!(500, 1000);
    await tester.pump();
    expect(find.text('50%'), findsOneWidget);

    fake.gate!.complete();
    await tester.pumpAndSettle();
    expect(fake.installs, 1);
    expect(find.text('发现新版本'), findsNothing);
  });

  testWidgets('a failed download can be retried', (tester) async {
    final fake = FakeActions()..failNext = true;
    await open(tester, actions: fake);
    await tester.tap(find.text('立即更新'));
    await tester.pumpAndSettle();
    expect(find.textContaining('下载没成功'), findsOneWidget);
    expect(find.text('重试'), findsOneWidget);

    await tester.tap(find.text('重试'));
    await tester.pumpAndSettle();
    expect(fake.downloads, 2);
    expect(fake.installs, 1);
    expect(find.text('发现新版本'), findsNothing);
  });

  testWidgets('install permission: asks the user and can continue', (tester) async {
    final fake = FakeActions()..installResult = 'needs_permission';
    await open(tester, actions: fake);
    await tester.tap(find.text('立即更新'));
    await tester.pumpAndSettle();
    expect(find.text('继续安装'), findsOneWidget);

    fake.installResult = 'started';
    await tester.tap(find.text('继续安装'));
    await tester.pumpAndSettle();
    expect(fake.installs, 2);
    expect(find.text('发现新版本'), findsNothing);
  });

  testWidgets('cancel returns to the question', (tester) async {
    final fake = FakeActions()..gate = Completer<void>();
    await open(tester, actions: fake);
    await tester.tap(find.text('立即更新'));
    await tester.pump();
    await tester.tap(find.text('取消'));
    await tester.pump();
    expect(find.text('立即更新'), findsOneWidget);
    fake.gate!.complete();
    await tester.pumpAndSettle();
    expect(fake.installs, 0); // a cancelled download is not installed
  });
}
