<div align="center">

# 🚗 Bezza Dash

**An Android car dashboard for the 2017 Perodua Bezza — built to run on a tablet in the car.**
**2017 Perodua Bezza 车机仪表盘，装在车里的平板上用**

![status](https://img.shields.io/badge/status-optimizing-FFB703?style=flat-square)
![platform](https://img.shields.io/badge/platform-Android-3DDC84?style=flat-square&logo=android&logoColor=white)
![language](https://img.shields.io/badge/UI-中文-8A2BE2?style=flat-square)

[![下载车机 APK](https://img.shields.io/github/v/release/AlanChuaDev/Bezza-Dash?style=for-the-badge&logo=android&logoColor=white&label=车机%20BezzaDash&color=3DDC84)](https://github.com/AlanChuaDev/Bezza-Dash/releases/latest/download/BezzaDash.apk)
[![下载手机 APK](https://img.shields.io/badge/手机%20BezzaCompanion-latest-a78bfa?style=for-the-badge&logo=android&logoColor=white)](https://github.com/AlanChuaDev/Bezza-Dash/releases/latest/download/BezzaCompanion.apk)

<img src="docs/screenshots/map.jpg" width="100%" alt="Map and dashboard" />

</div>

> [!WARNING]
> **还在开发和优化中，可能还有不少 bug。** 这是我自己车上用的项目，功能会常常改动；遇到问题欢迎开 Issue 告诉我。
> **Still in active development — expect bugs.** This is a personal project built for my own car and changes often. Issues and feedback are welcome.

## 下载安装 · Download

> [所有版本 · All releases](https://github.com/AlanChuaDev/Bezza-Dash/releases)

### 车机 · Car Tablet (BezzaDash)

**[⬇️ 下载 BezzaDash.apk](https://github.com/AlanChuaDev/Bezza-Dash/releases/latest/download/BezzaDash.apk)**

装在车里的平板上。Android 8.0 以上，推荐平板（横屏）。

1. 在平板上打开上面的链接，下载 APK。
2. 如提示"不允许安装未知来源"，按提示允许浏览器安装。
3. 装好后打开；之后有新版本时 app 会自动提示更新。
4. 进设置填入 TomTom / Gemini / Groq 等 API key（只存在平板上）。

Install on the tablet in your car. Android 8.0+, landscape recommended.

### 手机伴侣 · Phone Companion (BezzaCompanion)

**[⬇️ 下载 BezzaCompanion.apk](https://github.com/AlanChuaDev/Bezza-Dash/releases/latest/download/BezzaCompanion.apk)**

装在手机上，通过 Firebase 实时与车机同步。Android 5.0 以上。

| 功能 | 说明 |
|------|------|
| 📍 **找车** | 查看车机实时位置，发送远程指令（闪灯、鸣笛、锁车）|
| 🗺️ **发导航** | 在手机上搜地址，直接发到车机导航 |
| 📋 **行程记录** | 查看历次行程里程、时间、油耗统计 |
| ⛽ **加油记录** | 记录每次加油，计算每升价格和平均油耗 |
| 🔧 **保养提醒** | 按里程设定保养项目，到期自动提醒 |
| 🔵 **胎压监控** | 实时查看四轮胎压（需车机接入 BLE 胎压传感器）|

安装步骤与车机 app 相同；首次打开会自动匿名登录，无需注册。

Install on your phone. First launch signs in anonymously — no registration needed.

> 两个 app 通过同一个 Firebase 项目同步，`vehicleId` = 匿名 uid，数据只有本人可读写。
> Both apps sync via the same Firebase project; data is owner-only by Firestore rules.

## 功能 · Features (车机 BezzaDash)

| | |
|:---|:---|
| 🧭 **导航 Navigation** | 3D 地图、实时路况、转弯语音、车道提示、路口放大、离线路线（西马）<br/>3D map, live traffic, voice turn-by-turn, lane guidance, offline routing (West Malaysia) |
| 🚨 **提醒 Alerts** | 收费站价格弹窗、测速相机、Waze 警察提醒、超速提醒<br/>Toll prices, speed cameras, Waze police reports, speeding warnings |
| 🎙️ **语音 Voice** | 中文、粤语、英语，约 6000 种说法；可接 AI 回答车辆问题<br/>Mandarin, Cantonese and English — ~6,000 phrases; optional AI answers |
| 🔧 **车况 Vehicle** | 蓝牙 OBD（转速、水温、电压、油耗）、蓝牙胎压、车辆提示<br/>Bluetooth OBD (RPM, coolant, voltage, fuel use), BLE tyre pressure |
| 🎵 **娱乐 Media** | 音乐控制、歌词、YT Music 小窗；WhatsApp / 微信消息卡片<br/>Music controls, lyrics, YT Music overlay; WhatsApp / WeChat message cards |
| 📊 **记录 Logs** | 行程、油费、保养、停车位置、行车记录<br/>Trips, fuel cost, service reminders, parked-car location, drive log |

## 截图 · Screenshots

| 主页 Home | 车辆控制 Controls |
|:---:|:---:|
| <img src="docs/screenshots/home.jpg" alt="Home" /> | <img src="docs/screenshots/control.jpg" alt="Controls" /> |
| **仪表 Gauges (OBD)** | **设置 Settings** |
| <img src="docs/screenshots/gauges.jpg" alt="Gauges" /> | <img src="docs/screenshots/settings.jpg" alt="Settings" /> |

> 截图里的地图做了模糊处理。界面目前只有中文。
> Map areas in the screenshots are blurred. The UI is currently Chinese only.

## 项目结构 · Project layout

- `app/src/main/assets/app.js`：大部分功能 · most of the app logic
- `app/src/main/assets/index.html`：版面和样式 · layout and styles
- `app/src/main/assets/map-gl.js`：3D 地图 · 3D map (MapLibre)
- `app/src/main/assets/voice-phrases.js`：语音说法库 · voice phrase library
- `app/src/main/java/com/bezza/dash/MainActivity.java`：原生部分（GPS、OBD、蓝牙胎压、小窗口）· native side
- `app/src/main/java/btools/`、`assets/brouter/`：离线路线（BRouter）· offline routing
- `companion-app/`：手机伴侣 app（Flutter）· phone companion app
- `docs/bezza-manual.md`：车主手册重点 · owner's manual notes

## 编译 · Build

推到 GitHub 后自动编译：
- `.github/workflows/build.yml` → 车机 APK（`BezzaDash.apk`）
- `.github/workflows/companion.yml` → 手机 APK（`BezzaCompanion.apk`），同时把最新的 `BezzaDash.apk` 一起打包进 Release 方便下载

Pushing to GitHub builds both APKs automatically. The companion release bundles `BezzaDash.apk` too for one-stop download.

API 密钥（TomTom、Gemini、Groq 等）只在平板的设置里填，不放进仓库。
API keys are entered on the tablet only and never committed.
