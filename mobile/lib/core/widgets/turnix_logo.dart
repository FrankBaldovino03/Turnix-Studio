import 'package:flutter/material.dart';

/// Logo geométrico de Turnix Studio adaptable automáticamente al color del tema activo.
class TurnixLogo extends StatelessWidget {
  final double iconSize;
  final double titleSize;
  final double subtitleSize;
  final Color? iconColor;
  final Color? titleColor;
  final Color? subtitleColor;

  const TurnixLogo({
    super.key,
    this.iconSize = 34,
    this.titleSize = 22,
    this.subtitleSize = 14,
    this.iconColor,
    this.titleColor,
    this.subtitleColor,
  });

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    final isDark = Theme.of(context).brightness == Brightness.dark;
    final iColor = iconColor ?? scheme.primary;
    final tColor =
        titleColor ?? (isDark ? const Color(0xFFF5EFE6) : const Color(0xFF0F172A));
    final sColor = subtitleColor ?? scheme.secondary;

    return Row(
      mainAxisSize: MainAxisSize.min,
      crossAxisAlignment: CrossAxisAlignment.center,
      children: [
        SizedBox(
          width: iconSize,
          height: iconSize,
          child: CustomPaint(painter: _TurnixMarkPainter(iColor)),
        ),
        const SizedBox(width: 10),
        Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.center,
          children: [
            Text(
              'Turnix',
              style: TextStyle(
                fontSize: titleSize,
                fontWeight: FontWeight.w800,
                letterSpacing: -0.5,
                height: 0.96,
                color: tColor,
              ),
            ),
            const SizedBox(height: 1),
            Text(
              'Studio',
              style: TextStyle(
                fontSize: subtitleSize,
                fontStyle: FontStyle.italic,
                fontWeight: FontWeight.w500,
                letterSpacing: 0.6,
                height: 1.0,
                color: sColor,
              ),
            ),
          ],
        ),
      ],
    );
  }
}

class _TurnixMarkPainter extends CustomPainter {
  final Color color;
  _TurnixMarkPainter(this.color);

  @override
  void paint(Canvas canvas, Size size) {
    final sx = size.width / 64.0;
    final sy = size.height / 64.0;

    final mainPaint = Paint()
      ..color = color
      ..style = PaintingStyle.fill;

    final path = Path()
      ..moveTo(24 * sx, 6 * sy)
      ..lineTo(56 * sx, 6 * sy)
      ..lineTo(56 * sx, 24 * sy)
      ..lineTo(27.5 * sx, 24 * sy)
      ..lineTo(51 * sx, 47.5 * sy)
      ..lineTo(38.5 * sx, 60 * sy)
      ..lineTo(11.5 * sx, 33 * sy)
      ..cubicTo(
        7.8 * sx,
        29.3 * sy,
        6 * sx,
        24.8 * sy,
        6 * sx,
        20 * sy,
      )
      ..cubicTo(
        6 * sx,
        12.2 * sy,
        12.2 * sx,
        6 * sy,
        20 * sx,
        6 * sy,
      )
      ..close();
    canvas.drawPath(path, mainPaint);

    final sqPaint = Paint()
      ..color = color.withValues(alpha: 0.82)
      ..style = PaintingStyle.fill;
    canvas.drawRRect(
      RRect.fromRectAndRadius(
        Rect.fromLTWH(6 * sx, 42 * sy, 16 * sx, 16 * sy),
        Radius.circular(1.5 * sx),
      ),
      sqPaint,
    );
  }

  @override
  bool shouldRepaint(covariant _TurnixMarkPainter oldDelegate) =>
      oldDelegate.color != color;
}
