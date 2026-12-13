import 'package:flutter/material.dart';

class FuelLogScreen extends StatefulWidget {
  const FuelLogScreen({super.key});

  @override
  State<FuelLogScreen> createState() => _FuelLogScreenState();
}

class _FuelLogScreenState extends State<FuelLogScreen> {
  static const Color _background = Color(0xFF0A0A0A);
  static const Color _card = Color(0xFF1A1A1A);
  static const Color _accent = Color(0xFFFF6B35);
  static const Color _textPrimary = Color(0xFFFFFFFF);
  static const Color _textSecondary = Color(0xFF9E9E9E);
  static const Color _divider = Color(0xFF2A2A2A);

  final List<Map<String, dynamic>> _fuelLogs = [
    {
      'date': '2026-12-10',
      'liters': 42.5,
      'amount': 340.0,
      'mileage': 68420,
      'pricePerLiter': 8.0,
      'fuelType': '95号',
      'station': '中石化朝阳路站',
      'fullTank': true,
    },
    {
      'date': '2026-11-28',
      'liters': 38.0,
      'amount': 303.6,
      'mileage': 67850,
      'pricePerLiter': 7.99,
      'fuelType': '95号',
      'station': '中石油建国门站',
      'fullTank': true,
    },
    {
      'date': '2026-11-15',
      'liters': 40.2,
      'amount': 321.6,
      'mileage': 67310,
      'pricePerLiter': 8.0,
      'fuelType': '95号',
      'station': '中石化三里屯站',
      'fullTank': true,
    },
    {
      'date': '2026-11-02',
      'liters': 35.8,
      'amount': 285.9,
      'mileage': 66820,
      'pricePerLiter': 7.99,
      'fuelType': '95号',
      'station': '中石油望京站',
      'fullTank': false,
    },
    {
      'date': '2026-10-20',
      'liters': 43.1,
      'amount': 344.1,
      'mileage': 66290,
      'pricePerLiter': 7.98,
      'fuelType': '95号',
      'station': '中石化国贸站',
      'fullTank': true,
    },
  ];

  void _showAddFuelLogSheet() {
    showModalBottomSheet(
      context: context,
      backgroundColor: _card,
      isScrollControlled: true,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(20)),
      ),
      builder: (_) => const _AddFuelLogForm(),
    );
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: _background,
      appBar: AppBar(
        backgroundColor: _background,
        title: const Text(
          '加油记录',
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
            icon: const Icon(Icons.bar_chart_outlined, color: _textSecondary),
            onPressed: () {},
          ),
        ],
      ),
      floatingActionButton: FloatingActionButton.extended(
        onPressed: _showAddFuelLogSheet,
        backgroundColor: _accent,
        foregroundColor: Colors.white,
        icon: const Icon(Icons.add),
        label: const Text(
          '添加记录',
          style: TextStyle(fontWeight: FontWeight.w600),
        ),
      ),
      body: Column(
        children: [
          _buildSummarySection(),
          Expanded(child: _buildLogList()),
        ],
      ),
    );
  }

  Widget _buildSummarySection() {
    double totalSpend = _fuelLogs.fold(0, (sum, l) => sum + (l['amount'] as double));
    double totalLiters = _fuelLogs.fold(0, (sum, l) => sum + (l['liters'] as double));
    double avgPrice = totalSpend / totalLiters;

    int latestMileage = _fuelLogs.first['mileage'] as int;
    int earliestMileage = _fuelLogs.last['mileage'] as int;
    double totalDistanceDriven = (latestMileage - earliestMileage).toDouble();
    double avgFuelEconomy = totalLiters / totalDistanceDriven * 100;

    return Container(
      padding: const EdgeInsets.fromLTRB(16, 8, 16, 0),
      child: Column(
        children: [
          Container(
            padding: const EdgeInsets.all(16),
            decoration: BoxDecoration(
              color: _card,
              borderRadius: BorderRadius.circular(14),
              border: Border.all(color: _divider),
            ),
            child: Row(
              children: [
                Expanded(
                  child: _buildSummaryTile(
                    '近三个月费用',
                    '¥${totalSpend.toStringAsFixed(0)}',
                    Icons.payments_outlined,
                    const Color(0xFFFFD700),
                  ),
                ),
                Container(width: 1, height: 48, color: _divider),
                Expanded(
                  child: _buildSummaryTile(
                    '均价 (元/升)',
                    '¥${avgPrice.toStringAsFixed(2)}',
                    Icons.local_gas_station,
                    _accent,
                  ),
                ),
                Container(width: 1, height: 48, color: _divider),
                Expanded(
                  child: _buildSummaryTile(
                    '综合油耗',
                    '${avgFuelEconomy.toStringAsFixed(1)} L',
                    Icons.speed,
                    const Color(0xFF4CAF50),
                  ),
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildSummaryTile(String label, String value, IconData icon, Color color) {
    return Column(
      children: [
        Icon(icon, color: color, size: 20),
        const SizedBox(height: 4),
        Text(
          value,
          style: TextStyle(
            color: color,
            fontSize: 15,
            fontWeight: FontWeight.w700,
          ),
        ),
        Text(
          label,
          style: const TextStyle(color: _textSecondary, fontSize: 10),
          textAlign: TextAlign.center,
        ),
      ],
    );
  }

  Widget _buildLogList() {
    return ListView.builder(
      padding: const EdgeInsets.fromLTRB(16, 12, 16, 100),
      itemCount: _fuelLogs.length,
      itemBuilder: (context, index) => Padding(
        padding: const EdgeInsets.only(bottom: 10),
        child: _buildLogCard(_fuelLogs[index], index == 0),
      ),
    );
  }

  Widget _buildLogCard(Map<String, dynamic> log, bool isLatest) {
    return Container(
      decoration: BoxDecoration(
        color: _card,
        borderRadius: BorderRadius.circular(14),
        border: Border.all(
          color: isLatest ? _accent.withOpacity(0.3) : _divider,
        ),
      ),
      child: Material(
        color: Colors.transparent,
        child: InkWell(
          borderRadius: BorderRadius.circular(14),
          onTap: () {},
          child: Padding(
            padding: const EdgeInsets.all(16),
            child: Column(
              children: [
                Row(
                  children: [
                    Container(
                      width: 44,
                      height: 44,
                      decoration: BoxDecoration(
                        color: _accent.withOpacity(0.12),
                        borderRadius: BorderRadius.circular(10),
                      ),
                      child: const Icon(
                        Icons.local_gas_station,
                        color: _accent,
                        size: 22,
                      ),
                    ),
                    const SizedBox(width: 12),
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Row(
                            children: [
                              Text(
                                log['date'],
                                style: const TextStyle(
                                  color: _textPrimary,
                                  fontSize: 14,
                                  fontWeight: FontWeight.w600,
                                ),
                              ),
                              if (isLatest) ...[
                                const SizedBox(width: 8),
                                Container(
                                  padding: const EdgeInsets.symmetric(
                                    horizontal: 6,
                                    vertical: 2,
                                  ),
                                  decoration: BoxDecoration(
                                    color: _accent.withOpacity(0.2),
                                    borderRadius: BorderRadius.circular(4),
                                  ),
                                  child: const Text(
                                    '最近',
                                    style: TextStyle(
                                      color: _accent,
                                      fontSize: 10,
                                      fontWeight: FontWeight.w600,
                                    ),
                                  ),
                                ),
                              ],
                            ],
                          ),
                          const SizedBox(height: 2),
                          Text(
                            log['station'],
                            style: const TextStyle(
                              color: _textSecondary,
                              fontSize: 12,
                            ),
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                          ),
                        ],
                      ),
                    ),
                    Column(
                      crossAxisAlignment: CrossAxisAlignment.end,
                      children: [
                        Text(
                          '¥${(log['amount'] as double).toStringAsFixed(1)}',
                          style: const TextStyle(
                            color: _textPrimary,
                            fontSize: 18,
                            fontWeight: FontWeight.w700,
                          ),
                        ),
                        Text(
                          '${(log['liters'] as double).toStringAsFixed(1)} 升',
                          style: const TextStyle(
                            color: _textSecondary,
                            fontSize: 12,
                          ),
                        ),
                      ],
                    ),
                  ],
                ),

                const SizedBox(height: 12),
                Container(height: 1, color: _divider),
                const SizedBox(height: 10),

                Row(
                  children: [
                    _buildDetailChip(
                      Icons.speed_outlined,
                      '里程 ${log['mileage']} km',
                    ),
                    const SizedBox(width: 8),
                    _buildDetailChip(
                      Icons.attach_money,
                      '¥${(log['pricePerLiter'] as double).toStringAsFixed(2)}/升',
                    ),
                    const SizedBox(width: 8),
                    _buildDetailChip(
                      Icons.local_gas_station_outlined,
                      log['fuelType'],
                    ),
                    if (log['fullTank'] == true) ...[
                      const Spacer(),
                      const Icon(
                        Icons.check_circle_outline,
                        color: Color(0xFF4CAF50),
                        size: 16,
                      ),
                      const SizedBox(width: 4),
                      const Text(
                        '加满',
                        style: TextStyle(
                          color: Color(0xFF4CAF50),
                          fontSize: 11,
                        ),
                      ),
                    ],
                  ],
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }

  Widget _buildDetailChip(IconData icon, String label) {
    return Row(
      mainAxisSize: MainAxisSize.min,
      children: [
        Icon(icon, color: _textSecondary, size: 13),
        const SizedBox(width: 3),
        Text(
          label,
          style: const TextStyle(color: _textSecondary, fontSize: 11),
        ),
      ],
    );
  }
}

class _AddFuelLogForm extends StatefulWidget {
  const _AddFuelLogForm();

  @override
  State<_AddFuelLogForm> createState() => _AddFuelLogFormState();
}

class _AddFuelLogFormState extends State<_AddFuelLogForm> {
  static const Color _background = Color(0xFF0A0A0A);
  static const Color _card = Color(0xFF1A1A1A);
  static const Color _accent = Color(0xFFFF6B35);
  static const Color _textPrimary = Color(0xFFFFFFFF);
  static const Color _textSecondary = Color(0xFF9E9E9E);
  static const Color _divider = Color(0xFF2A2A2A);

  final _formKey = GlobalKey<FormState>();
  final _litersController = TextEditingController();
  final _amountController = TextEditingController();
  final _mileageController = TextEditingController();

  String _selectedDate = '2026-12-13';
  String _selectedFuelType = '95号';
  bool _isFullTank = true;

  final List<String> _fuelTypes = ['92号', '95号', '98号', '柴油'];

  @override
  void dispose() {
    _litersController.dispose();
    _amountController.dispose();
    _mileageController.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: EdgeInsets.only(
        bottom: MediaQuery.of(context).viewInsets.bottom,
      ),
      child: Container(
        decoration: const BoxDecoration(
          color: Color(0xFF1A1A1A),
          borderRadius: BorderRadius.vertical(top: Radius.circular(20)),
        ),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            // Handle bar
            Container(
              margin: const EdgeInsets.only(top: 12),
              width: 40,
              height: 4,
              decoration: BoxDecoration(
                color: _divider,
                borderRadius: BorderRadius.circular(2),
              ),
            ),

            Padding(
              padding: const EdgeInsets.all(20),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Row(
                    children: [
                      const Text(
                        '添加加油记录',
                        style: TextStyle(
                          color: _textPrimary,
                          fontSize: 18,
                          fontWeight: FontWeight.w700,
                        ),
                      ),
                      const Spacer(),
                      IconButton(
                        icon: const Icon(Icons.close, color: _textSecondary),
                        onPressed: () => Navigator.pop(context),
                      ),
                    ],
                  ),
                  const SizedBox(height: 16),

                  Form(
                    key: _formKey,
                    child: Column(
                      children: [
                        // Date field
                        _buildFormField(
                          label: '加油日期',
                          hint: _selectedDate,
                          icon: Icons.calendar_today_outlined,
                          readOnly: true,
                          onTap: () {},
                        ),
                        const SizedBox(height: 12),

                        Row(
                          children: [
                            Expanded(
                              child: _buildFormField(
                                label: '升数 (L)',
                                hint: '例: 42.5',
                                icon: Icons.water_drop_outlined,
                                controller: _litersController,
                                keyboardType: TextInputType.number,
                              ),
                            ),
                            const SizedBox(width: 12),
                            Expanded(
                              child: _buildFormField(
                                label: '金额 (元)',
                                hint: '例: 340.00',
                                icon: Icons.payments_outlined,
                                controller: _amountController,
                                keyboardType: TextInputType.number,
                              ),
                            ),
                          ],
                        ),
                        const SizedBox(height: 12),

                        _buildFormField(
                          label: '当前里程 (km)',
                          hint: '例: 68420',
                          icon: Icons.speed_outlined,
                          controller: _mileageController,
                          keyboardType: TextInputType.number,
                        ),
                        const SizedBox(height: 12),

                        // Fuel type selector
                        Container(
                          padding: const EdgeInsets.symmetric(
                            horizontal: 16,
                            vertical: 12,
                          ),
                          decoration: BoxDecoration(
                            color: const Color(0xFF242424),
                            borderRadius: BorderRadius.circular(10),
                          ),
                          child: Row(
                            children: [
                              const Icon(
                                Icons.local_gas_station_outlined,
                                color: _textSecondary,
                                size: 18,
                              ),
                              const SizedBox(width: 10),
                              const Text(
                                '油号',
                                style: TextStyle(
                                  color: _textSecondary,
                                  fontSize: 13,
                                ),
                              ),
                              const Spacer(),
                              ..._fuelTypes.map((type) => Padding(
                                    padding: const EdgeInsets.only(left: 6),
                                    child: GestureDetector(
                                      onTap: () => setState(
                                        () => _selectedFuelType = type,
                                      ),
                                      child: Container(
                                        padding: const EdgeInsets.symmetric(
                                          horizontal: 10,
                                          vertical: 5,
                                        ),
                                        decoration: BoxDecoration(
                                          color: _selectedFuelType == type
                                              ? _accent
                                              : _divider,
                                          borderRadius: BorderRadius.circular(6),
                                        ),
                                        child: Text(
                                          type,
                                          style: TextStyle(
                                            color: _selectedFuelType == type
                                                ? Colors.white
                                                : _textSecondary,
                                            fontSize: 12,
                                            fontWeight: FontWeight.w500,
                                          ),
                                        ),
                                      ),
                                    ),
                                  )),
                            ],
                          ),
                        ),

                        const SizedBox(height: 12),

                        // Full tank toggle
                        Container(
                          padding: const EdgeInsets.symmetric(
                            horizontal: 16,
                            vertical: 4,
                          ),
                          decoration: BoxDecoration(
                            color: const Color(0xFF242424),
                            borderRadius: BorderRadius.circular(10),
                          ),
                          child: Row(
                            children: [
                              const Icon(
                                Icons.check_circle_outline,
                                color: _textSecondary,
                                size: 18,
                              ),
                              const SizedBox(width: 10),
                              const Text(
                                '是否加满',
                                style: TextStyle(
                                  color: _textPrimary,
                                  fontSize: 14,
                                ),
                              ),
                              const Spacer(),
                              Switch(
                                value: _isFullTank,
                                onChanged: (val) =>
                                    setState(() => _isFullTank = val),
                                activeColor: _accent,
                              ),
                            ],
                          ),
                        ),

                        const SizedBox(height: 20),

                        SizedBox(
                          width: double.infinity,
                          height: 52,
                          child: ElevatedButton(
                            onPressed: () {
                              if (_formKey.currentState?.validate() ?? false) {
                                Navigator.pop(context);
                              }
                            },
                            style: ElevatedButton.styleFrom(
                              backgroundColor: _accent,
                              foregroundColor: Colors.white,
                              shape: RoundedRectangleBorder(
                                borderRadius: BorderRadius.circular(12),
                              ),
                              elevation: 0,
                            ),
                            child: const Text(
                              '保存记录',
                              style: TextStyle(
                                fontSize: 16,
                                fontWeight: FontWeight.w600,
                              ),
                            ),
                          ),
                        ),
                      ],
                    ),
                  ),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildFormField({
    required String label,
    required String hint,
    required IconData icon,
    TextEditingController? controller,
    TextInputType? keyboardType,
    bool readOnly = false,
    VoidCallback? onTap,
  }) {
    return TextFormField(
      controller: controller,
      keyboardType: keyboardType,
      readOnly: readOnly,
      onTap: onTap,
      style: const TextStyle(color: _textPrimary, fontSize: 14),
      decoration: InputDecoration(
        labelText: label,
        hintText: hint,
        hintStyle: const TextStyle(color: Color(0xFF5A5A5A), fontSize: 13),
        labelStyle: const TextStyle(color: _textSecondary, fontSize: 12),
        prefixIcon: Icon(icon, color: _textSecondary, size: 18),
        filled: true,
        fillColor: const Color(0xFF242424),
        border: OutlineInputBorder(
          borderRadius: BorderRadius.circular(10),
          borderSide: BorderSide.none,
        ),
        focusedBorder: OutlineInputBorder(
          borderRadius: BorderRadius.circular(10),
          borderSide: const BorderSide(color: _accent, width: 1.5),
        ),
        contentPadding: const EdgeInsets.symmetric(
          horizontal: 16,
          vertical: 14,
        ),
      ),
    );
  }
}
