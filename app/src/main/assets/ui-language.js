/* UI language strings. Spoken-command phrases remain in voice-phrases.js. */
(function () {
  'use strict';

  const EN = {};
  const MS = {};
  const entries = [
    ['设置', 'Settings', 'Tetapan'], ['控制', 'Controls', 'Kawalan'], ['行程', 'Trips', 'Perjalanan'], ['看守', 'Sentry', 'Kawalan keselamatan'], ['摄像头', 'Camera', 'Kamera'], ['仪表', 'Dashboard', 'Papan pemuka'],
    ['设置分类', 'SETTINGS', 'KATEGORI TETAPAN'], ['显示', 'Display', 'Paparan'], ['地图', 'Map', 'Peta'], ['导航与驾驶', 'Navigation & driving', 'Navigasi & pemanduan'], ['声音与语音', 'Sound & voice', 'Bunyi & suara'], ['音乐', 'Music', 'Muzik'], ['消息与分享', 'Messages & sharing', 'Mesej & perkongsian'], ['应用', 'Apps', 'Aplikasi'], ['车辆连接', 'Vehicle connection', 'Sambungan kenderaan'], ['用车记录', 'Driving records', 'Rekod pemanduan'], ['系统', 'System', 'Sistem'],
    ['搜索设置', 'Search settings', 'Cari tetapan'], ['找不到这个设置', 'No matching settings', 'Tetapan tidak ditemui'], ['外观', 'Appearance', 'Penampilan'], ['日夜模式', 'Day / night mode', 'Mod siang / malam'], ['白天', 'Day', 'Siang'], ['夜间', 'Night', 'Malam'], ['跟随系统', 'Follow system', 'Ikut sistem'], ['自定义时间', 'Custom schedule', 'Jadual tersuai'], ['白天开始', 'Day starts', 'Waktu siang bermula'], ['夜晚开始', 'Night starts', 'Waktu malam bermula'], ['12 小时制', '12-hour clock', 'Jam 12 jam'], ['屏幕', 'Screen', 'Skrin'], ['屏幕亮度', 'Screen brightness', 'Kecerahan skrin'], ['自适应', 'Auto', 'Automatik'], ['晚上调暗', 'Dim at night', 'Malapkan pada waktu malam'], ['手动', 'Manual', 'Manual'], ['手动亮度', 'Manual brightness', 'Kecerahan manual'], ['屏幕常亮', 'Keep screen on', 'Pastikan skrin sentiasa hidup'],
    ['语言', 'Language', 'Bahasa'], ['界面语言', 'Interface language', 'Bahasa antara muka'], ['界面显示语言', 'Interface language', 'Bahasa antara muka'], ['简体中文', 'Simplified Chinese', 'Bahasa Cina Ringkas'], ['English', 'English', 'English'], ['Bahasa Melayu', 'Bahasa Melayu', 'Bahasa Melayu'], ['显示与开机画面', 'Display & startup screen', 'Paparan & skrin permulaan'], ['语言和开机品牌只影响界面展示，不会改变车辆资料。', 'Language and startup branding change the display only; vehicle data is unchanged.', 'Bahasa dan jenama skrin permulaan hanya mengubah paparan; data kenderaan tidak berubah.'],
    ['开机动画', 'Startup screen', 'Skrin permulaan'], ['开机品牌', 'Startup brand', 'Jenama permulaan'], ['选择品牌名称，或输入自定义名称', 'Choose a brand or enter your own name', 'Pilih jenama atau masukkan nama sendiri'], ['选择品牌名称；也可以输入自定义名称', 'Choose a brand name or enter your own', 'Pilih nama jenama atau masukkan nama sendiri'], ['最多 18 个字母或汉字；会显示在开机动画中', 'Up to 18 characters; shown on the startup screen', 'Maksimum 18 aksara; dipaparkan pada skrin permulaan'], ['显示名称', 'Display name', 'Nama paparan'], ['自定义…', 'Custom…', 'Nama sendiri…'], ['自定义名称', 'Custom name', 'Nama sendiri'], ['输入品牌或车型', 'Enter a brand or model', 'Masukkan jenama atau model'], ['品牌以文字呈现；自定义内容只保存在这台设备的设置里。', 'Brand names appear as text. Your custom name is saved on this device only.', 'Nama jenama dipaparkan sebagai teks. Nama sendiri disimpan pada peranti ini sahaja.'], ['样式', 'Style', 'Gaya'], ['点一下就预览；开 app 时用选好的那款', 'Tap to preview; the selected style plays when the app starts', 'Ketik untuk pratonton; gaya yang dipilih dimainkan semasa app dibuka'], ['再看一次', 'Preview again', 'Pratonton sekali lagi'], ['预览', 'Preview', 'Pratonton'], ['字幕扫光', 'Light sweep', 'Sorotan cahaya'], ['车身亮起', 'Car lights up', 'Lampu kereta menyala'], ['光线展开', 'Light beam', 'Sinar cahaya'], ['仪表扫针', 'Gauge sweep', 'Jarum meter bergerak'], ['淡入', 'Fade in', 'Muncul perlahan'], ['轻触跳过', 'Tap to skip', 'Sentuh untuk langkau'], ['本地预览 · 不会更改车辆设置', 'Local preview · Vehicle settings are unchanged', 'Pratonton tempatan · Tetapan kenderaan tidak berubah'], ['更改菜单、设置和状态提示语言；语音指令短语不变', 'Changes menu, settings and status text; spoken command phrases stay the same', 'Menukar menu, tetapan dan status; frasa arahan suara kekal sama'],
    ['车速显示大小', 'Speed display size', 'Saiz paparan kelajuan'], ['车速数字、KM/H、P R N D 一起放大缩小', 'Scales the speed, KM/H and gear indicators together', 'Melaraskan saiz kelajuan, KM/H dan gear serentak'], ['白天开始时间', 'Day starts at', 'Siang bermula pada'], ['夜晚开始时间', 'Night starts at', 'Malam bermula pada'], ['屏幕亮度', 'Screen brightness', 'Kecerahan skrin'], ['自适应：按环境光自动调', 'Automatically adjusts to ambient light', 'Dilaraskan secara automatik mengikut cahaya persekitaran'], ['自适应偏亮 / 偏暗', 'Auto brightness bias', 'Pelarasan kecerahan automatik'], ['觉得整体太暗或太亮就调这里', 'Adjust if the screen feels too dark or too bright', 'Laraskan jika skrin terlalu gelap atau terlalu terang'], ['晚上亮度', 'Night brightness', 'Kecerahan malam'], ['按「外观」里的夜晚开始时间；越小越暗', 'Uses the night start time in Appearance; lower is dimmer', 'Mengikut waktu malam dalam Penampilan; nilai lebih rendah lebih malap'],
    ['地图引擎', 'Map engine', 'Enjin peta'], ['3D 更清楚、能倾斜；有问题可换回旧地图', 'Sharper 3D map with tilt; switch back if there are issues', 'Peta 3D lebih jelas dan boleh dicondongkan; tukar semula jika bermasalah'], ['3D 矢量地图', '3D vector map', 'Peta vektor 3D'], ['旧地图', 'Classic map', 'Peta klasik'], ['开车时地图跟着车', 'Follow car while driving', 'Peta ikut kereta semasa memandu'], ['自动调远近', 'Auto zoom', 'Zum automatik'], ['地图流畅度', 'Map frame rate', 'Kadar bingkai peta'], ['显示帧数', 'Show frame rate', 'Tunjukkan kadar bingkai'], ['车头朝上', 'Heading up', 'Arah hadapan di atas'], ['定位 (GPS)', 'Location (GPS)', 'Lokasi (GPS)'], ['检测定位', 'Check location', 'Semak lokasi'], ['离线地图', 'Offline maps', 'Peta luar talian'], ['地图资料和密钥', 'Map data & keys', 'Data peta & kunci'], ['开机动画', 'Startup screen', 'Skrin permulaan'],
    ['引擎（OBD）', 'Engine (OBD)', 'Enjin (OBD)'], ['胎压', 'Tyre pressure', 'Tekanan tayar'], ['胎压传感器（蓝牙）', 'Tyre pressure sensors (Bluetooth)', 'Sensor tekanan tayar (Bluetooth)'], ['OBD 引擎资料（蓝牙插头）', 'OBD engine data (Bluetooth adapter)', 'Data enjin OBD (penyesuai Bluetooth)'], ['使用 OBD 蓝牙插头', 'Use an OBD Bluetooth adapter', 'Gunakan penyesuai OBD Bluetooth'], ['接收蓝牙胎压传感器', 'Receive Bluetooth tyre sensor data', 'Terima data sensor tayar Bluetooth'], ['ESP32 连接', 'ESP32 connection', 'Sambungan ESP32'], ['车辆提示', 'Vehicle alerts', 'Amaran kenderaan'], ['车内温度', 'Cabin temperature', 'Suhu kabin'], ['车电池', 'Vehicle battery', 'Bateri kenderaan'], ['本次里程', 'Trip distance', 'Jarak perjalanan'], ['引擎负荷', 'Engine load', 'Beban enjin'], ['水温', 'Coolant temperature', 'Suhu penyejuk enjin'], ['转速', 'Engine speed', 'Kelajuan enjin'], ['油耗', 'Fuel consumption', 'Penggunaan bahan api'], ['锁车', 'Lock', 'Kunci'], ['开锁', 'Unlock', 'Buka kunci'], ['车内灯', 'Cabin lights', 'Lampu kabin'], ['风扇', 'Fan', 'Kipas'], ['尾箱', 'Trunk', 'But'], ['找车', 'Find car', 'Cari kereta'], ['更多', 'More', 'Lagi'], ['当前地址', 'Current address', 'Alamat semasa'], ['未设置', 'Not set', 'Belum ditetapkan'], ['打开画面', 'Open camera', 'Buka kamera'],
    ['行程记录', 'Trip records', 'Rekod perjalanan'], ['这一趟 · 里程', 'This trip · distance', 'Perjalanan ini · jarak'], ['这一趟 · 行驶时长', 'This trip · duration', 'Perjalanan ini · tempoh'], ['这一趟 · 平均速度', 'This trip · average speed', 'Perjalanan ini · kelajuan purata'], ['这一趟 · 最高速度', 'This trip · top speed', 'Perjalanan ini · kelajuan tertinggi'], ['看地图', 'View map', 'Lihat peta'], ['发到手机', 'Send to phone', 'Hantar ke telefon'], ['没有记录', 'No records yet', 'Belum ada rekod'], ['看守模式', 'Sentry mode', 'Mod kawalan keselamatan'], ['触发记录', 'Event history', 'Sejarah pencetus'], ['还没有记录。接上 ESP32 和传感器后，这里会显示触发时间和类型。', 'No events yet. Connect an ESP32 and sensors to see event times and types here.', 'Belum ada kejadian. Sambungkan ESP32 dan sensor untuk melihat masa serta jenis kejadian di sini.'], ['未接入硬件', 'Hardware not connected', 'Perkakasan belum disambungkan'], ['正常', 'Normal', 'Normal'], ['检测到', 'Detected', 'Dikesan'], ['行驶中', 'While driving', 'Semasa memandu'], ['为了安全，停车后再改设置', 'For safety, change settings only when parked', 'Demi keselamatan, ubah tetapan hanya apabila kereta berhenti'], ['我是乘客', 'I am a passenger', 'Saya penumpang'],
    ['地图', 'Map', 'Peta'], ['控制', 'Controls', 'Kawalan'], ['行程', 'Trips', 'Perjalanan'], ['仪表', 'Dashboard', 'Papan pemuka'], ['设置住宅', 'Set home', 'Tetapkan rumah'], ['设置公司', 'Set work', 'Tetapkan tempat kerja'], ['取消', 'Cancel', 'Batal'], ['确定', 'Confirm', 'Sahkan'], ['关闭', 'Close', 'Tutup'], ['完成', 'Done', 'Selesai'], ['打开', 'Open', 'Buka'], ['保存', 'Save', 'Simpan'], ['刷新', 'Refresh', 'Muat semula'], ['清除', 'Clear', 'Kosongkan'], ['检查更新', 'Check for updates', 'Semak kemas kini'], ['重播开机动画', 'Replay startup screen', 'Mainkan semula skrin permulaan'], ['以后再说', 'Later', 'Kemudian'], ['应用信息', 'App info', 'Maklumat aplikasi'],
    ['GPS 模拟', 'GPS simulation', 'Simulasi GPS'], ['GPS 丢失', 'GPS signal lost', 'Isyarat GPS hilang'], ['无定位权限', 'Location permission missing', 'Kebenaran lokasi tiada'], ['未连接', 'Disconnected', 'Tidak bersambung'], ['已连接 ESP32', 'ESP32 connected', 'ESP32 disambungkan'], ['连接中…', 'Connecting…', 'Sedang menyambung…'], ['演示模式', 'Demo mode', 'Mod demo'], ['已连接', 'Connected', 'Disambungkan'], ['未授权', 'Not authorised', 'Belum dibenarkan'], ['已授权', 'Authorised', 'Dibenarkan'], ['仅 APK', 'APK only', 'APK sahaja'], ['没有 APK 桥接', 'APK bridge unavailable', 'Jambatan APK tiada'], ['没有错误 ✓', 'No errors ✓', 'Tiada ralat ✓'], ['最近的错误', 'Recent errors', 'Ralat terkini'], ['错误记录', 'Error log', 'Log ralat'], ['软件更新', 'Software update', 'Kemas kini perisian'], ['备份和还原', 'Backup & restore', 'Sandaran & pulihkan'], ['关于', 'About', 'Perihal'], ['版本', 'Version', 'Versi'], ['恢复默认设置', 'Restore default settings', 'Pulihkan tetapan lalai'],
    ['声音', 'Sound', 'Bunyi'], ['语音', 'Voice', 'Suara'], ['语音播报', 'Voice announcements', 'Pengumuman suara'], ['试听', 'Preview sound', 'Dengar pratonton'], ['音乐', 'Music', 'Muzik'], ['歌词样式', 'Lyric display style', 'Gaya paparan lirik'], ['消息', 'Messages', 'Mesej'], ['朋友发地点（WhatsApp / 微信）', 'Locations from friends (WhatsApp / WeChat)', 'Lokasi daripada rakan (WhatsApp / WeChat)'], ['快捷应用', 'Quick apps', 'Aplikasi pantas'], ['输入品牌或车型', 'Enter a brand or model', 'Masukkan jenama atau model'], ['自定义名称', 'Custom name', 'Nama sendiri']
  ];
  entries.forEach(([zh, en, ms]) => { EN[zh] = en; MS[zh] = ms; });

  function loadSavedLanguage() {
    try {
      const data = JSON.parse(localStorage.getItem('bezzaDash.v4.settings') || '{}');
      return ['en', 'ms'].includes(data.uiLang) ? data.uiLang : 'zh';
    } catch (_) { return 'zh'; }
  }
  let language = loadSavedLanguage();
  const nodeOriginal = new WeakMap();
  const attrOriginal = new WeakMap();
  const dict = { en: EN, ms: MS };

  function translateText(node) {
    if (!node || node.nodeType !== 3) return;
    const parent = node.parentElement;
    if (!parent || /^(SCRIPT|STYLE|TEXTAREA|CODE|PRE)$/.test(parent.tagName)) return;
    if (!nodeOriginal.has(node)) nodeOriginal.set(node, node.nodeValue);
    const original = nodeOriginal.get(node);
    const trimmed = original.trim();
    const translated = (dict[language] || {})[trimmed];
    if (translated === undefined) return;
    const left = original.match(/^\s*/)[0], right = original.match(/\s*$/)[0];
    const next = left + translated + right;
    if (node.nodeValue !== next) node.nodeValue = next;
  }

  function translateAttrs(el) {
    if (!el || el.nodeType !== 1) return;
    const keys = ['placeholder', 'title', 'aria-label', 'alt'];
    let saved = attrOriginal.get(el);
    if (!saved) { saved = {}; attrOriginal.set(el, saved); }
    keys.forEach(key => {
      if (!el.hasAttribute(key)) return;
      if (saved[key] === undefined) saved[key] = el.getAttribute(key);
      const original = saved[key];
      const next = (dict[language] || {})[original];
      if (next !== undefined && el.getAttribute(key) !== next) el.setAttribute(key, next);
    });
  }

  function applyNode(root) {
    if (!root) return;
    if (root.nodeType === 3) { translateText(root); return; }
    if (root.nodeType !== 1 && root.nodeType !== 9 && root.nodeType !== 11) return;
    if (root.nodeType === 1) translateAttrs(root);
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) translateText(walker.currentNode);
    if (root.querySelectorAll) root.querySelectorAll('*').forEach(translateAttrs);
  }

  function setLanguage(value) {
    language = ['en', 'ms'].includes(value) ? value : 'zh';
    document.documentElement.lang = language === 'zh' ? 'zh-CN' : language;
    applyNode(document.body);
  }

  function observe(root) {
    if (!root || typeof MutationObserver === 'undefined') return;
    const observer = new MutationObserver(records => {
      records.forEach(record => {
        record.addedNodes.forEach(node => applyNode(node));
      });
    });
    observer.observe(root, { childList: true, subtree: true });
  }

  window.UI_LANG = { set: setLanguage, get: () => language, apply: applyNode, observe };
  document.addEventListener('DOMContentLoaded', () => { setLanguage(language); observe(document.body); }, { once: true });
})();
