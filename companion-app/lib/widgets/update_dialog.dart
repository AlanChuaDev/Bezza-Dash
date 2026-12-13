import 'dart:async';

import 'package:flutter/material.dart';

import '../services/update_service.dart';
import '../theme/app_theme.dart';

/// What the dialog does for real; tests pass a fake.
class UpdateActions {
  const UpdateActions();

  Future<String> download(
    UpdateInfo info, {
    required void Function(int received, int total) onProgress,
    required bool Function() isCancelled,
  }) =>
      UpdateService.download(info,
          onProgress: onProgress, isCancelled: isCancelled);

  Future<String> install(String path, UpdateInfo info) =>
      UpdateService.install(path, info);

  Future<void> snooze(int build) => UpdateService.snooze(build);
}

bool _dialogOpen = false;

@visibleForTesting
void resetUpdateDialogGuard() => _dialogOpen = false;

/// Shows the update dialog (only one at a time).
Future<void> showUpdateDialog(
  BuildContext context,
  UpdateInfo info, {
  UpdateActions actions = const UpdateActions(),
}) async {
  if (_dialogOpen) return;
  _dialogOpen = true;
  try {
    await showDialog<void>(
      context: context,
      barrierDismissible: false,
      builder: (_) => UpdateDialog(info: info, actions: actions),
    );
  } finally {
    _dialogOpen = false;
  }
}

/// Checks for an update once when it first appears and offers it in a dialog
/// (unless the user postponed it within the last 24 hours).
class UpdatePrompt extends StatefulWidget {
  const UpdatePrompt({super.key, required this.child});

  final Widget child;

  @override
  State<UpdatePrompt> createState() => _UpdatePromptState();
}

class _UpdatePromptState extends State<UpdatePrompt> {
  @override
  void initState() {
    super.initState();
    UpdateService.check().then((u) {
      if (!mounted || u == null) return;
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (mounted) showUpdateDialog(context, u);
      });
    });
  }

  @override
  Widget build(BuildContext context) => widget.child;
}

enum UpdatePhase { ask, downloading, failed, needsPermission }

class UpdateDialog extends StatefulWidget {
  const UpdateDialog({
    super.key,
    required this.info,
    this.actions = const UpdateActions(),
  });

  final UpdateInfo info;
  final UpdateActions actions;

  @override
  State<UpdateDialog> createState() => _UpdateDialogState();
}

class _UpdateDialogState extends State<UpdateDialog> {
  UpdatePhase _phase = UpdatePhase.ask;
  int _received = 0;
  int _total = 0;
  int _gen = 0; // bumped by cancel / dispose: an older download is ignored
  String? _path;

  @override
  void initState() {
    super.initState();
    _total = widget.info.sizeBytes;
  }

  @override
  void dispose() {
    _gen++; // stop the download if the dialog goes away
    super.dispose();
  }

  Future<void> _start() async {
    final gen = ++_gen;
    setState(() {
      _phase = UpdatePhase.downloading;
      _received = 0;
    });
    try {
      final path = await widget.actions.download(
        widget.info,
        onProgress: (r, t) {
          if (mounted && gen == _gen) {
            setState(() {
              _received = r;
              if (t > 0) _total = t;
            });
          }
        },
        isCancelled: () => gen != _gen,
      );
      if (!mounted || gen != _gen) return;
      _path = path;
      await _install();
    } catch (e) {
      if (!mounted || gen != _gen || UpdateService.isCancelledError(e)) return;
      setState(() => _phase = UpdatePhase.failed);
    }
  }

  Future<void> _install() async {
    final path = _path;
    if (path == null) return;
    final r = await widget.actions.install(path, widget.info);
    if (!mounted) return;
    if (r == 'needs_permission') {
      setState(() => _phase = UpdatePhase.needsPermission);
    } else {
      Navigator.of(context).pop();
    }
  }

  Future<void> _later() async {
    await widget.actions.snooze(widget.info.build);
    if (mounted) Navigator.of(context).pop();
  }

  void _cancelDownload() {
    _gen++;
    setState(() => _phase = UpdatePhase.ask);
  }

  String _mb(int bytes) => '${(bytes / 1048576).toStringAsFixed(1)} MB';

  @override
  Widget build(BuildContext context) {
    final c = context.appColors;
    final info = widget.info;
    final fraction = UpdateService.progressFraction(_received, _total);
    return AlertDialog(
      title: const Text('发现新版本'),
      content: SingleChildScrollView(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              '构建 ${info.build}${info.sizeBytes > 0 ? ' · ${_mb(info.sizeBytes)}' : ''}',
              style: TextStyle(color: c.muted, fontSize: 13),
            ),
            if (info.notes.isNotEmpty) ...[
              const SizedBox(height: 12),
              Text('更新说明',
                  style: TextStyle(
                      color: c.muted, fontSize: 12, fontWeight: FontWeight.w600)),
              const SizedBox(height: 4),
              ConstrainedBox(
                constraints: const BoxConstraints(maxHeight: 180),
                child: SingleChildScrollView(
                  child: Text(info.notes,
                      style: TextStyle(
                          color: Theme.of(context).colorScheme.onSurface,
                          fontSize: 13.5,
                          height: 1.4)),
                ),
              ),
            ],
            if (_phase == UpdatePhase.downloading) ...[
              const SizedBox(height: 16),
              LinearProgressIndicator(value: fraction, minHeight: 6),
              const SizedBox(height: 6),
              Text(UpdateService.percentText(_received, _total),
                  key: const Key('update-percent'),
                  style: TextStyle(color: c.muted, fontSize: 12)),
            ],
            if (_phase == UpdatePhase.failed) ...[
              const SizedBox(height: 16),
              Text('下载没成功，可能网络不太好。点「重试」再来一次。',
                  style: TextStyle(color: c.danger, fontSize: 13)),
            ],
            if (_phase == UpdatePhase.needsPermission) ...[
              const SizedBox(height: 16),
              Text('请在刚打开的设置里，允许 Bezza 安装应用，然后回来点「继续安装」。',
                  style: TextStyle(color: c.warn, fontSize: 13)),
            ],
          ],
        ),
      ),
      actions: switch (_phase) {
        UpdatePhase.ask => [
            TextButton(onPressed: _later, child: const Text('下次再说')),
            FilledButton(onPressed: _start, child: const Text('立即更新')),
          ],
        UpdatePhase.downloading => [
            TextButton(onPressed: _cancelDownload, child: const Text('取消')),
          ],
        UpdatePhase.failed => [
            TextButton(onPressed: _later, child: const Text('下次再说')),
            FilledButton(onPressed: _start, child: const Text('重试')),
          ],
        UpdatePhase.needsPermission => [
            TextButton(onPressed: _later, child: const Text('下次再说')),
            FilledButton(onPressed: _install, child: const Text('继续安装')),
          ],
      },
    );
  }
}
