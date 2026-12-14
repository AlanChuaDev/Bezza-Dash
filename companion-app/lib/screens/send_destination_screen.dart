import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_map/flutter_map.dart';
import 'package:latlong2/latlong.dart';
import 'package:provider/provider.dart';

import '../services/car_location.dart';
import '../services/firestore_service.dart';
import '../services/frequent_places.dart';
import '../services/place_search.dart';
import '../services/search_keys.dart';
import '../services/search_country.dart';
import '../services/recent_destinations.dart';
import '../services/saved_places.dart';
import '../theme/app_theme.dart';
import '../widgets/osm_layers.dart';
import '../widgets/state_views.dart';

enum _SearchState { idle, loading, results, empty, error }

enum _SendState { none, sending, waiting, received, failed }

/// SendDestinationScreen — search a place, preview it on a map and push it to
/// the head unit through `status/destinationQueue`.
class SendDestinationScreen extends StatefulWidget {
  const SendDestinationScreen(
      {super.key, this.initialPlace, this.initialQuery});

  /// 一打开就选好这个地点（别的 app 分享进来、已经有坐标的）。
  final PlaceResult? initialPlace;

  /// 一打开就搜这个名字，并先选第一条（分享进来只有名字的）。
  final String? initialQuery;

  @override
  State<SendDestinationScreen> createState() => _SendDestinationScreenState();
}

class _SendDestinationScreenState extends State<SendDestinationScreen> {
  final TextEditingController _searchController = TextEditingController();
  late final PlaceSearch _search;
  final SearchKeys _keys = SearchKeys.instance;
  final FrequentPlaces _freq = FrequentPlaces.instance;
  final RecentDestinations _recents = RecentDestinations();
  final SavedPlacesStore _saved = SavedPlacesStore.instance;

  Timer? _debounce;
  Timer? _slowTimer;
  StreamSubscription<Map<String, dynamic>?>? _destSub;
  int _requestId = 0;

  _SearchState _searchState = _SearchState.idle;
  Object? _searchError;
  List<PlaceResult> _results = [];
  List<PlaceResult> _recent = [];
  PlaceResult? _selected;

  String _lastQuery = '';
  bool _autoPick = false;
  bool _hereBusy = false;
  bool _hereDone = false;
  String? _hereMsg;

  _SendState _sendState = _SendState.none;
  bool _slow = false;

  AppColors get ac => context.appColors;

  @override
  void initState() {
    super.initState();
    _saved.attach(context.read<FirestoreService>().vehicleId);
    _saved.load().then((_) => _saved.sync());
    final fsv = context.read<FirestoreService>();
    final keysRemote = FirestoreSearchKeysRemote(fsv);
    _search = PlaceSearch(remote: keysRemote);
    SearchCountry.instance.sync(FirestoreSearchRemote(fsv));
    _freq.load().then((_) => _freq.sync(FirestoreFrequentRemote(fsv)));
    _keys.addListener(_onKeys);
    _keys.load().then((_) {
      if (mounted) setState(() {});
      _keys.sync(keysRemote);
    });
    _recents.load().then((l) {
      if (mounted) setState(() => _recent = l);
    });
    _selected = widget.initialPlace;
    final q = widget.initialQuery?.trim() ?? '';
    if (_selected == null && q.isNotEmpty) {
      _searchController.text = q;
      _searchState = _SearchState.loading;
      _autoPick = true;
      _runSearch(q);
    }
  }

  void _onKeys() {
    if (mounted) setState(() {});
  }

  @override
  void dispose() {
    _keys.removeListener(_onKeys);
    _debounce?.cancel();
    _slowTimer?.cancel();
    _destSub?.cancel();
    _searchController.dispose();
    super.dispose();
  }

  void _onQueryChanged(String text) {
    _debounce?.cancel();
    _autoPick = false;
    final q = text.trim();
    if (q.isEmpty) {
      _requestId++;
      setState(() => _searchState = _SearchState.idle);
      return;
    }
    setState(() => _searchState = _SearchState.loading);
    _debounce = Timer(const Duration(milliseconds: 400), () => _runSearch(q));
  }

  Future<void> _runSearch(String q) async {
    final id = ++_requestId;
    try {
      final r = await _search.search(q);
      if (!mounted || id != _requestId) return;
      setState(() {
        _results = r;
        _lastQuery = q;
        _hereBusy = false;
        _hereDone = false;
        _hereMsg = null;
        _searchState = r.isEmpty ? _SearchState.empty : _SearchState.results;
        if (_autoPick && r.isNotEmpty) _selected = r.first;
        _autoPick = false;
      });
    } catch (e) {
      if (!mounted || id != _requestId) return;
      setState(() {
        _searchError = e;
        _searchState = _SearchState.error;
      });
    }
  }

  /// 「用 HERE 再找一次」：按了才问，每问一次记一次（手机和车机共用额度）。
  Future<void> _askHere() async {
    if (_hereBusy) return;
    final q = _lastQuery;
    setState(() {
      _hereBusy = true;
      _hereMsg = null;
    });
    try {
      final r = await _search.hereSearch(q);
      if (!mounted || q != _lastQuery) return;
      setState(() {
        _hereBusy = false;
        _hereDone = true;
        _results = PlaceSearch.mergePlaces([...r, ..._results]);
        _searchState =
            _results.isEmpty ? _SearchState.empty : _SearchState.results;
      });
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _hereBusy = false;
        _hereMsg = e is PlaceSearchException ? e.message : 'HERE 连不上，稍后再试';
      });
    }
  }

  /// 没找到时的按钮；今天或这个月用完就变灰。
  Widget _hereBar() {
    if (!_keys.hasHere || _lastQuery.isEmpty) return const SizedBox.shrink();
    if (!_hereDone && !PlaceSearch.needsMore(_lastQuery, _results)) {
      return const SizedBox.shrink();
    }
    final used = _keys.hereToday;
    final Widget child;
    if (_hereDone) {
      child = Text('已经用 HERE 问了 1 次（今天 $used/${SearchKeys.hereDayCap}）',
          style: TextStyle(color: ac.muted, fontSize: 13));
    } else if (!_keys.canHere) {
      child = FilledButton(
        onPressed: null,
        child: Text(used >= SearchKeys.hereDayCap
            ? '今天 HERE 已用完（$used/${SearchKeys.hereDayCap}），明天再试'
            : '这个月 HERE 已用完，下个月再试'),
      );
    } else {
      child = FilledButton(
        onPressed: _hereBusy ? null : _askHere,
        child: Text(_hereBusy
            ? '正在问 HERE…'
            : '还是没有？用 HERE 再找一次（今天 $used/${SearchKeys.hereDayCap}）'),
      );
    }
    return Padding(
      padding: const EdgeInsets.only(top: 8),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          child,
          if (_hereMsg != null)
            Padding(
              padding: const EdgeInsets.only(top: 6),
              child: Text(_hereMsg!,
                  style: TextStyle(color: ac.muted, fontSize: 13)),
            ),
        ],
      ),
    );
  }

  void _select(PlaceResult p) {
    // 学起来：打过的字 → 这个地方；用 HERE 找到的永远记住（也同步给车机）
    if (_lastQuery.isNotEmpty && _searchState == _SearchState.results) {
      final remote = FirestoreFrequentRemote(context.read<FirestoreService>());
      final q = _lastQuery;
      _freq.bump(p, 1, keep: p.source == 'HERE').then((_) {
        _freq.learn(p, q);
        _freq.sync(remote);
      });
    }
    FocusScope.of(context).unfocus();
    _destSub?.cancel();
    _slowTimer?.cancel();
    setState(() {
      _selected = p;
      _sendState = _SendState.none;
      _slow = false;
    });
  }

  Future<void> _send() async {
    final place = _selected;
    if (place == null || _sendState == _SendState.sending) return;
    final fs = context.read<FirestoreService>();
    _destSub?.cancel();
    _slowTimer?.cancel();
    setState(() {
      _sendState = _SendState.sending;
      _slow = false;
    });
    try {
      await fs.sendDestination(
          address: place.label, lat: place.lat, lng: place.lng);
    } catch (_) {
      if (mounted) setState(() => _sendState = _SendState.failed);
      return;
    }
    _freq.bump(place, 2).then((_) {
      if (mounted) _freq.sync(FirestoreFrequentRemote(fs));
    });
    final updated = await _recents.add(place);
    if (!mounted) return;
    setState(() {
      _recent = updated;
      _sendState = _SendState.waiting;
    });
    // The car flips status to 'received' once it has picked the destination up.
    _destSub = CarLocationService(fs.vehicleId).destinationStream().listen((d) {
      if (d == null || !mounted) return;
      final lat = d['lat'], lng = d['lng'];
      final same = lat is num &&
          lng is num &&
          (lat - place.lat).abs() < 1e-6 &&
          (lng - place.lng).abs() < 1e-6;
      if (same && d['status'] == 'received') {
        _slowTimer?.cancel();
        setState(() {
          _sendState = _SendState.received;
          _slow = false;
        });
        _destSub?.cancel();
      }
    });
    _slowTimer = Timer(const Duration(seconds: 45), () {
      if (mounted && _sendState == _SendState.waiting) {
        setState(() => _slow = true);
      }
    });
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('发送目的地')),
      body: SafeArea(
        child: Padding(
          padding: const EdgeInsets.all(16),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              _buildSearchBar(),
              _buildSaved(),
              const SizedBox(height: 16),
              Expanded(child: _buildBody()),
              if (_selected != null) ...[
                const SizedBox(height: 12),
                _buildSelectedPanel(_selected!),
              ],
            ],
          ),
        ),
      ),
    );
  }

  Widget _buildSearchBar() {
    OutlineInputBorder border(Color c) => OutlineInputBorder(
          borderRadius: BorderRadius.circular(14),
          borderSide: BorderSide(color: c),
        );
    return TextField(
      controller: _searchController,
      onChanged: _onQueryChanged,
      textInputAction: TextInputAction.search,
      onSubmitted: (v) {
        _debounce?.cancel();
        if (v.trim().isNotEmpty) {
          setState(() => _searchState = _SearchState.loading);
          _runSearch(v.trim());
        }
      },
      style: TextStyle(color: Theme.of(context).colorScheme.onSurface),
      decoration: InputDecoration(
        hintText: '搜索地点、地址…',
        hintStyle: TextStyle(color: ac.subtle),
        prefixIcon: Icon(Icons.search, color: ac.subtle),
        suffixIcon: _searchController.text.isEmpty
            ? null
            : IconButton(
                icon: Icon(Icons.close, color: ac.subtle),
                onPressed: () {
                  _searchController.clear();
                  _onQueryChanged('');
                },
              ),
        filled: true,
        fillColor: ac.card,
        border: border(ac.border),
        enabledBorder: border(ac.border),
        focusedBorder: border(ac.accent),
      ),
    );
  }

  /// 「常去」: a row of saved places under the search box; tap one to pick it.
  Widget _buildSaved() {
    return AnimatedBuilder(
      animation: _saved,
      builder: (context, _) {
        final list = _saved.places;
        if (list.isEmpty || _searchState != _SearchState.idle) {
          return const SizedBox.shrink();
        }
        return Padding(
          padding: const EdgeInsets.only(top: 12),
          child: SizedBox(
            height: 38,
            child: ListView.separated(
              scrollDirection: Axis.horizontal,
              itemCount: list.length,
              separatorBuilder: (_, __) => const SizedBox(width: 8),
              itemBuilder: (context, i) {
                final p = list[i];
                final isSel = _selected != null &&
                    sameSpot(_selected!.lat, _selected!.lng, p.lat, p.lng);
                return ActionChip(
                  avatar: Icon(Icons.bookmark, size: 16, color: ac.accent),
                  label: Text(p.name),
                  backgroundColor: ac.cardAlt,
                  side:
                      BorderSide(color: isSel ? ac.accent : Colors.transparent),
                  onPressed: () => _select(p.toPlaceResult()),
                );
              },
            ),
          ),
        );
      },
    );
  }

  Widget _buildBody() {
    switch (_searchState) {
      case _SearchState.loading:
        return const LoadingView();
      case _SearchState.error:
        return ErrorView(
          error: _searchError,
          message: '搜索连不上，请检查网络后再试',
          onRetry: () {
            final q = _searchController.text.trim();
            if (q.isEmpty) return;
            setState(() => _searchState = _SearchState.loading);
            _runSearch(q);
          },
        );
      case _SearchState.empty:
        return Column(
          children: [
            const Expanded(
                child: EmptyView(
                    icon: Icons.search_off, message: '找不到这个地方，换个关键字试试')),
            _hereBar(),
          ],
        );
      case _SearchState.results:
        return Column(
          children: [
            Expanded(child: _placeList(_results)),
            _hereBar(),
          ],
        );
      case _SearchState.idle:
        if (_recent.isEmpty) {
          return const EmptyView(
              icon: Icons.place_outlined, message: '输入地点名称或地址，\n选好后一键发到车机导航');
        }
        return Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              mainAxisAlignment: MainAxisAlignment.spaceBetween,
              children: [
                Text('最近目的地', style: Theme.of(context).textTheme.titleMedium),
                TextButton(
                  onPressed: () async {
                    await _recents.clear();
                    if (mounted) setState(() => _recent = []);
                  },
                  child: const Text('清除'),
                ),
              ],
            ),
            Expanded(child: _placeList(_recent, recent: true)),
          ],
        );
    }
  }

  Widget _placeList(List<PlaceResult> list, {bool recent = false}) {
    return ListView.separated(
      itemCount: list.length,
      separatorBuilder: (_, __) => Divider(color: ac.border, height: 1),
      itemBuilder: (context, i) {
        final p = list[i];
        final selected = _selected != null &&
            _selected!.lat == p.lat &&
            _selected!.lng == p.lng;
        return ListTile(
          contentPadding: EdgeInsets.zero,
          leading: Container(
            width: 40,
            height: 40,
            decoration: BoxDecoration(
              color: selected ? ac.accent.withOpacity(0.15) : ac.cardAlt,
              borderRadius: BorderRadius.circular(10),
            ),
            child: Icon(recent ? Icons.history : Icons.place_outlined,
                color: selected ? ac.accent : ac.subtle),
          ),
          title: Text(p.name,
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              style: TextStyle(
                  color: selected
                      ? ac.accent
                      : Theme.of(context).colorScheme.onSurface,
                  fontWeight: FontWeight.w600)),
          subtitle: p.address.isEmpty
              ? null
              : Text(p.address,
                  maxLines: 2,
                  overflow: TextOverflow.ellipsis,
                  style: TextStyle(color: ac.muted, fontSize: 12)),
          trailing: p.source.isEmpty
              ? null
              : Container(
                  padding:
                      const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
                  decoration: BoxDecoration(
                    color: ac.accent.withOpacity(0.14),
                    borderRadius: BorderRadius.circular(99),
                  ),
                  child: Text(p.source,
                      style: TextStyle(
                          color: ac.accent,
                          fontSize: 11,
                          fontWeight: FontWeight.w700)),
                ),
          onTap: () => _select(p),
        );
      },
    );
  }

  Widget _buildSelectedPanel(PlaceResult p) {
    final point = LatLng(p.lat, p.lng);
    return Container(
      padding: const EdgeInsets.all(12),
      decoration: BoxDecoration(
        color: ac.card,
        borderRadius: BorderRadius.circular(18),
        border: Border.all(color: ac.border),
      ),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          ClipRRect(
            borderRadius: BorderRadius.circular(12),
            child: SizedBox(
              height: 130,
              child: FlutterMap(
                // A new key per place so the preview re-centres.
                key: ValueKey('${p.lat},${p.lng}'),
                options: MapOptions(
                  initialCenter: point,
                  initialZoom: 16,
                  interactionOptions:
                      const InteractionOptions(flags: InteractiveFlag.none),
                ),
                children: [
                  osmTileLayer(),
                  MarkerLayer(markers: [
                    Marker(
                      point: point,
                      width: 40,
                      height: 40,
                      alignment: Alignment.topCenter,
                      child:
                          Icon(Icons.location_on, color: ac.accent, size: 40),
                    ),
                  ]),
                  osmAttribution(),
                ],
              ),
            ),
          ),
          const SizedBox(height: 10),
          Text(p.name,
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              style: TextStyle(
                  color: Theme.of(context).colorScheme.onSurface,
                  fontSize: 16,
                  fontWeight: FontWeight.w600)),
          if (p.address.isNotEmpty)
            Text(p.address,
                maxLines: 2,
                overflow: TextOverflow.ellipsis,
                style: TextStyle(color: ac.muted, fontSize: 12)),
          const SizedBox(height: 10),
          _buildSendArea(),
        ],
      ),
    );
  }

  Widget _buildSendArea() {
    final sending = _sendState == _SendState.sending;
    final received = _sendState == _SendState.received;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        SizedBox(
          width: double.infinity,
          child: ElevatedButton.icon(
            onPressed: sending ? null : _send,
            icon: sending
                ? SizedBox(
                    width: 18,
                    height: 18,
                    child: CircularProgressIndicator(
                        strokeWidth: 2, color: ac.onAccent),
                  )
                : Icon(received ? Icons.refresh : Icons.send),
            label: Text(sending
                ? '发送中...'
                : (received || _sendState == _SendState.waiting)
                    ? '再发一次'
                    : '发送到车机'),
          ),
        ),
        if (_sendState == _SendState.waiting) ...[
          const SizedBox(height: 8),
          Row(children: [
            const SizedBox(
                width: 14,
                height: 14,
                child: CircularProgressIndicator(strokeWidth: 2)),
            const SizedBox(width: 8),
            Expanded(
              child: Text(
                _slow ? '车机还没收到，可能没开机或没联网（开机后会自动收到）' : '已发送，等待车机接收…',
                style:
                    TextStyle(color: _slow ? ac.warn : ac.muted, fontSize: 12),
              ),
            ),
          ]),
        ],
        if (received) ...[
          const SizedBox(height: 8),
          Row(children: [
            Icon(Icons.check_circle, color: ac.success, size: 16),
            const SizedBox(width: 6),
            Text('车机已收到', style: TextStyle(color: ac.success, fontSize: 13)),
          ]),
        ],
        if (_sendState == _SendState.failed) ...[
          const SizedBox(height: 8),
          Text('没发出去，请检查网络后再试',
              style: TextStyle(color: ac.danger, fontSize: 12)),
        ],
      ],
    );
  }
}
