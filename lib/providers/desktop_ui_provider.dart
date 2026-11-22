/// [INPUT]: depends on Notifier and SharedPreferences for persistent desktop browser preferences
/// [OUTPUT]: provides BrowserViewMode, BrowserSortField, DesktopUiState, DesktopUiNotifier, and desktopUiProvider
/// [POS]: providers/ state container for desktop sidebar collapse, view mode, and sorting
/// [PROTOCOL]: Update this header on change, then check GEMINI.md
library;

import 'dart:async';
import 'dart:convert';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:shared_preferences/shared_preferences.dart';

// ============================================================================
// 桌面端视图与排序枚举
// ============================================================================

enum BrowserViewMode { grid, list }

enum BrowserSortField { name, size, modified }

// ============================================================================
// 桌面端 UI 偏好状态
// ============================================================================

class DesktopUiState {
  const DesktopUiState({
    this.viewMode = BrowserViewMode.grid,
    this.sortField = BrowserSortField.name,
    this.sortAscending = true,
    this.sidebarCollapsed = false,
  });

  final BrowserViewMode viewMode;
  final BrowserSortField sortField;
  final bool sortAscending;
  final bool sidebarCollapsed;

  DesktopUiState copyWith({
    BrowserViewMode? viewMode,
    BrowserSortField? sortField,
    bool? sortAscending,
    bool? sidebarCollapsed,
  }) => DesktopUiState(
    viewMode: viewMode ?? this.viewMode,
    sortField: sortField ?? this.sortField,
    sortAscending: sortAscending ?? this.sortAscending,
    sidebarCollapsed: sidebarCollapsed ?? this.sidebarCollapsed,
  );

  Map<String, dynamic> toMap() => <String, dynamic>{
    'viewMode': viewMode.name,
    'sortField': sortField.name,
    'sortAscending': sortAscending,
    'sidebarCollapsed': sidebarCollapsed,
  };

  factory DesktopUiState.fromMap(Map<String, dynamic> map) {
    final viewModeName = map['viewMode'] as String?;
    final sortFieldName = map['sortField'] as String?;
    return DesktopUiState(
      viewMode: BrowserViewMode.values.firstWhere(
        (v) => v.name == viewModeName,
        orElse: () => BrowserViewMode.grid,
      ),
      sortField: BrowserSortField.values.firstWhere(
        (f) => f.name == sortFieldName,
        orElse: () => BrowserSortField.name,
      ),
      sortAscending: map['sortAscending'] as bool? ?? true,
      sidebarCollapsed: map['sidebarCollapsed'] as bool? ?? false,
    );
  }
}

// ============================================================================
// 桌面端 UI 偏好 Notifier 与持久化
// ============================================================================

class DesktopUiNotifier extends Notifier<DesktopUiState> {
  static const _key = 'odvp_desktop_ui';

  // 防止异步读取在用户先行交互后覆盖新状态。
  int _mutationGen = 0;

  @override
  DesktopUiState build() {
    _mutationGen = 0;
    unawaited(_load());
    return const DesktopUiState();
  }

  Future<void> _load() async {
    final gen = _mutationGen;
    try {
      final prefs = await SharedPreferences.getInstance();
      final raw = prefs.getString(_key);
      if (!ref.mounted || gen != _mutationGen) return;
      if (raw == null || raw.isEmpty) return;
      final decoded = jsonDecode(raw);
      if (decoded is Map<String, dynamic>) {
        state = DesktopUiState.fromMap(decoded);
      }
    } catch (_) {
      // 存储损坏时回退默认桌面偏好，不阻塞主流程。
    }
  }

  Future<void> _save(DesktopUiState next) async {
    try {
      final prefs = await SharedPreferences.getInstance();
      await prefs.setString(_key, jsonEncode(next.toMap()));
    } catch (_) {
      // 持久化失败不影响内存态切换。
    }
  }

  Future<void> setViewMode(BrowserViewMode mode) async {
    if (state.viewMode == mode) return;
    _mutationGen++;
    final next = state.copyWith(viewMode: mode);
    state = next;
    await _save(next);
  }

  /// 切换排序字段；点击同一字段时反转升降序。
  Future<void> setSort(BrowserSortField field) async {
    _mutationGen++;
    final nextAscending = state.sortField == field
        ? !state.sortAscending
        : field == BrowserSortField.name;
    final next = state.copyWith(
      sortField: field,
      sortAscending: nextAscending,
    );
    state = next;
    await _save(next);
  }

  Future<void> toggleSidebar() async {
    _mutationGen++;
    final next = state.copyWith(sidebarCollapsed: !state.sidebarCollapsed);
    state = next;
    await _save(next);
  }
}

final desktopUiProvider =
    NotifierProvider<DesktopUiNotifier, DesktopUiState>(DesktopUiNotifier.new);
