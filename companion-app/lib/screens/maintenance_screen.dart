import 'package:flutter/material.dart';
import '../models/maintenance_item.dart';

/// MaintenanceScreen — tracks scheduled service items,
/// shows overdue / upcoming alerts, and allows logging completed work.
class MaintenanceScreen extends StatelessWidget {
  const MaintenanceScreen({super.key});

  // Placeholder data; will be replaced by Firestore stream
  static final List<MaintenanceItem> _items = [
    MaintenanceItem(
      id: '1',
      name: '机油更换',
      lastDoneKm: 40000,
      intervalKm: 5000,
      currentOdometerKm: 42350,
      icon: Icons.opacity,
    ),
    MaintenanceItem(
      id: '2',
      name: '轮胎旋转',
      lastDoneKm: 38000,
      intervalKm: 10000,
      currentOdometerKm: 42350,
      icon: Icons.tire_repair,
    ),
    MaintenanceItem(
      id: '3',
      name: '刹车检查',
      lastDoneKm: 35000,
      intervalKm: 20000,
      currentOdometerKm: 42350,
      icon: Icons.stop_circle_outlined,
    ),
    MaintenanceItem(
      id: '4',
      name: '空气滤清器',
      lastDoneKm: 30000,
      intervalKm: 15000,
      currentOdometerKm: 42350,
      icon: Icons.air,
    ),
  ];

  @override
  Widget build(BuildContext context) {
    final overdue = _items.where((i) => i.isDue).toList();
    final upcoming = _items.where((i) => !i.isDue).toList();

    return Scaffold(
      appBar: AppBar(title: const Text('保养提醒')),
      floatingActionButton: FloatingActionButton(
        onPressed: () {
          // TODO: add custom maintenance reminder
        },
        backgroundColor: const Color(0xFFFF6B35),
        child: const Icon(Icons.add, color: Colors.white),
      ),
      body: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          if (overdue.isNotEmpty) ...[
            _sectionHeader(context, '需要保养', const Color(0xFFFF6B35)),
            const SizedBox(height: 8),
            ...overdue.map((i) => _MaintenanceCard(item: i)),
            const SizedBox(height: 20),
          ],
          _sectionHeader(context, '即将到期', Colors.white),
          const SizedBox(height: 8),
          ...upcoming.map((i) => _MaintenanceCard(item: i)),
          const SizedBox(height: 80),
        ],
      ),
    );
  }

  Widget _sectionHeader(BuildContext context, String title, Color color) {
    return Text(
      title,
      style: Theme.of(context).textTheme.titleMedium?.copyWith(color: color),
    );
  }
}

class _MaintenanceCard extends StatelessWidget {
  final MaintenanceItem item;

  const _MaintenanceCard({required this.item});

  @override
  Widget build(BuildContext context) {
    final remaining = item.intervalKm - (item.currentOdometerKm - item.lastDoneKm);
    final progress = ((item.currentOdometerKm - item.lastDoneKm) / item.intervalKm)
        .clamp(0.0, 1.0);
    final progressColor = item.isDue
        ? const Color(0xFFFF6B35)
        : progress > 0.75
            ? const Color(0xFFFFB300)
            : const Color(0xFF4CAF50);

    return Card(
      margin: const EdgeInsets.only(bottom: 10),
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                Container(
                  width: 40,
                  height: 40,
                  decoration: BoxDecoration(
                    color: progressColor.withOpacity(0.1),
                    borderRadius: BorderRadius.circular(10),
                  ),
                  child: Icon(item.icon, color: progressColor, size: 20),
                ),
                const SizedBox(width: 12),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(item.name,
                          style: Theme.of(context).textTheme.titleMedium),
                      Text(
                        item.isDue
                            ? '已过期 ${(-remaining).toInt()} km'
                            : '还剩 ${remaining.toInt()} km',
                        style: TextStyle(
                          color: progressColor,
                          fontSize: 12,
                          fontWeight: FontWeight.w500,
                        ),
                      ),
                    ],
                  ),
                ),
                TextButton(
                  onPressed: () {
                    // TODO: mark as done, write to Firestore
                  },
                  child: const Text('完成'),
                ),
              ],
            ),
            const SizedBox(height: 10),
            LinearProgressIndicator(
              value: progress,
              backgroundColor: const Color(0xFF2A2A2A),
              valueColor: AlwaysStoppedAnimation<Color>(progressColor),
              borderRadius: BorderRadius.circular(4),
              minHeight: 6,
            ),
          ],
        ),
      ),
    );
  }
}
