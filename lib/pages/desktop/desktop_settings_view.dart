/// [INPUT]: depends on AppInfo, DesktopToolbarButton, SubtitleStyleStudio, SelectedFolder, and Smartisan tokens
/// [OUTPUT]: provides DesktopSettingsView two-column desktop settings workspace with embedded subtitle studio
/// [POS]: pages/desktop/ desktop settings layout consumed by SettingsPage on wide viewports
/// [PROTOCOL]: Update this header on change, then check GEMINI.md
library;

import 'package:material_ui/material_ui.dart';

import '../../config/app_info.dart';

import '../../core/theme/smartisan_kit.dart';
import '../../core/widgets/desktop_widgets.dart';
import '../../providers/folder_provider.dart';
import '../../widgets/subtitle_style_editor.dart';

// ============================================================================
// 桌面端双栏设置工作区
// ============================================================================

class DesktopSettingsView extends StatelessWidget {
  const DesktopSettingsView({
    super.key,
    required this.displayName,
    required this.email,
    required this.folder,
    required this.onChangeFolder,
    required this.onSignOut,
  });

  final String? displayName;
  final String? email;
  final SelectedFolder? folder;
  final VoidCallback onChangeFolder;
  final VoidCallback onSignOut;

  static const _shortcuts = <(String, String)>[
    ('Space / K', 'Play or pause'),
    ('← / →', 'Seek ±5 seconds'),
    ('J / L', 'Seek ±10 seconds'),
    ('↑ / ↓', 'Adjust volume'),
    ('M', 'Mute / unmute'),
    ('F', 'Toggle fullscreen'),
    ('C', 'Subtitle tracks'),
    ('[ / ]', 'Decrease / increase speed'),
    ('Ctrl + F', 'Filter current folder'),
    ('Alt + ←', 'Parent folder'),
  ];

  @override
  Widget build(BuildContext context) {
    final p = context.sp;
    return Column(
      children: [
        Container(
          height: 56,
          padding: const EdgeInsets.symmetric(horizontal: 20),
          alignment: Alignment.centerLeft,
          decoration: BoxDecoration(
            color: p.appBar,
            border: Border(
              bottom: BorderSide(color: p.appBarBorder, width: SHair.md),
            ),
          ),
          child: Text(
            'Settings',
            style: TextStyle(
              fontSize: 16,
              fontWeight: FontWeight.w700,
              color: p.title,
            ),
          ),
        ),
        Expanded(
          child: SingleChildScrollView(
            padding: const EdgeInsets.all(24),
            child: Center(
              child: ConstrainedBox(
                constraints: const BoxConstraints(maxWidth: 1120),
                child: LayoutBuilder(
                  builder: (context, constraints) {
                    final left = _LeftColumn(
                      displayName: displayName,
                      email: email,
                      folder: folder,
                      shortcuts: _shortcuts,
                      onChangeFolder: onChangeFolder,
                      onSignOut: onSignOut,
                    );
                    const right = _RightSubtitleColumn();

                    if (constraints.maxWidth >= 840) {
                      return Row(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          SizedBox(width: 360, child: left),
                          const SizedBox(width: 24),
                          const Expanded(child: right),
                        ],
                      );
                    }
                    return Column(
                      crossAxisAlignment: CrossAxisAlignment.stretch,
                      children: [
                        left,
                        const SizedBox(height: 20),
                        right,
                      ],
                    );
                  },
                ),
              ),
            ),
          ),
        ),
      ],
    );
  }
}

class _LeftColumn extends StatelessWidget {
  const _LeftColumn({
    required this.displayName,
    required this.email,
    required this.folder,
    required this.shortcuts,
    required this.onChangeFolder,
    required this.onSignOut,
  });

  final String? displayName;
  final String? email;
  final SelectedFolder? folder;
  final List<(String, String)> shortcuts;
  final VoidCallback onChangeFolder;
  final VoidCallback onSignOut;

  @override
  Widget build(BuildContext context) {
    final p = context.sp;
    final initial = (displayName?.isNotEmpty ?? false)
        ? displayName![0].toUpperCase()
        : '?';

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        _SettingsPanel(
          title: 'Account',
          child: Row(
            children: [
              Container(
                width: 44,
                height: 44,
                alignment: Alignment.center,
                decoration: BoxDecoration(
                  shape: BoxShape.circle,
                  color: p.blue100,
                ),
                child: Text(
                  initial,
                  style: TextStyle(
                    fontSize: 18,
                    fontWeight: FontWeight.w700,
                    color: p.accent,
                  ),
                ),
              ),
              const SizedBox(width: 12),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      displayName ?? 'Signed in',
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: TextStyle(
                        fontSize: 15,
                        fontWeight: FontWeight.w600,
                        color: p.title,
                      ),
                    ),
                    if (email != null) ...[
                      const SizedBox(height: 2),
                      Text(
                        email!,
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: TextStyle(fontSize: 12, color: p.subtitle),
                      ),
                    ],
                  ],
                ),
              ),
              const SizedBox(width: 8),
              DesktopToolbarButton(
                icon: SGlyphs.signOut,
                label: 'Sign out',
                destructive: true,
                onTap: onSignOut,
              ),
            ],
          ),
        ),
        const SizedBox(height: 16),
        _SettingsPanel(
          title: 'Video library',
          child: Row(
            children: [
              Container(
                width: 34,
                height: 34,
                alignment: Alignment.center,
                decoration: BoxDecoration(
                  color: p.blue100,
                  borderRadius: BorderRadius.circular(SRadii.md),
                ),
                child: Icon(SGlyphs.folder, size: 17, color: p.accent),
              ),
              const SizedBox(width: 12),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      'Root folder',
                      style: TextStyle(fontSize: 12, color: p.subtitle),
                    ),
                    const SizedBox(height: 2),
                    Text(
                      folder?.name ?? 'Not selected',
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: TextStyle(
                        fontSize: 14,
                        fontWeight: FontWeight.w600,
                        color: p.title,
                      ),
                    ),
                  ],
                ),
              ),
              const SizedBox(width: 8),
              DesktopToolbarButton(
                label: 'Change folder',
                onTap: onChangeFolder,
              ),
            ],
          ),
        ),
        const SizedBox(height: 16),
        _SettingsPanel(
          title: 'Keyboard shortcuts',
          child: Column(
            children: [
              for (var i = 0; i < shortcuts.length; i++) ...[
                if (i > 0) const SizedBox(height: 8),
                Row(
                  children: [
                    Container(
                      padding: const EdgeInsets.symmetric(
                        horizontal: 7,
                        vertical: 3,
                      ),
                      decoration: BoxDecoration(
                        color: p.isDark ? p.groove : p.page,
                        borderRadius: BorderRadius.circular(SRadii.small),
                        border: Border.all(color: p.border, width: SHair.xs),
                      ),
                      child: Text(
                        shortcuts[i].$1,
                        style: TextStyle(
                          fontSize: 11,
                          fontWeight: FontWeight.w600,
                          color: p.title,
                        ),
                      ),
                    ),
                    const SizedBox(width: 10),
                    Expanded(
                      child: Text(
                        shortcuts[i].$2,
                        style: TextStyle(fontSize: 12.5, color: p.body),
                      ),
                    ),
                  ],
                ),
              ],
            ],
          ),
        ),
        const SizedBox(height: 16),
        _SettingsPanel(
          title: 'About',
          child: Row(
            children: [
              Icon(SGlyphs.info, size: 18, color: p.icon),
              const SizedBox(width: 10),
              Expanded(
                child: Text(
                  AppInfo.name,
                  style: TextStyle(fontSize: 13.5, color: p.title),
                ),
              ),
              Text(
                AppInfo.version,
                style: TextStyle(fontSize: 12.5, color: p.subtitleOther),
              ),
            ],
          ),
        ),
      ],
    );
  }
}

class _RightSubtitleColumn extends StatelessWidget {
  const _RightSubtitleColumn();

  @override
  Widget build(BuildContext context) {
    final p = context.sp;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Padding(
          padding: const EdgeInsets.only(left: 4, bottom: 8),
          child: Text(
            'Subtitle appearance',
            style: TextStyle(
              fontSize: 13,
              fontWeight: FontWeight.w600,
              color: p.subtitle,
            ),
          ),
        ),
        const SubtitleStyleStudio(embedded: true),
      ],
    );
  }
}

class _SettingsPanel extends StatelessWidget {
  const _SettingsPanel({required this.title, required this.child});

  final String title;
  final Widget child;

  @override
  Widget build(BuildContext context) {
    final p = context.sp;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Padding(
          padding: const EdgeInsets.only(left: 4, bottom: 8),
          child: Text(
            title,
            style: TextStyle(
              fontSize: 13,
              fontWeight: FontWeight.w600,
              color: p.subtitle,
            ),
          ),
        ),
        Container(
          padding: const EdgeInsets.all(16),
          decoration: BoxDecoration(
            color: p.card,
            borderRadius: BorderRadius.circular(SRadii.button),
            border: Border.all(color: p.border, width: SHair.md),
            boxShadow: p.cardShadow,
          ),
          child: child,
        ),
      ],
    );
  }
}
