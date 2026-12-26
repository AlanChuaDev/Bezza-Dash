import 'package:flutter/material.dart';
import 'package:firebase_core/firebase_core.dart';
import 'package:firebase_auth/firebase_auth.dart';
import 'package:provider/provider.dart';
import 'services/cache_status.dart';
import 'services/firestore_service.dart';
import 'services/reminder_service.dart';
import 'theme/app_theme.dart';
import 'widgets/car_sync_banner.dart';
import 'widgets/launch_handler.dart';
import 'widgets/offline_badge.dart';
import 'widgets/state_views.dart';
import 'widgets/update_dialog.dart';
import 'screens/home_screen.dart';
import 'screens/login_screen.dart';
import 'theme/glass.dart';

bool _firebaseReady = false;
Stream<User?>? _authStream; // one subscription source, not a new stream per rebuild
String? _firebaseError;

void main() async {
  WidgetsFlutterBinding.ensureInitialized();
  // On Android, Firebase reads from google-services.json compiled into the APK.
  try {
    await Firebase.initializeApp();
    configureFirestoreCache(); // on-disk cache: pages open with the last data
    _firebaseReady = true;
  } catch (e) {
    _firebaseError = e.toString();
    debugPrint('Firebase init failed: $e');
  }
  await GlassSettings.instance.load(); // 「减少模糊效果」开关
  await ReminderService.init(); // 通知 + 后台检查（失败不影响启动）
  runApp(const BezzaCompanionApp());
}

class BezzaCompanionApp extends StatelessWidget {
  const BezzaCompanionApp({super.key});

  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      title: 'Bezza',
      debugShowCheckedModeBanner: false,
      theme: buildLightTheme(),
      darkTheme: buildDarkTheme(),
      // 「夜空极光」是深色风格：不跟系统的浅色模式走
      themeMode: ThemeMode.dark,
      builder: (context, child) => CarSyncBanner(child: OfflineBadge(child: child)),
      home: !_firebaseReady
          ? _ErrorScreen(message: _firebaseError ?? 'Firebase 初始化失败')
          : StreamBuilder<User?>(
              stream: _authStream ??= FirebaseAuth.instance.authStateChanges(),
              builder: (context, snapshot) {
                if (snapshot.hasError) {
                  return _ErrorScreen(message: snapshot.error.toString());
                }
                if (snapshot.connectionState == ConnectionState.waiting) {
                  return const _SplashScreen();
                }
                if (snapshot.hasData && snapshot.data != null) {
                  return Provider<FirestoreService>(
                    create: (_) =>
                        FirestoreService(vehicleId: snapshot.data!.uid),
                    child: const UpdatePrompt(
                        child: LaunchHandler(
                            child: CarSyncOnOpen(child: HomeScreen()))),
                  );
                }
                return const LoginScreen();
              },
            ),
    );
  }
}

class _SplashScreen extends StatelessWidget {
  const _SplashScreen();

  @override
  Widget build(BuildContext context) {
    return const AuroraScaffold(body: LoadingView(label: '正在连接...'));
  }
}

class _ErrorScreen extends StatelessWidget {
  final String message;
  const _ErrorScreen({required this.message});

  @override
  Widget build(BuildContext context) {
    return AuroraScaffold(
      body: ErrorView(
        message: '连不上服务器，请检查网络后重新打开 app',
        error: message,
      ),
    );
  }
}
