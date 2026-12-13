import 'package:flutter/material.dart';
import '../models/fuel_record.dart';

/// FuelRecordScreen — log and review fuel fill-up history,
/// track cost per litre and average fuel economy.
class FuelRecordScreen extends StatefulWidget {
  const FuelRecordScreen({super.key});

  @override
  State<FuelRecordScreen> createState() => _FuelRecordScreenState();
}

class _FuelRecordScreenState extends State<FuelRecordScreen> {
  // Placeholder data; will be replaced by Firestore stream
  final List<FuelRecord> _records = [
    FuelRecord(
      id: '1',
      date: DateTime(2026, 12, 10),
      litresFilled: 30.0,
      pricePerLitre: 2.05,
      odometerKm: 42350,
      station: 'Petron SS2',
    ),
    FuelRecord(
      id: '2',
      date: DateTime(2026, 11, 28),
      litresFilled: 28.5,
      pricePerLitre: 2.05,
      odometerKm: 41980,
      station: 'Shell Puchong',
    ),
  ];

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('加油记录')),
      floatingActionButton: FloatingActionButton(
        onPressed: _showAddRecordSheet,
        backgroundColor: const Color(0xFFFF6B35),
        child: const Icon(Icons.add, color: Colors.white),
      ),
      body: Column(
        children: [
          _buildEconomyCard(context),
          Expanded(
            child: ListView.builder(
              padding: const EdgeInsets.fromLTRB(16, 8, 16, 80),
              itemCount: _records.length,
              itemBuilder: (context, index) =>
                  _FuelCard(record: _records[index]),
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildEconomyCard(BuildContext context) {
    final totalSpent = _records.fold(
        0.0, (s, r) => s + r.litresFilled * r.pricePerLitre);
    final avgPricePer100Km = _records.isNotEmpty ? 7.2 : 0.0; // placeholder

    return Container(
      margin: const EdgeInsets.all(16),
      padding: const EdgeInsets.all(20),
      decoration: BoxDecoration(
        gradient: const LinearGradient(
          colors: [Color(0xFF1A1A1A), Color(0xFF242424)],
          begin: Alignment.topLeft,
          end: Alignment.bottomRight,
        ),
        borderRadius: BorderRadius.circular(20),
        border: Border.all(color: const Color(0xFF2A2A2A)),
      ),
      child: Row(
        mainAxisAlignment: MainAxisAlignment.spaceAround,
        children: [
          _StatCell(
            label: '本月花费',
            value: 'RM ${totalSpent.toStringAsFixed(2)}',
          ),
          _StatCell(
            label: '平均油耗',
            value: '${avgPricePer100Km.toStringAsFixed(1)} L/100km',
          ),
        ],
      ),
    );
  }

  void _showAddRecordSheet() {
    showModalBottomSheet(
      context: context,
      backgroundColor: const Color(0xFF1A1A1A),
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(24)),
      ),
      builder: (_) => const _AddFuelRecordSheet(),
    );
  }
}

class _FuelCard extends StatelessWidget {
  final FuelRecord record;

  const _FuelCard({required this.record});

  @override
  Widget build(BuildContext context) {
    final totalCost = record.litresFilled * record.pricePerLitre;
    return Card(
      margin: const EdgeInsets.only(bottom: 10),
      child: ListTile(
        contentPadding: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
        leading: Container(
          width: 44,
          height: 44,
          decoration: BoxDecoration(
            color: const Color(0xFFFF6B35).withOpacity(0.1),
            borderRadius: BorderRadius.circular(12),
          ),
          child: const Icon(
            Icons.local_gas_station,
            color: Color(0xFFFF6B35),
          ),
        ),
        title: Text(
          record.station,
          style: Theme.of(context).textTheme.titleMedium,
        ),
        subtitle: Text(
          '${record.litresFilled.toStringAsFixed(1)} L · '
          'RM ${record.pricePerLitre.toStringAsFixed(2)}/L · '
          '${record.odometerKm} km',
          style: Theme.of(context).textTheme.bodyMedium,
        ),
        trailing: Column(
          mainAxisAlignment: MainAxisAlignment.center,
          crossAxisAlignment: CrossAxisAlignment.end,
          children: [
            Text(
              'RM ${totalCost.toStringAsFixed(2)}',
              style: const TextStyle(
                color: Color(0xFFFF6B35),
                fontWeight: FontWeight.w700,
                fontSize: 15,
              ),
            ),
            Text(
              _formatDate(record.date),
              style: Theme.of(context).textTheme.bodyMedium,
            ),
          ],
        ),
      ),
    );
  }

  String _formatDate(DateTime date) =>
      '${date.month}/${date.day}/${date.year}';
}

class _AddFuelRecordSheet extends StatefulWidget {
  const _AddFuelRecordSheet();

  @override
  State<_AddFuelRecordSheet> createState() => _AddFuelRecordSheetState();
}

class _AddFuelRecordSheetState extends State<_AddFuelRecordSheet> {
  final _litresController = TextEditingController();
  final _priceController = TextEditingController();
  final _odometerController = TextEditingController();
  final _stationController = TextEditingController();

  @override
  void dispose() {
    _litresController.dispose();
    _priceController.dispose();
    _odometerController.dispose();
    _stationController.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: EdgeInsets.only(
        bottom: MediaQuery.of(context).viewInsets.bottom + 24,
        left: 24,
        right: 24,
        top: 24,
      ),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text('添加加油记录',
              style: Theme.of(context).textTheme.headlineMedium),
          const SizedBox(height: 20),
          _field(_stationController, '加油站名称', Icons.store_outlined),
          const SizedBox(height: 12),
          Row(
            children: [
              Expanded(
                  child:
                      _field(_litresController, '升数 (L)', Icons.opacity)),
              const SizedBox(width: 12),
              Expanded(
                  child:
                      _field(_priceController, '单价 (RM/L)', Icons.payments_outlined)),
            ],
          ),
          const SizedBox(height: 12),
          _field(_odometerController, '里程表 (km)', Icons.speed),
          const SizedBox(height: 20),
          SizedBox(
            width: double.infinity,
            child: ElevatedButton(
              onPressed: _save,
              child: const Text('保存'),
            ),
          ),
        ],
      ),
    );
  }

  Widget _field(
      TextEditingController ctrl, String hint, IconData icon) {
    return TextField(
      controller: ctrl,
      style: const TextStyle(color: Colors.white),
      keyboardType: TextInputType.number,
      decoration: InputDecoration(
        hintText: hint,
        hintStyle: const TextStyle(color: Color(0xFF666666)),
        prefixIcon: Icon(icon, color: const Color(0xFF666666), size: 20),
        filled: true,
        fillColor: const Color(0xFF242424),
        border: OutlineInputBorder(
          borderRadius: BorderRadius.circular(12),
          borderSide: BorderSide.none,
        ),
      ),
    );
  }

  void _save() {
    // TODO: save FuelRecord to Firestore
    Navigator.pop(context);
  }
}

class _StatCell extends StatelessWidget {
  final String label;
  final String value;

  const _StatCell({required this.label, required this.value});

  @override
  Widget build(BuildContext context) {
    return Column(
      children: [
        Text(
          value,
          style: const TextStyle(
            color: Color(0xFFFF6B35),
            fontSize: 16,
            fontWeight: FontWeight.w700,
          ),
        ),
        const SizedBox(height: 4),
        Text(label, style: Theme.of(context).textTheme.bodyMedium),
      ],
    );
  }
}
