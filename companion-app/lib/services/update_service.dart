import 'dart:convert';
import 'dart:io';
import 'package:package_info_plus/package_info_plus.dart';

class UpdateInfo {
  final int build;
  final String url;
  const UpdateInfo(this.build, this.url);
}

/// Looks for a newer `companion-N` release on GitHub. The build number (N) is
/// also the app's versionCode, so "newer" is a plain integer comparison.
class UpdateService {
  static const _repo = 'AlanChuaDev/Bezza-Dash';

  static Future<UpdateInfo?> check() async {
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

        UpdateInfo? best;
        for (final r in list) {
          if (r['draft'] == true || r['prerelease'] == true) continue;
          final m = RegExp(r'^companion-(\d+)$')
              .firstMatch((r['tag_name'] ?? '').toString());
          if (m == null) continue;
          final n = int.parse(m.group(1)!);
          if (n <= mine || (best != null && n <= best.build)) continue;
          for (final a in (r['assets'] as List<dynamic>? ?? [])) {
            if (a['name'] == 'BezzaCompanion.apk') {
              best = UpdateInfo(n, a['browser_download_url'] as String);
              break;
            }
          }
        }
        return best;
      } finally {
        client.close();
      }
    } catch (_) {
      return null;
    }
  }
}
