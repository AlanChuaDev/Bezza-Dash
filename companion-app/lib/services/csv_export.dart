import 'dart:convert';

import '../models/fuel_record.dart';
import '../models/maintenance_status.dart';
import '../models/trip.dart';

/// Excel opens a UTF-8 CSV with Chinese text correctly only when it starts
/// with a byte order mark.
const csvBom = '﻿';

/// One CSV cell. Text that starts with = + - @ is prefixed with a quote so a
/// spreadsheet never runs it as a formula; text with a comma, quote or line
/// break is wrapped in quotes (inner quotes doubled).
String csvCell(Object? v) {
  if (v == null) return '';
  if (v is num) return v.toString();
  if (v is bool) return v ? '是' : '否';
  var s = v.toString();
  if (s.isNotEmpty && '=+-@\t'.contains(s[0])) s = "'$s";
  if (s.contains(',') || s.contains('"') || s.contains('\n') || s.contains('\r')) {
    s = '"${s.replaceAll('"', '""')}"';
  }
  return s;
}

/// Header + rows, CRLF line ends, optional BOM.
String buildCsv(List<String> header, List<List<Object?>> rows,
    {bool bom = true}) {
  final b = StringBuffer();
  if (bom) b.write(csvBom);
  b.write(header.map(csvCell).join(','));
  for (final r in rows) {
    b.write('\r\n');
    b.write(r.map(csvCell).join(','));
  }
  b.write('\r\n');
  return b.toString();
}

List<int> csvBytes(String csv) => utf8.encode(csv);

String _two(int n) => n.toString().padLeft(2, '0');
String csvDate(DateTime d) => '${d.year}-${_two(d.month)}-${_two(d.day)}';
String csvDateTime(DateTime d) => '${csvDate(d)} ${_two(d.hour)}:${_two(d.minute)}';

String _n(double? v, int digits) => v == null ? '' : v.toStringAsFixed(digits);

/// Trips whose date is within [from, to] (whole days, inclusive); null = open.
bool inRange(DateTime d, DateTime? from, DateTime? to) {
  if (from != null && d.isBefore(DateTime(from.year, from.month, from.day))) {
    return false;
  }
  if (to != null && !d.isBefore(DateTime(to.year, to.month, to.day + 1))) {
    return false;
  }
  return true;
}

String tripsCsv(List<Trip> trips, {DateTime? from, DateTime? to}) {
  final list = trips.where((t) => inRange(t.date, from, to)).toList()
    ..sort((a, b) => a.date.compareTo(b.date));
  return buildCsv([
    '日期时间',
    '起点',
    '终点',
    '里程(km)',
    '时长(分钟)',
    '用油(L)',
    '油耗(L/100km)',
    '油费(RM)',
    '平均时速(km/h)',
    '最高时速(km/h)',
    '驾驶评分',
  ], [
    for (final t in list)
      [
        csvDateTime(t.date),
        t.startAddress,
        t.endAddress,
        _n(t.distanceKm, 2),
        t.durationMinutes,
        _n(t.fuelUsedLitres, 2),
        _n(t.litresPer100Km, 1),
        _n(t.costRM, 2),
        _n(t.avgSpeedKmh, 0),
        _n(t.maxSpeedKmh, 0),
        t.driveScore,
      ],
  ]);
}

String fuelCsv(List<FuelRecord> records, {DateTime? from, DateTime? to}) {
  final list = records.where((r) => inRange(r.date, from, to)).toList()
    ..sort((a, b) => a.date.compareTo(b.date));
  return buildCsv([
    '日期时间',
    '加油站',
    '升数(L)',
    '油价(RM/L)',
    '金额(RM)',
    '里程表(km)',
    '加满',
    '来源',
  ], [
    for (final r in list)
      [
        csvDateTime(r.date),
        r.station,
        _n(r.liters, 2),
        _n(r.pricePerLiter, 2),
        _n(r.total, 2),
        r.odometerKm == null ? '' : r.odometerKm!.round(),
        r.fullTank,
        r.source == 'car' ? '车机' : '手机',
      ],
  ]);
}

/// Oil, road tax and insurance as they stand now (no date range: these are
/// settings, not a log).
String maintenanceCsv(MaintenanceStatus s, DateTime now) {
  final oil = oilReport(s, now);
  String level(MaintLevel l) => switch (l) {
        MaintLevel.ok => '正常',
        MaintLevel.warn => '快到了',
        MaintLevel.bad => '已超过',
        MaintLevel.none => '没资料',
      };
  final rows = <List<Object?>>[
    [
      '机油',
      s.oilDate == null ? '' : fmtDay(s.oilDate!),
      oil.dueDate == null ? '' : fmtDay(oil.dueDate!),
      '每 ${s.oilEveryKm.round()} 公里 / 每 ${s.oilEveryMon} 个月',
      oil.kmSince == null ? '' : oil.kmSince!.round(),
      oil.kmLeft == null ? '' : oil.kmLeft!.round(),
      oil.daysLeft,
      level(oil.level),
    ],
    for (final (name, date) in [('路税', s.roadTax), ('保险', s.insurance)])
      [
        name,
        '',
        date == null ? '' : fmtDay(date),
        '',
        '',
        '',
        date == null ? null : daysBetween(now, date),
        level(dateReport(date, now).level),
      ],
  ];
  return buildCsv([
    '项目',
    '上次日期',
    '下次/到期日',
    '周期',
    '已开公里',
    '剩余公里',
    '剩余天数',
    '状态',
  ], rows);
}
