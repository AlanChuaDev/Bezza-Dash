import 'dart:convert';
import 'dart:io';

import 'package:shared_preferences/shared_preferences.dart';

/// 这次停车自己记的东西：楼层 / 位置备注 + 一张停车位照片。
/// 只存在手机上；照片不上传。
class ParkingMemo {
  const ParkingMemo({this.note = '', this.photo = '', this.savedAt});

  static const maxNote = 60;

  /// 例如「B2 · 红色柱子 · 电梯旁」。
  final String note;

  /// 照片的文件名（在 app 私有目录的 parking/ 里），没有就是空的。
  final String photo;

  /// 最后一次改动的时间。
  final DateTime? savedAt;

  bool get isEmpty => note.isEmpty && photo.isEmpty;

  /// 车在 [parkedAt] 才停好，而这份记录早了不止 [slack]：那是上一次停车记的。
  /// 车正在开（[drivingAt] 是最新位置的时间）也一样。
  bool isStale({
    DateTime? parkedAt,
    DateTime? drivingAt,
    Duration slack = const Duration(minutes: 15),
  }) {
    final at = savedAt;
    if (isEmpty || at == null) return false;
    final ref = parkedAt ?? drivingAt;
    if (ref == null) return false;
    return at.isBefore(ref.subtract(slack));
  }

  Map<String, dynamic> toJson() => {
        'note': note,
        'photo': photo,
        if (savedAt != null) 'savedAt': savedAt!.millisecondsSinceEpoch,
      };

  static ParkingMemo fromJson(dynamic j) {
    if (j is! Map) return const ParkingMemo();
    final at = j['savedAt'];
    return ParkingMemo(
      note: cleanNote(j['note'] is String ? j['note'] as String : ''),
      photo: j['photo'] is String ? j['photo'] as String : '',
      savedAt:
          at is num ? DateTime.fromMillisecondsSinceEpoch(at.toInt()) : null,
    );
  }

  /// 去掉头尾空白和换行，最多 [maxNote] 个字。
  static String cleanNote(String s) {
    final t = s.replaceAll(RegExp(r'\s+'), ' ').trim();
    return t.length > maxNote ? t.substring(0, maxNote) : t;
  }
}

/// 存 / 取 / 删 [ParkingMemo]。备注放 shared_preferences，照片放 [dir]/parking/。
class ParkingMemoStore {
  ParkingMemoStore(
      {required Future<String?> Function() dir, DateTime Function()? now})
      : _dir = dir,
        _now = now ?? DateTime.now;

  static const _key = 'parking_memo_v1';

  final Future<String?> Function() _dir;
  final DateTime Function() _now;

  Future<ParkingMemo> load() async {
    try {
      final prefs = await SharedPreferences.getInstance();
      final raw = prefs.getString(_key);
      if (raw == null) return const ParkingMemo();
      return ParkingMemo.fromJson(jsonDecode(raw));
    } catch (_) {
      return const ParkingMemo();
    }
  }

  Future<void> _save(ParkingMemo m) async {
    final prefs = await SharedPreferences.getInstance();
    if (m.isEmpty) {
      await prefs.remove(_key);
    } else {
      await prefs.setString(_key, jsonEncode(m.toJson()));
    }
  }

  /// 改备注；空的 = 删掉备注（照片留着）。
  Future<ParkingMemo> saveNote(String note) async {
    final old = await load();
    final m = ParkingMemo(
        note: ParkingMemo.cleanNote(note), photo: old.photo, savedAt: _now());
    await _save(m);
    return m.isEmpty ? const ParkingMemo() : m;
  }

  /// 照片的完整路径；没有照片或文件不见了回 null。
  Future<File?> photoFile(ParkingMemo m) async {
    if (m.photo.isEmpty) return null;
    final d = await _photoDir();
    if (d == null) return null;
    final f = File('${d.path}/${m.photo}');
    return await f.exists() ? f : null;
  }

  /// 把刚拍的照片（[source] 在相机的缓存里）搬进私有目录，旧的那张删掉。
  /// 目录拿不到或复制失败会抛错，原来的记录不动。
  Future<ParkingMemo> savePhoto(File source) async {
    final d = await _photoDir();
    if (d == null) throw const FileSystemException('没有可用的存储目录');
    await d.create(recursive: true);
    final at = _now();
    final name = 'park_${at.millisecondsSinceEpoch}.jpg';
    await source.copy('${d.path}/$name');
    final old = await load();
    final m = ParkingMemo(note: old.note, photo: name, savedAt: at);
    await _save(m);
    await _sweep(d, keep: name);
    return m;
  }

  /// 删照片（备注留着）。
  Future<ParkingMemo> removePhoto() async {
    final old = await load();
    final m = ParkingMemo(note: old.note, photo: '', savedAt: _now());
    await _save(m);
    final d = await _photoDir();
    if (d != null) await _sweep(d);
    return m.isEmpty ? const ParkingMemo() : m;
  }

  /// 备注和照片都清掉。
  Future<void> clear() async {
    await _save(const ParkingMemo());
    final d = await _photoDir();
    if (d != null) await _sweep(d);
  }

  Future<Directory?> _photoDir() async {
    final base = await _dir();
    return base == null || base.isEmpty ? null : Directory('$base/parking');
  }

  /// 目录里只留 [keep]，别的都删（只会有我们自己放的 park_*.jpg）。
  Future<void> _sweep(Directory d, {String? keep}) async {
    try {
      if (!await d.exists()) return;
      await for (final e in d.list()) {
        if (e is! File) continue;
        final name = e.uri.pathSegments.last;
        if (name == keep || !name.startsWith('park_')) continue;
        try {
          await e.delete();
        } catch (_) {}
      }
    } catch (_) {}
  }
}
