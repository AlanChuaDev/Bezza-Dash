import 'package:flutter/material.dart';

/// App-specific colours that ThemeData has no slot for. Every screen reads
/// these through `context.appColors` instead of hard-coding hex values, so the
/// dark and light themes stay in sync.
@immutable
class AppColors extends ThemeExtension<AppColors> {
  const AppColors({
    required this.card,
    required this.cardAlt,
    required this.border,
    required this.muted,
    required this.subtle,
    required this.accent,
    required this.onAccent,
    required this.success,
    required this.warn,
    required this.danger,
    required this.bannerBg,
  });

  /// Card / panel background.
  final Color card;

  /// Slightly different fill inside a card (icon tiles, chips, inputs).
  final Color cardAlt;
  final Color border;

  /// Secondary text.
  final Color muted;

  /// Placeholder text, inactive icons, empty-state illustrations.
  final Color subtle;
  final Color accent;
  final Color onAccent;
  final Color success;
  final Color warn;
  final Color danger;

  /// Background of info banners (update bar, offline tag).
  final Color bannerBg;

  static const dark = AppColors(
    card: Color(0xFF1A1A1A),
    cardAlt: Color(0xFF242424),
    border: Color(0xFF2A2A2A),
    muted: Color(0xFF8A8A8A),
    subtle: Color(0xFF666666),
    accent: Color(0xFFa78bfa),
    onAccent: Colors.black,
    success: Color(0xFF4ADE80),
    warn: Color(0xFFFBBF24),
    danger: Color(0xFFF87171),
    bannerBg: Color(0xFF2D1B69),
  );

  static const light = AppColors(
    card: Colors.white,
    cardAlt: Color(0xFFF1EFF7),
    border: Color(0xFFE2DFEC),
    muted: Color(0xFF626170),
    subtle: Color(0xFF8C8A99),
    accent: Color(0xFF6D4FD8),
    onAccent: Colors.white,
    success: Color(0xFF15803D),
    warn: Color(0xFFB45309),
    danger: Color(0xFFDC2626),
    bannerBg: Color(0xFFEDE7FF),
  );

  @override
  AppColors copyWith({
    Color? card,
    Color? cardAlt,
    Color? border,
    Color? muted,
    Color? subtle,
    Color? accent,
    Color? onAccent,
    Color? success,
    Color? warn,
    Color? danger,
    Color? bannerBg,
  }) =>
      AppColors(
        card: card ?? this.card,
        cardAlt: cardAlt ?? this.cardAlt,
        border: border ?? this.border,
        muted: muted ?? this.muted,
        subtle: subtle ?? this.subtle,
        accent: accent ?? this.accent,
        onAccent: onAccent ?? this.onAccent,
        success: success ?? this.success,
        warn: warn ?? this.warn,
        danger: danger ?? this.danger,
        bannerBg: bannerBg ?? this.bannerBg,
      );

  @override
  AppColors lerp(ThemeExtension<AppColors>? other, double t) {
    if (other is! AppColors) return this;
    return AppColors(
      card: Color.lerp(card, other.card, t)!,
      cardAlt: Color.lerp(cardAlt, other.cardAlt, t)!,
      border: Color.lerp(border, other.border, t)!,
      muted: Color.lerp(muted, other.muted, t)!,
      subtle: Color.lerp(subtle, other.subtle, t)!,
      accent: Color.lerp(accent, other.accent, t)!,
      onAccent: Color.lerp(onAccent, other.onAccent, t)!,
      success: Color.lerp(success, other.success, t)!,
      warn: Color.lerp(warn, other.warn, t)!,
      danger: Color.lerp(danger, other.danger, t)!,
      bannerBg: Color.lerp(bannerBg, other.bannerBg, t)!,
    );
  }
}

extension AppThemeContext on BuildContext {
  /// The app colours of the current theme (falls back to dark).
  AppColors get appColors =>
      Theme.of(this).extension<AppColors>() ?? AppColors.dark;
}

ThemeData buildDarkTheme() => _build(
      brightness: Brightness.dark,
      colors: AppColors.dark,
      background: const Color(0xFF000000),
      surface: const Color(0xFF0F0F0F),
      textPrimary: const Color(0xFFFFFFFF),
    );

ThemeData buildLightTheme() => _build(
      brightness: Brightness.light,
      colors: AppColors.light,
      background: const Color(0xFFF6F5FA),
      surface: Colors.white,
      textPrimary: const Color(0xFF17161F),
    );

ThemeData _build({
  required Brightness brightness,
  required AppColors colors,
  required Color background,
  required Color surface,
  required Color textPrimary,
}) {
  final dark = brightness == Brightness.dark;
  final accent = colors.accent;
  final textSecondary = colors.muted;

  final scheme = dark
      ? ColorScheme.dark(
          primary: accent,
          secondary: accent,
          surface: surface,
          onPrimary: colors.onAccent,
          onSecondary: colors.onAccent,
          onSurface: textPrimary,
          error: colors.danger,
        )
      : ColorScheme.light(
          primary: accent,
          secondary: accent,
          surface: surface,
          onPrimary: colors.onAccent,
          onSecondary: colors.onAccent,
          onSurface: textPrimary,
          error: colors.danger,
        );

  return ThemeData(
    useMaterial3: true,
    brightness: brightness,
    scaffoldBackgroundColor: background,
    colorScheme: scheme,
    extensions: [colors],
    cardColor: colors.card,
    cardTheme: CardTheme(
      color: colors.card,
      elevation: 0,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(16),
        side: BorderSide(color: colors.border, width: 1),
      ),
    ),
    appBarTheme: AppBarTheme(
      backgroundColor: background,
      foregroundColor: textPrimary,
      surfaceTintColor: Colors.transparent,
      elevation: 0,
      scrolledUnderElevation: 0,
      centerTitle: true,
      titleTextStyle: TextStyle(
        color: textPrimary,
        fontSize: 18,
        fontWeight: FontWeight.w600,
        letterSpacing: 0.5,
      ),
    ),
    navigationBarTheme: NavigationBarThemeData(
      backgroundColor: surface,
      indicatorColor: accent.withOpacity(0.15),
      labelTextStyle: WidgetStateProperty.resolveWith((states) {
        if (states.contains(WidgetState.selected)) {
          return TextStyle(
            color: accent,
            fontSize: 11,
            fontWeight: FontWeight.w600,
          );
        }
        return TextStyle(color: textSecondary, fontSize: 11);
      }),
      iconTheme: WidgetStateProperty.resolveWith((states) {
        if (states.contains(WidgetState.selected)) {
          return IconThemeData(color: accent);
        }
        return IconThemeData(color: textSecondary);
      }),
    ),
    elevatedButtonTheme: ElevatedButtonThemeData(
      style: ElevatedButton.styleFrom(
        backgroundColor: accent,
        foregroundColor: colors.onAccent,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(12),
        ),
        padding: const EdgeInsets.symmetric(horizontal: 24, vertical: 14),
      ),
    ),
    dialogTheme: DialogTheme(
      backgroundColor: colors.card,
      surfaceTintColor: Colors.transparent,
    ),
    bottomSheetTheme: BottomSheetThemeData(
      backgroundColor: colors.card,
      surfaceTintColor: Colors.transparent,
    ),
    textTheme: TextTheme(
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
          color: accent, fontSize: 14, fontWeight: FontWeight.w600),
    ),
    dividerColor: colors.border,
    iconTheme: IconThemeData(color: textSecondary),
  );
}
