Bezza Dash — 2017 Perodua Bezza 车机仪表盘（Android 平板 WebView）

文件在哪里
- 界面和功能：app/src/main/assets/app.js（大部分逻辑）、index.html（版面和样式）
- 3D 地图：app/src/main/assets/map-gl.js
- 语音说法库：app/src/main/assets/voice-phrases.js
- 测速相机资料：app/src/main/assets/cams-my.js
- 离线路线（BRouter）：app/src/main/assets/brouter/、app/src/main/java/btools/
- 原生部分（GPS、OBD、蓝牙胎压、小窗口等）：app/src/main/java/com/bezza/dash/MainActivity.java
- 车主手册重点：docs/bezza-manual.md

编译
- 推到 GitHub 后由 .github/workflows/build.yml 自动编译 APK
- 平板上的 app 会在设置里提示新版本，可以直接更新

密钥
- TomTom、Gemini、Groq、OpenWeb Ninja 等密钥只在平板的设置里填，不放进代码仓库
