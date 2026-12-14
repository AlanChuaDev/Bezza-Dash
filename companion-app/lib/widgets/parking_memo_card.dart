import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:image_picker/image_picker.dart';

import '../services/car_location.dart';
import '../services/launch_links.dart';
import '../services/parking_memo.dart';
import '../theme/app_theme.dart';

/// 停车记录：一张停车位照片 + 楼层 / 位置备注。
/// 照片只留在手机里；备注存手机，[onNote] 再把它同步给车机那份记录。
class ParkingMemoCard extends StatefulWidget {
  const ParkingMemoCard({
    super.key,
    this.carNote = '',
    this.parkedAt,
    this.drivingAt,
    this.onNote,
    this.store,
  });

  /// 云端那份备注（以前记的、或另一台手机记的）；手机里没有备注时显示它。
  final String carNote;

  /// 车这次停好的时间 / 车正在开时最新位置的时间，用来看这份记录是不是上一次的。
  final DateTime? parkedAt;
  final DateTime? drivingAt;

  /// 备注改了（空的 = 删掉）。
  final Future<void> Function(String note)? onNote;

  final ParkingMemoStore? store;

  @override
  State<ParkingMemoCard> createState() => _ParkingMemoCardState();
}

class _ParkingMemoCardState extends State<ParkingMemoCard> {
  late final ParkingMemoStore _store =
      widget.store ?? ParkingMemoStore(dir: LaunchLinks.filesDir);
  final _picker = ImagePicker();
  final _note = TextEditingController();
  final _focus = FocusNode();

  ParkingMemo _memo = const ParkingMemo();
  File? _photo;
  bool _loaded = false;
  bool _busy = false;
  bool _saving = false;

  /// 输入框里现在该显示的、已经存好的备注。
  String get _savedNote => _memo.note.isNotEmpty ? _memo.note : widget.carNote;

  bool get _dirty => ParkingMemo.cleanNote(_note.text) != _savedNote;

  @override
  void initState() {
    super.initState();
    _focus.addListener(() {
      if (!_focus.hasFocus) _saveNote();
    });
    _load();
  }

  @override
  void didUpdateWidget(ParkingMemoCard old) {
    super.didUpdateWidget(old);
    // 云端的备注变了（车机清掉、另一台手机改了），没在打字就跟着显示
    if (old.carNote != widget.carNote &&
        !_focus.hasFocus &&
        _memo.note.isEmpty) {
      _note.text = widget.carNote;
    }
  }

  @override
  void dispose() {
    _note.dispose();
    _focus.dispose();
    super.dispose();
  }

  Future<void> _load() async {
    var memo = await _store.load();
    // 拍照时系统把 app 收掉了：回来后把那张照片捡回来
    try {
      final lost = await _picker.retrieveLostData();
      final f = lost.file;
      if (f != null) memo = await _store.savePhoto(File(f.path));
    } catch (_) {}
    final photo = await _store.photoFile(memo);
    if (!mounted) return;
    setState(() {
      _memo = memo;
      _photo = photo;
      _loaded = true;
      _note.text = _savedNote;
    });
  }

  void _toast(String text) {
    if (!mounted) return;
    ScaffoldMessenger.of(context)
      ..hideCurrentSnackBar()
      ..showSnackBar(SnackBar(content: Text(text)));
  }

  Future<void> _saveNote() async {
    // 按「完成」会同时触发提交和失去焦点，只存一次
    if (!_loaded || !_dirty || _saving) return;
    _saving = true;
    final ParkingMemo memo;
    try {
      memo = await _store.saveNote(_note.text);
    } finally {
      _saving = false;
    }
    if (!mounted) return;
    setState(() => _memo = memo);
    if (!_focus.hasFocus) _note.text = memo.note;
    try {
      await widget.onNote?.call(memo.note);
    } catch (_) {
      _toast('备注已存在手机，联网后会同步');
    }
  }

  Future<void> _takePhoto() async {
    if (_busy) return;
    setState(() => _busy = true);
    try {
      final shot = await _picker.pickImage(
        source: ImageSource.camera,
        maxWidth: 1600,
        maxHeight: 1600,
        imageQuality: 80,
      );
      if (shot == null) return; // 没拍就退出来了
      final memo = await _store.savePhoto(File(shot.path));
      final photo = await _store.photoFile(memo);
      if (!mounted) return;
      setState(() {
        _memo = memo;
        _photo = photo;
      });
    } on PlatformException catch (e) {
      _toast(switch (e.code) {
        'camera_access_denied' => '没有相机权限：到系统设置里允许本 app 用相机',
        'no_available_camera' => '这台手机没有可用的相机',
        _ => '打不开相机',
      });
    } catch (_) {
      _toast('照片存不进手机，请再试一次');
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _removePhoto() async {
    final memo = await _store.removePhoto();
    if (!mounted) return;
    setState(() {
      _memo = memo;
      _photo = null;
    });
  }

  Future<void> _clearAll() async {
    await _store.clear();
    if (!mounted) return;
    setState(() {
      _memo = const ParkingMemo();
      _photo = null;
      _note.text = '';
    });
    try {
      await widget.onNote?.call('');
    } catch (_) {}
  }

  void _viewPhoto(File f) {
    Navigator.push(
      context,
      MaterialPageRoute<void>(
        fullscreenDialog: true,
        builder: (_) => Scaffold(
          backgroundColor: Colors.black,
          appBar: AppBar(
            backgroundColor: Colors.black,
            foregroundColor: Colors.white,
            title: const Text('停车位照片'),
          ),
          body: Center(
            child: InteractiveViewer(maxScale: 5, child: Image.file(f)),
          ),
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final c = context.appColors;
    final at = _memo.savedAt;
    final stale =
        _memo.isStale(parkedAt: widget.parkedAt, drivingAt: widget.drivingAt);
    return Container(
      padding: const EdgeInsets.all(10),
      decoration: BoxDecoration(
        color: c.cardAlt,
        borderRadius: BorderRadius.circular(12),
        border: Border.all(color: c.border),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              _photoBox(c),
              const SizedBox(width: 10),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    TextField(
                      controller: _note,
                      focusNode: _focus,
                      enabled: _loaded,
                      maxLength: ParkingMemo.maxNote,
                      textInputAction: TextInputAction.done,
                      onChanged: (_) => setState(() {}),
                      onSubmitted: (_) => _saveNote(),
                      decoration: InputDecoration(
                        isDense: true,
                        counterText: '',
                        labelText: '楼层 / 位置备注',
                        hintText: 'B2 · 红色柱子 · 电梯旁',
                        hintStyle: TextStyle(color: c.subtle, fontSize: 13),
                        suffixIcon: _loaded && _dirty
                            ? IconButton(
                                tooltip: '保存',
                                icon: Icon(Icons.check, color: c.accent),
                                onPressed: () {
                                  _focus.unfocus();
                                  _saveNote();
                                },
                              )
                            : null,
                      ),
                    ),
                    if (_photo != null)
                      Row(
                        children: [
                          TextButton.icon(
                            onPressed: _busy ? null : _takePhoto,
                            icon: const Icon(Icons.photo_camera, size: 18),
                            label: const Text('重拍'),
                          ),
                          TextButton.icon(
                            onPressed: _busy ? null : _removePhoto,
                            icon: const Icon(Icons.delete_outline, size: 18),
                            label: const Text('删除'),
                          ),
                        ],
                      ),
                  ],
                ),
              ),
            ],
          ),
          if (stale)
            Row(
              children: [
                Icon(Icons.history, size: 16, color: c.warn),
                const SizedBox(width: 6),
                Expanded(
                  child: Text('这是上次停车记的',
                      style: TextStyle(color: c.warn, fontSize: 12)),
                ),
                TextButton(onPressed: _clearAll, child: const Text('清除')),
              ],
            )
          else if (at != null && !_memo.isEmpty)
            Padding(
              padding: const EdgeInsets.only(top: 6),
              child: Text('记于 ${formatClock(at, DateTime.now())} · 照片只存在这台手机',
                  style: TextStyle(color: c.muted, fontSize: 11)),
            ),
        ],
      ),
    );
  }

  Widget _photoBox(AppColors c) {
    const size = 76.0;
    final f = _photo;
    final radius = BorderRadius.circular(10);
    if (f != null) {
      return Semantics(
        button: true,
        label: '看停车位照片',
        child: InkWell(
          onTap: () => _viewPhoto(f),
          borderRadius: radius,
          child: ClipRRect(
            borderRadius: radius,
            child: Image.file(
              f,
              width: size,
              height: size,
              fit: BoxFit.cover,
              cacheWidth: 300,
              errorBuilder: (_, __, ___) => SizedBox(
                width: size,
                height: size,
                child: Icon(Icons.broken_image_outlined, color: c.subtle),
              ),
            ),
          ),
        ),
      );
    }
    return Material(
      color: c.accent.withOpacity(0.14),
      borderRadius: radius,
      child: InkWell(
        onTap: _loaded && !_busy ? _takePhoto : null,
        borderRadius: radius,
        child: SizedBox(
          width: size,
          height: size,
          child: _busy
              ? const Center(
                  child: SizedBox(
                      width: 20,
                      height: 20,
                      child: CircularProgressIndicator(strokeWidth: 2)))
              : Column(
                  mainAxisAlignment: MainAxisAlignment.center,
                  children: [
                    Icon(Icons.photo_camera, color: c.accent),
                    const SizedBox(height: 4),
                    Text('拍照',
                        style: TextStyle(
                            color: c.accent,
                            fontSize: 13,
                            fontWeight: FontWeight.w600)),
                  ],
                ),
        ),
      ),
    );
  }
}
