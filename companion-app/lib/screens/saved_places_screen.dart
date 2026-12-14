import 'dart:async';

import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../services/firestore_service.dart';
import '../services/place_search.dart';
import '../services/recent_destinations.dart';
import '../services/saved_places.dart';
import '../theme/app_theme.dart';
import '../widgets/state_views.dart';
import '../theme/glass.dart';

/// Home, work and favourite shops: add them, and send one to the car with a tap.
class SavedPlacesScreen extends StatefulWidget {
  const SavedPlacesScreen({super.key});

  @override
  State<SavedPlacesScreen> createState() => _SavedPlacesScreenState();
}

class _SavedPlacesScreenState extends State<SavedPlacesScreen> {
  final SavedPlacesStore _store = SavedPlacesStore.instance;
  final RecentDestinations _recents = RecentDestinations();
  List<PlaceResult> _recent = const [];

  @override
  void initState() {
    super.initState();
    _store.attach(context.read<FirestoreService>().vehicleId);
    _store.load();
    _store.sync();
    _recents.load().then((l) {
      if (mounted) setState(() => _recent = l);
    });
  }

  void _toast(String msg) {
    if (!mounted) return;
    ScaffoldMessenger.of(context)
      ..hideCurrentSnackBar()
      ..showSnackBar(SnackBar(content: Text(msg)));
  }

  Future<void> _send(PlaceResult p) async {
    final fs = context.read<FirestoreService>();
    try {
      await fs
          .sendDestination(address: p.label, lat: p.lat, lng: p.lng)
          .timeout(const Duration(seconds: 6));
    } on TimeoutException {
      _toast('没有网络，已记下，联网后会发到车机');
      return;
    } catch (_) {
      _toast('没发出去，请检查网络后再试');
      return;
    }
    unawaited(_recents.add(p).then((l) {
      if (mounted) setState(() => _recent = l);
    }));
    _toast('已发到车机：${p.name}');
  }

  Future<void> _save(PlaceResult p) async {
    final name = await showDialog<String>(
      context: context,
      builder: (_) => _NameDialog(initial: p.name),
    );
    if (name == null) return;
    final saved = await _store.add(p, name: name);
    _toast(saved == null ? '这个地方已经收藏过了' : '已收藏：${saved.name}');
  }

  Future<void> _add() async {
    final p = await showModalBottomSheet<PlaceResult>(
      context: context,
      isScrollControlled: true,
      builder: (_) => const _SearchSheet(),
    );
    if (p != null && mounted) await _save(p);
  }

  Future<void> _rename(SavedPlace p) async {
    final name = await showDialog<String>(
      context: context,
      builder: (_) => _NameDialog(initial: p.name),
    );
    if (name != null) await _store.rename(p.id, name);
  }

  Future<void> _delete(SavedPlace p) async {
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: Text('删除「${p.name}」？'),
        actions: [
          TextButton(
              onPressed: () => Navigator.pop(ctx, false),
              child: const Text('取消')),
          TextButton(
              onPressed: () => Navigator.pop(ctx, true),
              child: Text('删除', style: TextStyle(color: context.appColors.danger))),
        ],
      ),
    );
    if (ok == true) await _store.remove(p.id);
  }

  IconData _iconFor(String name) {
    if (name.contains('家')) return Icons.home_outlined;
    if (name.contains('公司') || name.contains('办公')) return Icons.business_outlined;
    return Icons.place_outlined;
  }

  @override
  Widget build(BuildContext context) {
    final c = context.appColors;
    return AuroraScaffold(
      appBar: AppBar(
        title: const Text('常去的地方'),
        actions: [
          IconButton(
            icon: const Icon(Icons.add),
            tooltip: '搜索并添加',
            onPressed: _add,
          ),
        ],
      ),
      body: AnimatedBuilder(
        animation: _store,
        builder: (context, _) {
          if (!_store.loaded) return const LoadingView();
          final places = _store.places;
          final suggestions =
              _recent.where((r) => !_store.contains(r.lat, r.lng)).toList();
          if (places.isEmpty && suggestions.isEmpty) {
            return EmptyView(
              icon: Icons.bookmark_border,
              title: '还没有常去的地方',
              message: '存下家、公司和常去的店，\n以后一键发到车机导航',
              actionLabel: '搜索并添加',
              onAction: _add,
            );
          }
          return ListView(
            padding: const EdgeInsets.fromLTRB(16, 8, 16, 24),
            children: [
              if (places.isNotEmpty) ...[
                for (final p in places) _placeTile(c, p),
              ] else
                Padding(
                  padding: const EdgeInsets.symmetric(vertical: 12),
                  child: Text('还没有收藏，从下面的最近目的地点星星，或右上角搜索添加',
                      style: TextStyle(color: c.muted, fontSize: 13)),
                ),
              if (suggestions.isNotEmpty) ...[
                Padding(
                  padding: const EdgeInsets.fromLTRB(4, 20, 4, 8),
                  child: Text('最近目的地',
                      style: TextStyle(
                          color: c.muted,
                          fontSize: 13,
                          fontWeight: FontWeight.w600)),
                ),
                for (final r in suggestions) _recentTile(c, r),
              ],
            ],
          );
        },
      ),
    );
  }

  Widget _placeTile(AppColors c, SavedPlace p) {
    return Card(
      margin: const EdgeInsets.only(bottom: 10),
      child: InkWell(
        borderRadius: BorderRadius.circular(16),
        onTap: () => _send(p.toPlaceResult()),
        child: Padding(
          padding: const EdgeInsets.fromLTRB(14, 10, 4, 10),
          child: Row(
            children: [
              Container(
                width: 42,
                height: 42,
                decoration: BoxDecoration(
                  color: c.accent.withOpacity(0.14),
                  borderRadius: BorderRadius.circular(12),
                ),
                child: Icon(_iconFor(p.name), color: c.accent),
              ),
              const SizedBox(width: 12),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(p.name,
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: const TextStyle(
                            fontSize: 15, fontWeight: FontWeight.w600)),
                    if (p.address.isNotEmpty)
                      Text(p.address,
                          maxLines: 2,
                          overflow: TextOverflow.ellipsis,
                          style: TextStyle(color: c.muted, fontSize: 12)),
                  ],
                ),
              ),
              IconButton(
                tooltip: '发到车机导航',
                icon: Icon(Icons.send, color: c.accent, size: 20),
                onPressed: () => _send(p.toPlaceResult()),
              ),
              PopupMenuButton<String>(
                onSelected: (v) => v == 'rename' ? _rename(p) : _delete(p),
                itemBuilder: (_) => const [
                  PopupMenuItem(value: 'rename', child: Text('改名')),
                  PopupMenuItem(value: 'delete', child: Text('删除')),
                ],
              ),
            ],
          ),
        ),
      ),
    );
  }

  Widget _recentTile(AppColors c, PlaceResult r) {
    return ListTile(
      contentPadding: const EdgeInsets.symmetric(horizontal: 4),
      leading: Icon(Icons.history, color: c.subtle),
      title: Text(r.name,
          maxLines: 1,
          overflow: TextOverflow.ellipsis,
          style: const TextStyle(fontWeight: FontWeight.w600)),
      subtitle: r.address.isEmpty
          ? null
          : Text(r.address,
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              style: TextStyle(color: c.muted, fontSize: 12)),
      trailing: IconButton(
        tooltip: '收藏',
        icon: Icon(Icons.star_border, color: c.accent),
        onPressed: () => _save(r),
      ),
      onTap: () => _send(r),
    );
  }
}

/// Asks for a name; "家" / "公司" are one tap.
class _NameDialog extends StatefulWidget {
  const _NameDialog({required this.initial});

  final String initial;

  @override
  State<_NameDialog> createState() => _NameDialogState();
}

class _NameDialogState extends State<_NameDialog> {
  late final TextEditingController _ctrl =
      TextEditingController(text: widget.initial);

  @override
  void dispose() {
    _ctrl.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return AlertDialog(
      title: const Text('叫它什么？'),
      content: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          TextField(
            controller: _ctrl,
            autofocus: true,
            maxLength: 30,
            textInputAction: TextInputAction.done,
            onSubmitted: (v) => Navigator.pop(context, v),
          ),
          Wrap(
            spacing: 8,
            children: [
              for (final n in const ['家', '公司'])
                ActionChip(label: Text(n), onPressed: () => Navigator.pop(context, n)),
            ],
          ),
        ],
      ),
      actions: [
        TextButton(
            onPressed: () => Navigator.pop(context), child: const Text('取消')),
        TextButton(
            onPressed: () => Navigator.pop(context, _ctrl.text),
            child: const Text('保存')),
      ],
    );
  }
}

/// Search a place (same service as the send-destination page).
class _SearchSheet extends StatefulWidget {
  const _SearchSheet();

  @override
  State<_SearchSheet> createState() => _SearchSheetState();
}

class _SearchSheetState extends State<_SearchSheet> {
  final _ctrl = TextEditingController();
  final _search = PlaceSearch();
  Timer? _debounce;
  int _req = 0;
  bool _loading = false;
  Object? _error;
  List<PlaceResult>? _results;

  @override
  void dispose() {
    _debounce?.cancel();
    _ctrl.dispose();
    super.dispose();
  }

  void _onChanged(String text) {
    _debounce?.cancel();
    final q = text.trim();
    if (q.isEmpty) {
      _req++;
      setState(() {
        _results = null;
        _loading = false;
        _error = null;
      });
      return;
    }
    setState(() => _loading = true);
    _debounce = Timer(const Duration(milliseconds: 400), () => _run(q));
  }

  Future<void> _run(String q) async {
    final id = ++_req;
    try {
      final r = await _search.search(q);
      if (!mounted || id != _req) return;
      setState(() {
        _results = r;
        _error = null;
        _loading = false;
      });
    } catch (e) {
      if (!mounted || id != _req) return;
      setState(() {
        _error = e;
        _loading = false;
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    final c = context.appColors;
    final height = MediaQuery.of(context).size.height * 0.75;
    return Padding(
      padding: EdgeInsets.only(bottom: MediaQuery.of(context).viewInsets.bottom),
      child: SizedBox(
        height: height,
        child: Column(
          children: [
            Padding(
              padding: const EdgeInsets.fromLTRB(16, 16, 16, 8),
              child: TextField(
                controller: _ctrl,
                autofocus: true,
                onChanged: _onChanged,
                textInputAction: TextInputAction.search,
                onSubmitted: (v) {
                  _debounce?.cancel();
                  if (v.trim().isNotEmpty) {
                    setState(() => _loading = true);
                    _run(v.trim());
                  }
                },
                decoration: InputDecoration(
                  hintText: '搜索地点、地址…',
                  prefixIcon: Icon(Icons.search, color: c.subtle),
                  filled: true,
                  fillColor: c.cardAlt,
                  border: OutlineInputBorder(
                    borderRadius: BorderRadius.circular(14),
                    borderSide: BorderSide.none,
                  ),
                ),
              ),
            ),
            Expanded(child: _body(c)),
          ],
        ),
      ),
    );
  }

  Widget _body(AppColors c) {
    if (_loading) return const LoadingView();
    if (_error != null) {
      return ErrorView(
        error: _error,
        message: '搜索连不上，请检查网络后再试',
        onRetry: () => _run(_ctrl.text.trim()),
      );
    }
    final r = _results;
    if (r == null) {
      return const EmptyView(
          icon: Icons.place_outlined, message: '输入地点名称或地址');
    }
    if (r.isEmpty) {
      return const EmptyView(
          icon: Icons.search_off, message: '找不到这个地方，换个关键字试试');
    }
    return ListView.builder(
      itemCount: r.length,
      itemBuilder: (_, i) => ListTile(
        leading: Icon(Icons.place_outlined, color: c.accent),
        title: Text(r[i].name, maxLines: 1, overflow: TextOverflow.ellipsis),
        subtitle: r[i].address.isEmpty
            ? null
            : Text(r[i].address,
                maxLines: 2,
                overflow: TextOverflow.ellipsis,
                style: TextStyle(color: c.muted, fontSize: 12)),
        onTap: () => Navigator.pop(context, r[i]),
      ),
    );
  }
}
