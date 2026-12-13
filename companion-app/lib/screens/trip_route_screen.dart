import 'package:flutter/material.dart';
import 'package:flutter_map/flutter_map.dart';
import 'package:latlong2/latlong.dart';

import '../models/trip.dart';
import '../widgets/osm_layers.dart';

const Color _accent = Color(0xFFa78bfa);

/// One trip drawn on a map: the driven path plus start and end markers.
/// The car uploads the path (about every 25 m, thinned to about 300 points).
class TripRouteScreen extends StatelessWidget {
  final Trip trip;
  const TripRouteScreen({super.key, required this.trip});

  @override
  Widget build(BuildContext context) {
    final route = trip.route;
    final start = trip.startLat != null && trip.startLng != null
        ? LatLng(trip.startLat!, trip.startLng!)
        : (route.isNotEmpty ? route.first : null);
    final end = trip.endLat != null && trip.endLng != null
        ? LatLng(trip.endLat!, trip.endLng!)
        : (route.isNotEmpty ? route.last : null);
    final points = <LatLng>[...route, if (route.isEmpty && start != null) start, if (route.isEmpty && end != null) end];

    return Scaffold(
      appBar: AppBar(title: const Text('行程路线')),
      body: points.isEmpty
          ? const Center(
              child: Padding(
                padding: EdgeInsets.all(32),
                child: Text(
                  '这趟行程没有路线数据。\n车机更新到新版后，新的行程会带上路线。',
                  textAlign: TextAlign.center,
                  style: TextStyle(color: Color(0xFF8A8A8A), height: 1.5),
                ),
              ),
            )
          : Stack(
              children: [
                FlutterMap(
                  options: MapOptions(
                    initialCameraFit: points.length > 1
                        ? CameraFit.coordinates(
                            coordinates: points,
                            padding: const EdgeInsets.fromLTRB(40, 40, 40, 170),
                            maxZoom: 17,
                          )
                        : null,
                    initialCenter: points.first,
                    initialZoom: 15,
                  ),
                  children: [
                    osmTileLayer(),
                    if (route.length > 1)
                      PolylineLayer(polylines: [
                        Polyline(points: route, strokeWidth: 5, color: _accent, borderStrokeWidth: 2, borderColor: Colors.black54),
                      ]),
                    MarkerLayer(markers: [
                      if (start != null) _pin(start, Icons.trip_origin, Colors.greenAccent),
                      if (end != null) _pin(end, Icons.place, Colors.redAccent),
                    ]),
                    osmAttribution(),
                  ],
                ),
                Positioned(
                  left: 12,
                  right: 12,
                  bottom: 12,
                  child: SafeArea(
                    child: Container(
                      padding: const EdgeInsets.all(14),
                      decoration: BoxDecoration(
                        color: const Color(0xEE1A1A1A),
                        borderRadius: BorderRadius.circular(14),
                      ),
                      child: Column(
                        mainAxisSize: MainAxisSize.min,
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          _line(Icons.trip_origin, Colors.greenAccent, trip.startAddress),
                          const SizedBox(height: 6),
                          _line(Icons.place, Colors.redAccent, trip.endAddress),
                          const SizedBox(height: 8),
                          Text(
                            '${trip.distanceKm.toStringAsFixed(1)} km · ${trip.durationMinutes} 分钟',
                            style: const TextStyle(color: Color(0xFF8A8A8A)),
                          ),
                        ],
                      ),
                    ),
                  ),
                ),
              ],
            ),
    );
  }

  Marker _pin(LatLng p, IconData icon, Color c) => Marker(
        point: p,
        width: 34,
        height: 34,
        child: Icon(icon, color: c, size: 30, shadows: const [Shadow(blurRadius: 6, color: Colors.black)]),
      );

  Widget _line(IconData icon, Color c, String t) => Row(
        children: [
          Icon(icon, color: c, size: 16),
          const SizedBox(width: 8),
          Expanded(child: Text(t.isEmpty ? '未知' : t, maxLines: 2, overflow: TextOverflow.ellipsis)),
        ],
      );
}
