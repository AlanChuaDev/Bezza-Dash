import 'package:flutter/material.dart';

import '../services/notification_service.dart';
import '../services/reminder_logic.dart';
import '../services/reminder_service.dart';
import '../theme/glass.dart';

const _accent = Color(0xFFa78bfa);
const _card = Color(0x17FFFFFF); // 玻璃：白 9%
const _glassBorder = Color(0x29FFFFFF);
const _muted = Color(0xFFC8C9E4);

/// 各类提醒的开关。日期类到期前 30 / 7 / 1 天早上 9 点各提醒一次；
/// 状态类由后台任务约每 15 分钟查一次（系统可能延后），打开 app 时也会查。
class NotificationSettingsScreen extends StatefulWidget {
  const NotificationSettingsScreen({super.key});

  @override
  State<NotificationSettingsScreen> createState() => _NotificationSettingsScreenState();
}

class _NotificationSettingsScreenState extends State<NotificationSettingsScreen> {
  ReminderSettings? _s;
  bool _permitted = true;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    final s = await ReminderService.loadSettings();
    final ok = await NotificationService.instance.enabled();
    if (mounted) {
      setState(() {
        _s = s;
        _permitted = ok;
      });
    }
  }

  Future<void> _update(ReminderSettings s) async {
    setState(() => _s = s);
    await ReminderService.saveSettings(s);
    final anyOn = s.dates || s.anyStatus;
    if (anyOn && !_permitted) {
      final ok = await NotificationService.instance.requestPermission();
      if (mounted) setState(() => _permitted = ok);
    }
    await ReminderService.syncBackgroundTask();
    // 日期类的开关变了：立刻按新开关重排（没有数据时只会取消旧的，下次数据到了会再排）
    await ReminderService.rescheduleDates();
  }

  @override
  Widget build(BuildContext context) {
    final s = _s;
    return AuroraScaffold(
      appBar: AppBar(title: const Text('提醒设置')),
      body: s == null
          ? const Center(child: CircularProgressIndicator())
          : ListView(
              padding: const EdgeInsets.fromLTRB(16, 8, 16, 32),
              children: [
                if (!_permitted)
                  Container(
                    margin: const EdgeInsets.only(bottom: 12),
                    padding: const EdgeInsets.all(14),
                    decoration: BoxDecoration(
                      color: const Color(0xFF3A2A10),
                      borderRadius: BorderRadius.circular(12),
                    ),
                    child: Row(
                      children: [
                        const Icon(Icons.notifications_off_outlined, color: Color(0xFFFBBF24)),
                        const SizedBox(width: 10),
                        const Expanded(
                          child: Text('系统通知权限没打开，收不到提醒', style: TextStyle(color: Colors.white, fontSize: 13)),
                        ),
                        TextButton(
                          onPressed: () async {
                            final ok = await NotificationService.instance.requestPermission();
                            if (mounted) setState(() => _permitted = ok);
                          },
                          child: const Text('打开'),
                        ),
                      ],
                    ),
                  ),
                _group('到期提醒', [
                  _switch('证件和保养到期', '路税、保险、驾照、机油保养：到期前 30 天、7 天、1 天，早上 9 点', s.dates,
                      (v) => _update(s.copyWith(dates: v))),
                ]),
                const SizedBox(height: 16),
                _group('车辆状态', [
                  _switch('续航偏低', '低于「续航」页里设的两个阈值时提醒', s.range, (v) => _update(s.copyWith(range: v))),
                  _switch('胎压偏低', '任何一个轮胎低于车机设的下限', s.tire, (v) => _update(s.copyWith(tire: v))),
                  _switch('车机离线', '超过 6 小时没有收到车机的数据', s.offline, (v) => _update(s.copyWith(offline: v))),
                ]),
                const Padding(
                  padding: EdgeInsets.fromLTRB(4, 10, 4, 0),
                  child: Text(
                    '状态提醒由手机在后台每隔约 15 分钟检查一次，系统省电时可能延后；同一件事 6 小时内只提醒一次。',
                    style: TextStyle(color: _muted, fontSize: 12, height: 1.5),
                  ),
                ),
                const SizedBox(height: 16),
                Container(
                  decoration: BoxDecoration(color: _card, borderRadius: BorderRadius.circular(14), border: Border.all(color: _glassBorder)),
                  child: ListTile(
                    leading: const Icon(Icons.send_outlined, color: _accent),
                    title: const Text('发一条测试通知'),
                    onTap: () async {
                      final ok = _permitted || await NotificationService.instance.requestPermission();
                      if (mounted) setState(() => _permitted = ok);
                      if (ok) await ReminderService.sendTest();
                    },
                  ),
                ),
              ],
            ),
    );
  }

  Widget _group(String title, List<Widget> children) => Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Padding(
            padding: const EdgeInsets.only(left: 4, bottom: 8),
            child: Text(title, style: const TextStyle(color: _muted, fontSize: 13)),
          ),
          Container(
            decoration: BoxDecoration(color: _card, borderRadius: BorderRadius.circular(14), border: Border.all(color: _glassBorder)),
            child: Column(children: children),
          ),
        ],
      );

  Widget _switch(String title, String sub, bool v, ValueChanged<bool> onChanged) => SwitchListTile(
        value: v,
        onChanged: onChanged,
        title: Text(title),
        subtitle: Text(sub, style: const TextStyle(color: _muted, fontSize: 12)),
        activeColor: _accent,
      );
}
