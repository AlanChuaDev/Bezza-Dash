import 'package:flutter/material.dart';

import '../theme/app_theme.dart';

/// A tiny hand-drawn chart (no chart library): bars or a line over a few
/// labelled slots. Tap a slot to select it.
class MiniChart extends StatelessWidget {
  const MiniChart({
    super.key,
    required this.values,
    required this.labels,
    required this.selected,
    required this.onSelect,
    required this.format,
    this.line = false,
    this.height = 190,
  });

  /// One value per slot; null = no data (empty slot / gap in the line).
  final List<double?> values;
  final List<String> labels;
  final int selected;
  final ValueChanged<int> onSelect;

  /// Value label above a bar / dot.
  final String Function(double v) format;
  final bool line;
  final double height;

  @override
  Widget build(BuildContext context) {
    final c = context.appColors;
    return LayoutBuilder(builder: (context, box) {
      return GestureDetector(
        behavior: HitTestBehavior.opaque,
        onTapDown: (d) {
          if (values.isEmpty) return;
          final i = (d.localPosition.dx / box.maxWidth * values.length)
              .floor()
              .clamp(0, values.length - 1);
          onSelect(i);
        },
        child: SizedBox(
          height: height,
          width: double.infinity,
          child: CustomPaint(
            painter: ChartPainter(
              values: values,
              labels: labels,
              selected: selected,
              format: format,
              line: line,
              accent: c.accent,
              grid: c.border,
              text: c.muted,
              selectedText: Theme.of(context).colorScheme.onSurface,
            ),
          ),
        ),
      );
    });
  }
}

class ChartPainter extends CustomPainter {
  ChartPainter({
    required this.values,
    required this.labels,
    required this.selected,
    required this.format,
    required this.line,
    required this.accent,
    required this.grid,
    required this.text,
    required this.selectedText,
  });

  final List<double?> values;
  final List<String> labels;
  final int selected;
  final String Function(double v) format;
  final bool line;
  final Color accent, grid, text, selectedText;

  static const double _bottom = 22; // room for month labels
  static const double _top = 20; // room for value labels

  /// Top of the scale: max value plus 15% headroom (1 when everything is 0).
  static double scaleMax(List<double?> values) {
    var m = 0.0;
    for (final v in values) {
      if (v != null && v > m) m = v;
    }
    return m <= 0 ? 1 : m * 1.15;
  }

  void _text(Canvas canvas, String s, Offset center, Color color,
      {double size = 11, FontWeight weight = FontWeight.w500}) {
    final tp = TextPainter(
      text: TextSpan(
          text: s, style: TextStyle(color: color, fontSize: size, fontWeight: weight)),
      textDirection: TextDirection.ltr,
      maxLines: 1,
    )..layout(maxWidth: 80);
    tp.paint(canvas, center - Offset(tp.width / 2, tp.height / 2));
  }

  @override
  void paint(Canvas canvas, Size size) {
    final n = values.length;
    if (n == 0) return;
    final slot = size.width / n;
    final plotH = size.height - _bottom - _top;
    final base = size.height - _bottom;
    final max = scaleMax(values);

    final gridPaint = Paint()
      ..color = grid
      ..strokeWidth = 1;
    for (var g = 0; g <= 3; g++) {
      final y = base - plotH * g / 3;
      canvas.drawLine(Offset(0, y), Offset(size.width, y), gridPaint);
    }

    double yOf(double v) => base - plotH * (v / max);

    if (line) {
      final pts = <int, Offset>{};
      for (var i = 0; i < n; i++) {
        final v = values[i];
        if (v != null) pts[i] = Offset(slot * i + slot / 2, yOf(v));
      }
      final linePaint = Paint()
        ..color = accent
        ..style = PaintingStyle.stroke
        ..strokeWidth = 2.5
        ..strokeCap = StrokeCap.round
        ..strokeJoin = StrokeJoin.round;
      Path? path;
      for (var i = 0; i < n; i++) {
        final p = pts[i];
        if (p == null) {
          if (path != null) canvas.drawPath(path, linePaint);
          path = null;
        } else if (path == null) {
          path = Path()..moveTo(p.dx, p.dy);
        } else {
          path.lineTo(p.dx, p.dy);
        }
      }
      if (path != null) canvas.drawPath(path, linePaint);
      pts.forEach((i, p) {
        final sel = i == selected;
        canvas.drawCircle(p, sel ? 6 : 4, Paint()..color = accent);
        _text(canvas, format(values[i]!), Offset(p.dx, p.dy - 14),
            sel ? selectedText : text,
            weight: sel ? FontWeight.w700 : FontWeight.w500);
      });
    } else {
      final barW = (slot * 0.52).clamp(8.0, 44.0);
      for (var i = 0; i < n; i++) {
        final v = values[i];
        final cx = slot * i + slot / 2;
        final sel = i == selected;
        if (v != null && v > 0) {
          final top = yOf(v);
          final rect = RRect.fromRectAndCorners(
            Rect.fromLTRB(cx - barW / 2, top, cx + barW / 2, base),
            topLeft: const Radius.circular(6),
            topRight: const Radius.circular(6),
          );
          canvas.drawRRect(
              rect, Paint()..color = sel ? accent : accent.withOpacity(0.38));
          _text(canvas, format(v), Offset(cx, top - 10),
              sel ? selectedText : text,
              weight: sel ? FontWeight.w700 : FontWeight.w500);
        } else {
          canvas.drawRRect(
              RRect.fromRectAndRadius(
                  Rect.fromLTRB(cx - barW / 2, base - 3, cx + barW / 2, base),
                  const Radius.circular(1.5)),
              Paint()..color = grid);
        }
      }
    }

    for (var i = 0; i < n && i < labels.length; i++) {
      final sel = i == selected;
      _text(canvas, labels[i], Offset(slot * i + slot / 2, size.height - 9),
          sel ? selectedText : text,
          weight: sel ? FontWeight.w700 : FontWeight.w500);
    }
  }

  @override
  bool shouldRepaint(covariant ChartPainter oldDelegate) =>
      oldDelegate.values != values ||
      oldDelegate.selected != selected ||
      oldDelegate.line != line ||
      oldDelegate.accent != accent ||
      oldDelegate.labels != labels;
}
