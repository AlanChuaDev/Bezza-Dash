import 'dart:async';
import 'dart:convert';
import 'dart:io';

import 'package:flutter/services.dart';
import 'package:package_info_plus/package_info_plus.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:url_launcher/url_launcher.dart';

class UpdateInfo {
  final int build;
  final String url;

  /// The release description (markdown) from GitHub; may be empty.
  final String notes;

  /// APK size in bytes from the release asset; 0 when unknown.
  final int sizeBytes;

  const UpdateInfo(this.build, this.url, {this.notes = '', this.sizeBytes = 0});
}

/// "下次再说": which build was postponed and until when.
class UpdateSnooze {
  const UpdateSnooze(this.build, this.until);

  final int build;
  final DateTime until;
}

/// Looks for a newer `companion-N` release on GitHub. The build number (N) is
/// also the app's versionCode, so "newer" is a plain integer comparison.
class UpdateService {
  static const _repo = 'AlanChuaDev/Bezza-Dash';
  static const _snoozeKey = 'update_snooze_v1';
  static const snoozeFor = Duration(hours: 24);
  static const _channel = MethodChannel('com.bezza.dash.companion/installer');

  // ---------------------------------------------------------------- check

  /// The newest release, or null when up to date / offline / local build.
  /// With [respectSnooze] a build the user postponed stays quiet for 24 h
  /// (a newer build than the postponed one is still reported).
  static Future<UpdateInfo?> check({bool respectSnooze = true}) async {
    try {
      final mine =
          int.tryParse((await PackageInfo.fromPlatform()).buildNumber) ?? 0;
      if (mine <= 1) return null; // local/dev build, no build number

      final client = HttpClient()
        ..connectionTimeout = const Duration(seconds: 10);
      try {
        final req = await client.getUrl(Uri.parse(
            'https://api.github.com/repos/$_repo/releases?per_page=30'));
        req.headers.set('Accept', 'application/vnd.github+json');
        final res = await req.close().timeout(const Duration(seconds: 15));
        if (res.statusCode != 200) return null;
        final list = jsonDecode(await res.transform(utf8.decoder).join())
            as List<dynamic>;
        final best = pickUpdate(list, mine);
        if (best == null) return null;
        if (respectSnooze &&
            !shouldPrompt(best.build, await loadSnooze(), DateTime.now())) {
          return null;
        }
        return best;
      } finally {
        client.close();
      }
    } catch (_) {
      return null;
    }
  }

  /// Newest non-draft `companion-N` release with the APK asset that is newer
  /// than build [mine].
  static UpdateInfo? pickUpdate(List<dynamic> releases, int mine) {
    UpdateInfo? best;
    for (final r in releases) {
      if (r is! Map) continue;
      if (r['draft'] == true || r['prerelease'] == true) continue;
      final m = RegExp(r'^companion-(\d+)$')
          .firstMatch((r['tag_name'] ?? '').toString());
      if (m == null) continue;
      final n = int.parse(m.group(1)!);
      if (n <= mine || (best != null && n <= best.build)) continue;
      for (final a in (r['assets'] as List<dynamic>? ?? [])) {
        if (a is Map &&
            a['name'] == 'BezzaCompanion.apk' &&
            a['browser_download_url'] is String) {
          best = UpdateInfo(
            n,
            a['browser_download_url'] as String,
            notes: cleanNotes((r['body'] ?? '').toString()),
            sizeBytes: a['size'] is num ? (a['size'] as num).toInt() : 0,
          );
          break;
        }
      }
    }
    return best;
  }

  // ---------------------------------------------------------------- notes

  /// Release body as plain short text: markdown marks removed, blank runs
  /// collapsed, at most [maxChars] characters.
  static String cleanNotes(String body, {int maxChars = 600}) {
    final lines = <String>[];
    for (var l in body.replaceAll('\r', '').split('\n')) {
      l = l.trim();
      if (l.isEmpty) {
        if (lines.isNotEmpty && lines.last.isNotEmpty) lines.add('');
        continue;
      }
      l = l.replaceFirst(RegExp(r'^#{1,6}\s*'), '');
      l = l.replaceFirstMapped(RegExp(r'^[-*+]\s+'), (_) => '· ');
      l = l.replaceAllMapped(
          RegExp(r'\*\*(.+?)\*\*|__(.+?)__'), (m) => m.group(1) ?? m.group(2)!);
      l = l.replaceAllMapped(
          RegExp(r'\[([^\]]+)\]\([^)]+\)'), (m) => m.group(1)!);
      l = l.replaceAll('`', '');
      lines.add(l);
    }
    var out = lines.join('\n').trim();
    if (out.length > maxChars) out = '${out.substring(0, maxChars).trimRight()}…';
    return out;
  }

  // --------------------------------------------------------------- snooze

  /// Whether to bother the user about [build] now.
  static bool shouldPrompt(int build, UpdateSnooze? snooze, DateTime now) {
    if (snooze == null) return true;
    if (build > snooze.build) return true; // something newer than what was postponed
    return !now.isBefore(snooze.until);
  }

  static Future<UpdateSnooze?> loadSnooze() async {
    try {
      final prefs = await SharedPreferences.getInstance();
      return parseSnooze(prefs.getString(_snoozeKey));
    } catch (_) {
      return null;
    }
  }

  static UpdateSnooze? parseSnooze(String? raw) {
    if (raw == null) return null;
    final parts = raw.split(':');
    if (parts.length != 2) return null;
    final b = int.tryParse(parts[0]), ms = int.tryParse(parts[1]);
    if (b == null || ms == null) return null;
    return UpdateSnooze(b, DateTime.fromMillisecondsSinceEpoch(ms));
  }

  /// 「下次再说」: stay quiet about [build] for 24 hours.
  static Future<void> snooze(int build, {DateTime? now}) async {
    try {
      final until = (now ?? DateTime.now()).add(snoozeFor);
      final prefs = await SharedPreferences.getInstance();
      await prefs.setString(
          _snoozeKey, '$build:${until.millisecondsSinceEpoch}');
    } catch (_) {}
  }

  // ------------------------------------------------------------- download

  /// 0..1, or null when the total size is unknown.
  static double? progressFraction(int received, int total) =>
      total > 0 ? (received / total).clamp(0.0, 1.0) : null;

  static String percentText(int received, int total) {
    final f = progressFraction(received, total);
    return f == null ? '下载中…' : '${(f * 100).floor()}%';
  }

  /// Downloads the APK into the app cache folder. [onProgress] gets
  /// (received, total) bytes; [isCancelled] is polled between chunks.
  /// Throws on network errors / bad status; returns the file path.
  static Future<String> download(
    UpdateInfo info, {
    required void Function(int received, int total) onProgress,
    bool Function()? isCancelled,
  }) async {
    final dir = await _updateDir();
    final file = File('${dir.path}/BezzaCompanion-${info.build}.apk');
    final tmp = File('${file.path}.part');
    if (await file.exists()) await file.delete();

    final client = HttpClient()..connectionTimeout = const Duration(seconds: 15);
    IOSink? sink;
    try {
      final req = await client.getUrl(Uri.parse(info.url));
      final res = await req.close().timeout(const Duration(seconds: 30));
      if (res.statusCode != 200) {
        await res.drain<void>();
        throw HttpException('HTTP ${res.statusCode}');
      }
      final total = res.contentLength > 0 ? res.contentLength : info.sizeBytes;
      sink = tmp.openWrite();
      var received = 0;
      onProgress(0, total);
      await for (final chunk
          in res.timeout(const Duration(seconds: 30))) {
        if (isCancelled?.call() == true) {
          throw const _Cancelled();
        }
        sink.add(chunk);
        received += chunk.length;
        onProgress(received, total);
      }
      await sink.flush();
      await sink.close();
      sink = null;
      if (total > 0 && received < total) {
        throw const HttpException('下载不完整');
      }
      await tmp.rename(file.path);
      return file.path;
    } catch (_) {
      try {
        await sink?.close();
      } catch (_) {}
      if (await tmp.exists()) await tmp.delete();
      rethrow;
    } finally {
      client.close(force: true);
    }
  }

  static bool isCancelledError(Object e) => e is _Cancelled;

  static Future<Directory> _updateDir() async {
    String base;
    try {
      base = (await _channel.invokeMethod<String>('cacheDir')) ??
          Directory.systemTemp.path;
    } catch (_) {
      base = Directory.systemTemp.path;
    }
    final dir = Directory('$base/update');
    await dir.create(recursive: true);
    return dir;
  }

  /// Hands the APK to the system installer. Returns 'started',
  /// 'needs_permission' (Android opened the "allow installs" setting) or
  /// 'unsupported' (no native installer: the link was opened in the browser).
  static Future<String> install(String path, UpdateInfo info) async {
    try {
      final r = await _channel.invokeMethod<String>('install', {'path': path});
      return r ?? 'started';
    } on MissingPluginException {
      await openInBrowser(info);
      return 'unsupported';
    } on PlatformException {
      await openInBrowser(info);
      return 'unsupported';
    }
  }

  static Future<void> openInBrowser(UpdateInfo info) async {
    try {
      await launchUrl(Uri.parse(info.url), mode: LaunchMode.externalApplication);
    } catch (_) {}
  }
}

class _Cancelled implements Exception {
  const _Cancelled();
}
