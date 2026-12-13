import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../services/firestore_service.dart';
import '../services/search_country.dart';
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
  final SearchCountry _country = SearchCountry.instance;

  @override
  void initState() {
    super.initState();
    _country.addListener(_onCountry);
    _country.load().then((_) {
      if (!mounted) return;
      setState(() {});
      _country.sync(FirestoreSearchRemote(context.read<FirestoreService>()));
    });
  }

  @override
  void dispose() {
    _country.removeListener(_onCountry);
    super.dispose();
  }

  void _onCountry() {
    if (mounted) setState(() {});
  }

  /// 选搜索的国家：存在手机，同时送到云端，车机也跟着用同一个。
  Future<void> _pickCountry() async {
    final fs = context.read<FirestoreService>();
    final picked = await showDialog<String>(
      context: context,
      builder: (ctx) => SimpleDialog(
        title: const Text('搜索的国家'),
        children: [
          for (final e in searchLands.entries)
            ListTile(
              title: Text(e.value.name),
              trailing: e.key == _country.key
                  ? Icon(Icons.check, color: context.appColors.accent)
                  : null,
              onTap: () => Navigator.pop(ctx, e.key),
            ),
        ],
      ),
    );
    if (picked == null || picked == _country.key) return;
    await _country.choose(picked, FirestoreSearchRemote(fs));
  }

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
          _entry(Icons.public, '搜索的国家', '${_country.land.name} · 和车机同步',
              _pickCountry),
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
