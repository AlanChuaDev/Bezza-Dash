import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../services/firestore_service.dart';
import '../theme/app_theme.dart';
import '../widgets/state_views.dart';
import 'send_destination_screen.dart';

/// 别的 app（Google 地图、Waze…）点「分享」进来的地点：
/// 不在手机上认地点，直接把分享的文字 / 链接发给车机，车机自己解析
/// （和以前用 ntfy 一样）。
class SharedPlaceScreen extends StatefulWidget {
  const SharedPlaceScreen({super.key, required this.text, this.sender});

  final String text;

  /// 测试用；平时写进 Firestore 的 destinationQueue。
  final Future<void> Function(String text)? sender;

  static const sentMessage = '已发送到车机';
  static const failMessage = '发送失败，检查网络后再试';

  @override
  State<SharedPlaceScreen> createState() => _SharedPlaceScreenState();
}

enum _Phase { sending, sent, failed }

class _SharedPlaceScreenState extends State<SharedPlaceScreen> {
  _Phase _phase = _Phase.sending;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) => _send());
  }

  Future<void> _send() async {
    if (!mounted) return;
    setState(() => _phase = _Phase.sending);
    try {
      final send = widget.sender ??
          context.read<FirestoreService>().sendSharedLink;
      await send(widget.text);
      if (!mounted) return;
      setState(() => _phase = _Phase.sent);
    } catch (_) {
      if (!mounted) return;
      setState(() => _phase = _Phase.failed);
    }
  }

  /// 想自己挑地点时：换成「发送目的地」那一页。
  void _openSearch() {
    final fs = context.read<FirestoreService>();
    Navigator.pushReplacement(
      context,
      MaterialPageRoute<void>(
        builder: (_) => Provider<FirestoreService>.value(
          value: fs,
          child: const SendDestinationScreen(),
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final c = context.appColors;
    final sent = _phase == _Phase.sent, failed = _phase == _Phase.failed;
    return Scaffold(
      appBar: AppBar(title: const Text('发送到车机')),
      body: _phase == _Phase.sending
          ? const LoadingView(label: '正在发给车机…')
          : Padding(
              padding: const EdgeInsets.all(24),
              child: Column(
                mainAxisAlignment: MainAxisAlignment.center,
                children: [
                  Icon(sent ? Icons.check_circle : Icons.cloud_off,
                      size: 52, color: sent ? c.success : c.subtle),
                  const SizedBox(height: 16),
                  Text(
                      sent
                          ? SharedPlaceScreen.sentMessage
                          : SharedPlaceScreen.failMessage,
                      textAlign: TextAlign.center,
                      style: const TextStyle(
                          fontSize: 18, fontWeight: FontWeight.w700)),
                  if (sent) ...[
                    const SizedBox(height: 6),
                    Text('车机收到后会自己认出地点、出路线',
                        style: TextStyle(color: c.muted, fontSize: 13)),
                  ],
                  const SizedBox(height: 10),
                  Text(widget.text,
                      maxLines: 4,
                      overflow: TextOverflow.ellipsis,
                      textAlign: TextAlign.center,
                      style: TextStyle(color: c.muted, fontSize: 12)),
                  const SizedBox(height: 20),
                  if (failed)
                    ElevatedButton.icon(
                      onPressed: _send,
                      icon: const Icon(Icons.refresh),
                      label: const Text('重试'),
                    )
                  else
                    TextButton.icon(
                      onPressed: _openSearch,
                      icon: const Icon(Icons.search),
                      label: const Text('改成自己搜地点'),
                    ),
                ],
              ),
            ),
    );
  }
}
