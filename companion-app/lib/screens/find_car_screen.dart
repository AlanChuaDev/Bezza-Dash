import 'package:flutter/material.dart';
import 'package:firebase_auth/firebase_auth.dart';
import 'package:google_maps_flutter/google_maps_flutter.dart';
import 'package:provider/provider.dart';
import '../services/firestore_service.dart';
import 'connect_car_screen.dart';

class FindCarScreen extends StatefulWidget {
  const FindCarScreen({super.key});

  @override
  State<FindCarScreen> createState() => _FindCarScreenState();
}

class _FindCarScreenState extends State<FindCarScreen> {
  GoogleMapController? _mapController;
  static const LatLng _defaultLocation = LatLng(3.1390, 101.6869);

  void _moveCameraTo(LatLng position) {
    _mapController?.animateCamera(CameraUpdate.newLatLng(position));
  }

  Future<void> _confirmSignOut(BuildContext context) async {
    final email = FirebaseAuth.instance.currentUser?.email ?? '';
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('退出登录'),
        content: Text(email.isEmpty ? '确定要退出吗？' : '当前账号：$email\n确定要退出吗？'),
        actions: [
          TextButton(
              onPressed: () => Navigator.pop(ctx, false),
              child: const Text('取消')),
          TextButton(
              onPressed: () => Navigator.pop(ctx, true),
              child: const Text('退出')),
        ],
      ),
    );
    if (ok == true) await FirebaseAuth.instance.signOut();
  }

  @override
  Widget build(BuildContext context) {
    final fs = context.read<FirestoreService>();
    return Scaffold(
      appBar: AppBar(
        title: const Text('找我的车'),
        actions: [
          IconButton(
            icon: const Icon(Icons.link),
            tooltip: '连接车机',
            onPressed: () => Navigator.push(
              context,
              MaterialPageRoute(
                builder: (_) => Provider<FirestoreService>.value(
                  value: fs,
                  child: const ConnectCarScreen(),
                ),
              ),
            ),
          ),
          IconButton(
            icon: const Icon(Icons.logout),
            tooltip: '退出登录',
            onPressed: () => _confirmSignOut(context),
          ),
        ],
      ),
      body: StreamBuilder<Map<String, dynamic>?>(
        stream: fs.locationStream(),
        builder: (context, snap) {
          final data = snap.data;
          final pos = data != null
              ? LatLng(
                  (data['lat'] as num).toDouble(),
                  (data['lng'] as num).toDouble(),
                )
              : _defaultLocation;

          return Stack(
            children: [
              GoogleMap(
                onMapCreated: (c) {
                  _mapController = c;
                  if (data != null) _moveCameraTo(pos);
                },
                initialCameraPosition:
                    CameraPosition(target: pos, zoom: 16),
                markers: {
                  Marker(
                    markerId: const MarkerId('vehicle'),
                    position: pos,
                    infoWindow: InfoWindow(
                      title: 'Bezza',
                      snippet: data != null ? '实时位置' : '最后已知位置',
                    ),
                  ),
                },
                myLocationEnabled: true,
                myLocationButtonEnabled: false,
                mapType: MapType.normal,
                zoomControlsEnabled: false,
              ),
              if (snap.connectionState == ConnectionState.waiting)
                const Positioned(
                  top: 16,
                  left: 0,
                  right: 0,
                  child: Center(child: LinearProgressIndicator()),
                ),
              if (data == null && snap.connectionState != ConnectionState.waiting)
                const Positioned(
                  top: 16,
                  left: 0,
                  right: 0,
                  child: Center(
                    child: _InfoChip(label: '车机离线，显示最后位置'),
                  ),
                ),
              Positioned(
                left: 0,
                right: 0,
                bottom: 0,
                child: _buildControlPanel(fs),
              ),
            ],
          );
        },
      ),
    );
  }

  Widget _buildControlPanel(FirestoreService fs) {
    return Container(
      margin: const EdgeInsets.all(16),
      padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 16),
      decoration: BoxDecoration(
        color: const Color(0xFF1A1A1A),
        borderRadius: BorderRadius.circular(20),
        border: Border.all(color: const Color(0xFF2A2A2A)),
      ),
      child: Row(
        mainAxisAlignment: MainAxisAlignment.spaceEvenly,
        children: [
          _QuickAction(
            icon: Icons.lightbulb_outline,
            label: '闪灯',
            onTap: () => _sendCommand(fs, 'flashLights'),
          ),
          _QuickAction(
            icon: Icons.volume_up_outlined,
            label: '鸣笛',
            onTap: () => _sendCommand(fs, 'honkHorn'),
          ),
          _QuickAction(
            icon: Icons.lock_outline,
            label: '锁车',
            onTap: () => _sendCommand(fs, 'lockCar'),
          ),
          _QuickAction(
            icon: Icons.directions,
            label: '导航到车',
            onTap: () {},
          ),
        ],
      ),
    );
  }

  Future<void> _sendCommand(FirestoreService fs, String command) async {
    await fs.sendCommand(command);
    if (mounted) {
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text('指令已发送'),
          duration: const Duration(seconds: 2),
          behavior: SnackBarBehavior.floating,
        ),
      );
    }
  }
}

class _InfoChip extends StatelessWidget {
  final String label;
  const _InfoChip({required this.label});

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 6),
      decoration: BoxDecoration(
        color: const Color(0xFF1A1A1A),
        borderRadius: BorderRadius.circular(20),
        border: Border.all(color: const Color(0xFF2A2A2A)),
      ),
      child: Text(label,
          style: const TextStyle(fontSize: 12, color: Color(0xFF8A8A8A))),
    );
  }
}

class _QuickAction extends StatelessWidget {
  final IconData icon;
  final String label;
  final VoidCallback onTap;

  const _QuickAction({
    required this.icon,
    required this.label,
    required this.onTap,
  });

  @override
  Widget build(BuildContext context) {
    return GestureDetector(
      onTap: onTap,
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          Container(
            width: 52,
            height: 52,
            decoration: BoxDecoration(
              color: const Color(0xFF242424),
              borderRadius: BorderRadius.circular(14),
              border: Border.all(color: const Color(0xFF333333)),
            ),
            child: const Icon(Icons.bolt, color: Color(0xFFa78bfa), size: 24),
          ),
          const SizedBox(height: 6),
          Text(label,
              style:
                  Theme.of(context).textTheme.bodyMedium?.copyWith(fontSize: 11)),
        ],
      ),
    );
  }
}
