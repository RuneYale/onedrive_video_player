/// [INPUT]: depends on AppLayout, DesktopToolbarButton/DesktopIconButton, AuthState, AuthService, AppTheme, and Smartisan tokens
/// [OUTPUT]: provides DesktopLoginCard, AppMark, DeviceCodeTimerMixin, and DeviceCodeWell shared by LoginPage
/// [POS]: pages/desktop/ split desktop sign-in card and shared auth presentation widgets
/// [PROTOCOL]: Update this header on change, then check GEMINI.md
library;

import 'dart:async';

import 'package:material_ui/material_ui.dart';
import 'package:flutter/services.dart';
import 'package:url_launcher/url_launcher.dart';

import '../../core/layout/app_layout.dart';
import '../../core/services/auth_service.dart';
import '../../core/theme/app_theme.dart';
import '../../core/theme/smartisan_kit.dart';
import '../../core/widgets/desktop_widgets.dart';
import '../../core/widgets/smartisan_extras.dart';
import '../../core/widgets/states.dart';
import '../../providers/auth_provider.dart';

const loginFeatureHighlights = <(IconData, String)>[
  (SGlyphs.cloud, 'Stream directly from OneDrive'),
  (SGlyphs.history, 'Resume where you left off'),
  (SGlyphs.subtitles, 'External subtitle support'),
];

// ============================================================================
// 桌面端左右分栏登录卡片
// ============================================================================

class DesktopLoginCard extends StatelessWidget {
  const DesktopLoginCard({
    super.key,
    required this.auth,
    required this.onSignIn,
    required this.onCancelSignIn,
  });

  final AuthState auth;
  final VoidCallback onSignIn;
  final VoidCallback onCancelSignIn;

  @override
  Widget build(BuildContext context) {
    final p = context.sp;
    final radius = BorderRadius.circular(SRadii.dialog);

    return ConstrainedBox(
      constraints: const BoxConstraints(maxWidth: 820, minHeight: 420),
      child: Container(
        clipBehavior: Clip.antiAlias,
        decoration: BoxDecoration(
          color: p.card,
          borderRadius: radius,
          border: Border.all(color: p.border, width: SHair.md),
          boxShadow: p.cardShadow,
        ),
        child: IntrinsicHeight(
          child: Row(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Container(
                width: 300,
                padding: const EdgeInsets.all(28),
                decoration: BoxDecoration(
                  gradient: LinearGradient(
                    begin: Alignment.topLeft,
                    end: Alignment.bottomRight,
                    colors: [
                      Color.alphaBlend(
                        p.accent.withValues(alpha: p.isDark ? 0.16 : 0.08),
                        p.card,
                      ),
                      Color.alphaBlend(
                        p.accent.withValues(alpha: p.isDark ? 0.07 : 0.03),
                        p.page,
                      ),
                    ],
                  ),
                  border: Border(
                    right: BorderSide(color: p.border, width: SHair.md),
                  ),
                ),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  mainAxisAlignment: MainAxisAlignment.center,
                  children: [
                    const AppMark(size: 60, iconSize: 28),
                    const SizedBox(height: 18),
                    Text(
                      'OneDrive Video',
                      style: TextStyle(
                        fontSize: 20,
                        fontWeight: FontWeight.w700,
                        color: p.title,
                      ),
                    ),
                    const SizedBox(height: 8),
                    Text(
                      'Stream the videos stored in your OneDrive — browse libraries and play directly.',
                      style: TextStyle(
                        fontSize: 13,
                        height: 1.5,
                        color: p.subtitle,
                      ),
                    ),
                    const SizedBox(height: 24),
                    for (var i = 0; i < loginFeatureHighlights.length; i++) ...[
                      if (i > 0) const SizedBox(height: 12),
                      Row(
                        children: [
                          Container(
                            width: 26,
                            height: 26,
                            alignment: Alignment.center,
                            decoration: BoxDecoration(
                              color: p.blue100,
                              borderRadius: BorderRadius.circular(SRadii.md),
                            ),
                            child: Icon(
                              loginFeatureHighlights[i].$1,
                              size: 15,
                              color: p.accent,
                            ),
                          ),
                          const SizedBox(width: 10),
                          Expanded(
                            child: Text(
                              loginFeatureHighlights[i].$2,
                              style: TextStyle(fontSize: 13, color: p.body),
                            ),
                          ),
                        ],
                      ),
                    ],
                  ],
                ),
              ),
              Expanded(
                child: Padding(
                  padding: const EdgeInsets.all(32),
                  child: Center(
                    child: switch (auth) {
                      AuthInitial() || AuthRestoring() => const LoadingState(
                        label: 'Restoring your session…',
                      ),
                      AuthAuthenticating(:final deviceCode) =>
                        _DesktopDeviceCodePanel(
                          deviceCode: deviceCode,
                          onCancel: onCancelSignIn,
                        ),
                      AuthError(:final message) => ErrorState(
                        message: message,
                        onRetry: onSignIn,
                      ),
                      AuthUnauthenticated() => _DesktopSignInPanel(
                        onSignIn: onSignIn,
                      ),
                      Authenticated() => const SizedBox.shrink(),
                    },
                  ),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class _DesktopSignInPanel extends StatelessWidget {
  const _DesktopSignInPanel({required this.onSignIn});

  final VoidCallback onSignIn;

  @override
  Widget build(BuildContext context) {
    final p = context.sp;
    return ConstrainedBox(
      constraints: const BoxConstraints(maxWidth: 400),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(
            'Sign in to continue',
            style: TextStyle(
              fontSize: 18,
              fontWeight: FontWeight.w700,
              color: p.title,
            ),
          ),
          const SizedBox(height: 8),
          Text(
            'Connect your Microsoft account with device-code authentication in your browser.',
            style: TextStyle(fontSize: 13, height: 1.5, color: p.subtitle),
          ),
          const SizedBox(height: 24),
          _DesktopPrimarySignInButton(
            label: 'Sign in with Microsoft',
            onPressed: onSignIn,
          ),
          const SizedBox(height: 18),
          Row(
            children: [
              Icon(SGlyphs.shield, size: 15, color: p.subtitleOther),
              const SizedBox(width: 8),
              Expanded(
                child: Text(
                  AppLayout.isDesktopPlatform
                      ? 'Session tokens are encrypted locally with OS credential protection.'
                      : 'Session tokens are stored securely on this device.',
                  style: TextStyle(fontSize: 12, color: p.subtitleOther),
                ),
              ),
            ],
          ),
        ],
      ),
    );
  }
}

class _DesktopPrimarySignInButton extends StatefulWidget {
  const _DesktopPrimarySignInButton({
    required this.label,
    required this.onPressed,
  });

  final String label;
  final VoidCallback onPressed;

  @override
  State<_DesktopPrimarySignInButton> createState() =>
      _DesktopPrimarySignInButtonState();
}

class _DesktopPrimarySignInButtonState
    extends State<_DesktopPrimarySignInButton> {
  bool _hovered = false;
  bool _pressed = false;

  @override
  Widget build(BuildContext context) {
    final p = context.sp;
    return MouseRegion(
      cursor: SystemMouseCursors.click,
      onEnter: (_) => setState(() => _hovered = true),
      onExit: (_) => setState(() {
        _hovered = false;
        _pressed = false;
      }),
      child: GestureDetector(
        behavior: HitTestBehavior.opaque,
        onTapDown: (_) => setState(() => _pressed = true),
        onTapUp: (_) => setState(() => _pressed = false),
        onTapCancel: () => setState(() => _pressed = false),
        onTap: widget.onPressed,
        child: AnimatedContainer(
          duration: const Duration(milliseconds: 110),
          height: 42,
          padding: const EdgeInsets.symmetric(horizontal: 20),
          decoration: BoxDecoration(
            color: _pressed
                ? p.accentPressed
                : _hovered
                ? p.accent.withValues(alpha: 0.92)
                : p.accent,
            borderRadius: BorderRadius.circular(SRadii.sheetButton),
            border: Border.all(color: p.accentBorder, width: SHair.md),
            boxShadow: p.buttonShadow,
          ),
          child: Row(
            mainAxisSize: MainAxisSize.min,
            mainAxisAlignment: MainAxisAlignment.center,
            children: [
              const Icon(SGlyphs.user, size: 17, color: Colors.white),
              const SizedBox(width: 8),
              Flexible(
                child: Text(
                  widget.label,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: const TextStyle(
                    fontSize: 14,
                    fontWeight: FontWeight.w600,
                    color: Colors.white,
                  ),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class _DesktopDeviceCodePanel extends StatefulWidget {
  const _DesktopDeviceCodePanel({
    required this.deviceCode,
    required this.onCancel,
  });

  final DeviceCodeResponse deviceCode;
  final VoidCallback onCancel;

  @override
  State<_DesktopDeviceCodePanel> createState() =>
      _DesktopDeviceCodePanelState();
}

class _DesktopDeviceCodePanelState extends State<_DesktopDeviceCodePanel>
    with DeviceCodeTimerMixin {
  @override
  DeviceCodeResponse get deviceCode => widget.deviceCode;

  @override
  void initState() {
    super.initState();
    initDeviceCodeTimer();
  }

  @override
  void dispose() {
    disposeDeviceCodeTimer();
    super.dispose();
  }

  Future<void> _copyAndOpen() async {
    await copyCode();
    unawaited(
      launchUrl(
        Uri.parse(widget.deviceCode.verificationUri),
        mode: LaunchMode.externalApplication,
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final p = context.sp;
    final dc = widget.deviceCode;
    return ConstrainedBox(
      constraints: const BoxConstraints(maxWidth: 390),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Text(
            'Sign in to Microsoft',
            style: TextStyle(
              fontSize: 18,
              fontWeight: FontWeight.w700,
              color: p.title,
            ),
          ),
          const SizedBox(height: 6),
          Text(
            'Copy the code below and enter it on ${dc.verificationUri}.',
            style: TextStyle(fontSize: 13, height: 1.45, color: p.subtitle),
          ),
          const SizedBox(height: 16),
          DeviceCodeWell(
            code: dc.userCode,
            copied: copied,
            onCopy: () => unawaited(copyCode()),
            desktop: true,
          ),
          const SizedBox(height: 14),
          Wrap(
            spacing: 10,
            runSpacing: 8,
            crossAxisAlignment: WrapCrossAlignment.center,
            children: [
              DesktopToolbarButton(
                icon: SGlyphs.openExternal,
                label: copied
                    ? 'Copied! Opening browser…'
                    : 'Copy code & Open browser',
                primary: true,
                onTap: () => unawaited(_copyAndOpen()),
              ),
              DesktopToolbarButton(
                label: 'Cancel',
                onTap: widget.onCancel,
              ),
            ],
          ),
          const SizedBox(height: 16),
          Row(
            children: [
              SizedBox(
                width: 14,
                height: 14,
                child: CircularProgressIndicator(
                  strokeWidth: 2,
                  color: p.accent,
                  backgroundColor: p.divider,
                ),
              ),
              const SizedBox(width: 8),
              Expanded(
                child: Text(
                  'Waiting for sign-in…',
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: TextStyle(fontSize: 12, color: p.subtitle),
                ),
              ),
              const SizedBox(width: 8),
              Icon(SGlyphs.timer, size: 13, color: p.subtitleOther),
              const SizedBox(width: 4),
              Text(
                remainingLabel,
                style: TextStyle(
                  fontSize: 12,
                  color: p.subtitle,
                  fontFeatures: AppTheme.tabularFigures,
                ),
              ),
            ],
          ),
        ],
      ),
    );
  }
}

// ============================================================================
// 双端共用的应用徽标、倒计时 Mixin 与设备码槽位
// ============================================================================

/// 蓝色倒角应用徽标。
class AppMark extends StatelessWidget {
  const AppMark({super.key, this.size = 76, this.iconSize = 34});

  final double size;
  final double iconSize;

  @override
  Widget build(BuildContext context) {
    final p = context.sp;
    return Container(
      width: size,
      height: size,
      alignment: Alignment.center,
      decoration: BoxDecoration(
        gradient: p.primary,
        borderRadius: BorderRadius.circular(SRadii.sheet),
        border: Border.all(color: p.accentBorder, width: SHair.md),
        boxShadow: p.buttonShadow,
      ),
      child: Padding(
        padding: const EdgeInsets.only(left: 3),
        child: Icon(SGlyphs.play, size: iconSize, color: Colors.white),
      ),
    );
  }
}

mixin DeviceCodeTimerMixin<T extends StatefulWidget> on State<T> {
  DeviceCodeResponse get deviceCode;

  late int remaining;
  Timer? _timer;
  bool copied = false;

  void initDeviceCodeTimer() {
    remaining = deviceCode.expiresIn;
    _timer = Timer.periodic(const Duration(seconds: 1), (_) {
      if (!mounted) return;
      if (remaining <= 0) {
        _timer?.cancel();
        return;
      }
      setState(() => remaining--);
    });
  }

  void disposeDeviceCodeTimer() {
    _timer?.cancel();
  }

  String get remainingLabel {
    final m = (remaining ~/ 60).toString().padLeft(2, '0');
    final s = (remaining % 60).toString().padLeft(2, '0');
    return '$m:$s';
  }

  Future<void> copyCode() async {
    await Clipboard.setData(ClipboardData(text: deviceCode.userCode));
    if (!mounted) return;
    setState(() => copied = true);
    Future.delayed(const Duration(seconds: 2), () {
      if (mounted) setState(() => copied = false);
    });
  }
}

class DeviceCodeWell extends StatelessWidget {
  const DeviceCodeWell({
    super.key,
    required this.code,
    required this.copied,
    required this.onCopy,
    this.desktop = false,
  });

  final String code;
  final bool copied;
  final VoidCallback onCopy;
  final bool desktop;

  @override
  Widget build(BuildContext context) {
    final p = context.sp;
    final radius = BorderRadius.circular(SRadii.md);
    return SInsetShadow(
      shadows: p.insetWellShadow,
      borderRadius: radius,
      child: Container(
        padding: EdgeInsets.fromLTRB(
          16,
          desktop ? 10 : 14,
          10,
          desktop ? 10 : 14,
        ),
        decoration: BoxDecoration(
          color: p.card,
          borderRadius: radius,
          border: Border.all(color: p.border, width: SHair.md),
        ),
        child: Row(
          children: [
            Expanded(
              child: SelectableText(
                code,
                style: TextStyle(
                  fontSize: desktop ? 26 : 30,
                  letterSpacing: desktop ? 4 : 5,
                  fontWeight: FontWeight.w700,
                  color: p.title,
                  fontFeatures: AppTheme.tabularFigures,
                ),
              ),
            ),
            if (desktop)
              DesktopIconButton(
                icon: copied ? SGlyphs.check : SGlyphs.copy,
                size: 18,
                color: copied ? p.accent : p.icon,
                tooltip: copied ? 'Copied' : 'Copy code',
                onTap: onCopy,
              )
            else
              SBarGlyphButton(
                icon: copied ? SGlyphs.check : SGlyphs.copy,
                size: 20,
                color: copied ? p.accent : p.icon,
                onTap: onCopy,
              ),
          ],
        ),
      ),
    );
  }
}
