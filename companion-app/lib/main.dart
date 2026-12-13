import 'package:flutter/material.dart';
import 'package:firebase_core/firebase_core.dart';
import 'package:firebase_auth/firebase_auth.dart';
import 'package:provider/provider.dart';
import 'services/firestore_service.dart';
import 'services/reminder_service.dart';
import 'screens/home_screen.dart';
import 'screens/login_screen.dart';

bool _firebaseReady = false;
String? _firebaseError;

void main() async {
  WidgetsFlutterBinding.ensureInitialized();
  // On Android, Firebase reads from google-services.json compiled into the APK.
  try {
    await Firebase.initializeApp();
    _firebaseReady = true;
  } catch (e) {
    _firebaseError = e.toString();
    debugPrint('Firebase init failed: $e');
  }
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
      theme: _buildDarkTheme(),
      home: !_firebaseReady
          ? _ErrorScreen(message: _firebaseError ?? 'Firebase 初始化失败')
          : StreamBuilder<User?>(
              stream: FirebaseAuth.instance.authStateChanges(),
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
                    child: const HomeScreen(),
                  );
                }
                return const LoginScreen();
              },
            ),
    );
  }

  ThemeData _buildDarkTheme() {
    const Color backgroundColor = Color(0xFF000000);
    const Color surfaceColor = Color(0xFF0F0F0F);
    const Color cardColor = Color(0xFF1A1A1A);
    const Color accentPurple = Color(0xFFa78bfa);
    const Color textPrimary = Color(0xFFFFFFFF);
    const Color textSecondary = Color(0xFF8A8A8A);

    return ThemeData(
      useMaterial3: true,
      brightness: Brightness.dark,
      scaffoldBackgroundColor: backgroundColor,
      colorScheme: const ColorScheme.dark(
        primary: accentPurple,
        secondary: accentPurple,
        surface: surfaceColor,
        background: backgroundColor,
        onPrimary: Colors.black,
        onSecondary: Colors.black,
        onSurface: textPrimary,
        onBackground: textPrimary,
      ),
      cardColor: cardColor,
      cardTheme: CardTheme(
        color: cardColor,
        elevation: 0,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(16),
          side: const BorderSide(color: Color(0xFF2A2A2A), width: 1),
        ),
      ),
      appBarTheme: const AppBarTheme(
        backgroundColor: backgroundColor,
        foregroundColor: textPrimary,
        elevation: 0,
        centerTitle: true,
        titleTextStyle: TextStyle(
          color: textPrimary,
          fontSize: 18,
          fontWeight: FontWeight.w600,
          letterSpacing: 0.5,
        ),
      ),
      navigationBarTheme: NavigationBarThemeData(
        backgroundColor: surfaceColor,
        indicatorColor: accentPurple.withOpacity(0.15),
        labelTextStyle: MaterialStateProperty.resolveWith((states) {
          if (states.contains(MaterialState.selected)) {
            return const TextStyle(
              color: accentPurple,
              fontSize: 11,
              fontWeight: FontWeight.w600,
            );
          }
          return const TextStyle(color: textSecondary, fontSize: 11);
        }),
        iconTheme: MaterialStateProperty.resolveWith((states) {
          if (states.contains(MaterialState.selected)) {
            return const IconThemeData(color: accentPurple);
          }
          return const IconThemeData(color: textSecondary);
        }),
      ),
      elevatedButtonTheme: ElevatedButtonThemeData(
        style: ElevatedButton.styleFrom(
          backgroundColor: accentPurple,
          foregroundColor: Colors.black,
          shape: RoundedRectangleBorder(
            borderRadius: BorderRadius.circular(12),
          ),
          padding: const EdgeInsets.symmetric(horizontal: 24, vertical: 14),
        ),
      ),
      textTheme: const TextTheme(
        headlineLarge: TextStyle(
            color: textPrimary, fontSize: 28, fontWeight: FontWeight.w700),
        headlineMedium: TextStyle(
            color: textPrimary, fontSize: 22, fontWeight: FontWeight.w600),
        titleLarge: TextStyle(
            color: textPrimary, fontSize: 18, fontWeight: FontWeight.w600),
        titleMedium: TextStyle(
            color: textPrimary, fontSize: 16, fontWeight: FontWeight.w500),
        bodyLarge: TextStyle(color: textPrimary, fontSize: 16),
        bodyMedium: TextStyle(color: textSecondary, fontSize: 14),
        labelLarge: TextStyle(
            color: accentPurple, fontSize: 14, fontWeight: FontWeight.w600),
      ),
      dividerColor: const Color(0xFF2A2A2A),
      iconTheme: const IconThemeData(color: textSecondary),
    );
  }
}

class _SplashScreen extends StatelessWidget {
  const _SplashScreen();

  @override
  Widget build(BuildContext context) {
    return const Scaffold(
      body: Center(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            CircularProgressIndicator(),
            SizedBox(height: 16),
            Text('正在连接...', style: TextStyle(color: Colors.white54)),
          ],
        ),
      ),
    );
  }
}

class _ErrorScreen extends StatelessWidget {
  final String message;
  const _ErrorScreen({required this.message});

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      body: Center(
        child: Padding(
          padding: const EdgeInsets.all(32),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              const Icon(Icons.error_outline, color: Color(0xFFff5a5f), size: 48),
              const SizedBox(height: 16),
              const Text('连接失败', style: TextStyle(color: Colors.white, fontSize: 18, fontWeight: FontWeight.w600)),
              const SizedBox(height: 8),
              Text(message, style: const TextStyle(color: Colors.white54, fontSize: 12), textAlign: TextAlign.center),
            ],
          ),
        ),
      ),
    );
  }
}
