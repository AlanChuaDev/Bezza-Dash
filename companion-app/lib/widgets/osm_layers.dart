import 'package:flutter/material.dart';
import 'package:flutter_map/flutter_map.dart';

/// OpenStreetMap raster tiles (shared by the find-car map and the
/// destination preview). The userAgentPackageName is required by the OSM
/// tile usage policy.
TileLayer osmTileLayer() => TileLayer(
      urlTemplate: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
      userAgentPackageName: 'com.bezza.dash.companion',
      maxNativeZoom: 19,
    );

/// "© OpenStreetMap contributors" in the map corner.
Widget osmAttribution() => const RichAttributionWidget(
      showFlutterMapAttribution: false,
      alignment: AttributionAlignment.bottomLeft,
      attributions: [
        TextSourceAttribution('© OpenStreetMap contributors'),
      ],
    );
