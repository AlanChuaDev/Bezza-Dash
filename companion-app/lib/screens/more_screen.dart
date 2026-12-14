import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../services/car_bt.dart';
import '../services/firestore_service.dart';
import '../services/search_country.dart';
import '../services/search_keys.dart';
import '../services/update_service.dart';
import '../theme/app_theme.dart';
import '../widgets/update_dialog.dart';
import 'car_bt_screen.dart';
import 'export_screen.dart';
import 'notification_settings_screen.dart';
import 'saved_places_screen.dart';
import 'stats_screen.dart';
import '../theme/glass.dart';

/// 「更多」: statistics, saved places, export, update check.
class MoreScreen extends StatefulWidget {
  const MoreScreen({super.key});

  @override
  State<MoreScreen> createState() => _MoreScreenState();
}

class _MoreScreenState extends State<MoreScreen> {
  bool _checking = false;
  final SearchCountry _country = SearchCountry.instance;
  CarBtState _carBt = const CarBtState();

  @override
  void initState() {
    super.initState();
    _country.addListener(_onCountry);
    _loadCarBt();
    SearchKeys.instance.load().then((_) {
      if (mounted) setState(() {});
    });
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

  Future<void> _loadCarBt() async {
    final s = await CarBt.state();
    if (mounted) setState(() => _carBt = s);
  }

  Future<void> _openCarBt() async {
    await Navigator.push(
        context, MaterialPageRoute<void>(builder: (_) => const CarBtScreen()));
    _loadCarBt();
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

  /// 搜索密钥：TomTom（一定先问）和 HERE（没找到时按按钮才问），存在手机，也送到云端给车机用。
  Future<void> _editKeys() async {
    final fs = context.read<FirestoreService>();
    final remote = FirestoreSearchKeysRemote(fs);
    final keys = SearchKeys.instance;
    await keys.load();
    await keys.sync(remote);
    if (!mounted) return;
    final tt = TextEditingController(text: keys.tomtomKey);
    final here = TextEditingController(text: keys.hereKey);
    final save = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('搜索密钥'),
        content: SingleChildScrollView(
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              TextField(
                controller: tt,
                autocorrect: false,
                enableSuggestions: false,
                decoration: const InputDecoration(labelText: 'TomTom 密钥'),
              ),
              const SizedBox(height: 12),
              TextField(
                controller: here,
                autocorrect: false,
                enableSuggestions: false,
                decoration: const InputDecoration(labelText: 'HERE 密钥'),
              ),
              const SizedBox(height: 12),
              Text(
                'HERE 今天问了 ${keys.hereToday}/${SearchKeys.hereDayCap} 次，这个月 ${keys.hereThisMonth}/${SearchKeys.hereMonthCap} 次。\n'
                '密钥会存到你自己的云端，车机也用同一份，不用填两次。',
                style: TextStyle(color: context.appColors.muted, fontSize: 12),
              ),
            ],
          ),
        ),
        actions: [
          TextButton(
              onPressed: () => Navigator.pop(ctx, false),
              child: const Text('取消')),
          TextButton(
              onPressed: () => Navigator.pop(ctx, true),
              child: const Text('保存')),
        ],
      ),
    );
    final a = tt.text;
    final b = here.text;
    tt.dispose();
    here.dispose();
    if (save != true) return;
    await keys.setKeys(a, b, remote);
    if (!mounted) return;
    setState(() {});
  }

  String get _keysSummary {
    final k = SearchKeys.instance;
    final parts = [
      if (k.hasTomtom) 'TomTom',
      if (k.hasHere) 'HERE',
    ];
    return parts.isEmpty ? '没填，只用免费的 OSM' : '${parts.join('、')} · 和车机同步';
  }

  /// Routes do not sit under the Provider the home page created, so hand the
  /// service on explicitly (same as the find-car page does).
  void _open(Widget page) {
    final fs = context.read<FirestoreService>();
    Navigator.push(
      context,
      MaterialPageRoute<void>(
        builder: (_) =>
            Provider<FirestoreService>.value(value: fs, child: page),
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
    return AuroraScaffold(
      appBar: AppBar(title: const Text('更多')),
      body: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          _entry(Icons.bar_chart, '费用统计', '按月看油钱、里程、油耗',
              () => _open(const StatsScreen())),
          _entry(Icons.bookmark_outline, '常去的地方', '家、公司、常去的店，一键发到车机',
              () => _open(const SavedPlacesScreen())),
          _entry(Icons.bluetooth, carBtEntryTitle,
              _carBt.chosen ? _carBt.summary : carBtEntrySubtitle, _openCarBt),
          _entry(Icons.public, '搜索的国家', '${_country.land.name} · 和车机同步',
              _pickCountry),
          _entry(Icons.key, '搜索密钥', _keysSummary, _editKeys),
          _entry(Icons.notifications_outlined, '提醒设置', '保养、证件、油量、胎压的通知',
              () => _open(const NotificationSettingsScreen())),
          _entry(Icons.ios_share, '导出数据', '行程、加油、保养导出成 CSV',
              () => _open(const ExportScreen())),
          _entry(Icons.system_update, '检查更新', _checking ? '正在检查…' : '看看有没有新版本',
              _checkUpdate),
          _reduceBlurSwitch(),
        ],
      ),
    );
  }

  /// 「减少模糊效果」：旧手机卡的时候打开，玻璃卡片只留半透明、不做模糊。
  Widget _reduceBlurSwitch() {
    final c = context.appColors;
    return Card(
      margin: const EdgeInsets.only(bottom: 10),
      clipBehavior: Clip.antiAlias,
      child: ValueListenableBuilder<bool>(
        valueListenable: GlassSettings.instance.reduceBlur,
        builder: (context, reduce, _) => SwitchListTile(
          contentPadding:
              const EdgeInsets.symmetric(horizontal: 16, vertical: 6),
          secondary: Container(
            width: 42,
            height: 42,
            decoration: BoxDecoration(
              color: c.accent.withOpacity(0.14),
              borderRadius: BorderRadius.circular(12),
            ),
            child: Icon(Icons.blur_off, color: c.accent),
          ),
          title: const Text('减少模糊效果',
              style: TextStyle(fontWeight: FontWeight.w600)),
          subtitle: Text('手机卡的时候打开，画面会顺一点',
              style: TextStyle(color: c.muted, fontSize: 12)),
          value: reduce,
          onChanged: GlassSettings.instance.setReduceBlur,
        ),
      ),
    );
  }

  Widget _entry(
      IconData icon, String title, String subtitle, VoidCallback onTap) {
    final c = context.appColors;
    return Card(
      margin: const EdgeInsets.only(bottom: 10),
      clipBehavior: Clip.antiAlias,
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
        subtitle:
            Text(subtitle, style: TextStyle(color: c.muted, fontSize: 12)),
        trailing: Icon(Icons.chevron_right, color: c.subtle),
        onTap: onTap,
      ),
    );
  }
}
