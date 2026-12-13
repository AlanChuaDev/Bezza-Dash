import 'package:flutter/material.dart';
import 'package:google_maps_flutter/google_maps_flutter.dart';

/// FindCarScreen — shows the vehicle's last known location on a map
/// and provides quick controls (flash lights, honk horn).
class FindCarScreen extends StatefulWidget {
  const FindCarScreen({super.key});

  @override
  State<FindCarScreen> createState() => _FindCarScreenState();
}

class _FindCarScreenState extends State<FindCarScreen> {
  GoogleMapController? _mapController;

  // Placeholder location; will be replaced by Firestore-synced position
  static const LatLng _vehicleLocation = LatLng(3.1390, 101.6869);

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        title: const Text('找我的车'),
        actions: [
          IconButton(
            icon: const Icon(Icons.refresh),
            onPressed: _refreshLocation,
            tooltip: '刷新位置',
          ),
        ],
      ),
      body: Stack(
        children: [
          GoogleMap(
            onMapCreated: (controller) => _mapController = controller,
            initialCameraPosition: const CameraPosition(
              target: _vehicleLocation,
              zoom: 16,
            ),
            markers: {
              const Marker(
                markerId: MarkerId('vehicle'),
                position: _vehicleLocation,
                infoWindow: InfoWindow(title: 'Bezza'),
              ),
            },
            myLocationEnabled: true,
            myLocationButtonEnabled: false,
            mapType: MapType.normal,
            zoomControlsEnabled: false,
          ),
          Positioned(
            left: 0,
            right: 0,
            bottom: 0,
            child: _buildControlPanel(),
          ),
        ],
      ),
    );
  }

  Widget _buildControlPanel() {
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
            onTap: () => _flashLights(),
          ),
          _QuickAction(
            icon: Icons.volume_up_outlined,
            label: '鸣笛',
            onTap: () => _honkHorn(),
          ),
          _QuickAction(
            icon: Icons.lock_outline,
            label: '锁车',
            onTap: () => _lockCar(),
          ),
          _QuickAction(
            icon: Icons.directions,
            label: '导航到车',
            onTap: () => _navigateToCar(),
          ),
        ],
      ),
    );
  }

  void _refreshLocation() {
    // TODO: fetch latest vehicle position from Firestore
  }

  void _flashLights() {
    // TODO: send flash-lights command via Firestore
  }

  void _honkHorn() {
    // TODO: send honk command via Firestore
  }

  void _lockCar() {
    // TODO: send lock command via Firestore
  }

  void _navigateToCar() {
    // TODO: launch turn-by-turn navigation to vehicle location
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
            child: Icon(icon, color: const Color(0xFFFF6B35), size: 24),
          ),
          const SizedBox(height: 6),
          Text(
            label,
            style: Theme.of(context).textTheme.bodyMedium?.copyWith(
                  fontSize: 11,
                ),
          ),
        ],
      ),
    );
  }
}
