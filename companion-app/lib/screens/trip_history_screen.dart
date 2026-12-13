import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import '../models/trip.dart';
import '../services/firestore_service.dart';

class TripHistoryScreen extends StatelessWidget {
  const TripHistoryScreen({super.key});

  @override
  Widget build(BuildContext context) {
    final fs = context.read<FirestoreService>();
    return Scaffold(
      appBar: AppBar(title: const Text('行程记录')),
      body: StreamBuilder<List<Trip>>(
        stream: fs.tripsStream(),
        builder: (context, snap) {
          if (snap.connectionState == ConnectionState.waiting) {
            return const Center(child: CircularProgressIndicator());
          }
          final trips = snap.data ?? [];
          if (trips.isEmpty) {
            return const Center(
              child: Text('暂无行程记录', style: TextStyle(color: Color(0xFF8A8A8A))),
            );
          }
          return Column(
            children: [
              _SummaryBar(trips: trips),
              Expanded(
                child: ListView.builder(
                  padding: const EdgeInsets.all(16),
                  itemCount: trips.length,
                  itemBuilder: (context, index) =>
                      _TripCard(trip: trips[index]),
                ),
              ),
            ],
          );
        },
      ),
    );
  }
}

class _SummaryBar extends StatelessWidget {
  final List<Trip> trips;
  const _SummaryBar({required this.trips});

  @override
  Widget build(BuildContext context) {
    final totalKm = trips.fold(0.0, (s, t) => s + t.distanceKm);
    final totalFuel = trips.fold(0.0, (s, t) => s + t.fuelUsedLitres);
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
          _StatCell(label: '次数', value: '${trips.length} 次'),
          _StatCell(label: '总油耗', value: '${totalFuel.toStringAsFixed(1)} L'),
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
                const Icon(Icons.route, color: Color(0xFFa78bfa), size: 18),
                const SizedBox(width: 8),
                Expanded(
                  child: Text(
                    '${trip.startAddress} → ${trip.endAddress}',
                    style: Theme.of(context).textTheme.titleMedium,
                    overflow: TextOverflow.ellipsis,
                  ),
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
            Text(_formatDate(trip.date),
                style: Theme.of(context).textTheme.bodyMedium),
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
        Text(value,
            style: Theme.of(context).textTheme.titleMedium?.copyWith(
                  color: const Color(0xFFa78bfa),
                  fontWeight: FontWeight.w700,
                )),
        const SizedBox(height: 2),
        Text(label, style: Theme.of(context).textTheme.bodyMedium),
      ],
    );
  }
}
