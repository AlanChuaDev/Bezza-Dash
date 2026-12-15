import 'package:flutter/material.dart';
import 'package:flutter_map/flutter_map.dart';

/// OpenStreetMap raster tiles (shared by the find-car map and the
/// destination preview). The userAgentPackageName is required by the OSM
/// tile usage policy.
TileLayer osmTileLayer({Key? key, VoidCallback? onTileError}) => TileLayer(
      key: key,
      urlTemplate: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
      userAgentPackageName: 'com.bezza.dash.companion',
      maxNativeZoom: 19,
      // A tile that failed to load (slow first connection) is dropped and asked
      // for again instead of staying a blank square until the map is moved.
      evictErrorTileStrategy: EvictErrorTileStrategy.notVisibleRespectMargin,
      // A tile failed: let the screen rebuild the layer right away (see find_car_screen).
      errorTileCallback: (tile, error, stackTrace) => onTileError?.call(),
    );

/// "© OpenStreetMap contributors" in the map corner.
Widget osmAttribution() => const RichAttributionWidget(
      showFlutterMapAttribution: false,
      alignment: AttributionAlignment.bottomLeft,
      attributions: [
        TextSourceAttribution('© OpenStreetMap contributors'),
      ],
    );
