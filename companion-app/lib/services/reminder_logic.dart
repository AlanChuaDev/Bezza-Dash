import '../models/maintenance_status.dart';
import '../models/range_status.dart';
import '../models/tire_pressure.dart';
import '../models/vehicle_docs.dart';

/// 提醒的纯逻辑（不碰通知插件、Firestore），方便单元测试：
///  - 日期类：什么时候排程
///  - 状态类：现在该不该提醒、同一件事 6 小时内只提醒一次

// ---------------------------------------------------------------- 日期类

/// 到期前几天提醒（各一次，早上 9 点）。
const List<int> dateReminderOffsets = [30, 7, 1];
const int dateReminderHour = 9;

/// 日期类提醒的种类（顺序别改，通知 id 靠它算）。
enum DateKind { oil, roadTax, insurance, license }

extension DateKindLabel on DateKind {
  String get label => switch (this) {
        DateKind.oil => '机油保养',
        DateKind.roadTax => '路税',
        DateKind.insurance => '保险',
        DateKind.license => '驾照',
      };
}

class DateItem {
  const DateItem(this.kind, this.date);
  final DateKind kind;
  final DateTime date;
}

class PlannedReminder {
  const PlannedReminder({required this.id, required this.fireAt, required this.title, required this.body});
  final int id;
  final DateTime fireAt; // 当地时间
  final String title;
  final String body;
}

/// 通知 id：日期类 2000 起，每种 10 个位置。
const int dateReminderIdBase = 2000;
int dateReminderId(DateKind kind, int offsetIndex) => dateReminderIdBase + kind.index * 10 + offsetIndex;

/// 所有日期类提醒用到的 id（排程前先全部取消）。
List<int> allDateReminderIds() => [
      for (final k in DateKind.values)
        for (var i = 0; i < dateReminderOffsets.length; i++) dateReminderId(k, i),
    ];

/// 算出还没到点的提醒：到期前 30 / 7 / 1 天的早上 9 点；已经过了的时间不排。
/// 同一种（例如路税在保养页和证件页都能填）有多个日期时，只管最近、还没过期的那个。
List<PlannedReminder> planDateReminders(List<DateItem> items, DateTime now) {
  final today = DateTime(now.year, now.month, now.day);
  final byKind = <DateKind, DateTime>{};
  for (final item in items) {
    final d = DateTime(item.date.year, item.date.month, item.date.day);
    if (d.isBefore(today)) continue; // 已经过期的不提醒
    final cur = byKind[item.kind];
    if (cur == null || d.isBefore(cur)) byKind[item.kind] = d;
  }
  final out = <PlannedReminder>[];
  byKind.forEach((kind, d) {
    for (var i = 0; i < dateReminderOffsets.length; i++) {
      final off = dateReminderOffsets[i];
      final fireAt = DateTime(d.year, d.month, d.day - off, dateReminderHour);
      if (!fireAt.isAfter(now)) continue;
      final when = off == 1 ? '明天到期' : '还有 $off 天到期';
      out.add(PlannedReminder(
        id: dateReminderId(kind, i),
        fireAt: fireAt,
        title: '${kind.label}$when',
        body: '${kind.label}到期日 ${fmtDay(d)}，记得处理',
      ));
    }
  });
  out.sort((a, b) => a.fireAt.compareTo(b.fireAt));
  return out;
}

/// 汇总要提醒的日期：保养页的路税/保险/机油到期、证件页的路税/保险/驾照。
List<DateItem> collectDateItems({MaintenanceStatus? maintenance, VehicleDocs? docs, required DateTime now}) {
  final items = <DateItem>[];
  if (maintenance != null) {
    final due = oilReport(maintenance, now).dueDate;
    if (due != null) items.add(DateItem(DateKind.oil, due));
    if (maintenance.roadTax != null) items.add(DateItem(DateKind.roadTax, maintenance.roadTax!));
    if (maintenance.insurance != null) items.add(DateItem(DateKind.insurance, maintenance.insurance!));
  }
  if (docs != null) {
    if (docs.roadTax != null) items.add(DateItem(DateKind.roadTax, docs.roadTax!));
    if (docs.insurance != null) items.add(DateItem(DateKind.insurance, docs.insurance!));
    if (docs.license != null) items.add(DateItem(DateKind.license, docs.license!));
  }
  return items;
}

// ---------------------------------------------------------------- 状态类

/// 提醒开关。
class ReminderSettings {
  const ReminderSettings({
    this.dates = true,
    this.range = true,
    this.tire = true,
    this.offline = true,
  });

  final bool dates;
  final bool range;
  final bool tire;
  final bool offline;

  bool get anyStatus => range || tire || offline;

  ReminderSettings copyWith({bool? dates, bool? range, bool? tire, bool? offline}) => ReminderSettings(
        dates: dates ?? this.dates,
        range: range ?? this.range,
        tire: tire ?? this.tire,
        offline: offline ?? this.offline,
      );
}

/// 同一个事件两次提醒之间至少隔这么久。
const Duration alertCooldown = Duration(hours: 6);

/// 车机离线多久以后才提醒。
const Duration offlineAlertAfter = Duration(hours: 6);

/// 续航数据太旧（车机早就停了）就不拿它判断「续航低」。
const Duration rangeAlertMaxAge = Duration(hours: 2);

/// 胎压数据太旧就不提醒。
const Duration tireAlertMaxAge = Duration(hours: 24);

class StatusAlert {
  const StatusAlert({
    required this.key,
    required this.id,
    required this.title,
    required this.body,
    this.eventId = '',
    this.oncePerEvent = false,
  });

  /// 节流用的名字（range1 / range2 / tire / offline）。
  final String key;
  final int id;
  final String title;
  final String body;

  /// 同一次事件的标记（离线用「车机最后一次更新的时间」，同一次离线只提醒一次）。
  final String eventId;
  final bool oncePerEvent;
}

/// 通知 id：状态类 3000 起。
const int statusAlertIdBase = 3000;
const Map<String, int> statusAlertIds = {
  'range1': statusAlertIdBase + 1,
  'range2': statusAlertIdBase + 2,
  'tire': statusAlertIdBase + 3,
  'offline': statusAlertIdBase + 4,
};

/// 现在有哪些状态类事件成立（还没做 6 小时节流）。
List<StatusAlert> evaluateStatusAlerts({
  required ReminderSettings settings,
  required RangeStatus? range,
  required FuelState? fuel,
  required TirePressureSnapshot? tire,
  required DateTime now,
}) {
  final out = <StatusAlert>[];

  // 续航低：只用够新的数据；两档阈值，只报最严重那档
  if (settings.range && range != null && range.hasData) {
    final age = range.age(now);
    if (age != null && age <= rangeAlertMaxAge) {
      final f = fuel ?? const FuelState();
      final km = range.rangeKm!;
      final left = '${km.round()} km';
      if (km <= f.warn2Km) {
        out.add(StatusAlert(
            key: 'range2', id: statusAlertIds['range2']!, title: '快没油了', body: '续航只剩 $left，尽快加油'));
      } else if (km <= f.warn1Km) {
        out.add(StatusAlert(
            key: 'range1', id: statusAlertIds['range1']!, title: '续航偏低', body: '续航剩 $left，找时间加油'));
      }
    }
  }

  // 胎压低（偏高不在这里提醒）
  if (settings.tire && tire != null && tire.hasData && now.difference(tire.recordedAt) <= tireAlertMaxAge) {
    const names = {'FL': '左前', 'FR': '右前', 'RL': '左后', 'RR': '右后'};
    final low = [
      for (final k in TirePressureSnapshot.keys)
        if (tire.level(k) == TireLevel.low || tire.level(k) == TireLevel.veryLow) names[k]!,
    ];
    if (low.isNotEmpty) {
      out.add(StatusAlert(
          key: 'tire', id: statusAlertIds['tire']!, title: '胎压偏低', body: '${low.join('、')}轮胎压力偏低，请检查'));
    }
  }

  // 车机离线超过 6 小时：同一次离线只提醒一次
  if (settings.offline && range != null && range.at != null) {
    final age = range.age(now)!;
    if (age > offlineAlertAfter) {
      out.add(StatusAlert(
        key: 'offline',
        id: statusAlertIds['offline']!,
        title: '车机离线',
        body: '车机已经 ${age.inHours} 小时没有上传数据了',
        eventId: '${range.at!.millisecondsSinceEpoch}',
        oncePerEvent: true,
      ));
    }
  }
  return out;
}

/// 上次提醒的记录（存在 shared_preferences，格式「事件标记|毫秒」）。
String encodeAlertRecord(StatusAlert a, DateTime now) => '${a.eventId}|${now.millisecondsSinceEpoch}';

/// 这条提醒现在能不能发：6 小时内同一个 key 不重复；离线这类「同一次事件」只发一次。
bool shouldSendAlert(StatusAlert a, String? record, DateTime now) {
  if (record == null) return true;
  final i = record.lastIndexOf('|');
  if (i < 0) return true;
  final eventId = record.substring(0, i);
  final sentMs = int.tryParse(record.substring(i + 1));
  if (sentMs == null) return true;
  if (a.oncePerEvent && eventId == a.eventId) return false;
  final sent = DateTime.fromMillisecondsSinceEpoch(sentMs);
  if (sent.isAfter(now)) return false; // 手机时间被调回去了，别连发
  return now.difference(sent) >= alertCooldown;
}
