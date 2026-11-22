# lib/pages/
> L2 | Parent: ../GEMINI.md

Member list
browser_page.dart: adaptive OneDrive folder/video browser delegating to DesktopBrowserView or mobile pull-to-refresh SCardList with sorting and breadcrumbs
folder_picker_page.dart: adaptive OneDrive root folder picker (showFolderPicker -> DesktopFolderPickerDialog or FolderPickerPage)
home_page.dart: adaptive top-level app shell switching between DesktopShell sidebar and mobile SGlyphBottomNav with nested-folder PopScope
login_page.dart: Microsoft device-code authentication page with split desktop card and mobile one-tap copy+open browser flow
player_page.dart: media_kit video playback state machine, resume/URL-recovery/subtitle/audio orchestration, and desktop/mobile controls host
recent_page.dart: recently played videos tab delegating to DesktopRecentView card grid or mobile SSwipeRow list with Clear all action
search_page.dart: mobile modal client-side search screen for the current folder
settings_page.dart: account, video library, subtitle style, and sign-out tab delegating to DesktopSettingsView on desktop
desktop/: desktop-specific shell and workspace views (see desktop/GEMINI.md)
player/: player choice models, dialogs, chrome, and desktop popover overlays (see player/GEMINI.md)

[PROTOCOL]: Update this header on change, then check GEMINI.md
