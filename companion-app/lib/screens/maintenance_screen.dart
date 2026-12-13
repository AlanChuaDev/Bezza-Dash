import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import '../models/maintenance_item.dart';
import '../services/firestore_service.dart';

class MaintenanceScreen extends StatelessWidget {
  const MaintenanceScreen({super.key});

  static const double _currentOdometer = 42350;

  @override
  Widget build(BuildContext context) {
    final fs = context.read<FirestoreService>();
    return Scaffold(
      appBar: AppBar(title: const Text('保养提醒')),
      floatingActionButton: FloatingActionButton(
        onPressed: () => _showAddSheet(context, fs),
        backgroundColor: const Color(0xFFa78bfa),
        child: const Icon(Icons.add, color: Colors.black),
      ),
      body: StreamBuilder<List<MaintenanceItem>>(
        stream: fs.maintenanceStream(_currentOdometer),
        builder: (context, snap) {
          if (snap.connectionState == ConnectionState.waiting) {
            return const Center(child: CircularProgressIndicator());
          }
          final items = snap.data ?? [];
          if (items.isEmpty) {
            return const Center(
              child: Text('暂无保养记录',
                  style: TextStyle(color: Color(0xFF8A8A8A))),
            );
          }
          final overdue = items.where((i) => i.isDue).toList();
          final upcoming = items.where((i) => !i.isDue).toList();
          return ListView(
            padding: const EdgeInsets.all(16),
            children: [
              if (overdue.isNotEmpty) ...[
                _sectionHeader(context, '需要保养', const Color(0xFFff5a5f)),
                const SizedBox(height: 8),
                ...overdue.map((i) => _MaintenanceCard(item: i, fs: fs)),
                const SizedBox(height: 20),
              ],
              if (upcoming.isNotEmpty) ...[
                _sectionHeader(context, '即将到期', Colors.white),
                const SizedBox(height: 8),
                ...upcoming.map((i) => _MaintenanceCard(item: i, fs: fs)),
              ],
              const SizedBox(height: 80),
            ],
          );
        },
      ),
    );
  }

  Widget _sectionHeader(BuildContext context, String title, Color color) {
    return Text(title,
        style: Theme.of(context).textTheme.titleMedium?.copyWith(color: color));
  }

  void _showAddSheet(BuildContext context, FirestoreService fs) {
    final nameCtrl = TextEditingController();
    final intervalCtrl = TextEditingController();
    showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      backgroundColor: const Color(0xFF1A1A1A),
      shape: const RoundedRectangleBorder(
          borderRadius: BorderRadius.vertical(top: Radius.circular(20))),
      builder: (ctx) => Padding(
        padding: EdgeInsets.only(
            left: 24,
            right: 24,
            top: 24,
            bottom: MediaQuery.of(ctx).viewInsets.bottom + 24),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Text('新增保养提醒',
                style: Theme.of(context).textTheme.titleLarge),
            const SizedBox(height: 16),
            TextField(
              controller: nameCtrl,
              decoration: const InputDecoration(labelText: '保养项目名称'),
            ),
            const SizedBox(height: 12),
            TextField(
              controller: intervalCtrl,
              keyboardType: TextInputType.number,
              decoration: const InputDecoration(labelText: '间隔里程 (km)'),
            ),
            const SizedBox(height: 20),
            ElevatedButton(
              onPressed: () async {
                final name = nameCtrl.text.trim();
                final interval = double.tryParse(intervalCtrl.text) ?? 0;
                if (name.isEmpty || interval <= 0) return;
                await fs.saveMaintenanceItem(MaintenanceItem(
                  id: '',
                  name: name,
                  lastDoneKm: _currentOdometer,
                  intervalKm: interval,
                  currentOdometerKm: _currentOdometer,
                  icon: Icons.build,
                ));
                if (ctx.mounted) Navigator.pop(ctx);
              },
              child: const Text('保存'),
            ),
          ],
        ),
      ),
    );
  }
}

class _MaintenanceCard extends StatelessWidget {
  final MaintenanceItem item;
  final FirestoreService fs;

  const _MaintenanceCard({required this.item, required this.fs});

  @override
  Widget build(BuildContext context) {
    final remaining =
        item.intervalKm - (item.currentOdometerKm - item.lastDoneKm);
    final progress =
        ((item.currentOdometerKm - item.lastDoneKm) / item.intervalKm)
            .clamp(0.0, 1.0);
    final progressColor = item.isDue
        ? const Color(0xFFff5a5f)
        : progress > 0.75
            ? const Color(0xFFffb020)
            : const Color(0xFF34d399);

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
                            fontWeight: FontWeight.w500),
                      ),
                    ],
                  ),
                ),
                TextButton(
                  onPressed: () async {
                    await fs.markMaintenanceDone(item.id, item.currentOdometerKm);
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
