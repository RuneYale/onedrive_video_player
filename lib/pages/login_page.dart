/// [INPUT]: depends on AppLayout, DesktopLoginCard, AuthService, AppTheme, and authProvider
/// [OUTPUT]: provides LoginPage adaptive sign-in and Microsoft device-code screen
/// [POS]: pages/ authentication entry point delegating desktop layout to DesktopLoginCard
/// [PROTOCOL]: Update this header on change, then check GEMINI.md
library;

import 'dart:async';

import 'package:material_ui/material_ui.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:url_launcher/url_launcher.dart';

import '../core/layout/app_layout.dart';
import '../core/services/auth_service.dart';
import '../core/theme/app_theme.dart';
import '../core/theme/smartisan_kit.dart';
import '../core/widgets/smartisan_extras.dart';
import '../core/widgets/states.dart';
import '../providers/auth_provider.dart';
import 'desktop/desktop_login_view.dart';

class LoginPage extends ConsumerWidget {
  const LoginPage({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final auth = ref.watch(authProvider);
    final notifier = ref.read(authProvider.notifier);

    if (AppLayout.useDesktopLayout(context)) {
      return Scaffold(
        backgroundColor: context.sp.page,
        body: Center(
          child: SingleChildScrollView(
            padding: const EdgeInsets.all(32),
            child: DesktopLoginCard(
              auth: auth,
              onSignIn: notifier.signIn,
              onCancelSignIn: notifier.cancelSignIn,
            ),
          ),
        ),
      );
    }

    return Scaffold(
      backgroundColor: context.sp.page,
      body: SafeArea(
        child: Center(
          child: SingleChildScrollView(
            child: ConstrainedBox(
              constraints: const BoxConstraints(maxWidth: 432),
              child: Padding(
                padding: const EdgeInsets.all(24),
                child: switch (auth) {
                  AuthInitial() || AuthRestoring() => const LoadingState(
                    label: 'Restoring your session…',
                  ),
                  AuthAuthenticating(:final deviceCode) => _DeviceCodeView(
                    deviceCode: deviceCode,
                    onCancel: notifier.cancelSignIn,
                  ),
                  AuthError(:final message) => ErrorState(
                    message: message,
                    onRetry: notifier.signIn,
                  ),
                  AuthUnauthenticated() => _SignInView(
                    onSignIn: notifier.signIn,
                  ),
                  Authenticated() => const SizedBox.shrink(),
                },
              ),
            ),
          ),
        ),
      ),
    );
  }
}

// ============================================================================
// 移动端登录视图（保持 Smartisan 原生布局）
// ============================================================================

class _SignInView extends StatelessWidget {
  const _SignInView({required this.onSignIn});

  final VoidCallback onSignIn;

  @override
  Widget build(BuildContext context) {
    final p = context.sp;
    return Column(
      mainAxisSize: MainAxisSize.min,
      children: [
        const AppMark(),
        const SizedBox(height: 18),
        Text(
          'OneDrive Video',
          textAlign: TextAlign.center,
          style: TextStyle(
            fontSize: 18,
            fontWeight: FontWeight.w700,
            color: p.titleOther,
          ),
        ),
        const SizedBox(height: 6),
        Text(
          'Stream the videos stored in your OneDrive — sign in to browse and play.',
          textAlign: TextAlign.center,
          style: TextStyle(fontSize: 14, height: 1.5, color: p.body),
        ),
        const SizedBox(height: 24),
        SCard(
          maxWidth: 432,
          child: Column(
            children: [
              for (var i = 0; i < loginFeatureHighlights.length; i++) ...[
                if (i > 0) const SDivider(),
                Padding(
                  padding: const EdgeInsets.symmetric(
                    horizontal: 16,
                    vertical: 13,
                  ),
                  child: Row(
                    children: [
                      Icon(
                        loginFeatureHighlights[i].$1,
                        size: 20,
                        color: p.accent,
                      ),
                      const SizedBox(width: 14),
                      Expanded(
                        child: Text(
                          loginFeatureHighlights[i].$2,
                          style: TextStyle(fontSize: 14, color: p.title),
                        ),
                      ),
                    ],
                  ),
                ),
              ],
            ],
          ),
        ),
        const SizedBox(height: 24),
        SButton('Sign in with Microsoft', onPressed: onSignIn),
      ],
    );
  }
}

class _DeviceCodeView extends StatefulWidget {
  const _DeviceCodeView({required this.deviceCode, required this.onCancel});

  final DeviceCodeResponse deviceCode;
  final VoidCallback onCancel;

  @override
  State<_DeviceCodeView> createState() => _DeviceCodeViewState();
}

class _DeviceCodeViewState extends State<_DeviceCodeView>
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
    return Column(
      mainAxisSize: MainAxisSize.min,
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Text(
          'Sign in to Microsoft',
          textAlign: TextAlign.center,
          style: TextStyle(
            fontSize: 18,
            fontWeight: FontWeight.w700,
            color: p.titleOther,
          ),
        ),
        const SizedBox(height: 6),
        Text(
          'Enter this code on any device to securely sign in.',
          textAlign: TextAlign.center,
          style: TextStyle(fontSize: 14, height: 1.5, color: p.body),
        ),
        const SizedBox(height: 20),
        SCard(
          maxWidth: 432,
          child: Padding(
            padding: const EdgeInsets.fromLTRB(16, 16, 16, 18),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                _Step(
                  index: 1,
                  text: 'Open the sign-in page',
                  trailing: SButton(
                    'Open',
                    kind: SButtonKind.small,
                    expand: false,
                    onPressed: () => unawaited(
                      launchUrl(
                        Uri.parse(dc.verificationUri),
                        mode: LaunchMode.externalApplication,
                      ),
                    ),
                  ),
                ),
                Padding(
                  padding: const EdgeInsets.only(left: 34, top: 6),
                  child: Text(
                    dc.verificationUri,
                    style: TextStyle(fontSize: 12, color: p.subtitle),
                  ),
                ),
                const SizedBox(height: 18),
                const _Step(index: 2, text: 'Enter this code'),
                const SizedBox(height: 10),
                DeviceCodeWell(
                  code: dc.userCode,
                  copied: copied,
                  onCopy: () => unawaited(copyCode()),
                ),
                const SizedBox(height: 12),
                Row(
                  mainAxisAlignment: MainAxisAlignment.center,
                  children: [
                    Icon(SGlyphs.timer, size: 14, color: p.subtitleOther),
                    const SizedBox(width: 6),
                    Text(
                      'Code expires in $remainingLabel',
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
          ),
        ),
        const SizedBox(height: 16),
        Row(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            SizedBox(
              width: 16,
              height: 16,
              child: CircularProgressIndicator(
                strokeWidth: 2,
                color: p.accent,
                backgroundColor: p.divider,
              ),
            ),
            const SizedBox(width: 10),
            Text(
              'Waiting for you to sign in…',
              style: TextStyle(fontSize: 12, color: p.subtitle),
            ),
          ],
        ),
        const SizedBox(height: 20),
        SButton(
          copied ? 'Copied! Opening browser…' : 'Copy code & Open browser',
          onPressed: () => unawaited(_copyAndOpen()),
        ),
        const SizedBox(height: 10),
        SButton('Cancel', kind: SButtonKind.sheet, onPressed: widget.onCancel),
      ],
    );
  }
}

class _Step extends StatelessWidget {
  const _Step({required this.index, required this.text, this.trailing});

  final int index;
  final String text;
  final Widget? trailing;

  @override
  Widget build(BuildContext context) {
    final p = context.sp;
    return Row(
      children: [
        Container(
          width: 24,
          height: 24,
          alignment: Alignment.center,
          decoration: BoxDecoration(shape: BoxShape.circle, color: p.blue100),
          child: Text(
            '$index',
            style: TextStyle(
              fontSize: 12,
              fontWeight: FontWeight.w700,
              color: p.accent,
            ),
          ),
        ),
        const SizedBox(width: 10),
        Expanded(
          child: Text(
            text,
            style: TextStyle(fontSize: 16, color: p.title),
          ),
        ),
        ?trailing,
      ],
    );
  }
}
