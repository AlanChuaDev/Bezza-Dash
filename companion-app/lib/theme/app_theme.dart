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
    required this.glass,
    required this.glassBorder,
    required this.gradientStart,
    required this.gradientEnd,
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

  /// Frosted-glass fill: panels and list rows that sit directly on the aurora
  /// background. Translucent in the dark theme, so never use it for surfaces
  /// that must hide what is behind them (dialogs, sheets) - use [card] there.
  final Color glass;

  /// 1px outline of a glass panel.
  final Color glassBorder;

  /// Progress bars and highlights run from [gradientStart] to [gradientEnd].
  final Color gradientStart;
  final Color gradientEnd;

  /// 「夜空极光」: deep navy, white text, lilac-grey secondary text.
  static const dark = AppColors(
    card: Color(0xFF1B1C2C),
    cardAlt: Color(0x1AFFFFFF),
    border: Color(0x29FFFFFF),
    muted: Color(0xFFC8C9E4),
    subtle: Color(0xFF9597B8),
    accent: Color(0xFFA78BFA),
    onAccent: Colors.black,
    success: Color(0xFF4ADE80),
    warn: Color(0xFFFBBF24),
    danger: Color(0xFFF87171),
    bannerBg: Color(0xFF2D1B69),
    glass: Color(0x17FFFFFF),
    glassBorder: Color(0x29FFFFFF),
    gradientStart: Color(0xFF8B6BFF),
    gradientEnd: Color(0xFF4FD1FF),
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
    glass: Colors.white,
    glassBorder: Color(0xFFE2DFEC),
    gradientStart: Color(0xFF6D4FD8),
    gradientEnd: Color(0xFF2E9BD6),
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
    Color? glass,
    Color? glassBorder,
    Color? gradientStart,
    Color? gradientEnd,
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
        glass: glass ?? this.glass,
        glassBorder: glassBorder ?? this.glassBorder,
        gradientStart: gradientStart ?? this.gradientStart,
        gradientEnd: gradientEnd ?? this.gradientEnd,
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
      glass: Color.lerp(glass, other.glass, t)!,
      glassBorder: Color.lerp(glassBorder, other.glassBorder, t)!,
      gradientStart: Color.lerp(gradientStart, other.gradientStart, t)!,
      gradientEnd: Color.lerp(gradientEnd, other.gradientEnd, t)!,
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
      background: const Color(0xFF0A0B14),
      surface: const Color(0xFF14152A),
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

  final sheetShape = RoundedRectangleBorder(
    borderRadius: const BorderRadius.vertical(top: Radius.circular(24)),
    side: BorderSide(color: colors.glassBorder),
  );
  final dialogShape = RoundedRectangleBorder(
    borderRadius: BorderRadius.circular(22),
    side: BorderSide(color: colors.glassBorder),
  );
  final buttonShape =
      RoundedRectangleBorder(borderRadius: BorderRadius.circular(16));
  OutlineInputBorder fieldBorder(Color c) => OutlineInputBorder(
        borderRadius: BorderRadius.circular(14),
        borderSide: BorderSide(color: c),
      );

  return ThemeData(
    useMaterial3: true,
    brightness: brightness,
    scaffoldBackgroundColor: background,
    colorScheme: scheme,
    extensions: [colors],
    cardColor: colors.glass,
    cardTheme: CardTheme(
      color: colors.glass,
      elevation: 0,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(18),
        side: BorderSide(color: colors.glassBorder, width: 1),
      ),
    ),
    appBarTheme: AppBarTheme(
      // 深色主题下 AppBar 透明，让后面的极光背景透出来
      backgroundColor: dark ? Colors.transparent : background,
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
        elevation: 0,
        minimumSize: const Size(64, 48),
        shape: buttonShape,
        padding: const EdgeInsets.symmetric(horizontal: 24, vertical: 14),
      ),
    ),
    filledButtonTheme: FilledButtonThemeData(
      style: FilledButton.styleFrom(
        backgroundColor: accent,
        foregroundColor: colors.onAccent,
        minimumSize: const Size(64, 48),
        shape: buttonShape,
      ),
    ),
    outlinedButtonTheme: OutlinedButtonThemeData(
      style: OutlinedButton.styleFrom(
        foregroundColor: textPrimary,
        backgroundColor: dark ? colors.glass : null,
        minimumSize: const Size(64, 48),
        side: BorderSide(color: colors.glassBorder),
        shape: buttonShape,
      ),
    ),
    textButtonTheme: TextButtonThemeData(
      style: TextButton.styleFrom(
        foregroundColor: accent,
        minimumSize: const Size(48, 48),
      ),
    ),
    floatingActionButtonTheme: FloatingActionButtonThemeData(
      backgroundColor: dark ? Colors.white : accent,
      foregroundColor: dark ? const Color(0xFF111111) : colors.onAccent,
      elevation: 2,
      shape: const StadiumBorder(),
    ),
    inputDecorationTheme: InputDecorationTheme(
      hintStyle: TextStyle(color: colors.subtle),
      labelStyle: TextStyle(color: textSecondary),
      enabledBorder: fieldBorder(colors.glassBorder),
      border: fieldBorder(colors.glassBorder),
      focusedBorder: fieldBorder(accent),
    ),
    chipTheme: ChipThemeData(
      backgroundColor: colors.glass,
      selectedColor: accent.withOpacity(0.28),
      side: BorderSide(color: colors.glassBorder),
      shape: const StadiumBorder(),
      labelStyle: TextStyle(color: textPrimary, fontSize: 13),
      checkmarkColor: textPrimary,
    ),
    listTileTheme: ListTileThemeData(
      textColor: textPrimary,
      iconColor: textSecondary,
    ),
    snackBarTheme: SnackBarThemeData(
      behavior: SnackBarBehavior.floating,
      backgroundColor: dark ? const Color(0xFF25263A) : null,
      contentTextStyle: dark ? TextStyle(color: textPrimary) : null,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(16),
        side: dark ? BorderSide(color: colors.glassBorder) : BorderSide.none,
      ),
    ),
    popupMenuTheme: PopupMenuThemeData(
      color: colors.card,
      surfaceTintColor: Colors.transparent,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(16),
        side: BorderSide(color: colors.glassBorder),
      ),
    ),
    progressIndicatorTheme: ProgressIndicatorThemeData(
      color: dark ? colors.gradientEnd : accent,
      linearTrackColor: colors.cardAlt,
    ),
    dialogTheme: DialogTheme(
      backgroundColor: colors.card,
      surfaceTintColor: Colors.transparent,
      shape: dialogShape,
      titleTextStyle: TextStyle(
          color: textPrimary, fontSize: 18, fontWeight: FontWeight.w700),
      contentTextStyle: TextStyle(color: textSecondary, fontSize: 14),
    ),
    bottomSheetTheme: BottomSheetThemeData(
      backgroundColor: colors.card,
      modalBackgroundColor: colors.card,
      surfaceTintColor: Colors.transparent,
      shape: sheetShape,
      clipBehavior: Clip.antiAlias,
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
      labelLarge:
          TextStyle(color: accent, fontSize: 14, fontWeight: FontWeight.w600),
    ),
    dividerColor: colors.border,
    dividerTheme: DividerThemeData(color: colors.border),
    iconTheme: IconThemeData(color: textSecondary),
  );
}
