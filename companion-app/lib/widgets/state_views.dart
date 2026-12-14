import 'dart:async';
import 'dart:io';

import 'package:firebase_core/firebase_core.dart';
import 'package:flutter/material.dart';

import '../theme/app_theme.dart';

/// One-line, human explanation for an exception. The raw text is never shown
/// as the message (it goes in the expandable "详情" of [ErrorView]).
String friendlyError(Object? error) {
  if (error is FirebaseException) {
    switch (error.code) {
      case 'permission-denied':
        return '没有权限读取，请重新登录或联系管理员';
      case 'unavailable':
      case 'network-request-failed':
      case 'deadline-exceeded':
        return '网络不太好，连不上服务器';
      case 'unauthenticated':
        return '登录已过期，请重新登录';
      case 'resource-exhausted':
        return '今天的用量用完了，稍后再试';
    }
    return '服务器暂时有问题，稍后再试';
  }
  if (error is SocketException || error is TimeoutException) {
    return '网络不太好，连不上服务器';
  }
  if (error is HttpException) return '服务器没有回应，稍后再试';
  return '出了点问题，请稍后再试';
}

/// Spinner while the first data is on its way.
class LoadingView extends StatelessWidget {
  const LoadingView({super.key, this.label});

  final String? label;

  @override
  Widget build(BuildContext context) {
    return Center(
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          const SizedBox(
            width: 28,
            height: 28,
            child: CircularProgressIndicator(strokeWidth: 3),
          ),
          if (label != null) ...[
            const SizedBox(height: 12),
            Text(label!, style: Theme.of(context).textTheme.bodyMedium),
          ],
        ],
      ),
    );
  }
}

/// Pulsing grey placeholder cards, for list pages.
class SkeletonList extends StatefulWidget {
  const SkeletonList({super.key, this.count = 4, this.itemHeight = 92});

  final int count;
  final double itemHeight;

  @override
  State<SkeletonList> createState() => _SkeletonListState();
}

class _SkeletonListState extends State<SkeletonList>
    with SingleTickerProviderStateMixin {
  late final AnimationController _anim = AnimationController(
    vsync: this,
    duration: const Duration(milliseconds: 1100),
  )..repeat(reverse: true);

  @override
  void dispose() {
    _anim.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final c = context.appColors;
    return IgnorePointer(
      child: AnimatedBuilder(
        animation: _anim,
        builder: (context, _) {
          final fill = Color.lerp(c.glass, c.cardAlt, _anim.value)!;
          return ListView.builder(
            physics: const NeverScrollableScrollPhysics(),
            padding: const EdgeInsets.fromLTRB(16, 16, 16, 16),
            itemCount: widget.count,
            itemBuilder: (_, __) => Container(
              height: widget.itemHeight,
              margin: const EdgeInsets.only(bottom: 10),
              decoration: BoxDecoration(
                color: fill,
                borderRadius: BorderRadius.circular(16),
                border: Border.all(color: c.border),
              ),
            ),
          );
        },
      ),
    );
  }
}

/// "Nothing here yet": an icon, one sentence, optionally a button.
class EmptyView extends StatelessWidget {
  const EmptyView({
    super.key,
    required this.icon,
    required this.message,
    this.title,
    this.actionLabel,
    this.onAction,
  });

  final IconData icon;
  final String? title;
  final String message;
  final String? actionLabel;
  final VoidCallback? onAction;

  @override
  Widget build(BuildContext context) {
    final c = context.appColors;
    return Center(
      child: Padding(
        padding: const EdgeInsets.symmetric(horizontal: 32),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Icon(icon, size: 44, color: c.subtle),
            const SizedBox(height: 12),
            if (title != null) ...[
              Text(title!,
                  textAlign: TextAlign.center,
                  style: Theme.of(context).textTheme.titleMedium),
              const SizedBox(height: 6),
            ],
            Text(message,
                textAlign: TextAlign.center,
                style: TextStyle(color: c.muted, fontSize: 13, height: 1.4)),
            if (actionLabel != null && onAction != null) ...[
              const SizedBox(height: 16),
              OutlinedButton(onPressed: onAction, child: Text(actionLabel!)),
            ],
          ],
        ),
      ),
    );
  }
}

/// Something failed: a human sentence, a 「重试」 button and the technical
/// text tucked away behind 「详情」.
class ErrorView extends StatefulWidget {
  const ErrorView({
    super.key,
    this.error,
    this.message,
    this.onRetry,
  });

  /// The caught exception / stream error (used for the sentence and details).
  final Object? error;

  /// Overrides the sentence derived from [error].
  final String? message;
  final VoidCallback? onRetry;

  @override
  State<ErrorView> createState() => _ErrorViewState();
}

class _ErrorViewState extends State<ErrorView> {
  bool _showDetails = false;

  @override
  Widget build(BuildContext context) {
    final c = context.appColors;
    final sentence = widget.message ?? friendlyError(widget.error);
    final raw = widget.error?.toString() ?? '';
    return Center(
      child: Padding(
        padding: const EdgeInsets.symmetric(horizontal: 32),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Icon(Icons.cloud_off_outlined, size: 44, color: c.subtle),
            const SizedBox(height: 12),
            Text(sentence,
                textAlign: TextAlign.center,
                style: Theme.of(context).textTheme.titleMedium),
            if (widget.onRetry != null) ...[
              const SizedBox(height: 16),
              OutlinedButton.icon(
                onPressed: widget.onRetry,
                icon: const Icon(Icons.refresh, size: 18),
                label: const Text('重试'),
              ),
            ],
            if (raw.isNotEmpty) ...[
              const SizedBox(height: 4),
              TextButton(
                onPressed: () => setState(() => _showDetails = !_showDetails),
                child: Text(_showDetails ? '收起详情' : '详情',
                    style: TextStyle(color: c.muted, fontSize: 12)),
              ),
              if (_showDetails)
                Container(
                  width: double.infinity,
                  padding: const EdgeInsets.all(10),
                  decoration: BoxDecoration(
                    color: c.cardAlt,
                    borderRadius: BorderRadius.circular(10),
                  ),
                  child: SelectableText(raw,
                      style: TextStyle(color: c.muted, fontSize: 11)),
                ),
            ],
          ],
        ),
      ),
    );
  }
}

/// A one-line status strip (car offline, slow network...) in a coloured pill.
class StatusHint extends StatelessWidget {
  const StatusHint({
    super.key,
    required this.text,
    this.icon = Icons.info_outline,
    this.color,
  });

  final String text;
  final IconData icon;
  final Color? color;

  @override
  Widget build(BuildContext context) {
    final col = color ?? context.appColors.muted;
    return Row(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Padding(
          padding: const EdgeInsets.only(top: 1),
          child: Icon(icon, size: 15, color: col),
        ),
        const SizedBox(width: 6),
        Expanded(
          child: Text(text, style: TextStyle(color: col, fontSize: 12.5)),
        ),
      ],
    );
  }
}
