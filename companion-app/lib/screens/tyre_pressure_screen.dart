import 'package:flutter/material.dart';

enum TyrePressureStatus { normal, warning, danger, unknown }

class TyrePressureScreen extends StatefulWidget {
  const TyrePressureScreen({super.key});

  @override
  State<TyrePressureScreen> createState() => _TyrePressureScreenState();
}

class _TyrePressureScreenState extends State<TyrePressureScreen>
    with SingleTickerProviderStateMixin {
  static const Color _background = Color(0xFF0A0A0A);
  static const Color _card = Color(0xFF1A1A1A);
  static const Color _accent = Color(0xFFFF6B35);
  static const Color _textPrimary = Color(0xFFFFFFFF);
  static const Color _textSecondary = Color(0xFF9E9E9E);
  static const Color _divider = Color(0xFF2A2A2A);

  static const Color _colorNormal = Color(0xFF4CAF50);
  static const Color _colorWarning = Color(0xFFFF6B35);
  static const Color _colorDanger = Color(0xFFF44336);
  static const Color _colorUnknown = Color(0xFF555555);

  // Recommended range (PSI)
  static const double _minRecommended = 32.0;
  static const double _maxRecommended = 36.0;
  static const double _minWarning = 28.0;
  static const double _maxWarning = 40.0;

  late AnimationController _pulseController;
  late Animation<double> _pulseAnimation;

  // Tyre data: FL, FR, RL, RR
  final Map<String, double?> _pressures = {
    'fl': 34.5,
    'fr': 34.2,
    'rl': 29.5, // warning
    'rr': 35.0,
  };

  final Map<String, String> _temperatures = {
    'fl': '28°C',
    'fr': '29°C',
    'rl': '32°C',
    'rr': '28°C',
  };

  String _lastUpdated = '2分钟前';

  @override
  void initState() {
    super.initState();
    _pulseController = AnimationController(
      vsync: this,
      duration: const Duration(seconds: 2),
    )..repeat(reverse: true);
    _pulseAnimation = Tween<double>(begin: 0.5, end: 1.0).animate(
      CurvedAnimation(parent: _pulseController, curve: Curves.easeInOut),
    );
  }

  @override
  void dispose() {
    _pulseController.dispose();
    super.dispose();
  }

  TyrePressureStatus _getStatus(double? psi) {
    if (psi == null) return TyrePressureStatus.unknown;
    if (psi >= _minRecommended && psi <= _maxRecommended) {
      return TyrePressureStatus.normal;
    }
    if (psi >= _minWarning && psi <= _maxWarning) {
      return TyrePressureStatus.warning;
    }
    return TyrePressureStatus.danger;
  }

  Color _statusColor(TyrePressureStatus status) {
    switch (status) {
      case TyrePressureStatus.normal:
        return _colorNormal;
      case TyrePressureStatus.warning:
        return _colorWarning;
      case TyrePressureStatus.danger:
        return _colorDanger;
      case TyrePressureStatus.unknown:
        return _colorUnknown;
    }
  }

  String _statusLabel(TyrePressureStatus status) {
    switch (status) {
      case TyrePressureStatus.normal:
        return '正常';
      case TyrePressureStatus.warning:
        return '偏低';
      case TyrePressureStatus.danger:
        return '危险';
      case TyrePressureStatus.unknown:
        return '无信号';
    }
  }

  bool get _hasAnyAlert => _pressures.values.any((p) {
        final s = _getStatus(p);
        return s == TyrePressureStatus.warning ||
            s == TyrePressureStatus.danger;
      });

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: _background,
      appBar: AppBar(
        backgroundColor: _background,
        title: const Text(
          '胎压监控',
          style: TextStyle(
            color: _textPrimary,
            fontSize: 20,
            fontWeight: FontWeight.w600,
          ),
        ),
        centerTitle: true,
        iconTheme: const IconThemeData(color: _textPrimary),
        elevation: 0,
        actions: [
          IconButton(
            icon: const Icon(Icons.refresh, color: _textSecondary),
            onPressed: () {
              setState(() => _lastUpdated = '刚刚');
            },
          ),
        ],
      ),
      body: SingleChildScrollView(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            if (_hasAnyAlert) _buildAlertBanner(),
            if (_hasAnyAlert) const SizedBox(height: 16),
            _buildCarVisualization(),
            const SizedBox(height: 20),
            _buildRecommendationCard(),
            const SizedBox(height: 16),
            _buildDetailCards(),
            const SizedBox(height: 16),
            _buildLastUpdatedRow(),
          ],
        ),
      ),
    );
  }

  Widget _buildAlertBanner() {
    final alertTyres = <String>[];
    if (_getStatus(_pressures['fl']) != TyrePressureStatus.normal) {
      alertTyres.add('左前');
    }
    if (_getStatus(_pressures['fr']) != TyrePressureStatus.normal) {
      alertTyres.add('右前');
    }
    if (_getStatus(_pressures['rl']) != TyrePressureStatus.normal) {
      alertTyres.add('左后');
    }
    if (_getStatus(_pressures['rr']) != TyrePressureStatus.normal) {
      alertTyres.add('右后');
    }

    return AnimatedBuilder(
      animation: _pulseAnimation,
      builder: (context, child) {
        return Container(
          padding: const EdgeInsets.all(14),
          decoration: BoxDecoration(
            color: _colorWarning.withOpacity(0.1 * _pulseAnimation.value + 0.05),
            borderRadius: BorderRadius.circular(12),
            border: Border.all(
              color: _colorWarning.withOpacity(0.4),
            ),
          ),
          child: Row(
            children: [
              Icon(
                Icons.warning_amber_rounded,
                color: _colorWarning,
                size: 22,
              ),
              const SizedBox(width: 10),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    const Text(
                      '胎压异常提醒',
                      style: TextStyle(
                        color: _colorWarning,
                        fontSize: 14,
                        fontWeight: FontWeight.w700,
                      ),
                    ),
                    Text(
                      '${alertTyres.join('、')} 轮胎胎压偏低，建议尽快检查',
                      style: const TextStyle(
                        color: _textSecondary,
                        fontSize: 12,
                      ),
                    ),
                  ],
                ),
              ),
            ],
          ),
        );
      },
    );
  }

  Widget _buildCarVisualization() {
    return Container(
      padding: const EdgeInsets.all(20),
      decoration: BoxDecoration(
        color: _card,
        borderRadius: BorderRadius.circular(16),
        border: Border.all(color: _divider),
      ),
      child: Column(
        children: [
          Row(
            mainAxisAlignment: MainAxisAlignment.spaceBetween,
            children: [
              const Text(
                '实时胎压',
                style: TextStyle(
                  color: _textPrimary,
                  fontSize: 15,
                  fontWeight: FontWeight.w600,
                ),
              ),
              Container(
                padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
                decoration: BoxDecoration(
                  color: _colorNormal.withOpacity(0.15),
                  borderRadius: BorderRadius.circular(6),
                ),
                child: Row(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    Container(
                      width: 6,
                      height: 6,
                      decoration: const BoxDecoration(
                        color: _colorNormal,
                        shape: BoxShape.circle,
                      ),
                    ),
                    const SizedBox(width: 4),
                    const Text(
                      'TPMS 在线',
                      style: TextStyle(
                        color: _colorNormal,
                        fontSize: 11,
                        fontWeight: FontWeight.w500,
                      ),
                    ),
                  ],
                ),
              ),
            ],
          ),
          const SizedBox(height: 24),

          // Car body layout
          SizedBox(
            height: 220,
            child: Stack(
              alignment: Alignment.center,
              children: [
                // Car body silhouette
                CustomPaint(
                  size: const Size(140, 180),
                  painter: _CarBodyPainter(),
                ),

                // Front-Left tyre
                Positioned(
                  left: 0,
                  top: 24,
                  child: _buildTyreWidget(
                    label: '左前',
                    psi: _pressures['fl'],
                    temperature: _temperatures['fl']!,
                    isLeft: true,
                  ),
                ),

                // Front-Right tyre
                Positioned(
                  right: 0,
                  top: 24,
                  child: _buildTyreWidget(
                    label: '右前',
                    psi: _pressures['fr'],
                    temperature: _temperatures['fr']!,
                    isLeft: false,
                  ),
                ),

                // Rear-Left tyre
                Positioned(
                  left: 0,
                  bottom: 24,
                  child: _buildTyreWidget(
                    label: '左后',
                    psi: _pressures['rl'],
                    temperature: _temperatures['rl']!,
                    isLeft: true,
                  ),
                ),

                // Rear-Right tyre
                Positioned(
                  right: 0,
                  bottom: 24,
                  child: _buildTyreWidget(
                    label: '右后',
                    psi: _pressures['rr'],
                    temperature: _temperatures['rr']!,
                    isLeft: false,
                  ),
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildTyreWidget({
    required String label,
    required double? psi,
    required String temperature,
    required bool isLeft,
  }) {
    final status = _getStatus(psi);
    final color = _statusColor(status);
    final statusLabel = _statusLabel(status);

    return Column(
      crossAxisAlignment:
          isLeft ? CrossAxisAlignment.start : CrossAxisAlignment.end,
      mainAxisSize: MainAxisSize.min,
      children: [
        Text(
          label,
          style: const TextStyle(color: _textSecondary, fontSize: 10),
        ),
        const SizedBox(height: 4),
        Container(
          width: 80,
          padding: const EdgeInsets.all(10),
          decoration: BoxDecoration(
            color: color.withOpacity(0.1),
            borderRadius: BorderRadius.circular(10),
            border: Border.all(color: color.withOpacity(0.4), width: 1.5),
          ),
          child: Column(
            children: [
              Text(
                psi != null ? '${psi.toStringAsFixed(1)}' : '--',
                style: TextStyle(
                  color: color,
                  fontSize: 20,
                  fontWeight: FontWeight.w700,
                ),
              ),
              Text(
                'PSI',
                style: TextStyle(color: color.withOpacity(0.7), fontSize: 10),
              ),
              const SizedBox(height: 4),
              Container(
                padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 2),
                decoration: BoxDecoration(
                  color: color.withOpacity(0.2),
                  borderRadius: BorderRadius.circular(4),
                ),
                child: Text(
                  statusLabel,
                  style: TextStyle(
                    color: color,
                    fontSize: 10,
                    fontWeight: FontWeight.w600,
                  ),
                ),
              ),
              const SizedBox(height: 4),
              Text(
                temperature,
                style: const TextStyle(color: _textSecondary, fontSize: 10),
              ),
            ],
          ),
        ),
      ],
    );
  }

  Widget _buildRecommendationCard() {
    return Container(
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        color: _card,
        borderRadius: BorderRadius.circular(14),
        border: Border.all(color: _divider),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Container(
                width: 32,
                height: 32,
                decoration: BoxDecoration(
                  color: _accent.withOpacity(0.15),
                  borderRadius: BorderRadius.circular(8),
                ),
                child: const Icon(Icons.info_outline, color: _accent, size: 18),
              ),
              const SizedBox(width: 10),
              const Text(
                '建议胎压范围',
                style: TextStyle(
                  color: _textPrimary,
                  fontSize: 14,
                  fontWeight: FontWeight.w600,
                ),
              ),
            ],
          ),
          const SizedBox(height: 14),
          Row(
            children: [
              Expanded(
                child: _buildRangeIndicator(
                  '最低警告',
                  '$_minWarning PSI',
                  _colorDanger,
                ),
              ),
              Expanded(
                child: _buildRangeIndicator(
                  '建议范围',
                  '$_minRecommended - $_maxRecommended PSI',
                  _colorNormal,
                ),
              ),
              Expanded(
                child: _buildRangeIndicator(
                  '最高警告',
                  '$_maxWarning PSI',
                  _colorDanger,
                ),
              ),
            ],
          ),
          const SizedBox(height: 12),
          // Pressure bar
          _buildPressureBar(),
          const SizedBox(height: 10),
          const Text(
            '注意：胎压受温度影响，冬季可适当提高 1-2 PSI；高温驾驶后请等待轮胎冷却后再测量。',
            style: TextStyle(
              color: _textSecondary,
              fontSize: 11,
              height: 1.5,
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildRangeIndicator(String label, String value, Color color) {
    return Column(
      children: [
        Container(
          width: 10,
          height: 10,
          decoration: BoxDecoration(color: color, shape: BoxShape.circle),
        ),
        const SizedBox(height: 4),
        Text(
          label,
          style: const TextStyle(color: _textSecondary, fontSize: 10),
          textAlign: TextAlign.center,
        ),
        Text(
          value,
          style: TextStyle(
            color: color,
            fontSize: 11,
            fontWeight: FontWeight.w600,
          ),
          textAlign: TextAlign.center,
        ),
      ],
    );
  }

  Widget _buildPressureBar() {
    return Container(
      height: 8,
      decoration: BoxDecoration(
        borderRadius: BorderRadius.circular(4),
        gradient: const LinearGradient(
          colors: [
            Color(0xFFF44336),
            Color(0xFFFF6B35),
            Color(0xFF4CAF50),
            Color(0xFF4CAF50),
            Color(0xFFFF6B35),
            Color(0xFFF44336),
          ],
          stops: [0.0, 0.2, 0.35, 0.65, 0.8, 1.0],
        ),
      ),
    );
  }

  Widget _buildDetailCards() {
    final tyres = [
      {'key': 'fl', 'name': '左前轮'},
      {'key': 'fr', 'name': '右前轮'},
      {'key': 'rl', 'name': '左后轮'},
      {'key': 'rr', 'name': '右后轮'},
    ];

    return GridView.builder(
      shrinkWrap: true,
      physics: const NeverScrollableScrollPhysics(),
      gridDelegate: const SliverGridDelegateWithFixedCrossAxisCount(
        crossAxisCount: 2,
        crossAxisSpacing: 10,
        mainAxisSpacing: 10,
        childAspectRatio: 1.6,
      ),
      itemCount: tyres.length,
      itemBuilder: (context, index) {
        final tyre = tyres[index];
        final key = tyre['key']!;
        final psi = _pressures[key];
        final status = _getStatus(psi);
        final color = _statusColor(status);

        return Container(
          padding: const EdgeInsets.all(14),
          decoration: BoxDecoration(
            color: _card,
            borderRadius: BorderRadius.circular(12),
            border: Border.all(
              color: status != TyrePressureStatus.normal
                  ? color.withOpacity(0.3)
                  : _divider,
            ),
          ),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            mainAxisAlignment: MainAxisAlignment.spaceBetween,
            children: [
              Row(
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                children: [
                  Text(
                    tyre['name']!,
                    style: const TextStyle(
                      color: _textSecondary,
                      fontSize: 12,
                    ),
                  ),
                  Container(
                    width: 8,
                    height: 8,
                    decoration: BoxDecoration(
                      color: color,
                      shape: BoxShape.circle,
                    ),
                  ),
                ],
              ),
              Row(
                crossAxisAlignment: CrossAxisAlignment.end,
                children: [
                  Text(
                    psi != null ? psi.toStringAsFixed(1) : '--',
                    style: TextStyle(
                      color: color,
                      fontSize: 24,
                      fontWeight: FontWeight.w700,
                    ),
                  ),
                  const SizedBox(width: 4),
                  Padding(
                    padding: const EdgeInsets.only(bottom: 3),
                    child: Text(
                      'PSI',
                      style: TextStyle(
                        color: color.withOpacity(0.7),
                        fontSize: 11,
                      ),
                    ),
                  ),
                  const Spacer(),
                  Text(
                    _temperatures[key] ?? '--',
                    style: const TextStyle(
                      color: _textSecondary,
                      fontSize: 11,
                    ),
                  ),
                ],
              ),
            ],
          ),
        );
      },
    );
  }

  Widget _buildLastUpdatedRow() {
    return Row(
      mainAxisAlignment: MainAxisAlignment.center,
      children: [
        const Icon(Icons.access_time, color: _textSecondary, size: 14),
        const SizedBox(width: 6),
        Text(
          '上次更新: $_lastUpdated',
          style: const TextStyle(color: _textSecondary, fontSize: 12),
        ),
      ],
    );
  }
}

class _CarBodyPainter extends CustomPainter {
  @override
  void paint(Canvas canvas, Size size) {
    final bodyPaint = Paint()
      ..color = const Color(0xFF252525)
      ..style = PaintingStyle.fill;

    final borderPaint = Paint()
      ..color = const Color(0xFF3A3A3A)
      ..style = PaintingStyle.stroke
      ..strokeWidth = 1.5;

    // Car body shape (simplified top-down view)
    final path = Path();
    final cx = size.width / 2;
    final cy = size.height / 2;
    final w = size.width * 0.55;
    final h = size.height * 0.75;

    // Main body
    path.addRRect(
      RRect.fromRectAndRadius(
        Rect.fromCenter(center: Offset(cx, cy), width: w, height: h),
        const Radius.circular(16),
      ),
    );

    canvas.drawPath(path, bodyPaint);
    canvas.drawPath(path, borderPaint);

    // Windshield (front)
    final windshieldPaint = Paint()
      ..color = const Color(0xFF1A2A3A)
      ..style = PaintingStyle.fill;

    canvas.drawRRect(
      RRect.fromRectAndRadius(
        Rect.fromCenter(
          center: Offset(cx, cy - h * 0.28),
          width: w * 0.72,
          height: h * 0.18,
        ),
        const Radius.circular(8),
      ),
      windshieldPaint,
    );

    // Rear window
    canvas.drawRRect(
      RRect.fromRectAndRadius(
        Rect.fromCenter(
          center: Offset(cx, cy + h * 0.28),
          width: w * 0.65,
          height: h * 0.14,
        ),
        const Radius.circular(8),
      ),
      windshieldPaint,
    );

    // Hood divider line
    final dividerPaint = Paint()
      ..color = const Color(0xFF3A3A3A)
      ..strokeWidth = 1;

    canvas.drawLine(
      Offset(cx - w * 0.35, cy - h * 0.15),
      Offset(cx + w * 0.35, cy - h * 0.15),
      dividerPaint,
    );

    // Trunk divider line
    canvas.drawLine(
      Offset(cx - w * 0.35, cy + h * 0.18),
      Offset(cx + w * 0.35, cy + h * 0.18),
      dividerPaint,
    );

    // Headlights
    final lightPaint = Paint()
      ..color = const Color(0xFFFFDD88)
      ..style = PaintingStyle.fill;

    canvas.drawRRect(
      RRect.fromRectAndRadius(
        Rect.fromLTWH(cx - w * 0.44, cy - h * 0.44, w * 0.3, h * 0.07),
        const Radius.circular(3),
      ),
      lightPaint,
    );
    canvas.drawRRect(
      RRect.fromRectAndRadius(
        Rect.fromLTWH(cx + w * 0.14, cy - h * 0.44, w * 0.3, h * 0.07),
        const Radius.circular(3),
      ),
      lightPaint,
    );

    // Tail lights
    final tailLightPaint = Paint()
      ..color = const Color(0xFFDD3333)
      ..style = PaintingStyle.fill;

    canvas.drawRRect(
      RRect.fromRectAndRadius(
        Rect.fromLTWH(cx - w * 0.44, cy + h * 0.37, w * 0.3, h * 0.06),
        const Radius.circular(3),
      ),
      tailLightPaint,
    );
    canvas.drawRRect(
      RRect.fromRectAndRadius(
        Rect.fromLTWH(cx + w * 0.14, cy + h * 0.37, w * 0.3, h * 0.06),
        const Radius.circular(3),
      ),
      tailLightPaint,
    );
  }

  @override
  bool shouldRepaint(covariant CustomPainter oldDelegate) => false;
}
