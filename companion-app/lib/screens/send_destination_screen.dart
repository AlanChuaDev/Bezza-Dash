import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_map/flutter_map.dart';
import 'package:latlong2/latlong.dart';
import 'package:provider/provider.dart';

import '../services/car_location.dart';
import '../services/firestore_service.dart';
import '../services/place_search.dart';
import '../services/recent_destinations.dart';
import '../widgets/osm_layers.dart';

const _accent = Color(0xFFa78bfa);
const _card = Color(0xFF1A1A1A);
const _border = Color(0xFF2A2A2A);
const _muted = Color(0xFF8A8A8A);

enum _SearchState { idle, loading, results, empty, error }

enum _SendState { none, sending, waiting, received, failed }

/// SendDestinationScreen — search a place, preview it on a map and push it to
/// the head unit through `status/destinationQueue`.
class SendDestinationScreen extends StatefulWidget {
  const SendDestinationScreen({super.key});

  @override
  State<SendDestinationScreen> createState() => _SendDestinationScreenState();
}

class _SendDestinationScreenState extends State<SendDestinationScreen> {
  final TextEditingController _searchController = TextEditingController();
  final PlaceSearch _search = PlaceSearch();
  final RecentDestinations _recents = RecentDestinations();

  Timer? _debounce;
  Timer? _slowTimer;
  StreamSubscription<Map<String, dynamic>?>? _destSub;
  int _requestId = 0;

  _SearchState _searchState = _SearchState.idle;
  String _searchError = '';
  List<PlaceResult> _results = [];
  List<PlaceResult> _recent = [];
  PlaceResult? _selected;

  _SendState _sendState = _SendState.none;
  bool _slow = false;

  @override
  void initState() {
    super.initState();
    _recents.load().then((l) {
      if (mounted) setState(() => _recent = l);
    });
  }

  @override
  void dispose() {
    _debounce?.cancel();
    _slowTimer?.cancel();
    _destSub?.cancel();
    _searchController.dispose();
    super.dispose();
  }

  void _onQueryChanged(String text) {
    _debounce?.cancel();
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
        _searchState = r.isEmpty ? _SearchState.empty : _SearchState.results;
      });
    } catch (e) {
      if (!mounted || id != _requestId) return;
      setState(() {
        _searchError = e.toString();
        _searchState = _SearchState.error;
      });
    }
  }

  void _select(PlaceResult p) {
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
    final updated = await _recents.add(place);
    if (!mounted) return;
    setState(() {
      _recent = updated;
      _sendState = _SendState.waiting;
    });
    // The car flips status to 'received' once it has picked the destination up.
    _destSub = CarLocationService(fs.vehicleId)
        .destinationStream()
        .listen((d) {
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
      style: const TextStyle(color: Colors.white),
      decoration: InputDecoration(
        hintText: '搜索地点、地址…',
        hintStyle: const TextStyle(color: Color(0xFF666666)),
        prefixIcon: const Icon(Icons.search, color: Color(0xFF666666)),
        suffixIcon: _searchController.text.isEmpty
            ? null
            : IconButton(
                icon: const Icon(Icons.close, color: Color(0xFF666666)),
                onPressed: () {
                  _searchController.clear();
                  _onQueryChanged('');
                },
              ),
        filled: true,
        fillColor: _card,
        border: border(_border),
        enabledBorder: border(_border),
        focusedBorder: border(_accent),
      ),
    );
  }

  Widget _buildBody() {
    switch (_searchState) {
      case _SearchState.loading:
        return const Center(child: CircularProgressIndicator());
      case _SearchState.error:
        return _Message(
          icon: Icons.cloud_off,
          text: '搜索失败：$_searchError\n请检查网络后再试',
        );
      case _SearchState.empty:
        return const _Message(
            icon: Icons.search_off, text: '找不到这个地方，换个关键字试试');
      case _SearchState.results:
        return _placeList(_results);
      case _SearchState.idle:
        if (_recent.isEmpty) {
          return const _Message(
              icon: Icons.place_outlined,
              text: '输入地点名称或地址，\n选好后一键发到车机导航');
        }
        return Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              mainAxisAlignment: MainAxisAlignment.spaceBetween,
              children: [
                Text('最近目的地',
                    style: Theme.of(context).textTheme.titleMedium),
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
      separatorBuilder: (_, __) => const Divider(color: _border, height: 1),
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
              color: selected ? const Color(0x26a78bfa) : const Color(0xFF242424),
              borderRadius: BorderRadius.circular(10),
            ),
            child: Icon(recent ? Icons.history : Icons.place_outlined,
                color: selected ? _accent : const Color(0xFF666666)),
          ),
          title: Text(p.name,
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              style: TextStyle(
                  color: selected ? _accent : Colors.white,
                  fontWeight: FontWeight.w600)),
          subtitle: p.address.isEmpty
              ? null
              : Text(p.address,
                  maxLines: 2,
                  overflow: TextOverflow.ellipsis,
                  style: const TextStyle(color: _muted, fontSize: 12)),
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
        color: _card,
        borderRadius: BorderRadius.circular(18),
        border: Border.all(color: _border),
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
                      child: const Icon(Icons.location_on,
                          color: _accent, size: 40),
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
              style: const TextStyle(
                  color: Colors.white,
                  fontSize: 16,
                  fontWeight: FontWeight.w600)),
          if (p.address.isNotEmpty)
            Text(p.address,
                maxLines: 2,
                overflow: TextOverflow.ellipsis,
                style: const TextStyle(color: _muted, fontSize: 12)),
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
                ? const SizedBox(
                    width: 18,
                    height: 18,
                    child: CircularProgressIndicator(
                        strokeWidth: 2, color: Colors.white),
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
                style: TextStyle(
                    color: _slow ? const Color(0xFFFBBF24) : _muted,
                    fontSize: 12),
              ),
            ),
          ]),
        ],
        if (received) ...[
          const SizedBox(height: 8),
          const Row(children: [
            Icon(Icons.check_circle, color: Color(0xFF4ADE80), size: 16),
            SizedBox(width: 6),
            Text('车机已收到',
                style: TextStyle(color: Color(0xFF4ADE80), fontSize: 13)),
          ]),
        ],
        if (_sendState == _SendState.failed) ...[
          const SizedBox(height: 8),
          const Text('发送失败，请检查网络后再试',
              style: TextStyle(color: Color(0xFFF87171), fontSize: 12)),
        ],
      ],
    );
  }
}

class _Message extends StatelessWidget {
  const _Message({required this.icon, required this.text});

  final IconData icon;
  final String text;

  @override
  Widget build(BuildContext context) {
    return Center(
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          Icon(icon, size: 40, color: const Color(0xFF444444)),
          const SizedBox(height: 12),
          Text(text,
              textAlign: TextAlign.center,
              style: const TextStyle(color: _muted, fontSize: 13)),
        ],
      ),
    );
  }
}
