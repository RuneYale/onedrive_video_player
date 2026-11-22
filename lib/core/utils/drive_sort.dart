/// [INPUT]: depends on DriveItem model and BrowserSortField enum from desktop_ui_provider.dart
/// [OUTPUT]: provides filterAndSortDriveItems folder-first filtering and sorting helper
/// [POS]: core/utils/ shared directory filtering/sorting logic used by both desktop and mobile browsers
/// [PROTOCOL]: Update this header on change, then check GEMINI.md
library;

import '../../providers/desktop_ui_provider.dart';
import '../models/drive_item.dart';

// ============================================================================
// 目录过滤与排序纯逻辑
// ============================================================================

/// 对当前目录条目执行过滤并排序：文件夹始终排在文件之前，组内按指定字段排列。
List<DriveItem> filterAndSortDriveItems(
  List<DriveItem> items, {
  required String query,
  required BrowserSortField sortField,
  required bool ascending,
}) {
  final q = query.trim().toLowerCase();
  final filtered = q.isEmpty
      ? List<DriveItem>.of(items)
      : [
          for (final item in items)
            if (item.name.toLowerCase().contains(q)) item,
        ];

  int compareByField(DriveItem a, DriveItem b) {
    final nameCmp = a.name.toLowerCase().compareTo(b.name.toLowerCase());
    final raw = switch (sortField) {
      BrowserSortField.name => nameCmp,
      BrowserSortField.size =>
        (a.size ?? 0).compareTo(b.size ?? 0) != 0
            ? (a.size ?? 0).compareTo(b.size ?? 0)
            : nameCmp,
      BrowserSortField.modified => _compareDates(
        a.lastModified,
        b.lastModified,
        nameCmp,
      ),
    };
    return ascending ? raw : -raw;
  }

  filtered.sort((a, b) {
    if (a.isFolder != b.isFolder) return a.isFolder ? -1 : 1;
    return compareByField(a, b);
  });
  return filtered;
}

int _compareDates(DateTime? a, DateTime? b, int fallback) {
  final am = a?.millisecondsSinceEpoch ?? 0;
  final bm = b?.millisecondsSinceEpoch ?? 0;
  final diff = am.compareTo(bm);
  return diff != 0 ? diff : fallback;
}
