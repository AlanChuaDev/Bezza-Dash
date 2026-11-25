/* 马来西亚 JPJ AES / AwAS 测速照相名单
   · JPJ_CAMS：已经有确定坐标的（格式 { id, ll: [纬度, 经度], max, name, src: 'jpj', hdg? }）——还没核对过的坐标宁可不放
   · JPJ_KM：只有「哪条大道、第几公里、哪个方向」的官方名单；平板第一次有网时用 OpenStreetMap 的公里牌换成坐标，
     对不上（差超过 600 米）就不用，免得乱响
     near = 附近城镇的大概位置（只用来找那一段的公里牌），dir = N 北上 / S 南下
   来源：工程部（Kementerian Kerja Raya）2026 年 3 月公布的 PLUS 大道 AwAS 相机位置（Malay Mail 2026-03-18 转载）
   · 名单里 Behrang 写 KM 328.8，但 Behrang 在 Slim River（KM 375.9）南边，应该是 KM 382.8 左右：两个都放，对得上公里牌的才会用 */
window.JPJ_CAMS = [];
window.JPJ_KM_V = 1;
window.JPJ_KM = [
  // 北上（Northbound）
  { road: 'E2', km: 1, dir: 'N', name: 'Johor Bahru', near: [1.53, 103.68] },
  { road: 'E2', km: 151.4, dir: 'N', name: 'Pagoh', near: [2.14, 102.75] },
  { road: 'E2', km: 184.2, dir: 'N', name: 'Jasin', near: [2.30, 102.40] },
  { road: 'E2', km: 214.4, dir: 'N', name: 'Alor Gajah', near: [2.42, 102.22] },
  { road: 'E2', km: 301.6, dir: 'N', name: 'Kajang', near: [2.95, 101.77] },
  { road: 'E1', km: 299.9, dir: 'N', name: 'Kampar', near: [4.30, 101.13] },
  { road: 'E1', km: 375.9, dir: 'N', name: 'Slim River', near: [3.84, 101.40] },
  { road: 'E1', km: 204.6, dir: 'N', name: 'Taiping', near: [4.86, 100.72] },
  { road: 'E1', km: 174, dir: 'N', name: 'Bandar Baharu', near: [5.13, 100.50] },
  { road: 'E1', km: 97.2, dir: 'N', name: 'Kuala Muda', near: [5.58, 100.50] },
  // 南下（Southbound）
  { road: 'E1', km: 96.3, dir: 'S', name: 'Kuala Muda', near: [5.58, 100.50] },
  { road: 'E1', km: 166, dir: 'S', name: 'Seberang Perai Selatan', near: [5.20, 100.48] },
  { road: 'E2', km: 214.4, dir: 'S', name: 'Alor Gajah', near: [2.42, 102.22] },
  { road: 'E1', km: 328.8, dir: 'S', name: 'Behrang', near: [3.77, 101.47] },
  { road: 'E1', km: 382.8, dir: 'S', name: 'Behrang', near: [3.77, 101.47] },
  { road: 'E2', km: 185, dir: 'S', name: 'Bemban', near: [2.28, 102.38] },
  { road: 'E2', km: 146.8, dir: 'S', name: 'Pagoh', near: [2.14, 102.75] },
  { road: 'E2', km: 1, dir: 'S', name: 'Johor Bahru', near: [1.53, 103.68] }
];
