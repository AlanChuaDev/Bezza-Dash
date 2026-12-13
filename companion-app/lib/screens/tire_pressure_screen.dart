import 'package:flutter/material.dart';

/// TirePressureScreen — displays real-time tyre pressure readings
/// (synced from the head unit via Firestore) with status alerts.
class TirePressureScreen extends StatelessWidget {
  const TirePressureScreen({super.key});

  // Placeholder values; will be replaced by Firestore real-time stream
  static const Map<String, double> _pressures = {
    'FL': 32.5, // Front Left  (psi)
    'FR': 32.0, // Front Right
    'RL': 31.5, // Rear Left
    'RR': 32.5, // Rear Right
  };

  static const double _minPsi = 28.0;
  static const double _maxPsi = 35.0;
  static const double _recommendedPsi = 32.0;

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        title: const Text('胎压监控'),
        actions: [
          IconButton(
            icon: const Icon(Icons.refresh),
            onPressed: () {
              // TODO: refresh from Firestore
            },
          ),
        ],
      ),
      body: Padding(
        padding: const EdgeInsets.all(20),
        child: Column(
          children: [
            _buildCarDiagram(context),
            const SizedBox(height: 24),
            _buildPressureGrid(context),
            const SizedBox(height: 24),
            _buildInfoCard(context),
          ],
        ),
      ),
    );
  }

  Widget _buildCarDiagram(BuildContext context) {
    return Container(
      height: 180,
      decoration: BoxDecoration(
        color: const Color(0xFF1A1A1A),
        borderRadius: BorderRadius.circular(20),
        border: Border.all(color: const Color(0xFF2A2A2A)),
      ),
      child: Stack(
        children: [
          Center(
            child: Icon(
              Icons.directions_car,
              size: 100,
              color: const Color(0xFF333333),
            ),
          ),
          // Corner labels
          _cornerLabel(context, 'FL', Alignment.topLeft, offset: const Offset(16, 16)),
          _cornerLabel(context, 'FR', Alignment.topRight, offset: const Offset(-16, 16)),
          _cornerLabel(context, 'RL', Alignment.bottomLeft, offset: const Offset(16, -16)),
          _cornerLabel(context, 'RR', Alignment.bottomRight, offset: const Offset(-16, -16)),
        ],
      ),
    );
  }

  Widget _cornerLabel(BuildContext context, String key, Alignment alignment,
      {required Offset offset}) {
    final psi = _pressures[key] ?? 0;
    final status = _getStatus(psi);
    return Positioned.fill(
      child: Align(
        alignment: alignment,
        child: Transform.translate(
          offset: offset,
          child: _PressureBadge(psi: psi, status: status),
        ),
      ),
    );
  }

  Widget _buildPressureGrid(BuildContext context) {
    return GridView.count(
      crossAxisCount: 2,
      shrinkWrap: true,
      physics: const NeverScrollableScrollPhysics(),
      crossAxisSpacing: 12,
      mainAxisSpacing: 12,
      childAspectRatio: 2.2,
      children: _pressures.entries
          .map((e) => _TireCard(
                position: _positionLabel(e.key),
                psi: e.value,
                status: _getStatus(e.value),
              ))
          .toList(),
    );
  }

  Widget _buildInfoCard(BuildContext context) {
    return Container(
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        color: const Color(0xFF1A1A1A),
        borderRadius: BorderRadius.circular(16),
        border: Border.all(color: const Color(0xFF2A2A2A)),
      ),
      child: Row(
        mainAxisAlignment: MainAxisAlignment.spaceAround,
        children: [
          _InfoItem(label: '推荐', value: '${_recommendedPsi.toInt()} psi'),
          _InfoItem(label: '最低', value: '${_minPsi.toInt()} psi'),
          _InfoItem(label: '最高', value: '${_maxPsi.toInt()} psi'),
        ],
      ),
    );
  }

  _TireStatus _getStatus(double psi) {
    if (psi < _minPsi) return _TireStatus.low;
    if (psi > _maxPsi) return _TireStatus.high;
    return _TireStatus.ok;
  }

  String _positionLabel(String key) {
    const labels = {
      'FL': '左前轮',
      'FR': '右前轮',
      'RL': '左后轮',
      'RR': '右后轮',
    };
    return labels[key] ?? key;
  }
}

enum _TireStatus { ok, low, high }

class _TireCard extends StatelessWidget {
  final String position;
  final double psi;
  final _TireStatus status;

  const _TireCard({
    required this.position,
    required this.psi,
    required this.status,
  });

  Color get _statusColor {
    switch (status) {
      case _TireStatus.ok:
        return const Color(0xFF4CAF50);
      case _TireStatus.low:
        return const Color(0xFFFF6B35);
      case _TireStatus.high:
        return const Color(0xFFFFB300);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
      decoration: BoxDecoration(
        color: const Color(0xFF1A1A1A),
        borderRadius: BorderRadius.circular(14),
        border: Border.all(color: _statusColor.withOpacity(0.4)),
      ),
      child: Row(
        children: [
          Container(
            width: 8,
            height: 8,
            decoration: BoxDecoration(
              color: _statusColor,
              shape: BoxShape.circle,
            ),
          ),
          const SizedBox(width: 8),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              mainAxisAlignment: MainAxisAlignment.center,
              children: [
                Text(position,
                    style: Theme.of(context).textTheme.bodyMedium),
                Text(
                  '${psi.toStringAsFixed(1)} psi',
                  style: TextStyle(
                    color: _statusColor,
                    fontSize: 15,
                    fontWeight: FontWeight.w700,
                  ),
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}

class _PressureBadge extends StatelessWidget {
  final double psi;
  final _TireStatus status;

  const _PressureBadge({required this.psi, required this.status});

  @override
  Widget build(BuildContext context) {
    final color = status == _TireStatus.ok
        ? const Color(0xFF4CAF50)
        : const Color(0xFFFF6B35);
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
      decoration: BoxDecoration(
        color: color.withOpacity(0.15),
        borderRadius: BorderRadius.circular(8),
        border: Border.all(color: color.withOpacity(0.5)),
      ),
      child: Text(
        '${psi.toStringAsFixed(1)}',
        style: TextStyle(
          color: color,
          fontSize: 12,
          fontWeight: FontWeight.w700,
        ),
      ),
    );
  }
}

class _InfoItem extends StatelessWidget {
  final String label;
  final String value;

  const _InfoItem({required this.label, required this.value});

  @override
  Widget build(BuildContext context) {
    return Column(
      children: [
        Text(
          value,
          style: const TextStyle(
            color: Colors.white,
            fontWeight: FontWeight.w600,
            fontSize: 15,
          ),
        ),
        const SizedBox(height: 2),
        Text(label, style: Theme.of(context).textTheme.bodyMedium),
      ],
    );
  }
}
