/// 手机和车机共用的「我的资料」：vehicles/{id}/status/profile（手机写，车机读）。
/// 纯 Dart，不依赖 Flutter / Firestore，可以直接单元测试。
class CarProfile {
  const CarProfile({
    this.name = defaultName,
    this.avatarId = 0,
    this.avatarImg,
  });

  static const defaultName = '车主';
  static const maxNameLength = 8;

  /// 内置头像数量（assets/avatars/av0.png … av9.png）。
  static const builtInCount = 10;

  /// avatarId = -1 表示用自己上传的图（avatarImg）。
  static const customAvatarId = -1;

  final String name;
  final int avatarId;

  /// base64 的 128×128 JPEG，只有 avatarId == -1 时才有。
  final String? avatarImg;

  bool get isCustom => avatarId == customAvatarId && avatarImg != null && avatarImg!.isNotEmpty;

  /// 名字去掉空白、最多 8 个字；空的就用「车主」。
  static String cleanName(String? raw) {
    final t = (raw ?? '').trim();
    if (t.isEmpty) return defaultName;
    final runes = t.runes.toList();
    return runes.length <= maxNameLength ? t : String.fromCharCodes(runes.take(maxNameLength));
  }

  factory CarProfile.fromMap(Map<String, dynamic>? m) {
    if (m == null) return const CarProfile();
    final id = m['avatarId'];
    var avatarId = id is num ? id.toInt() : 0;
    final img = m['avatarImg'];
    final imgStr = img is String && img.isNotEmpty ? img : null;
    if (avatarId == customAvatarId && imgStr == null) avatarId = 0; // 说是自己上传的但没有图
    if (avatarId < customAvatarId || avatarId >= builtInCount) avatarId = 0;
    return CarProfile(
      name: cleanName(m['name'] is String ? m['name'] as String : null),
      avatarId: avatarId,
      avatarImg: avatarId == customAvatarId ? imgStr : null,
    );
  }

  /// 要写进 Firestore 的栏位（updatedAt 由调用方加）。
  /// 内置头像时 avatarImg 写成 null 的话车机会读到空，所以直接不带这个栏位，并由 service 用 FieldValue.delete 清掉。
  Map<String, Object?> toMap() => {
        'name': cleanName(name),
        'avatarId': avatarId,
        if (isCustom) 'avatarImg': avatarImg,
      };

  CarProfile copyWith({String? name, int? avatarId, String? avatarImg, bool clearImg = false}) => CarProfile(
        name: name ?? this.name,
        avatarId: avatarId ?? this.avatarId,
        avatarImg: clearImg ? null : (avatarImg ?? this.avatarImg),
      );
}
