import 'dart:async';

import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:flutter/foundation.dart';

/// Firestore keeps a local cache (persistence is on), so lists show the last
/// known data straight away. This tracks which live streams are currently
/// answered from that cache only, so one small tag can say
/// "离线 · 显示上次的数据" instead of every page spinning forever.
class CacheStatus {
  CacheStatus._();
  static final CacheStatus instance = CacheStatus._();

  /// Streams answered from the cache for at least [grace] go here.
  final ValueNotifier<bool> offline = ValueNotifier<bool>(false);

  /// A stream is "from cache" for a moment on every start even when online
  /// (cache first, server a moment later); only a longer stretch counts.
  static const grace = Duration(seconds: 4);

  final Set<String> _fromCache = {};
  Timer? _timer;

  void report(String key, bool fromCache) {
    if (fromCache) {
      _fromCache.add(key);
    } else {
      _fromCache.remove(key);
    }
    _refresh();
  }

  void clear(String key) {
    if (_fromCache.remove(key)) _refresh();
  }

  void _refresh() {
    if (_fromCache.isEmpty) {
      _timer?.cancel();
      _timer = null;
      if (offline.value) offline.value = false;
    } else if (!offline.value && _timer == null) {
      _timer = Timer(grace, () {
        _timer = null;
        if (_fromCache.isNotEmpty) offline.value = true;
      });
    }
  }

  @visibleForTesting
  void reset() {
    _fromCache.clear();
    _timer?.cancel();
    _timer = null;
    offline.value = false;
  }
}

extension QueryCacheTracking<T> on Stream<QuerySnapshot<T>> {
  /// Reports `metadata.isFromCache` of every snapshot under [key]. Pair with
  /// `snapshots(includeMetadataChanges: true)` so the "now from server"
  /// update is delivered even when the data did not change.
  Stream<QuerySnapshot<T>> trackCache(String key) async* {
    try {
      await for (final s in this) {
        CacheStatus.instance.report(key, s.metadata.isFromCache);
        yield s;
      }
    } finally {
      CacheStatus.instance.clear(key);
    }
  }
}

extension DocCacheTracking<T> on Stream<DocumentSnapshot<T>> {
  Stream<DocumentSnapshot<T>> trackCache(String key) async* {
    try {
      await for (final s in this) {
        CacheStatus.instance.report(key, s.metadata.isFromCache);
        yield s;
      }
    } finally {
      CacheStatus.instance.clear(key);
    }
  }
}

/// Turns on Firestore's on-disk cache explicitly (Android default is on, but
/// the size limit is only 100 MB and we want this to be a decision, not luck).
/// Must run before the first Firestore read.
void configureFirestoreCache() {
  try {
    FirebaseFirestore.instance.settings = const Settings(
      persistenceEnabled: true,
      cacheSizeBytes: 100 * 1024 * 1024,
    );
  } catch (e) {
    debugPrint('Firestore settings failed: $e');
  }
}
