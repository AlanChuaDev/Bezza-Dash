import 'package:flutter/material.dart';
import '../theme/app_theme.dart';
import 'package:flutter/services.dart';
import 'package:provider/provider.dart';
import '../services/firestore_service.dart';
import '../theme/glass.dart';

/// Enter the 6-digit code shown on the head unit to link it to this account.
class ConnectCarScreen extends StatefulWidget {
  const ConnectCarScreen({super.key});

  @override
  State<ConnectCarScreen> createState() => _ConnectCarScreenState();
}

class _ConnectCarScreenState extends State<ConnectCarScreen> {
  final _ctrl = TextEditingController();
  bool _busy = false;
  bool _done = false;
  String? _error;

  @override
  void dispose() {
    _ctrl.dispose();
    super.dispose();
  }

  Future<void> _connect() async {
    final code = _ctrl.text.trim();
    if (code.length != 6) {
      setState(() => _error = '请输入 6 位数字');
      return;
    }
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      await context.read<FirestoreService>().pairCar(code);
      if (mounted) setState(() => _done = true);
    } on PairingException catch (e) {
      if (mounted) setState(() => _error = e.message);
    } catch (_) {
      if (mounted) setState(() => _error = '网络不太好，连不上，请检查网络后再试');
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return AuroraScaffold(
      appBar: AppBar(title: const Text('连接车机')),
      body: Padding(
        padding: const EdgeInsets.all(24),
        child: _done ? _success(theme) : _form(theme),
      ),
    );
  }

  Widget _success(ThemeData theme) {
    return Column(
      mainAxisAlignment: MainAxisAlignment.center,
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Icon(Icons.check_circle, size: 72, color: context.appColors.success),
        const SizedBox(height: 20),
        Text('已连接车机',
            style: theme.textTheme.headlineMedium, textAlign: TextAlign.center),
        const SizedBox(height: 8),
        Text('车机屏幕上会显示「已连接」，位置和胎压很快就会同步过来',
            style: theme.textTheme.bodyMedium, textAlign: TextAlign.center),
        const SizedBox(height: 32),
        ElevatedButton(
          onPressed: () => Navigator.pop(context),
          child: const Text('完成'),
        ),
      ],
    );
  }

  Widget _form(ThemeData theme) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Text('在车机上点顶部的「登录」，屏幕会显示 6 位配对码，把它输入到下面。',
            style: theme.textTheme.bodyMedium),
        const SizedBox(height: 28),
        TextField(
          controller: _ctrl,
          autofocus: true,
          keyboardType: TextInputType.number,
          textAlign: TextAlign.center,
          maxLength: 6,
          inputFormatters: [FilteringTextInputFormatter.digitsOnly],
          style: const TextStyle(
              fontSize: 36, fontWeight: FontWeight.w700, letterSpacing: 8),
          decoration: InputDecoration(
            counterText: '',
            hintText: '000000',
            filled: true,
            fillColor: context.appColors.glass,
            border: OutlineInputBorder(
              borderRadius: BorderRadius.circular(16),
              borderSide: BorderSide(color: context.appColors.border),
            ),
            enabledBorder: OutlineInputBorder(
              borderRadius: BorderRadius.circular(16),
              borderSide: BorderSide(color: context.appColors.border),
            ),
            focusedBorder: OutlineInputBorder(
              borderRadius: BorderRadius.circular(16),
              borderSide: BorderSide(color: context.appColors.accent),
            ),
          ),
          onSubmitted: (_) => _busy ? null : _connect(),
        ),
        if (_error != null)
          Padding(
            padding: const EdgeInsets.only(top: 16),
            child: Text(_error!,
                style: TextStyle(color: context.appColors.danger),
                textAlign: TextAlign.center),
          ),
        const SizedBox(height: 24),
        ElevatedButton(
          onPressed: _busy ? null : _connect,
          child: _busy
              ? const SizedBox(
                  height: 20,
                  width: 20,
                  child: CircularProgressIndicator(strokeWidth: 2))
              : const Text('连接'),
        ),
      ],
    );
  }
}
