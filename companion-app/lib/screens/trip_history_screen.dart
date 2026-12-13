import 'package:flutter/material.dart';
import '../models/trip.dart';

/// TripHistoryScreen — displays a chronological list of past trips
/// synced from Firestore, with per-trip distance, duration, and fuel cost.
class TripHistoryScreen extends StatelessWidget {
  const TripHistoryScreen({super.key});

  // Placeholder data; will be replaced by Firestore stream
  static final List<Trip> _trips = [
    Trip(
      id: '1',
      startAddress: '家',
      endAddress: 'KLCC',
      date: DateTime(2026, 12, 12, 8, 30),
      distanceKm: 12.4,
      durationMinutes: 28,
      fuelUsedLitres: 1.3,
    ),
    Trip(
      id: '2',
      startAddress: 'KLCC',
      endAddress: '公司',
      date: DateTime(2026, 12, 11, 17, 45),
      distanceKm: 3.1,
      durationMinutes: 14,
      fuelUsedLitres: 0.4,
    ),
    Trip(
      id: '3',
      startAddress: '公司',
      endAddress: '家',
      date: DateTime(2026, 12, 11, 19, 00),
      distanceKm: 11.8,
      durationMinutes: 35,
      fuelUsedLitres: 1.2,
    ),
  ];

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        title: const Text('行程记录'),
        actions: [
          IconButton(
            icon: const Icon(Icons.filter_list),
            onPressed: () {
              // TODO: show filter sheet
            },
          ),
        ],
      ),
      body: Column(
        children: [
          _buildSummaryBar(context),
          Expanded(
            child: ListView.builder(
              padding: const EdgeInsets.all(16),
              itemCount: _trips.length,
              itemBuilder: (context, index) =>
                  _TripCard(trip: _trips[index]),
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildSummaryBar(BuildContext context) {
    final totalKm = _trips.fold(0.0, (s, t) => s + t.distanceKm);
    final totalFuel = _trips.fold(0.0, (s, t) => s + t.fuelUsedLitres);
    return Container(
      margin: const EdgeInsets.fromLTRB(16, 16, 16, 0),
      padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 14),
      decoration: BoxDecoration(
        color: const Color(0xFF1A1A1A),
        borderRadius: BorderRadius.circular(16),
        border: Border.all(color: const Color(0xFF2A2A2A)),
      ),
      child: Row(
        mainAxisAlignment: MainAxisAlignment.spaceAround,
        children: [
          _StatCell(label: '总行程', value: '${totalKm.toStringAsFixed(1)} km'),
          _StatCell(label: '次数', value: '${_trips.length} 次'),
          _StatCell(
              label: '总油耗', value: '${totalFuel.toStringAsFixed(1)} L'),
        ],
      ),
    );
  }
}

class _TripCard extends StatelessWidget {
  final Trip trip;

  const _TripCard({required this.trip});

  @override
  Widget build(BuildContext context) {
    return Card(
      margin: const EdgeInsets.only(bottom: 12),
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                const Icon(Icons.route, color: Color(0xFFFF6B35), size: 18),
                const SizedBox(width: 8),
                Text(
                  '${trip.startAddress} → ${trip.endAddress}',
                  style: Theme.of(context).textTheme.titleMedium,
                ),
              ],
            ),
            const SizedBox(height: 10),
            Row(
              mainAxisAlignment: MainAxisAlignment.spaceBetween,
              children: [
                _tripStat(context, Icons.straighten,
                    '${trip.distanceKm.toStringAsFixed(1)} km'),
                _tripStat(context, Icons.timer_outlined,
                    '${trip.durationMinutes} 分钟'),
                _tripStat(context, Icons.local_gas_station_outlined,
                    '${trip.fuelUsedLitres.toStringAsFixed(1)} L'),
              ],
            ),
            const SizedBox(height: 8),
            Text(
              _formatDate(trip.date),
              style: Theme.of(context).textTheme.bodyMedium,
            ),
          ],
        ),
      ),
    );
  }

  Widget _tripStat(BuildContext context, IconData icon, String value) {
    return Row(
      children: [
        Icon(icon, size: 14, color: const Color(0xFF666666)),
        const SizedBox(width: 4),
        Text(value, style: Theme.of(context).textTheme.bodyMedium),
      ],
    );
  }

  String _formatDate(DateTime date) {
    return '${date.year}/${date.month.toString().padLeft(2, '0')}/'
        '${date.day.toString().padLeft(2, '0')} '
        '${date.hour.toString().padLeft(2, '0')}:'
        '${date.minute.toString().padLeft(2, '0')}';
  }
}

class _StatCell extends StatelessWidget {
  final String label;
  final String value;

  const _StatCell({required this.label, required this.value});

  @override
  Widget build(BuildContext context) {
    return Column(
      children: [
        Text(
          value,
          style: Theme.of(context).textTheme.titleMedium?.copyWith(
                color: const Color(0xFFFF6B35),
                fontWeight: FontWeight.w700,
              ),
        ),
        const SizedBox(height: 2),
        Text(label, style: Theme.of(context).textTheme.bodyMedium),
      ],
    );
  }
}
