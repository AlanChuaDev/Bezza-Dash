import 'dart:async';
import 'package:flutter/material.dart';
import 'package:flutter_map/flutter_map.dart';
import 'package:latlong2/latlong.dart';
import 'package:url_launcher/url_launcher.dart';
import '../models/fuel_record.dart';
import '../services/fuel_service.dart';
import '../services/station_finder.dart';
import '../theme/app_theme.dart';
import '../widgets/osm_layers.dart';
import '../theme/glass.dart';

const _accent = Color(0xFFa78bfa);
const _field = Color(0x1AFFFFFF);
const _muted = Color(0xFFC8C9E4);

enum _Source { liters, total }

enum _Phase { locating, searching, done }

/// Add-fuel flow: finds the nearest stations as soon as it opens, then asks for
/// price, litres or RM (the other is computed), odometer and full-tank.
class AddFuelScreen extends StatefulWidget {
  const AddFuelScreen({
    super.key,
    required this.service,
    this.currentPrice,
    this.lastOdometerKm,
    this.editing,
  });

  final FuelService service;

  /// The shared price from status/vehicleSettings, if one is set.
  final double? currentPrice;

  /// Odometer of the newest record, shown as a hint.
  final double? lastOdometerKm;

  /// When set, the form edits this record instead of adding a new one.
  final FuelRecord? editing;

  @override
  State<AddFuelScreen> createState() => _AddFuelScreenState();
}

class _AddFuelScreenState extends State<AddFuelScreen> {
  final _station = TextEditingController();
  final _price = TextEditingController();
  final _liters = TextEditingController();
  final _total = TextEditingController();
  final _odo = TextEditingController();

  _Source _source = _Source.liters;
  // Nobody knows for sure when the tank is really full, so it starts off.
  bool _fullTank = false;
  DateTime _date = DateTime.now();
  bool _saving = false;

  _Phase _phase = _Phase.locating;
  LocationFailure _locFail = LocationFailure.none;
  StationFailure _stationFail = StationFailure.none;
  String _stationDetail = '';
  List<FuelStation> _stations = const [];
  PhonePosition? _pos;
  String? _selectedId;
  bool _disposed = false;
  int _findGen = 0; // a newer search makes an older one's answer obsolete

  AppColors get ac => context.appColors;

  @override
  void initState() {
    super.initState();
    final e = widget.editing;
    if (e != null) {
      _station.text = e.station;
      _price.text = e.pricePerLiter.toStringAsFixed(2);
      _liters.text = _fmt(e.liters);
      _total.text = _fmt(e.total);
      if (e.odometerKm != null) _odo.text = e.odometerKm!.round().toString();
      _fullTank = e.fullTank;
      _date = e.date;
      _phase = _Phase.done; // no station search when editing
    } else {
      final p = widget.currentPrice;
      if (p != null) _price.text = p.toStringAsFixed(2);
      _findStations();
    }
  }

  @override
  void dispose() {
    _disposed = true;
    for (final c in [_station, _price, _liters, _total, _odo]) {
      c.dispose();
    }
    super.dispose();
  }

  // ---- stations ----

  Future<void> _findStations() async {
    final gen = ++_findGen;
    setState(() {
      _phase = _Phase.locating;
      _locFail = LocationFailure.none;
      _stationFail = StationFailure.none;
      _stations = const [];
      _selectedId = null;
    });
    final pos = await StationFinder.locate();
    if (_disposed || gen != _findGen) return;
    _pos = pos;
    if (!pos.ok) {
      setState(() {
        _phase = _Phase.done;
        _locFail = pos.failure;
      });
      return;
    }
    setState(() => _phase = _Phase.searching);
    final res = await StationFinder.nearby(pos.lat!, pos.lon!);
    if (_disposed || gen != _findGen) return;
    setState(() {
      _phase = _Phase.done;
      _stations = res.stations;
      _stationFail = res.failure;
      _stationDetail = res.detail;
    });
    _fillAddresses();
  }

  /// Stations whose map data has no street get one from a reverse lookup, one
  /// by one (the free service allows about one request a second).
  Future<void> _fillAddresses() async {
    final ids = [for (final s in _stations) if (s.address.isEmpty) s.id];
    for (final id in ids) {
      if (_disposed) return;
      final i = _stations.indexWhere((s) => s.id == id);
      if (i < 0) continue;
      final a = await StationFinder.reverse(_stations[i].lat, _stations[i].lon);
      if (_disposed) return;
      final j = _stations.indexWhere((s) => s.id == id);
      if (a.isNotEmpty && j >= 0) {
        setState(() {
          final next = [..._stations];
          next[j] = next[j].withAddress(a);
          _stations = next;
        });
      }
      await Future<void>.delayed(const Duration(milliseconds: 1100));
    }
  }

  /// Name written to the record. Two "Shell" in the list get their street (or
  /// distance) added so the history can tell them apart.
  String _recordName(FuelStation s) {
    final same = _stations.where((o) => o.name == s.name).length > 1;
    if (!same) return s.name;
    final road = s.address.split(',').first.trim();
    return '${s.name} · ${road.isNotEmpty ? road : s.distanceLabel}';
  }

  void _pick(FuelStation s) => setState(() {
        _selectedId = s.id;
        _station.text = _recordName(s);
      });

  Future<void> _showMap(FuelStation s) async {
    final me = _pos != null && _pos!.ok ? LatLng(_pos!.lat!, _pos!.lon!) : null;
    final at = LatLng(s.lat, s.lon);
    await showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      backgroundColor: const Color(0xFF1B1C2C),
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(18)),
      ),
      builder: (ctx) => SizedBox(
        height: MediaQuery.of(ctx).size.height * 0.75,
        child: Column(
          children: [
            Padding(
              padding: const EdgeInsets.fromLTRB(16, 14, 16, 10),
              child: Row(
                children: [
                  const Icon(Icons.local_gas_station, color: _accent),
                  const SizedBox(width: 10),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(s.name,
                            style: const TextStyle(
                                fontSize: 17, fontWeight: FontWeight.w700)),
                        Text(
                          [if (s.address.isNotEmpty) s.address, '距你 ${s.distanceLabel}']
                              .join(' · '),
                          style: const TextStyle(color: _muted, fontSize: 13),
                        ),
                      ],
                    ),
                  ),
                ],
              ),
            ),
            Expanded(
              child: FlutterMap(
                options: MapOptions(
                  initialCameraFit: me != null
                      ? CameraFit.coordinates(
                          coordinates: [me, at],
                          padding: const EdgeInsets.all(60),
                          maxZoom: 17,
                        )
                      : null,
                  initialCenter: at,
                  initialZoom: 16,
                ),
                children: [
                  osmTileLayer(),
                  MarkerLayer(markers: [
                    if (me != null)
                      Marker(
                        point: me,
                        width: 22,
                        height: 22,
                        child: Container(
                          decoration: BoxDecoration(
                            color: Colors.blueAccent,
                            shape: BoxShape.circle,
                            border: Border.all(color: Colors.white, width: 3),
                          ),
                        ),
                      ),
                    Marker(
                      point: at,
                      width: 40,
                      height: 40,
                      child: const Icon(Icons.place, color: Colors.redAccent, size: 38),
                    ),
                  ]),
                  osmAttribution(),
                ],
              ),
            ),
            Padding(
              padding: const EdgeInsets.all(12),
              child: SafeArea(
                top: false,
                child: Row(
                  children: [
                    Expanded(
                      child: OutlinedButton.icon(
                        onPressed: () => launchUrl(
                          Uri.parse(
                              'https://www.google.com/maps/search/?api=1&query=${s.lat},${s.lon}'),
                          mode: LaunchMode.externalApplication,
                        ),
                        icon: const Icon(Icons.open_in_new, size: 18),
                        label: const Text('在地图 app 打开'),
                      ),
                    ),
                    const SizedBox(width: 10),
                    Expanded(
                      child: FilledButton.icon(
                        onPressed: () {
                          _pick(s);
                          Navigator.pop(ctx);
                        },
                        icon: const Icon(Icons.check, size: 18),
                        label: const Text('选这一个'),
                      ),
                    ),
                  ],
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }

  String get _stationMessage {
    switch (_locFail) {
      case LocationFailure.serviceOff:
        return '手机的定位没有打开，打开后可以自动找附近的加油站。也可以直接在下面填写加油站名称。';
      case LocationFailure.denied:
        return '没有定位权限，找不到附近的加油站。可以在下面直接填写加油站名称。';
      case LocationFailure.deniedForever:
        return '定位权限被关闭了（可到系统设置里打开）。现在可以在下面直接填写加油站名称。';
      case LocationFailure.noFix:
        return '暂时没有定位到你的位置（8 秒内没有信号）。可以重试，或在下面直接填写加油站名称。';
      case LocationFailure.none:
        break;
    }
    switch (_stationFail) {
      case StationFailure.noNetwork:
        return '没有网络，查不到附近的加油站。可以重试，或在下面直接填写名称。';
      case StationFailure.empty:
        return '附近 2 公里内没有找到加油站。可以在下面直接填写名称。';
      case StationFailure.error:
        return '加油站服务暂时没有回应${_stationDetail.isEmpty ? '' : '（$_stationDetail）'}。可以重试，或在下面直接填写名称。';
      case StationFailure.none:
        return '';
    }
  }

  // ---- numbers ----

  double? _parse(String s) {
    final v = double.tryParse(s.trim().replaceAll(',', '.'));
    return (v != null && v.isFinite) ? v : null;
  }

  String _fmt(double v) => v.toStringAsFixed(2);

  /// Recompute the field that was not typed in.
  void _recompute() {
    final price = _parse(_price.text);
    if (_source == _Source.liters) {
      final l = _parse(_liters.text);
      _total.text = (l != null && price != null && l > 0 && price > 0)
          ? _fmt(l * price)
          : '';
    } else {
      final t = _parse(_total.text);
      _liters.text = (t != null && price != null && t > 0 && price > 0)
          ? _fmt(t / price)
          : '';
    }
  }

  void _onLiters(String _) {
    _source = _Source.liters;
    setState(_recompute);
  }

  void _onTotal(String _) {
    _source = _Source.total;
    setState(_recompute);
  }

  // ---- date ----

  Future<void> _pickDate() async {
    final now = DateTime.now();
    final d = await showDatePicker(
      context: context,
      initialDate: _date,
      firstDate: DateTime(now.year - 5),
      lastDate: now,
    );
    if (d == null || !mounted) return;
    final t = await showTimePicker(
      context: context,
      initialTime: TimeOfDay.fromDateTime(_date),
    );
    if (!mounted) return;
    var picked = DateTime(
        d.year, d.month, d.day, t?.hour ?? _date.hour, t?.minute ?? _date.minute);
    if (picked.isAfter(now)) picked = now;
    setState(() => _date = picked);
  }

  String get _dateLabel {
    String two(int n) => n.toString().padLeft(2, '0');
    return '${_date.year}-${two(_date.month)}-${two(_date.day)}  '
        '${two(_date.hour)}:${two(_date.minute)}';
  }

  // ---- save ----

  void _toast(String msg) {
    ScaffoldMessenger.of(context)
        .showSnackBar(SnackBar(content: Text(msg)));
  }

  Future<void> _save() async {
    final price = _parse(_price.text);
    final liters = _parse(_liters.text);
    final total = _parse(_total.text);
    if (price == null || price <= 0) {
      _toast('请先填油价（RM / 升）');
      return;
    }
    if (liters == null || liters <= 0 || total == null || total <= 0) {
      _toast('请填加了多少升，或付了多少钱');
      return;
    }
    final odoText = _odo.text.trim();
    final odo = odoText.isEmpty ? null : _parse(odoText);
    if (odoText.isNotEmpty && (odo == null || odo <= 0)) {
      _toast('里程数不对，请检查');
      return;
    }
    final name = _station.text.trim();
    final editing = widget.editing;
    final record = FuelRecord(
      id: editing?.id ?? '',
      date: _date,
      station: name.isEmpty ? '未命名加油站' : name,
      liters: liters,
      pricePerLiter: price,
      total: total,
      odometerKm: odo,
      fullTank: _fullTank,
      source: editing?.source ?? 'phone',
    );
    final cur = widget.currentPrice;
    final priceChanged = cur == null || (price - cur).abs() > 0.0004;
    setState(() => _saving = true);
    var offline = false;
    try {
      if (editing != null) {
        await widget.service
            .updateRecord(record, newPrice: priceChanged ? price : null);
      } else {
        await widget.service
            .addRecord(record, newPrice: priceChanged ? price : null);
      }
    } on TimeoutException {
      offline = true; // queued locally, sent when the network is back
    } catch (e) {
      if (!mounted) return;
      setState(() => _saving = false);
      _toast('保存失败了，请检查网络后再试');
      return;
    }
    if (!mounted) return;
    Navigator.pop(
        context,
        offline
            ? '没有网络，已记在手机上，联网后自动同步'
            : editing != null
                ? '已修改，车机会同步'
                : '已保存加油记录，车机会自动更新续航');
  }

  // ---- UI ----

  @override
  Widget build(BuildContext context) {
    final price = _parse(_price.text);
    final cur = widget.currentPrice;
    final priceChanged =
        price != null && price > 0 && (cur == null || (price - cur).abs() > 0.0004);
    return AuroraScaffold(
      appBar: AppBar(
          title: Text(widget.editing != null ? '修改加油记录' : '添加加油')),
      body: ListView(
        padding: const EdgeInsets.fromLTRB(16, 8, 16, 32),
        children: [
          _label('加油站'),
          _stationBox(),
          const SizedBox(height: 20),
          _label('油价（RM / 升）'),
          _input(
            _price,
            hint: '例如 1.99',
            icon: Icons.local_offer_outlined,
            onChanged: (_) => setState(_recompute),
          ),
          if (priceChanged)
            Padding(
              padding: const EdgeInsets.only(top: 6, left: 4),
              child: Text('保存后新油价会同步到车机',
                  style: TextStyle(color: ac.accent, fontSize: 12)),
            ),
          const SizedBox(height: 20),
          _label('加了多少（填升数或金额，另一个自动算）'),
          Row(
            children: [
              Expanded(
                child: _input(
                  _liters,
                  hint: '升数',
                  icon: Icons.opacity,
                  suffix: 'L',
                  onChanged: _onLiters,
                  highlight: _source == _Source.liters,
                ),
              ),
              const SizedBox(width: 12),
              Expanded(
                child: _input(
                  _total,
                  hint: '金额',
                  icon: Icons.payments_outlined,
                  suffix: 'RM',
                  onChanged: _onTotal,
                  highlight: _source == _Source.total,
                ),
              ),
            ],
          ),
          const SizedBox(height: 20),
          _label('里程表（km）'),
          _input(
            _odo,
            hint: widget.lastOdometerKm != null
                ? '上次 ${widget.lastOdometerKm!.round()} km（用来算油耗）'
                : '用来算油耗，可以不填',
            icon: Icons.speed,
            suffix: 'km',
          ),
          const SizedBox(height: 12),
          Container(
            decoration: BoxDecoration(
              color: ac.glass,
              borderRadius: BorderRadius.circular(14),
              border: Border.all(color: ac.glassBorder),
            ),
            child: Column(
              children: [
                SwitchListTile(
                  value: _fullTank,
                  onChanged: (v) => setState(() => _fullTank = v),
                  title: const Text('加满'),
                  subtitle: Text('加满的记录用来算油耗，也会让车机重新估算还能开多远',
                      style: TextStyle(color: ac.muted, fontSize: 12)),
                  activeColor: ac.accent,
                ),
                Divider(height: 1, color: ac.border),
                ListTile(
                  leading: Icon(Icons.schedule, color: ac.muted),
                  title: const Text('时间'),
                  trailing: Text(_dateLabel,
                      style: TextStyle(color: ac.accent)),
                  onTap: _pickDate,
                ),
              ],
            ),
          ),
          const SizedBox(height: 24),
          SizedBox(
            height: 50,
            child: FilledButton(
              onPressed: _saving ? null : _save,
              child: _saving
                  ? const SizedBox(
                      width: 20,
                      height: 20,
                      child: CircularProgressIndicator(strokeWidth: 2),
                    )
                  : const Text('保存', style: TextStyle(fontSize: 16)),
            ),
          ),
        ],
      ),
    );
  }

  Widget _stationBox() {
    final loading = _phase != _Phase.done;
    final msg = loading ? '' : _stationMessage;
    return Container(
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(
        color: ac.glass,
        borderRadius: BorderRadius.circular(14),
        border: Border.all(color: ac.glassBorder),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          if (loading)
            Row(
              children: [
                const SizedBox(
                  width: 16,
                  height: 16,
                  child: CircularProgressIndicator(strokeWidth: 2),
                ),
                const SizedBox(width: 10),
                Text(
                  _phase == _Phase.locating ? '正在定位…' : '正在找附近的加油站…',
                  style: TextStyle(color: ac.muted),
                ),
              ],
            )
          else if (_stations.isNotEmpty) ...[
            if (_pos != null && _pos!.ok && _pos!.accuracyM != null)
              Padding(
                padding: const EdgeInsets.only(bottom: 8),
                child: Text(
                  '按你现在的位置（误差约 ${_pos!.accuracyM!.round()} 米）找到 ${_stations.length} 个加油站，点一下选择：',
                  style: const TextStyle(color: _muted, fontSize: 12.5),
                ),
              ),
            for (final s in _stations) _stationTile(s),
          ],
          if (msg.isNotEmpty) ...[
            Text(msg, style: TextStyle(color: ac.muted, height: 1.4)),
            Align(
              alignment: Alignment.centerLeft,
              child: TextButton.icon(
                onPressed: _findStations,
                icon: const Icon(Icons.refresh, size: 18),
                label: const Text('重试'),
              ),
            ),
          ],
          const SizedBox(height: 10),
          _input(
            _station,
            hint: '加油站名称（点上面的会自动填入，也可以改）',
            icon: Icons.store_outlined,
            numeric: false,
            onChanged: (_) => setState(() {}),
          ),
        ],
      ),
    );
  }

  Widget _stationTile(FuelStation s) {
    final selected = _selectedId == s.id;
    return Container(
      margin: const EdgeInsets.only(bottom: 8),
      decoration: BoxDecoration(
        color: _field,
        borderRadius: BorderRadius.circular(12),
        border: Border.all(color: selected ? _accent : Colors.transparent, width: 1.5),
      ),
      child: InkWell(
        borderRadius: BorderRadius.circular(12),
        onTap: () => _pick(s),
        child: Padding(
          padding: const EdgeInsets.fromLTRB(12, 10, 4, 10),
          child: Row(
            children: [
              Icon(selected ? Icons.check_circle : Icons.local_gas_station,
                  color: _accent, size: 22),
              const SizedBox(width: 12),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(s.name,
                        style: const TextStyle(
                            fontSize: 15, fontWeight: FontWeight.w600)),
                    const SizedBox(height: 2),
                    Text(
                      s.address.isNotEmpty ? s.address : '正在查地址…',
                      maxLines: 2,
                      overflow: TextOverflow.ellipsis,
                      style: const TextStyle(color: _muted, fontSize: 12.5, height: 1.3),
                    ),
                    Text('距你 ${s.distanceLabel}',
                        style: const TextStyle(color: _accent, fontSize: 12.5)),
                  ],
                ),
              ),
              IconButton(
                tooltip: '看地图',
                icon: const Icon(Icons.map_outlined),
                onPressed: () => _showMap(s),
              ),
            ],
          ),
        ),
      ),
    );
  }

  Widget _label(String t) => Padding(
        padding: const EdgeInsets.only(bottom: 8, left: 2),
        child: Text(t, style: TextStyle(color: ac.muted, fontSize: 13)),
      );

  Widget _input(
    TextEditingController c, {
    required String hint,
    required IconData icon,
    String? suffix,
    bool numeric = true,
    bool highlight = false,
    ValueChanged<String>? onChanged,
  }) {
    return TextField(
      controller: c,
      onChanged: onChanged,
      style: TextStyle(color: Theme.of(context).colorScheme.onSurface),
      keyboardType: numeric
          ? const TextInputType.numberWithOptions(decimal: true)
          : TextInputType.text,
      decoration: InputDecoration(
        hintText: hint,
        hintStyle: TextStyle(color: ac.subtle, fontSize: 13),
        prefixIcon: Icon(icon, color: ac.subtle, size: 20),
        suffixText: suffix,
        filled: true,
        fillColor: ac.cardAlt,
        border: OutlineInputBorder(
          borderRadius: BorderRadius.circular(12),
          borderSide: BorderSide.none,
        ),
        enabledBorder: OutlineInputBorder(
          borderRadius: BorderRadius.circular(12),
          borderSide:
              BorderSide(color: highlight ? ac.accent : Colors.transparent),
        ),
      ),
    );
  }
}
