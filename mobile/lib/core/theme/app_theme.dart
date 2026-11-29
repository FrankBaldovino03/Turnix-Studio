import 'package:flutter/material.dart';

class TurnixPalette {
  final String id;
  final String name;
  final Color primary;
  final Color bright;
  final Color darkBg;
  final Color darkCard;
  final Color lightBg;

  const TurnixPalette({
    required this.id,
    required this.name,
    required this.primary,
    required this.bright,
    required this.darkBg,
    required this.darkCard,
    required this.lightBg,
  });
}

class TurnixTheme {
  static const Color petrol = Color(0xFF011D29);
  static const Color petrolAccent = Color(0xFF11667A);

  static const Map<String, TurnixPalette> palettes = {
    'purple': TurnixPalette(
      id: 'purple',
      name: 'Purple',
      primary: Color(0xFF6366F1),
      bright: Color(0xFFA5B4FC),
      darkBg: Color(0xFF0D0F1D),
      darkCard: Color(0xFF171A30),
      lightBg: Color(0xFFF4F3FF),
    ),
    'clyps': TurnixPalette(
      id: 'clyps',
      name: 'Dorado',
      primary: Color(0xFFC9A45C),
      bright: Color(0xFFDFC07F),
      darkBg: Color(0xFF0D0E11),
      darkCard: Color(0xFF1A1511),
      lightBg: Color(0xFFF8F4EC),
    ),
    'mint': TurnixPalette(
      id: 'mint',
      name: 'Esmeralda',
      primary: Color(0xFF259C82),
      bright: Color(0xFF6DD5BC),
      darkBg: Color(0xFF0B1514),
      darkCard: Color(0xFF132623),
      lightBg: Color(0xFFF1F9F6),
    ),
    'babyblue': TurnixPalette(
      id: 'babyblue',
      name: 'Azul Real',
      primary: Color(0xFF3B82F6),
      bright: Color(0xFF82BCF5),
      darkBg: Color(0xFF0B131C),
      darkCard: Color(0xFF142231),
      lightBg: Color(0xFFF1F6FC),
    ),
    'pink': TurnixPalette(
      id: 'pink',
      name: 'Vino & Rosa',
      primary: Color(0xFFD65383),
      bright: Color(0xFFF093B5),
      darkBg: Color(0xFF160D13),
      darkCard: Color(0xFF261621),
      lightBg: Color(0xFFFCF2F5),
    ),
    'beige': TurnixPalette(
      id: 'beige',
      name: 'Arena',
      primary: Color(0xFFB88252),
      bright: Color(0xFFDDB086),
      darkBg: Color(0xFF14100D),
      darkCard: Color(0xFF221A15),
      lightBg: Color(0xFFF6F4F0),
    ),
  };

  static TurnixPalette getPalette(String id) =>
      palettes[id] ?? palettes['purple']!;

  static ThemeData build(String paletteId, bool isDark) {
    final pal = getPalette(paletteId);
    final colorScheme = ColorScheme.fromSeed(
      seedColor: pal.primary,
      primary: pal.primary,
      secondary: pal.bright,
      brightness: isDark ? Brightness.dark : Brightness.light,
      surface: isDark ? pal.darkCard : Colors.white,
    );

    return ThemeData(
      useMaterial3: true,
      brightness: isDark ? Brightness.dark : Brightness.light,
      colorScheme: colorScheme,
      scaffoldBackgroundColor: isDark ? pal.darkBg : pal.lightBg,
      appBarTheme: AppBarTheme(
        backgroundColor: isDark ? pal.darkCard : Colors.white,
        foregroundColor: isDark ? const Color(0xFFF5EFE6) : const Color(0xFF0F172A),
        elevation: 0,
        centerTitle: false,
      ),
      cardTheme: CardThemeData(
        color: isDark ? pal.darkCard : Colors.white,
        elevation: 0,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(16),
          side: BorderSide(
            color: isDark
                ? Colors.white.withValues(alpha: 0.08)
                : const Color(0xFF0F172A).withValues(alpha: 0.08),
          ),
        ),
      ),
      inputDecorationTheme: InputDecorationTheme(
        filled: true,
        fillColor: isDark
            ? Colors.white.withValues(alpha: 0.05)
            : const Color(0xFFF8FAFC),
        border: OutlineInputBorder(
          borderRadius: BorderRadius.circular(12),
          borderSide: BorderSide(
            color: isDark
                ? Colors.white.withValues(alpha: 0.14)
                : const Color(0xFFCBD5E1),
          ),
        ),
        enabledBorder: OutlineInputBorder(
          borderRadius: BorderRadius.circular(12),
          borderSide: BorderSide(
            color: isDark
                ? Colors.white.withValues(alpha: 0.14)
                : const Color(0xFFCBD5E1),
          ),
        ),
        focusedBorder: OutlineInputBorder(
          borderRadius: BorderRadius.circular(12),
          borderSide: BorderSide(color: pal.primary, width: 1.6),
        ),
        contentPadding: const EdgeInsets.symmetric(horizontal: 14, vertical: 14),
      ),
      filledButtonTheme: FilledButtonThemeData(
        style: FilledButton.styleFrom(
          backgroundColor: pal.primary,
          foregroundColor: Colors.white,
          minimumSize: const Size(0, 48),
          shape: RoundedRectangleBorder(
            borderRadius: BorderRadius.circular(12),
          ),
          textStyle: const TextStyle(fontWeight: FontWeight.w700, fontSize: 15),
        ),
      ),
    );
  }
}
