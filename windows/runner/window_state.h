#ifndef RUNNER_WINDOW_STATE_H_
#define RUNNER_WINDOW_STATE_H_

#include <windows.h>

// ============================================================================
// Windows 窗口几何状态持久化与多屏安全裁剪
// ============================================================================

/// 持久化的桌面窗口位置、尺寸与最大化标记（均以物理像素坐标存储）。
struct WindowBoundsState {
  int x = 0;
  int y = 0;
  int width = 0;
  int height = 0;
  bool maximized = false;
  bool valid = false;
};

/// 从当前用户注册表读取上次保存的窗口状态。
WindowBoundsState LoadWindowState();

/// 将窗口常规位置尺寸与最大化状态写入当前用户注册表。
void SaveWindowState(const WindowBoundsState& state);

/// 将恢复的矩形裁剪到最近显示器工作区内，避免跨屏断开后窗口落出屏幕外。
RECT ClampWindowRectToMonitor(const RECT& saved, int min_width, int min_height);

#endif  // RUNNER_WINDOW_STATE_H_
