#include "window_state.h"

#include <algorithm>
#include <cstdint>

namespace {

constexpr const wchar_t kWindowStateRegPath[] =
    L"Software\\OneDriveVideoPlayer\\WindowState";

bool ReadRegDword(HKEY key, const wchar_t* name, DWORD* out_value) {
  DWORD type = 0;
  DWORD value = 0;
  DWORD size = sizeof(value);
  LSTATUS status = RegQueryValueExW(key, name, nullptr, &type,
                                    reinterpret_cast<LPBYTE>(&value), &size);
  if (status != ERROR_SUCCESS || type != REG_DWORD || size != sizeof(value)) {
    return false;
  }
  *out_value = value;
  return true;
}

bool WriteRegDword(HKEY key, const wchar_t* name, DWORD value) {
  return RegSetValueExW(key, name, 0, REG_DWORD,
                        reinterpret_cast<const BYTE*>(&value),
                        sizeof(value)) == ERROR_SUCCESS;
}

}  // namespace

// ============================================================================
// 注册表读写与屏幕工作区边界裁剪
// ============================================================================

WindowBoundsState LoadWindowState() {
  WindowBoundsState state;
  HKEY key = nullptr;
  if (RegOpenKeyExW(HKEY_CURRENT_USER, kWindowStateRegPath, 0, KEY_READ,
                    &key) != ERROR_SUCCESS) {
    return state;
  }

  DWORD valid = 0;
  DWORD raw_x = 0;
  DWORD raw_y = 0;
  DWORD raw_w = 0;
  DWORD raw_h = 0;
  DWORD raw_max = 0;

  const bool ok = ReadRegDword(key, L"Valid", &valid) && valid == 1 &&
                  ReadRegDword(key, L"X", &raw_x) &&
                  ReadRegDword(key, L"Y", &raw_y) &&
                  ReadRegDword(key, L"Width", &raw_w) &&
                  ReadRegDword(key, L"Height", &raw_h) &&
                  ReadRegDword(key, L"Maximized", &raw_max);
  RegCloseKey(key);

  if (!ok) {
    return state;
  }

  // 通过 int32_t 还原有符号坐标，支持主屏左侧或上方的副屏负坐标。
  const int width = static_cast<int>(static_cast<int32_t>(raw_w));
  const int height = static_cast<int>(static_cast<int32_t>(raw_h));
  if (width < 320 || height < 240) {
    return state;
  }

  state.x = static_cast<int>(static_cast<int32_t>(raw_x));
  state.y = static_cast<int>(static_cast<int32_t>(raw_y));
  state.width = width;
  state.height = height;
  state.maximized = raw_max != 0;
  state.valid = true;
  return state;
}

void SaveWindowState(const WindowBoundsState& state) {
  if (!state.valid || state.width < 320 || state.height < 240) {
    return;
  }

  HKEY key = nullptr;
  if (RegCreateKeyExW(HKEY_CURRENT_USER, kWindowStateRegPath, 0, nullptr,
                      REG_OPTION_NON_VOLATILE, KEY_WRITE, nullptr, &key,
                      nullptr) != ERROR_SUCCESS) {
    return;
  }

  WriteRegDword(key, L"Valid", 1);
  WriteRegDword(key, L"X", static_cast<DWORD>(static_cast<int32_t>(state.x)));
  WriteRegDword(key, L"Y", static_cast<DWORD>(static_cast<int32_t>(state.y)));
  WriteRegDword(key, L"Width",
                static_cast<DWORD>(static_cast<int32_t>(state.width)));
  WriteRegDword(key, L"Height",
                static_cast<DWORD>(static_cast<int32_t>(state.height)));
  WriteRegDword(key, L"Maximized", state.maximized ? 1 : 0);
  RegCloseKey(key);
}

RECT ClampWindowRectToMonitor(const RECT& saved,
                              int min_width,
                              int min_height) {
  RECT candidate = saved;
  HMONITOR monitor = MonitorFromRect(&candidate, MONITOR_DEFAULTTONEAREST);
  MONITORINFO mi = {};
  mi.cbSize = sizeof(mi);
  if (!GetMonitorInfo(monitor, &mi)) {
    const int w = std::max(min_width, static_cast<int>(saved.right - saved.left));
    const int h = std::max(min_height, static_cast<int>(saved.bottom - saved.top));
    return RECT{saved.left, saved.top, saved.left + w, saved.top + h};
  }

  const RECT work = mi.rcWork;
  const int work_w = std::max(320, static_cast<int>(work.right - work.left));
  const int work_h = std::max(240, static_cast<int>(work.bottom - work.top));

  int w = static_cast<int>(saved.right - saved.left);
  int h = static_cast<int>(saved.bottom - saved.top);
  const int eff_min_w = std::min(min_width, work_w);
  const int eff_min_h = std::min(min_height, work_h);
  w = std::max(eff_min_w, std::min(w, work_w));
  h = std::max(eff_min_h, std::min(h, work_h));

  const int left = std::max(
      static_cast<int>(work.left),
      std::min(static_cast<int>(saved.left), static_cast<int>(work.right) - w));
  const int top = std::max(
      static_cast<int>(work.top),
      std::min(static_cast<int>(saved.top), static_cast<int>(work.bottom) - h));

  return RECT{left, top, left + w, top + h};
}
