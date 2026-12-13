import 'package:flutter/material.dart';
import 'package:url_launcher/url_launcher.dart';
import '../services/update_service.dart';
import 'find_car_screen.dart';
import 'send_destination_screen.dart';
import 'trip_history_screen.dart';
import 'fuel_record_screen.dart';
import 'tire_pressure_screen.dart';
import 'maintenance_screen.dart';

class HomeScreen extends StatefulWidget {
  const HomeScreen({super.key});

  @override
  State<HomeScreen> createState() => _HomeScreenState();
}

class _HomeScreenState extends State<HomeScreen> {
  int _selectedIndex = 0;
  UpdateInfo? _update;

  @override
  void initState() {
    super.initState();
    UpdateService.check().then((u) {
      if (mounted && u != null) setState(() => _update = u);
    });
  }

  Future<void> _openUpdate() async {
    final u = _update;
    if (u == null) return;
    await launchUrl(Uri.parse(u.url), mode: LaunchMode.externalApplication);
  }

  static const List<_NavItem> _navItems = [
    _NavItem(
      icon: Icons.location_searching,
      activeIcon: Icons.my_location,
      label: '找车',
    ),
    _NavItem(
      icon: Icons.navigation_outlined,
      activeIcon: Icons.navigation,
      label: '导航',
    ),
    _NavItem(
      icon: Icons.route_outlined,
      activeIcon: Icons.route,
      label: '行程',
    ),
    _NavItem(
      icon: Icons.local_gas_station_outlined,
      activeIcon: Icons.local_gas_station,
      label: '加油',
    ),
    _NavItem(
      icon: Icons.tire_repair_outlined,
      activeIcon: Icons.tire_repair,
      label: '胎压',
    ),
    _NavItem(
      icon: Icons.build_outlined,
      activeIcon: Icons.build,
      label: '保养',
    ),
  ];

  static const List<Widget> _screens = [
    FindCarScreen(),
    SendDestinationScreen(),
    TripHistoryScreen(),
    FuelRecordScreen(),
    TirePressureScreen(),
    MaintenanceScreen(),
  ];

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      body: IndexedStack(
        index: _selectedIndex,
        children: _screens,
      ),
      bottomNavigationBar: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          if (_update != null) _buildUpdateBar(_update!),
          _buildBottomNav(),
        ],
      ),
    );
  }

  Widget _buildUpdateBar(UpdateInfo u) {
    return Material(
      color: const Color(0xFF2D1B69),
      child: InkWell(
        onTap: _openUpdate,
        child: Padding(
          padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 10),
          child: Row(
            children: [
              const Icon(Icons.system_update, color: Color(0xFFa78bfa), size: 20),
              const SizedBox(width: 10),
              Expanded(
                child: Text('有新版本（构建 ${u.build}），点这里下载更新',
                    style: const TextStyle(color: Colors.white, fontSize: 13)),
              ),
              IconButton(
                visualDensity: VisualDensity.compact,
                icon: const Icon(Icons.close, color: Colors.white54, size: 18),
                onPressed: () => setState(() => _update = null),
              ),
            ],
          ),
        ),
      ),
    );
  }

  Widget _buildBottomNav() {
    final theme = Theme.of(context);
    return Container(
      decoration: BoxDecoration(
        color: const Color(0xFF1A1A1A),
        border: Border(
          top: BorderSide(
            color: const Color(0xFF2A2A2A),
            width: 0.5,
          ),
        ),
        boxShadow: [
          BoxShadow(
            color: Colors.black.withOpacity(0.4),
            blurRadius: 12,
            offset: const Offset(0, -4),
          ),
        ],
      ),
      child: NavigationBar(
        selectedIndex: _selectedIndex,
        onDestinationSelected: (index) {
          setState(() => _selectedIndex = index);
        },
        destinations: _navItems
            .map((item) => NavigationDestination(
                  icon: Icon(item.icon),
                  selectedIcon: Icon(item.activeIcon),
                  label: item.label,
                ))
            .toList(),
        backgroundColor: Colors.transparent,
        elevation: 0,
        height: 68,
        labelBehavior: NavigationDestinationLabelBehavior.alwaysShow,
      ),
    );
  }
}

class _NavItem {
  final IconData icon;
  final IconData activeIcon;
  final String label;

  const _NavItem({
    required this.icon,
    required this.activeIcon,
    required this.label,
  });
}
