import 'dart:convert';
import 'dart:typed_data';

import 'package:flutter/material.dart';

import '../models/car_profile.dart';

/// 圆形头像：内置头像读 assets/avatars/av{id}.png，自己上传的读 base64 JPEG。
class AvatarView extends StatelessWidget {
  const AvatarView({
    super.key,
    this.avatarId = 0,
    this.imageBytes,
    this.size = 48,
    this.selected = false,
  });

  AvatarView.profile(CarProfile p, {Key? key, double size = 48})
      : this(key: key, avatarId: p.avatarId, imageBytes: p.isCustom ? decodeAvatar(p.avatarImg) : null, size: size);

  final int avatarId;
  final Uint8List? imageBytes;
  final double size;
  final bool selected;

  static Uint8List? decodeAvatar(String? b64) {
    if (b64 == null || b64.isEmpty) return null;
    try {
      return base64Decode(b64);
    } catch (_) {
      return null;
    }
  }

  @override
  Widget build(BuildContext context) {
    final Widget image;
    if (avatarId == CarProfile.customAvatarId && imageBytes != null) {
      image = Image.memory(imageBytes!, width: size, height: size, fit: BoxFit.cover, gaplessPlayback: true,
          errorBuilder: (_, __, ___) => _fallback());
    } else if (avatarId >= 0 && avatarId < CarProfile.builtInCount) {
      image = Image.asset('assets/avatars/av$avatarId.png',
          width: size, height: size, fit: BoxFit.cover, errorBuilder: (_, __, ___) => _fallback());
    } else {
      image = _fallback();
    }
    return Container(
      width: size,
      height: size,
      decoration: BoxDecoration(
        shape: BoxShape.circle,
        border: Border.all(color: selected ? const Color(0xFFa78bfa) : Colors.transparent, width: selected ? 3 : 0),
      ),
      child: ClipOval(child: image),
    );
  }

  Widget _fallback() => Container(
        width: size,
        height: size,
        color: const Color(0xFF242424),
        child: Icon(Icons.person, color: const Color(0xFF8A8A8A), size: size * 0.6),
      );
}
