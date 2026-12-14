import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../services/firestore_service.dart';
import '../services/place_search.dart';
import '../services/shared_place.dart';
import '../theme/app_theme.dart';
import '../widgets/state_views.dart';
import 'send_destination_screen.dart';

/// 别的 app（Google 地图、Waze…）点「分享」进来的地点：
/// 先认出是哪里，再交给「发送目的地」那一页确认、发送。
class SharedPlaceScreen extends StatefulWidget {
  const SharedPlaceScreen({super.key, required this.text, this.resolver});

  final String text;

  /// 测试用；平时真的去跟短链。
  final LinkResolver? resolver;

  static const failMessage = '认不出这个链接，试试复制地点名';

  @override
  State<SharedPlaceScreen> createState() => _SharedPlaceScreenState();
}

class _SharedPlaceScreenState extends State<SharedPlaceScreen> {
  bool _failed = false;

  @override
  void initState() {
    super.initState();
    _resolve();
  }

  Future<void> _resolve() async {
    SharedPlace? p;
    try {
      p = await resolveSharedText(widget.text, resolver: widget.resolver);
    } catch (_) {}
    if (!mounted) return;
    if (p == null) {
      setState(() => _failed = true);
      return;
    }
    _openSend(
      place: p.hasCoords
          ? PlaceResult(
              name: p.name, address: p.address, lat: p.lat!, lng: p.lng!)
          : null,
      query: p.hasCoords ? null : p.name,
    );
  }

  /// 换成「发送目的地」那一页：确认、发送、记进最近目的地都用它原来的。
  void _openSend({PlaceResult? place, String? query}) {
    final fs = context.read<FirestoreService>();
    Navigator.pushReplacement(
      context,
      MaterialPageRoute<void>(
        builder: (_) => Provider<FirestoreService>.value(
          value: fs,
          child:
              SendDestinationScreen(initialPlace: place, initialQuery: query),
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final c = context.appColors;
    return Scaffold(
      appBar: AppBar(title: const Text('发送到车机')),
      body: !_failed
          ? const LoadingView(label: '正在认这个地点…')
          : Padding(
              padding: const EdgeInsets.all(24),
              child: Column(
                mainAxisAlignment: MainAxisAlignment.center,
                children: [
                  Icon(Icons.link_off, size: 48, color: c.subtle),
                  const SizedBox(height: 16),
                  const Text(SharedPlaceScreen.failMessage,
                      textAlign: TextAlign.center,
                      style:
                          TextStyle(fontSize: 16, fontWeight: FontWeight.w600)),
                  const SizedBox(height: 10),
                  Text(widget.text,
                      maxLines: 4,
                      overflow: TextOverflow.ellipsis,
                      textAlign: TextAlign.center,
                      style: TextStyle(color: c.muted, fontSize: 12)),
                  const SizedBox(height: 20),
                  ElevatedButton.icon(
                    onPressed: () => _openSend(),
                    icon: const Icon(Icons.search),
                    label: const Text('自己搜地点'),
                  ),
                ],
              ),
            ),
    );
  }
}
