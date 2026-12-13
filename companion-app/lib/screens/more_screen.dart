import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../services/firestore_service.dart';
import '../services/update_service.dart';
import '../theme/app_theme.dart';
import '../widgets/update_dialog.dart';
import 'export_screen.dart';
import 'saved_places_screen.dart';
import 'stats_screen.dart';

/// 「更多」: statistics, saved places, export, update check.
class MoreScreen extends StatefulWidget {
  const MoreScreen({super.key});

  @override
  State<MoreScreen> createState() => _MoreScreenState();
}

class _MoreScreenState extends State<MoreScreen> {
  bool _checking = false;

  /// Routes do not sit under the Provider the home page created, so hand the
  /// service on explicitly (same as the find-car page does).
  void _open(Widget page) {
    final fs = context.read<FirestoreService>();
    Navigator.push(
      context,
      MaterialPageRoute<void>(
        builder: (_) => Provider<FirestoreService>.value(value: fs, child: page),
      ),
    );
  }

  Future<void> _checkUpdate() async {
    if (_checking) return;
    setState(() => _checking = true);
    final info = await UpdateService.check(respectSnooze: false);
    if (!mounted) return;
    setState(() => _checking = false);
    if (info == null) {
      ScaffoldMessenger.of(context)
        ..hideCurrentSnackBar()
        ..showSnackBar(const SnackBar(content: Text('已经是最新版本')));
      return;
    }
    await showUpdateDialog(context, info);
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('更多')),
      body: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          _entry(Icons.bar_chart, '费用统计', '按月看油钱、里程、油耗',
              () => _open(const StatsScreen())),
          _entry(Icons.bookmark_outline, '常去的地方', '家、公司、常去的店，一键发到车机',
              () => _open(const SavedPlacesScreen())),
          _entry(Icons.ios_share, '导出数据', '行程、加油、保养导出成 CSV',
              () => _open(const ExportScreen())),
          _entry(Icons.system_update, '检查更新', _checking ? '正在检查…' : '看看有没有新版本',
              _checkUpdate),
        ],
      ),
    );
  }

  Widget _entry(IconData icon, String title, String subtitle, VoidCallback onTap) {
    final c = context.appColors;
    return Card(
      margin: const EdgeInsets.only(bottom: 10),
      child: ListTile(
        contentPadding: const EdgeInsets.symmetric(horizontal: 16, vertical: 6),
        leading: Container(
          width: 42,
          height: 42,
          decoration: BoxDecoration(
            color: c.accent.withOpacity(0.14),
            borderRadius: BorderRadius.circular(12),
          ),
          child: Icon(icon, color: c.accent),
        ),
        title: Text(title, style: const TextStyle(fontWeight: FontWeight.w600)),
        subtitle: Text(subtitle, style: TextStyle(color: c.muted, fontSize: 12)),
        trailing: Icon(Icons.chevron_right, color: c.subtle),
        onTap: onTap,
      ),
    );
  }
}
