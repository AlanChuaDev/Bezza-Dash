import 'package:flutter/material.dart';

/// SendDestinationScreen — lets the user search for a place and push
/// the destination to the in-car head unit via Firestore.
class SendDestinationScreen extends StatefulWidget {
  const SendDestinationScreen({super.key});

  @override
  State<SendDestinationScreen> createState() => _SendDestinationScreenState();
}

class _SendDestinationScreenState extends State<SendDestinationScreen> {
  final TextEditingController _searchController = TextEditingController();
  bool _isSending = false;
  String? _selectedDestination;

  final List<Map<String, String>> _recentDestinations = [
    {'name': '家', 'address': 'Jalan Ampang, Kuala Lumpur'},
    {'name': '公司', 'address': 'Menara Maxis, KLCC'},
    {'name': 'KLCC', 'address': 'Kuala Lumpur City Centre'},
  ];

  @override
  void dispose() {
    _searchController.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('发送目的地')),
      body: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            _buildSearchBar(),
            const SizedBox(height: 24),
            Text(
              '最近目的地',
              style: Theme.of(context).textTheme.titleMedium,
            ),
            const SizedBox(height: 12),
            Expanded(child: _buildRecentList()),
            if (_selectedDestination != null) ...[
              const SizedBox(height: 16),
              _buildSendButton(),
            ],
          ],
        ),
      ),
    );
  }

  Widget _buildSearchBar() {
    return TextField(
      controller: _searchController,
      style: const TextStyle(color: Colors.white),
      decoration: InputDecoration(
        hintText: '搜索地点...',
        hintStyle: const TextStyle(color: Color(0xFF666666)),
        prefixIcon: const Icon(Icons.search, color: Color(0xFF666666)),
        filled: true,
        fillColor: const Color(0xFF1A1A1A),
        border: OutlineInputBorder(
          borderRadius: BorderRadius.circular(14),
          borderSide: const BorderSide(color: Color(0xFF2A2A2A)),
        ),
        enabledBorder: OutlineInputBorder(
          borderRadius: BorderRadius.circular(14),
          borderSide: const BorderSide(color: Color(0xFF2A2A2A)),
        ),
        focusedBorder: OutlineInputBorder(
          borderRadius: BorderRadius.circular(14),
          borderSide: const BorderSide(color: Color(0xFFFF6B35)),
        ),
      ),
    );
  }

  Widget _buildRecentList() {
    return ListView.separated(
      itemCount: _recentDestinations.length,
      separatorBuilder: (_, __) => const Divider(color: Color(0xFF2A2A2A)),
      itemBuilder: (context, index) {
        final dest = _recentDestinations[index];
        final isSelected = _selectedDestination == dest['address'];
        return ListTile(
          leading: Container(
            width: 40,
            height: 40,
            decoration: BoxDecoration(
              color: isSelected
                  ? const Color(0xFFFF6B35).withOpacity(0.15)
                  : const Color(0xFF242424),
              borderRadius: BorderRadius.circular(10),
            ),
            child: Icon(
              Icons.place_outlined,
              color: isSelected
                  ? const Color(0xFFFF6B35)
                  : const Color(0xFF666666),
            ),
          ),
          title: Text(
            dest['name']!,
            style: Theme.of(context).textTheme.titleMedium?.copyWith(
                  color: isSelected ? const Color(0xFFFF6B35) : Colors.white,
                ),
          ),
          subtitle: Text(
            dest['address']!,
            style: Theme.of(context).textTheme.bodyMedium,
          ),
          onTap: () {
            setState(() => _selectedDestination = dest['address']);
          },
        );
      },
    );
  }

  Widget _buildSendButton() {
    return SizedBox(
      width: double.infinity,
      child: ElevatedButton.icon(
        onPressed: _isSending ? null : _sendToCarUnit,
        icon: _isSending
            ? const SizedBox(
                width: 18,
                height: 18,
                child: CircularProgressIndicator(
                  strokeWidth: 2,
                  color: Colors.white,
                ),
              )
            : const Icon(Icons.send),
        label: Text(_isSending ? '发送中...' : '发送到车机'),
      ),
    );
  }

  Future<void> _sendToCarUnit() async {
    if (_selectedDestination == null) return;
    setState(() => _isSending = true);
    // TODO: write destination to Firestore shared document
    await Future.delayed(const Duration(seconds: 1)); // Placeholder
    setState(() => _isSending = false);
    if (mounted) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('目的地已发送到车机')),
      );
    }
  }
}
