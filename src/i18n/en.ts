/**
 * [INPUT]: self-contained compile-time English UI string dictionary
 * [OUTPUT]: exports en dictionary and TranslationKey union type
 * [POS]: i18n/ canonical source-of-truth English copy defining all translation keys and interpolation placeholders
 * [PROTOCOL]: Update this header on change, then check GEMINI.md
 */

// ============================================================================
// English (en) String Dictionary
// ============================================================================

export const en = {
  // App & Boot
  "app.name": "OneDrive Video Player",
  "app.shortName": "OneDrive Video",
  "app.restoringSession": "Restoring OneDrive session…",

  // Common Actions & Labels
  "common.back": "Back",
  "common.cancel": "Cancel",
  "common.close": "Close",
  "common.done": "Done",
  "common.retry": "Retry",
  "common.refresh": "Refresh",
  "common.select": "Select",
  "common.change": "Change",
  "common.clearAll": "Clear all",
  "common.clearSearch": "Clear search",
  "common.clearFilter": "Clear filter",
  "common.minimize": "Minimize",
  "common.maximize": "Maximize",
  "common.restore": "Restore",
  "common.folder": "Folder",
  "common.video": "Video",
  "common.oneDrive": "OneDrive",

  // Navigation & Desktop Shell
  "nav.browse": "Browse",
  "nav.recent": "Recent",
  "nav.settings": "Settings",
  "nav.recentlyPlayed": "Recently played",
  "nav.expandSidebar": "Expand sidebar",
  "nav.collapseSidebar": "Collapse sidebar",
  "nav.libraryRoot": "Library root",
  "nav.chooseFolderEllipsis": "Choose folder…",
  "nav.changeLibraryFolder": "Change video library folder",
  "nav.accountSettings": "Account settings",
  "nav.signedIn": "Signed in",

  // Login Page
  "login.tagline":
    "Stream your personal OneDrive video library natively on Windows.",
  "login.featureStreamTitle": "Direct OneDrive streaming",
  "login.featureStreamDetail":
    "Play full-resolution videos straight from Microsoft Graph without local sync.",
  "login.featureMpvTitle": "Native libmpv playback",
  "login.featureMpvDetail":
    "Hardware-accelerated decoding with embedded and external ASS/SRT/VTT subtitles.",
  "login.featureResumeTitle": "Automatic resume",
  "login.featureResumeDetail":
    "Remembers playback positions and subtitle preferences per episode.",
  "login.signInWithMicrosoft": "Sign in with Microsoft",
  "login.signInDesc":
    "Authenticate securely using Microsoft Device Code sign-in. Your account password is entered only in your browser—never inside this app.",
  "login.requestingCode": "Requesting sign-in code…",
  "login.tryAgainWithMicrosoft": "Try again with Microsoft",
  "login.readOnlyHint":
    "Read-only OneDrive access · Tokens stored via Windows DPAPI",
  "login.completeInBrowser": "Complete sign-in in browser",
  "login.completeInBrowserDesc":
    "Copy the code below, open Microsoft’s verification page, and approve access.",
  "login.verificationCode": "Verification code",
  "login.copyCode": "Copy code",
  "login.copyUrl": "Copy sign-in URL",
  "login.copyAndOpen": "Copy code & open browser",
  "login.openSignInPage": "Open sign-in page",
  "login.waitingConfirm": "Waiting for confirmation…",
  "login.toastCodeCopied": "Verification code copied",
  "login.toastUrlCopied": "Sign-in URL copied",
  "login.toastCopyFailed": "Failed to copy code",
  "login.toastBrowserFailed": "Could not open browser",

  // Browser Page & Views
  "browser.sortName": "Name",
  "browser.sortDate": "Date",
  "browser.sortSize": "Size",
  "browser.sortModified": "Modified",
  "browser.colProgress": "Progress",
  "browser.filterPlaceholder": "Filter (Ctrl+F)",
  "browser.toggleSortOrder": "Toggle sort order",
  "browser.refreshFolder": "Refresh folder",
  "browser.resumePlayback": "Resume playback",
  "browser.play": "Play",
  "browser.playFromBeginning": "Play from beginning",
  "browser.clearProgress": "Clear progress",
  "browser.toastProgressCleared": "Playback progress cleared",
  "browser.emptySelectRootTitle": "Select a video library folder",
  "browser.emptySelectRootMessage":
    "Choose a OneDrive folder to use as your library root, or browse your entire OneDrive.",
  "browser.chooseFolder": "Choose folder",
  "browser.useWholeOneDrive": "Use whole OneDrive",
  "browser.emptyNoMatchTitle": "No matching videos or folders",
  "browser.emptyNoMatchMessage":
    'Nothing matched "{query}". Press Escape to clear the filter.',
  "browser.emptyNoVideosTitle": "No videos in this folder",
  "browser.emptyNoVideosMessage":
    "Navigate to another folder or change your video library root in Settings.",
  "browser.errorLoadTitle": "Failed to load folder",
  "browser.loadingLibrary": "Loading OneDrive library…",
  "browser.toastLibrarySet": 'Library folder set to "{name}"',

  // Recent Page
  "recent.title": "Recently played",
  "recent.filterPlaceholder": "Filter history (Ctrl+F)",
  "recent.clearAllConfirmTitle": "Clear playback history?",
  "recent.clearAllConfirmDesc":
    "All saved resume positions and recent playback entries will be permanently removed.",
  "recent.toastHistoryCleared": "Playback history cleared",
  "recent.toastRemoved": "Removed from recent history",
  "recent.removeFromHistory": "Remove from history",
  "recent.emptyNoMatchTitle": "No matching history",
  "recent.emptyNoMatchMessage":
    'No recently played videos matched "{query}".',
  "recent.emptyNoHistoryTitle": "No recent playback yet",
  "recent.emptyNoHistoryMessage":
    "Videos you watch will appear here with automatic resume positions.",
  "recent.browseLibrary": "Browse library",

  // Settings Page
  "settings.title": "Settings",
  "settings.tabGeneral": "General",
  "settings.tabSubtitles": "Subtitles",
  "settings.tabAbout": "About",
  "settings.generalSection": "Library & Language",
  "settings.accountSection": "Account",
  "settings.microsoftAccount": "Microsoft Account",
  "settings.signedInToOneDrive": "Signed in to OneDrive",
  "settings.signOut": "Sign out",
  "settings.signOutSubtitle": "Disconnect this Microsoft account",
  "settings.signOutConfirmTitle": "Sign out of OneDrive?",
  "settings.signOutConfirmDesc":
    "Your cached OAuth tokens will be cleared from Windows Credential protection. Local playback preferences stay intact.",
  "settings.toastSignedOut": "Signed out",
  "settings.librarySection": "Video library",
  "settings.noFolderSelected": "No folder selected",
  "settings.currentLibraryRoot": "Current OneDrive library root folder",
  "settings.selectFolderToStart": "Select a folder to start browsing",
  "settings.useWholeOneDriveSubtitle":
    "Browse from the top-level OneDrive root",
  "settings.toastLibraryRootOneDrive": "Library root set to OneDrive",
  "settings.languageSection": "Language",
  "settings.languageTitle": "Display language",
  "settings.languageSubtitle": "Switch interface language immediately",
  "settings.languageZhCN": "中文",
  "settings.languageEn": "English",
  "settings.shortcutsSection": "Keyboard shortcuts",
  "settings.shortcutPlayPause": "Play or pause",
  "settings.shortcutSeek5": "Seek backward / forward 5s",
  "settings.shortcutSeek10": "Seek backward / forward 10s",
  "settings.shortcutVolume": "Volume up / down 5%",
  "settings.shortcutMute": "Toggle mute",
  "settings.shortcutFullscreen": "Toggle fullscreen",
  "settings.shortcutCycleSub": "Cycle subtitle tracks",
  "settings.shortcutToggleControls": "Show / hide controls",
  "settings.shortcutRate": "Decrease / increase playback speed",
  "settings.shortcutTabs": "Switch Browse / Recent / Settings",
  "settings.shortcutSearch": "Focus search filter",
  "settings.shortcutEscape": "Close overlay, exit fullscreen or player",
  "settings.aboutSection": "About & Diagnostics",
  "settings.reprobeMpv": "Re-probe mpv runtime",
  "settings.versionEngine": "Version {version} · {engine}",
  "settings.mpvProbeTitle": "libmpv runtime probe",
  "settings.statusChecking": "Checking…",
  "settings.statusAvailable": "Available",
  "settings.statusUnavailable": "Unavailable",
  "settings.mpvUnavailableFallback":
    "Native libmpv bridge (odvp-native) is not active in this runtime.",
  "settings.subtitleStudioHeader": "Subtitle appearance studio",

  // Folder Picker Modal
  "folderPicker.accessibilityLabel": "Select video library folder",
  "folderPicker.title": "Choose video library folder",
  "folderPicker.subtitle":
    "Navigate into a folder or select the current location",
  "folderPicker.goUp": "Go up",
  "folderPicker.emptyNoSubfoldersTitle": "No subfolders here",
  "folderPicker.emptyNoSubfoldersMessage":
    'You can select "{name}" as your video library root.',
  "folderPicker.currentLibraryRoot": "Current library root",
  "folderPicker.errorLoadTitle": "Could not load folders",
  "folderPicker.loadingFolders": "Loading OneDrive folders…",
  "folderPicker.location": "Location: {name}",
  "folderPicker.useThisFolder": "Use this folder",
  "folderPicker.useFolderName": 'Use "{name}"',
  "folderPicker.openFolder": "Open folder",

  // Subtitle Style Studio
  "subtitleStudio.title": "Subtitle appearance",
  "subtitleStudio.previewSample":
    "This is how your subtitles will look.\n字幕预览效果示例",
  "subtitleStudio.previewHint":
    "Live preview applies to plain-text subtitles (SRT/VTT). ASS/SSA tracks keep their embedded styling.",
  "subtitleStudio.sectionText": "Text",
  "subtitleStudio.sectionTypography": "Typography & Position",
  "subtitleStudio.sectionBackdrop": "Background & Outline",
  "subtitleStudio.size": "Size",
  "subtitleStudio.lineHeight": "Line height",
  "subtitleStudio.weight": "Weight",
  "subtitleStudio.weightRegular": "Regular",
  "subtitleStudio.weightMedium": "Medium",
  "subtitleStudio.weightSemi": "Semi",
  "subtitleStudio.weightBold": "Bold",
  "subtitleStudio.textColor": "Text color",
  "subtitleStudio.sectionBackground": "Background",
  "subtitleStudio.showBackground": "Show background",
  "subtitleStudio.backgroundColor": "Background color",
  "subtitleStudio.sectionOutline": "Outline",
  "subtitleStudio.enableOutline": "Enable outline",
  "subtitleStudio.outlineWidth": "Outline width",
  "subtitleStudio.outlineColor": "Outline color",
  "subtitleStudio.sectionPosition": "Position",
  "subtitleStudio.verticalPosition": "Vertical position",
  "subtitleStudio.posTop": "Top",
  "subtitleStudio.posCenter": "Center",
  "subtitleStudio.posBottom": "Bottom",
  "subtitleStudio.resetDefaults": "Reset to defaults",
  "subtitleStudio.toastReset": "Subtitle style reset to defaults",

  // Player & Controls
  "player.backToLibrary": "Back to library",
  "player.hideControls": "Hide controls (H)",
  "player.subtitleAppearance": "Subtitle appearance",
  "player.togglePlaylist": "Toggle playlist",
  "player.preparingStream": "Preparing stream…",
  "player.buffering": "Buffering…",
  "player.playbackFailed": "Playback failed",
  "player.mpvDecodeFailed": "libmpv failed to decode or stream this video.",
  "player.previousVideo": "Previous video",
  "player.nextVideo": "Next video",
  "player.play": "Play",
  "player.pause": "Pause",
  "player.mute": "Mute",
  "player.unmute": "Unmute",
  "player.volume": "Volume",
  "player.fullscreen": "Fullscreen",
  "player.exitFullscreen": "Exit fullscreen",
  "player.playbackSpeed": "Playback speed",
  "player.speedNormal": "1.0x (Normal)",
  "player.subtitlesAndAudio": "Subtitles and audio tracks",
  "player.subButtonShort": "Sub",
  "player.subButtonAuto": "Auto",
  "player.subGroupState": "State",
  "player.subGroupEmbedded": "Embedded tracks",
  "player.subGroupExternal": "External subtitles",
  "player.subOff": "Off",
  "player.subAuto": "Auto",
  "player.audioTracks": "Audio tracks",
  "player.subtitleAppearanceEllipsis": "Subtitle appearance…",
  "player.playlist": "Playlist",
  "player.closePlaylist": "Close playlist",
  "player.externalSubCount": "{count} external sub",
  "player.hudPaused": "Paused",
  "player.hudPlaying": "Playing",
  "player.hudMuted": "Muted",
  "player.hudVolume": "Volume {percent}%",
  "player.hudAudio": "Audio: {label}",
  "player.hudSubtitles": "Subtitles: {label}",
  "player.hudRefreshingStream": "Refreshing stream link…",
  "player.toastPlayingNext": "Playing next video…",
  "player.toastExternalSubFailed": "Failed to load external subtitle",

  // Relative Time
  "time.justNow": "just now",
  "time.minutesAgo": "{count}m ago",
  "time.hoursAgo": "{count}h ago",
  "time.daysAgo": "{count}d ago",

  // Unified Error Messages
  "error.network":
    "You appear to be offline. Check your connection and try again.",
  "error.networkTimeout":
    "The connection timed out. Check your network and try again.",
  "error.auth": "Your sign-in has expired.",
  "error.authForbidden": "You do not have permission to open this item.",
  "error.sessionExpired": "The sign-in session has expired.",
  "error.notAuthenticated": "Please sign in to continue.",
  "error.notFound": "This item is no longer in your OneDrive.",
  "error.rateLimit":
    "OneDrive is busy right now. Please try again in a moment.",
  "error.server": "OneDrive could not be reached. Please try again.",
  "error.playback":
    "Playback stopped. The stream may have expired — try again.",
  "error.deviceCodePending": "Waiting for browser authorization.",
  "error.deviceCodeSlowDown": "Polling interval increased by server.",
  "error.deviceCodeExpired": "Device code expired. Please try again.",
  "error.deviceCodeDenied": "Sign-in was denied.",
  "error.unknown": "Something went wrong. Please try again.",

  // Mobile-First Additions
  "login.openBrowserAndSignIn": "Copy Code & Open Browser",
  "login.autoCopiedHint":
    "Code copied automatically. Paste it on the Microsoft page to finish sign-in.",
  "mobile.sortTitle": "Sort by",
  "mobile.actionsTitle": "Video Actions",
} as const;

export type TranslationKey = keyof typeof en;
