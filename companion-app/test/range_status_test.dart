// ignore_for_file: prefer_const_constructors
import 'package:flutter_test/flutter_test.dart';
import 'package:bezza_companion/models/car_profile.dart';
import 'package:bezza_companion/models/range_status.dart';
import 'package:bezza_companion/models/vehicle_docs.dart';

void main() {
  final now = DateTime(2026, 3, 10, 12, 0);
  int ms(Duration ago) => now.subtract(ago).millisecondsSinceEpoch;

  group('RangeStatus 离线判断', () {
    test('10 分钟内算在线，超过算离线', () {
      RangeStatus at(Duration ago) => RangeStatus.fromMap({'rangeKm': 300, 'at': ms(ago)});
      expect(at(const Duration(seconds: 30)).isOffline(now), isFalse);
      expect(at(const Duration(minutes: 10)).isOffline(now), isFalse);
      expect(at(const Duration(minutes: 10, seconds: 1)).isOffline(now), isTrue);
      expect(at(const Duration(hours: 3)).isOffline(now), isTrue);
    });

    test('没有 at 当作离线', () {
      expect(RangeStatus.fromMap({'rangeKm': 300}).isOffline(now), isTrue);
      expect(RangeStatus.fromMap(null).isOffline(now), isTrue);
    });

    test('离线文字', () {
      final r = RangeStatus.fromMap({'rangeKm': 300, 'at': ms(const Duration(minutes: 12))});
      expect(offlineLabel(r, now), '车机离线 · 上次更新 12 分钟前');
      expect(offlineLabel(RangeStatus.fromMap({'at': ms(const Duration(hours: 5))}), now), '车机离线 · 上次更新 5 小时前');
      expect(offlineLabel(RangeStatus.fromMap({'at': ms(const Duration(days: 2))}), now), '车机离线 · 上次更新 2 天前');
      expect(offlineLabel(null, now), contains('还没有收到'));
    });

    test('解析 + 油量比例', () {
      final r = RangeStatus.fromMap({'rangeKm': 312.4, 'litres': 28.1, 'pct': 62, 'odoM': 123456000, 'at': ms(Duration.zero)});
      expect(r.rangeKm, 312.4);
      expect(r.fraction, closeTo(0.62, 1e-9));
      expect(RangeStatus.fromMap({'pct': 0.4}).fraction, 0.4);
      expect(RangeStatus.fromMap({'pct': 140}).fraction, 1.0);
      expect(RangeStatus.fromMap({'rangeKm': 'x'}).hasData, isFalse);
    });
  });

  group('FuelState', () {
    test('默认阈值 100 / 50；错的阈值（第二次 >= 第一次）回默认', () {
      final d = FuelState.fromMap(null);
      expect([d.warn1Km, d.warn2Km], [100, 50]);
      final bad = FuelState.fromMap({'warn1Km': 40, 'warn2Km': 80});
      expect([bad.warn1Km, bad.warn2Km], [100, 50]);
      final ok = FuelState.fromMap({'warn1Km': 150, 'warn2Km': 60, 'tankL': 36, 'consL100': 6.5});
      expect([ok.warn1Km, ok.warn2Km, ok.tankL, ok.consL100], [150, 60, 36, 6.5]);
    });

    test('设定续航：车机还没回应时算「等待中」', () {
      final f = FuelState.fromMap({'setRangeKm': 300, 'setAt': ms(const Duration(minutes: 1))});
      expect(f.setPending(null), isTrue);
      expect(f.setPending(RangeStatus.fromMap({'rangeKm': 100, 'at': ms(const Duration(minutes: 5))})), isTrue);
      expect(f.setPending(RangeStatus.fromMap({'rangeKm': 300, 'at': ms(Duration.zero)})), isFalse);
      expect(FuelState.fromMap({'tankL': 36}).setPending(null), isFalse);
    });

    test('设定续航输入检查', () {
      expect(parseRangeInput('320'), 320);
      expect(parseRangeInput(' 285.6 '), 286);
      expect(parseRangeInput('0'), isNull);
      expect(parseRangeInput('-5'), isNull);
      expect(parseRangeInput('abc'), isNull);
      expect(parseRangeInput('5000'), isNull);
    });
  });

  group('CarProfile', () {
    test('名字最多 8 个字，空的用「车主」', () {
      expect(CarProfile.cleanName('  '), '车主');
      expect(CarProfile.cleanName(null), '车主');
      expect(CarProfile.cleanName(' 阿明 '), '阿明');
      expect(CarProfile.cleanName('一二三四五六七八九十'), '一二三四五六七八');
    });

    test('toMap：内置头像不带 avatarImg，上传的带', () {
      expect(const CarProfile(name: '阿明', avatarId: 3).toMap(), {'name': '阿明', 'avatarId': 3});
      final custom = const CarProfile(name: 'A', avatarId: -1, avatarImg: 'abc').toMap();
      expect(custom['avatarImg'], 'abc');
      expect(custom['avatarId'], -1);
    });

    test('fromMap：容错', () {
      expect(CarProfile.fromMap(null).name, '车主');
      expect(CarProfile.fromMap({'avatarId': 99}).avatarId, 0);
      expect(CarProfile.fromMap({'avatarId': -1}).avatarId, 0); // 说自己上传的却没有图
      final p = CarProfile.fromMap({'name': '小明', 'avatarId': -1, 'avatarImg': 'xx'});
      expect(p.isCustom, isTrue);
      expect(CarProfile.fromMap({'avatarId': 4, 'avatarImg': 'xx'}).avatarImg, isNull);
    });
  });

  group('VehicleDocs', () {
    test('解析日期，空字符串和错的日期当没填', () {
      final d = VehicleDocs.fromMap({'roadTaxDate': '2026-08-01', 'insuranceDate': '', 'licenseDate': '2026-02-31'});
      expect(d.roadTax, DateTime(2026, 8, 1));
      expect(d.insurance, isNull);
      expect(d.license, isNull);
      expect(VehicleDocs.fieldMap('licenseDate', DateTime(2027, 1, 5)), {'licenseDate': '2027-01-05'});
      expect(VehicleDocs.fieldMap('licenseDate', null), {'licenseDate': ''});
    });
  });
}
