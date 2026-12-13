import 'dart:convert';
import 'dart:typed_data';

import 'package:image/image.dart' as img;

/// 自己上传的头像：裁成正方形 → 缩到 128×128 → JPEG（质量约 80）。
/// 约定里 avatarImg 是 base64 且 ≤16KB，所以这里按「base64 字串长度 ≤ 16384」算（最严的理解），
/// 超了就一路降质量，最低 25；还是超了就失败。纯 Dart，可以在 isolate 里跑，也可以直接单元测试。
const int avatarSize = 128;
const int avatarMaxBase64Chars = 16 * 1024;
const int avatarStartQuality = 80;
const int avatarMinQuality = 25;

class AvatarResult {
  const AvatarResult(this.jpeg, this.quality);
  final Uint8List jpeg;
  final int quality;
  String get base64 => base64Encode(jpeg);
}

/// 压缩失败（图片读不出来，或者怎么压都超过上限）时回 null。
AvatarResult? compressAvatar(Uint8List bytes) {
  img.Image? src;
  try {
    src = img.decodeImage(bytes);
  } catch (_) {
    return null;
  }
  if (src == null || src.width < 1 || src.height < 1) return null;
  src = img.bakeOrientation(src); // 手机照片常带旋转标记
  final side = src.width < src.height ? src.width : src.height;
  final square = img.copyCrop(
    src,
    x: (src.width - side) ~/ 2,
    y: (src.height - side) ~/ 2,
    width: side,
    height: side,
  );
  final small = img.copyResize(
    square,
    width: avatarSize,
    height: avatarSize,
    interpolation: img.Interpolation.average,
  );
  for (var q = avatarStartQuality; q >= avatarMinQuality; q -= 10) {
    final jpg = Uint8List.fromList(img.encodeJpg(small, quality: q));
    if (base64Encode(jpg).length <= avatarMaxBase64Chars) return AvatarResult(jpg, q);
  }
  return null;
}

/// 给 compute() 用的顶层函数：只返回 base64 字串（跨 isolate 传输更轻）。
String? compressAvatarToBase64(Uint8List bytes) => compressAvatar(bytes)?.base64;
