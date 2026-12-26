import 'dart:async';
import 'dart:io';

import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:flutter/foundation.dart';

/// 手机 → 车机「门铃」（和车机的 phone-bell.js 一套规矩）。
/// 车机不再每几秒读云端：手机改了东西、或打开 app，就往车机的 ntfy 频道发一行短字，车机收到才读那一项。
/// · 频道名和服务器是车机写在 vehicles/{id}/status/bell {topic, server} 的，读一次就记住
/// · 发的内容只有「bz1 种类 [编号]」，不带任何资料：
///   dest 目的地 · fuel 加油/油箱/续航 · docs 证件 · maint 保养 · profile 资料 · shared 共享设定 · open 打开 app
/// · 打开 app：车机传完位置、胎压、油量、续航后写 status/bellAck {id, at}，看到同一个 id 就算同步好了
enum CarSyncState { idle, syncing, noReply }

class CarBell {
  CarBell._();
  static final CarBell instance = CarBell._();

  static final _topicRe = RegExp(r'^bzb-[a-z0-9]{24}$');
  static const _ackWait = Duration(seconds: 10);

  /// 顶部「同步中…」用
  final ValueNotifier<CarSyncState> state = ValueNotifier(CarSyncState.idle);

  /// 车机上一次回应的时间（没回应时显示「显示 X 点的资料」）
  DateTime? lastAck;

  String? _vid, _topic, _server;

  DocumentReference<Map<String, dynamic>> _status(String vid, String name) =>
      FirebaseFirestore.instance.collection('vehicles').doc(vid).collection('status').doc(name);

  Future<bool> _load(String vid) async {
    if (_vid == vid && _topic != null) return true;
    try {
      final d = (await _status(vid, 'bell').get().timeout(const Duration(seconds: 8))).data();
      final t = d?['topic'], s = d?['server'];
      if (t is! String || !_topicRe.hasMatch(t)) return false;
      final server = (s is String && s.startsWith('https://')) ? s.replaceAll(RegExp(r'/+$'), '') : 'https://ntfy.sh';
      _vid = vid;
      _topic = t;
      _server = server;
      return true;
    } catch (_) {
      return false;
    }
  }

  /// 按一下门铃；车机还没写频道名、没网络都安静地失败（车机开机 / 上车时会补读一次全部）
  Future<bool> ring(String vid, String kind, {String? id}) async {
    if (!await _load(vid)) return false;
    final client = HttpClient()..connectionTimeout = const Duration(seconds: 8);
    try {
      final req = await client.postUrl(Uri.parse('$_server/$_topic'));
      req.headers.contentType = ContentType.text;
      req.write(id == null ? 'bz1 $kind' : 'bz1 $kind $id');
      final res = await req.close().timeout(const Duration(seconds: 10));
      await res.drain<void>();
      return res.statusCode >= 200 && res.statusCode < 300;
    } catch (_) {
      return false;
    } finally {
      client.close(force: true);
    }
  }

  /// 写完之后顺手按门铃，不等结果
  static void fire(String vid, String kind) => unawaited(instance.ring(vid, kind));

  /// 打开 app：请车机传一次最新的资料；顶部显示「同步中…」，车机回应或 10 秒后收起
  Future<void> openSync(String vid) async {
    if (state.value == CarSyncState.syncing) return;
    state.value = CarSyncState.syncing;
    final id = DateTime.now().millisecondsSinceEpoch.toString();
    final done = Completer<bool>();
    StreamSubscription<DocumentSnapshot<Map<String, dynamic>>>? sub;
    sub = _status(vid, 'bellAck').snapshots().listen((s) {
      final d = s.data();
      final at = d?['at'];
      if (at is Timestamp) lastAck = at.toDate();
      if (d?['id'] == id && !done.isCompleted) done.complete(true);
    }, onError: (_) {});
    final timer = Timer(_ackWait, () {
      if (!done.isCompleted) done.complete(false);
    });
    final sent = await ring(vid, 'open', id: id);
    if (!sent && !done.isCompleted) done.complete(false);
    final ok = await done.future;
    timer.cancel();
    await sub.cancel();
    if (ok) {
      state.value = CarSyncState.idle;
      return;
    }
    state.value = CarSyncState.noReply;
    await Future<void>.delayed(const Duration(seconds: 3));
    if (state.value == CarSyncState.noReply) state.value = CarSyncState.idle;
  }
}
