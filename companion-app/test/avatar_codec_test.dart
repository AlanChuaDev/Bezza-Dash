import 'dart:convert';
import 'dart:math';
import 'dart:typed_data';

import 'package:flutter_test/flutter_test.dart';
import 'package:image/image.dart' as img;
import 'package:bezza_companion/services/avatar_codec.dart';

Uint8List _png(int w, int h, {bool noise = false}) {
  final rnd = Random(7);
  final im = img.Image(width: w, height: h);
  for (var y = 0; y < h; y++) {
    for (var x = 0; x < w; x++) {
      im.setPixelRgb(
        x,
        y,
        noise ? rnd.nextInt(256) : (x * 255 ~/ w),
        noise ? rnd.nextInt(256) : (y * 255 ~/ h),
        noise ? rnd.nextInt(256) : 128,
      );
    }
  }
  return Uint8List.fromList(img.encodePng(im));
}

void main() {
  test('长方形照片：裁成正方形，缩到 128×128 的 JPEG，base64 不超过 16KB', () {
    final r = compressAvatar(_png(900, 500))!;
    final out = img.decodeJpg(r.jpeg)!;
    expect(out.width, 128);
    expect(out.height, 128);
    expect(r.base64.length, lessThanOrEqualTo(avatarMaxBase64Chars));
    expect(r.quality, avatarStartQuality); // 平滑的图用不着降质量
  });

  test('竖图和已经很小的图也行', () {
    expect(img.decodeJpg(compressAvatar(_png(300, 800))!.jpeg)!.width, 128);
    expect(img.decodeJpg(compressAvatar(_png(40, 40))!.jpeg)!.height, 128);
  });

  test('满是噪点（最难压）的图，最后也不超过上限', () {
    final r = compressAvatar(_png(600, 600, noise: true));
    expect(r, isNotNull);
    expect(r!.base64.length, lessThanOrEqualTo(avatarMaxBase64Chars));
    expect(base64Decode(r.base64), r.jpeg);
    expect(r.quality, lessThanOrEqualTo(avatarStartQuality));
  });

  test('不是图片的数据回 null', () {
    expect(compressAvatar(Uint8List.fromList([1, 2, 3, 4])), isNull);
    expect(compressAvatar(Uint8List(0)), isNull);
    expect(compressAvatarToBase64(Uint8List.fromList([9, 9, 9])), isNull);
  });
}
