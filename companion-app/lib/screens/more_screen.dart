import 'package:flutter/material.dart';

/// 占位页：真正的「更多」由另一个助手实现并覆盖这个文件。
class MoreScreen extends StatelessWidget {
  const MoreScreen({super.key});

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('更多')),
      body: const SizedBox.expand(),
    );
  }
}
