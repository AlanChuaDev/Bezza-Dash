import 'dart:async';

import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:image_picker/image_picker.dart';
import 'package:provider/provider.dart';

import '../models/car_profile.dart';
import '../services/avatar_codec.dart';
import '../services/firestore_service.dart';
import '../widgets/avatar_view.dart';
import 'notification_settings_screen.dart';
import '../theme/glass.dart';

const _accent = Color(0xFFa78bfa);
const _blue = Color(0xFF3B82F6);
const _card = Color(0x17FFFFFF); // 玻璃：白 9%
const _glassBorder = Color(0x29FFFFFF);
const _field = Color(0x1AFFFFFF);
const _muted = Color(0xFFC8C9E4);

/// 我的资料：头像 + 名字，保存后车机的顶栏 / 欢迎页会用。
class ProfileScreen extends StatefulWidget {
  const ProfileScreen({super.key});

  @override
  State<ProfileScreen> createState() => _ProfileScreenState();
}

class _ProfileScreenState extends State<ProfileScreen> {
  final _name = TextEditingController();
  final _picker = ImagePicker();

  int _avatarId = 0;
  String? _customB64; // 自己上传的头像（已压缩好的 base64）
  Uint8List? _customBytes;
  bool _loading = true;
  bool _busy = false; // 压缩图片中
  bool _saving = false;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) => _load());
  }

  @override
  void dispose() {
    _name.dispose();
    super.dispose();
  }

  Future<void> _load() async {
    try {
      final p = await context
          .read<FirestoreService>()
          .profileStream()
          .first
          .timeout(const Duration(seconds: 5));
      if (!mounted) return;
      setState(() {
        _name.text = p.name == CarProfile.defaultName ? '' : p.name;
        _avatarId = p.avatarId;
        if (p.isCustom) {
          _customB64 = p.avatarImg;
          _customBytes = AvatarView.decodeAvatar(p.avatarImg);
        }
        _loading = false;
      });
    } catch (_) {
      if (mounted) setState(() => _loading = false);
    }
  }

  void _toast(String msg) =>
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(msg)));

  Future<void> _pickImage() async {
    if (_busy) return;
    XFile? file;
    try {
      file = await _picker.pickImage(source: ImageSource.gallery, maxWidth: 1600, maxHeight: 1600);
    } catch (e) {
      if (mounted) _toast('打不开相册：$e');
      return;
    }
    if (file == null || !mounted) return;
    setState(() => _busy = true);
    try {
      final raw = await file.readAsBytes();
      final b64 = await compute(compressAvatarToBase64, raw);
      if (!mounted) return;
      if (b64 == null) {
        _toast('这张图片处理不了，换一张试试');
      } else {
        setState(() {
          _customB64 = b64;
          _customBytes = AvatarView.decodeAvatar(b64);
          _avatarId = CarProfile.customAvatarId;
        });
      }
    } catch (e) {
      if (mounted) _toast('图片处理失败：$e');
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _save() async {
    final profile = CarProfile(
      name: CarProfile.cleanName(_name.text),
      avatarId: _avatarId,
      avatarImg: _avatarId == CarProfile.customAvatarId ? _customB64 : null,
    );
    setState(() => _saving = true);
    var offline = false;
    try {
      await context.read<FirestoreService>().saveProfile(profile);
    } on TimeoutException {
      offline = true; // 已排队，联网后自动送出
    } catch (e) {
      if (!mounted) return;
      setState(() => _saving = false);
      _toast('保存失败：$e');
      return;
    }
    if (!mounted) return;
    _toast(offline ? '没有网络，已记在手机上，联网后自动同步到车机' : '已保存，车机很快会更新');
    Navigator.pop(context);
  }

  @override
  Widget build(BuildContext context) {
    final customSelected = _avatarId == CarProfile.customAvatarId;
    return AuroraScaffold(
      appBar: AppBar(title: const Text('我的资料')),
      body: _loading
          ? const Center(child: CircularProgressIndicator())
          : ListView(
              padding: const EdgeInsets.fromLTRB(20, 12, 20, 32),
              children: [
                Center(
                  child: GestureDetector(
                    onTap: _pickImage,
                    child: Stack(
                      alignment: Alignment.bottomRight,
                      children: [
                        AvatarView(
                          avatarId: _avatarId,
                          imageBytes: customSelected ? _customBytes : null,
                          size: 112,
                        ),
                        Container(
                          padding: const EdgeInsets.all(6),
                          decoration: const BoxDecoration(color: _accent, shape: BoxShape.circle),
                          child: _busy
                              ? const SizedBox(
                                  width: 16,
                                  height: 16,
                                  child: CircularProgressIndicator(strokeWidth: 2, color: Colors.black))
                              : const Icon(Icons.camera_alt, size: 16, color: Colors.black),
                        ),
                      ],
                    ),
                  ),
                ),
                const SizedBox(height: 6),
                const Center(child: Text('点头像可以上传自己的照片', style: TextStyle(color: _muted, fontSize: 12))),
                const SizedBox(height: 20),
                TextField(
                  controller: _name,
                  textAlign: TextAlign.center,
                  style: const TextStyle(color: Colors.white, fontSize: 18),
                  inputFormatters: [LengthLimitingTextInputFormatter(CarProfile.maxNameLength)],
                  decoration: InputDecoration(
                    hintText: '名字（最多 8 个字，默认「车主」）',
                    hintStyle: const TextStyle(color: Color(0xFF9597B8), fontSize: 13),
                    filled: true,
                    fillColor: _field,
                    border: OutlineInputBorder(borderRadius: BorderRadius.circular(12), borderSide: BorderSide.none),
                  ),
                ),
                const SizedBox(height: 24),
                const Text('选一个头像', style: TextStyle(color: _muted, fontSize: 13)),
                const SizedBox(height: 10),
                GridView.count(
                  crossAxisCount: 4,
                  shrinkWrap: true,
                  physics: const NeverScrollableScrollPhysics(),
                  mainAxisSpacing: 12,
                  crossAxisSpacing: 12,
                  children: [
                    for (var i = 0; i < CarProfile.builtInCount; i++)
                      GestureDetector(
                        onTap: () => setState(() => _avatarId = i),
                        child: Center(child: AvatarView(avatarId: i, size: 68, selected: _avatarId == i)),
                      ),
                    _UploadCell(
                      imageBytes: _customBytes,
                      selected: customSelected,
                      busy: _busy,
                      onTap: () {
                        // 已有自己的头像又没选中：先选中；已经选中：重新挑一张
                        if (_customBytes != null && !customSelected) {
                          setState(() => _avatarId = CarProfile.customAvatarId);
                        } else {
                          _pickImage();
                        }
                      },
                    ),
                  ],
                ),
                const SizedBox(height: 28),
                SizedBox(
                  height: 50,
                  child: FilledButton(
                    style: FilledButton.styleFrom(
                      backgroundColor: _blue,
                      foregroundColor: Colors.white,
                      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                    ),
                    onPressed: (_saving || _busy) ? null : _save,
                    child: _saving
                        ? const SizedBox(
                            width: 20, height: 20, child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white))
                        : const Text('保存并同步到车机', style: TextStyle(fontSize: 16)),
                  ),
                ),
                const SizedBox(height: 24),
                Container(
                  decoration: BoxDecoration(color: _card, borderRadius: BorderRadius.circular(14), border: Border.all(color: _glassBorder)),
                  child: ListTile(
                    leading: const Icon(Icons.notifications_outlined, color: _accent),
                    title: const Text('提醒设置'),
                    subtitle: const Text('到期提醒、续航、胎压、车机离线', style: TextStyle(color: _muted, fontSize: 12)),
                    trailing: const Icon(Icons.chevron_right, color: _muted),
                    onTap: () => Navigator.push(
                        context, MaterialPageRoute(builder: (_) => const NotificationSettingsScreen())),
                  ),
                ),
              ],
            ),
    );
  }
}

/// 「＋上传」格：虚线框；传过自己的头像就显示那张。
class _UploadCell extends StatelessWidget {
  const _UploadCell({required this.imageBytes, required this.selected, required this.busy, required this.onTap});

  final Uint8List? imageBytes;
  final bool selected;
  final bool busy;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    return GestureDetector(
      onTap: onTap,
      child: Center(
        child: SizedBox(
          width: 68,
          height: 68,
          child: imageBytes != null
              ? Stack(
                  alignment: Alignment.bottomRight,
                  children: [
                    AvatarView(avatarId: CarProfile.customAvatarId, imageBytes: imageBytes, size: 68, selected: selected),
                    Container(
                      padding: const EdgeInsets.all(3),
                      decoration: const BoxDecoration(color: _field, shape: BoxShape.circle),
                      child: const Icon(Icons.edit, size: 12, color: Colors.white70),
                    ),
                  ],
                )
              : CustomPaint(
                  painter: _DashedCirclePainter(),
                  child: Center(
                    child: busy
                        ? const SizedBox(width: 20, height: 20, child: CircularProgressIndicator(strokeWidth: 2))
                        : const Column(
                            mainAxisSize: MainAxisSize.min,
                            children: [
                              Icon(Icons.add, color: _muted, size: 22),
                              Text('上传', style: TextStyle(color: _muted, fontSize: 11)),
                            ],
                          ),
                  ),
                ),
        ),
      ),
    );
  }
}

class _DashedCirclePainter extends CustomPainter {
  @override
  void paint(Canvas canvas, Size size) {
    final paint = Paint()
      ..color = const Color(0x66FFFFFF)
      ..style = PaintingStyle.stroke
      ..strokeWidth = 1.5;
    final r = size.width / 2 - 1;
    final c = Offset(size.width / 2, size.height / 2);
    const dashes = 24;
    for (var i = 0; i < dashes; i++) {
      final a = 2 * 3.141592653589793 * i / dashes;
      canvas.drawArc(Rect.fromCircle(center: c, radius: r), a, 2 * 3.141592653589793 / dashes * 0.55, false, paint);
    }
  }

  @override
  bool shouldRepaint(covariant CustomPainter oldDelegate) => false;
}
