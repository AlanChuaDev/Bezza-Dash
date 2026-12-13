import 'package:bezza_companion/services/update_service.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';

Map<String, dynamic> release(String tag,
        {String body = '', bool draft = false, bool pre = false, bool apk = true}) =>
    {
      'tag_name': tag,
      'draft': draft,
      'prerelease': pre,
      'body': body,
      'assets': [
        if (apk)
          {
            'name': 'BezzaCompanion.apk',
            'browser_download_url': 'https://x/$tag.apk',
            'size': 25 * 1048576,
          },
      ],
    };

void main() {
  group('pickUpdate', () {
    test('newest release above my build, with notes and size', () {
      final u = UpdateService.pickUpdate([
        release('companion-12', body: '## 新功能\n- 费用统计'),
        release('companion-15', body: '修了 bug'),
        release('companion-9'),
      ], 10)!;
      expect(u.build, 15);
      expect(u.url, 'https://x/companion-15.apk');
      expect(u.notes, '修了 bug');
      expect(u.sizeBytes, 25 * 1048576);
    });

    test('ignores drafts, prereleases, other tags and releases without the apk', () {
      expect(
          UpdateService.pickUpdate([
            release('companion-20', draft: true),
            release('companion-21', pre: true),
            release('v3'),
            release('companion-22', apk: false),
          ], 10),
          isNull);
    });

    test('nothing newer', () {
      expect(UpdateService.pickUpdate([release('companion-10')], 10), isNull);
      expect(UpdateService.pickUpdate(const [], 10), isNull);
    });
  });

  group('cleanNotes', () {
    test('strips markdown marks', () {
      final n = UpdateService.cleanNotes(
          '## 更新\r\n\r\n- **新增** 费用统计\n* [说明](http://a.b) 看这里\n`code`');
      expect(n, '更新\n\n· 新增 费用统计\n· 说明 看这里\ncode');
    });

    test('collapses blank runs and trims', () {
      expect(UpdateService.cleanNotes('\n\na\n\n\n\nb\n\n'), 'a\n\nb');
    });

    test('long text is cut with an ellipsis', () {
      final n = UpdateService.cleanNotes('x' * 1000, maxChars: 50);
      expect(n.length, 51);
      expect(n.endsWith('…'), isTrue);
    });

    test('empty body', () {
      expect(UpdateService.cleanNotes(''), '');
    });
  });

  group('snooze (下次再说, 24 hours)', () {
    final t0 = DateTime(2026, 12, 13, 10);

    test('no snooze: prompt', () {
      expect(UpdateService.shouldPrompt(12, null, t0), isTrue);
    });

    test('same build is quiet for 24 hours, then asks again', () {
      final s = UpdateSnooze(12, t0.add(const Duration(hours: 24)));
      expect(UpdateService.shouldPrompt(12, s, t0.add(const Duration(hours: 23, minutes: 59))), isFalse);
      expect(UpdateService.shouldPrompt(12, s, t0.add(const Duration(hours: 24))), isTrue);
    });

    test('a newer build than the postponed one prompts immediately', () {
      final s = UpdateSnooze(12, t0.add(const Duration(hours: 24)));
      expect(UpdateService.shouldPrompt(13, s, t0), isTrue);
    });

    test('stored in shared_preferences', () async {
      SharedPreferences.setMockInitialValues({});
      expect(await UpdateService.loadSnooze(), isNull);
      await UpdateService.snooze(12, now: t0);
      final s = (await UpdateService.loadSnooze())!;
      expect(s.build, 12);
      expect(s.until, t0.add(const Duration(hours: 24)));
    });

    test('garbage is ignored', () {
      expect(UpdateService.parseSnooze('abc'), isNull);
      expect(UpdateService.parseSnooze('1:2:3'), isNull);
      expect(UpdateService.parseSnooze(null), isNull);
    });
  });

  group('progress', () {
    test('fraction and percent text', () {
      expect(UpdateService.progressFraction(50, 200), 0.25);
      expect(UpdateService.progressFraction(300, 200), 1.0);
      expect(UpdateService.progressFraction(5, 0), isNull);
      expect(UpdateService.percentText(50, 200), '25%');
      expect(UpdateService.percentText(199, 200), '99%');
      expect(UpdateService.percentText(5, 0), '下载中…');
    });
  });
}
