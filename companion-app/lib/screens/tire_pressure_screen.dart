import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import '../models/tire_pressure.dart';
import '../services/firestore_service.dart';

enum _TireStatus { ok, low, high }

class TirePressureScreen extends StatelessWidget {
  const TirePressureScreen({super.key});

  static const double _minPsi = 28.0;
  static const double _maxPsi = 35.0;
  static const double _recommendedPsi = 32.0;

  @override
  Widget build(BuildContext context) {
    final fs = context.read<FirestoreService>();
    return Scaffold(
      appBar: AppBar(title: const Text('胎压监控')),
      body: StreamBuilder<TirePressureSnapshot?>(
        stream: fs.tirePressureStream(),
        builder: (context, snap) {
          if (snap.connectionState == ConnectionState.waiting) {
            return const Center(child: CircularProgressIndicator());
          }
          final data = snap.data;
          final pressures = data != null
              ? {
                  'FL': data.frontLeftPsi,
                  'FR': data.frontRightPsi,
                  'RL': data.rearLeftPsi,
                  'RR': data.rearRightPsi,
                }
              : const <String, double>{
                  'FL': 0.0,
                  'FR': 0.0,
                  'RL': 0.0,
                  'RR': 0.0,
                };

          return Padding(
            padding: const EdgeInsets.all(20),
            child: Column(
              children: [
                if (data == null)
                  const Padding(
                    padding: EdgeInsets.only(bottom: 12),
                    child: Text('等待车机数据…',
                        style: TextStyle(color: Color(0xFF8A8A8A))),
                  ),
                _buildCarDiagram(context, pressures),
                const SizedBox(height: 24),
                _buildPressureGrid(context, pressures),
                const SizedBox(height: 24),
                _buildInfoCard(context),
              ],
            ),
          );
        },
      ),
    );
  }

  Widget _buildCarDiagram(BuildContext context, Map<String, double> pressures) {
    return Container(
      height: 180,
      decoration: BoxDecoration(
        color: const Color(0xFF1A1A1A),
        borderRadius: BorderRadius.circular(20),
        border: Border.all(color: const Color(0xFF2A2A2A)),
      ),
      child: Stack(
        children: [
          const Center(
            child: Icon(Icons.directions_car, size: 100,
                color: Color(0xFF333333)),
          ),
          _cornerLabel(context, 'FL', pressures,
              Alignment.topLeft, const Offset(16, 16)),
          _cornerLabel(context, 'FR', pressures,
              Alignment.topRight, const Offset(-16, 16)),
          _cornerLabel(context, 'RL', pressures,
              Alignment.bottomLeft, const Offset(16, -16)),
          _cornerLabel(context, 'RR', pressures,
              Alignment.bottomRight, const Offset(-16, -16)),
        ],
      ),
    );
  }

  Widget _cornerLabel(BuildContext context, String key,
      Map<String, double> pressures, Alignment alignment, Offset offset) {
    final psi = pressures[key] ?? 0;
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

  Widget _buildPressureGrid(
      BuildContext context, Map<String, double> pressures) {
    return GridView.count(
      crossAxisCount: 2,
      shrinkWrap: true,
      physics: const NeverScrollableScrollPhysics(),
      crossAxisSpacing: 12,
      mainAxisSpacing: 12,
      childAspectRatio: 2.2,
      children: pressures.entries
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
    if (psi <= 0) return _TireStatus.ok;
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

class _TireCard extends StatelessWidget {
  final String position;
  final double psi;
  final _TireStatus status;

  const _TireCard(
      {required this.position, required this.psi, required this.status});

  @override
  Widget build(BuildContext context) {
    final color = status == _TireStatus.ok
        ? const Color(0xFF34d399)
        : const Color(0xFFff5a5f);
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 10),
      decoration: BoxDecoration(
        color: const Color(0xFF1A1A1A),
        borderRadius: BorderRadius.circular(14),
        border: Border.all(color: color.withOpacity(0.4)),
      ),
      child: Row(
        children: [
          Icon(Icons.tire_repair, color: color, size: 22),
          const SizedBox(width: 10),
          Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            mainAxisAlignment: MainAxisAlignment.center,
            children: [
              Text(position,
                  style: Theme.of(context)
                      .textTheme
                      .bodyMedium
                      ?.copyWith(fontSize: 11)),
              Text(
                psi > 0 ? '${psi.toStringAsFixed(1)} psi' : '—',
                style: TextStyle(
                    color: color,
                    fontWeight: FontWeight.w700,
                    fontSize: 15),
              ),
            ],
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
        ? const Color(0xFF34d399)
        : const Color(0xFFff5a5f);
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
      decoration: BoxDecoration(
        color: color.withOpacity(0.15),
        borderRadius: BorderRadius.circular(8),
        border: Border.all(color: color.withOpacity(0.5)),
      ),
      child: Text(
        psi > 0 ? psi.toStringAsFixed(1) : '—',
        style: TextStyle(color: color, fontSize: 12, fontWeight: FontWeight.w700),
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
        Text(value,
            style: const TextStyle(
                color: Colors.white, fontWeight: FontWeight.w600, fontSize: 15)),
        const SizedBox(height: 2),
        Text(label, style: Theme.of(context).textTheme.bodyMedium),
      ],
    );
  }
}
