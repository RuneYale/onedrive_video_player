# components/
> L2 | Parent: ../GEMINI.md

Member list
- `SGlyph.tsx`: Renders SmartisanGlyphs font glyphs (`SGlyphName`) with centered container spin animation and `SSpinner` geometric circular loading ring (auto-delegated for `name="loading"`).
- `SControls.tsx`: Provides Smartisan OS buttons (`SPrimaryButton`, `SSecondaryButton`, `SIconButton`), `SSegmentedControl`, `SCardSection`, `SListRow`, `SStateView`, `toastStore`, and warm-beige `<ToastHost />`.
- `SLayout.tsx`: Provides desktop page scaffolding (`SPageHeader`, `SPageTitle`, `SSearchField`) and reactive `sidebarWidth`/`contentWidth` layout metrics.
- `SMedia.tsx`: Provides shared poster-card primitives (`SMediaCard`, `SMediaStage`, `SMediaBadge`, `SProgressRail`, `SMediaCaption`) used by `BrowserViews` and `RecentPage`.
- `DesktopTitleBar.tsx`: Renders 38px custom Smartisan OS desktop title bar with subtle vertical gradient, window drag, tactile rounded caption buttons (`minimize`/`maximize`/`close`), fullscreen auto-hide, dark player mode, and unfocused opacity dimming.
- `BrowserViews.tsx`: Renders `VideoGridCard` (16:9 thumbnail cards with subtitle count & resume bar) and `BrowserListTable` (sortable multi-column table) for `BrowserPage`.
- `FolderPickerModal.tsx`: Provides OneDrive root folder picker `<Dialog>` with breadcrumb navigation and subfolder browsing via `driveStore.listFolderOnce`.
- `SubtitleStyleStudio.tsx`: Provides embeddable live 16:9 subtitle style editor (`SubtitleStyleStudio`) and player dialog wrapper (`SubtitleStyleDialog`) backed by `subtitleStyleStore`.

[PROTOCOL]: Update this header on change, then check GEMINI.md
