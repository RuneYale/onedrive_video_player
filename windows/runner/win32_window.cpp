#include "win32_window.h"

#include <commctrl.h>
#include <dwmapi.h>
#include <flutter_windows.h>

#include "resource.h"
#include "window_state.h"

namespace {

/// Window attribute that enables dark mode window decorations.
///
/// Redefined in case the developer's machine has a Windows SDK older than
/// version 10.0.22000.0.
/// See: https://docs.microsoft.com/windows/win32/api/dwmapi/ne-dwmapi-dwmwindowattribute
#ifndef DWMWA_USE_IMMERSIVE_DARK_MODE
#define DWMWA_USE_IMMERSIVE_DARK_MODE 20
#endif

constexpr const wchar_t kWindowClassName[] = L"FLUTTER_RUNNER_WIN32_WINDOW";
constexpr UINT_PTR kChildSubclassId = 1;

/// Registry key for app theme preference.
///
/// A value of 0 indicates apps should use dark mode. A non-zero or missing
/// value indicates apps should use light mode.
constexpr const wchar_t kGetPreferredBrightnessRegKey[] =
    L"Software\\Microsoft\\Windows\\CurrentVersion\\Themes\\Personalize";
constexpr const wchar_t kGetPreferredBrightnessRegValue[] = L"AppsUseLightTheme";

// The number of Win32Window objects that currently exist.
static int g_active_window_count = 0;

using EnableNonClientDpiScaling = BOOL __stdcall(HWND hwnd);
using GetSystemMetricsForDpiFn = int __stdcall(int nIndex, UINT dpi);

// Scale helper to convert logical scaler values to physical using passed in
// scale factor
int Scale(int source, double scale_factor) {
  return static_cast<int>(source * scale_factor);
}

int GetSystemMetricsForDpiCompat(int index, UINT dpi) {
  static auto get_metrics_for_dpi = []() -> GetSystemMetricsForDpiFn* {
    HMODULE user32 = GetModuleHandleA("User32.dll");
    if (!user32) {
      return nullptr;
    }
    return reinterpret_cast<GetSystemMetricsForDpiFn*>(
        GetProcAddress(user32, "GetSystemMetricsForDpi"));
  }();
  if (get_metrics_for_dpi != nullptr) {
    return get_metrics_for_dpi(index, dpi);
  }
  const double scale_factor = dpi > 0 ? dpi / 96.0 : 1.0;
  return Scale(GetSystemMetrics(index), scale_factor);
}

// 扩展顶部 1px 玻璃边框，保留 Windows 10/11 原生阴影、圆角与 Aero Snap 动画。
void ApplyCustomFrame(HWND hwnd) {
  const MARGINS margins = {0, 0, 1, 0};
  DwmExtendFrameIntoClientArea(hwnd, &margins);
}

// Dynamically loads the |EnableNonClientDpiScaling| from the User32 module.
// This API is only needed for PerMonitor V1 awareness mode.
void EnableFullDpiSupportIfAvailable(HWND hwnd) {
  HMODULE user32_module = LoadLibraryA("User32.dll");
  if (!user32_module) {
    return;
  }
  auto enable_non_client_dpi_scaling =
      reinterpret_cast<EnableNonClientDpiScaling*>(
          GetProcAddress(user32_module, "EnableNonClientDpiScaling"));
  if (enable_non_client_dpi_scaling != nullptr) {
    enable_non_client_dpi_scaling(hwnd);
  }
  FreeLibrary(user32_module);
}

}  // namespace

// Manages the Win32Window's window class registration.
class WindowClassRegistrar {
 public:
  ~WindowClassRegistrar() = default;

  // Returns the singleton registrar instance.
  static WindowClassRegistrar* GetInstance() {
    if (!instance_) {
      instance_ = new WindowClassRegistrar();
    }
    return instance_;
  }

  // Returns the name of the window class, registering the class if it hasn't
  // previously been registered.
  const wchar_t* GetWindowClass();

  // Unregisters the window class. Should only be called if there are no
  // instances of the window.
  void UnregisterWindowClass();

 private:
  WindowClassRegistrar() = default;

  static WindowClassRegistrar* instance_;

  bool class_registered_ = false;
};

WindowClassRegistrar* WindowClassRegistrar::instance_ = nullptr;

const wchar_t* WindowClassRegistrar::GetWindowClass() {
  if (!class_registered_) {
    WNDCLASS window_class{};
    window_class.hCursor = LoadCursor(nullptr, IDC_ARROW);
    window_class.lpszClassName = kWindowClassName;
    window_class.style = CS_HREDRAW | CS_VREDRAW;
    window_class.cbClsExtra = 0;
    window_class.cbWndExtra = 0;
    window_class.hInstance = GetModuleHandle(nullptr);
    window_class.hIcon =
        LoadIcon(window_class.hInstance, MAKEINTRESOURCE(IDI_APP_ICON));
    window_class.hbrBackground = 0;
    window_class.lpszMenuName = nullptr;
    window_class.lpfnWndProc = Win32Window::WndProc;
    RegisterClass(&window_class);
    class_registered_ = true;
  }
  return kWindowClassName;
}

void WindowClassRegistrar::UnregisterWindowClass() {
  UnregisterClass(kWindowClassName, nullptr);
  class_registered_ = false;
}

Win32Window::Win32Window() {
  ++g_active_window_count;
}

Win32Window::~Win32Window() {
  --g_active_window_count;
  Destroy();
}

bool Win32Window::Create(const std::wstring& title,
                         const Point& origin,
                         const Size& size) {
  Destroy();

  const wchar_t* window_class =
      WindowClassRegistrar::GetInstance()->GetWindowClass();

  int window_x = 0;
  int window_y = 0;
  int window_width = 0;
  int window_height = 0;
  start_maximized_ = false;

  const WindowBoundsState saved = LoadWindowState();
  if (saved.valid) {
    RECT saved_rect = {saved.x, saved.y, saved.x + saved.width,
                       saved.y + saved.height};
    HMONITOR monitor =
        MonitorFromRect(&saved_rect, MONITOR_DEFAULTTONEAREST);
    const UINT dpi = FlutterDesktopGetDpiForMonitor(monitor);
    const double scale_factor = dpi > 0 ? dpi / 96.0 : 1.0;
    const RECT clamped = ClampWindowRectToMonitor(
        saved_rect, Scale(800, scale_factor), Scale(560, scale_factor));
    normal_rect_ = clamped;
    window_x = clamped.left;
    window_y = clamped.top;
    window_width = clamped.right - clamped.left;
    window_height = clamped.bottom - clamped.top;
    start_maximized_ = saved.maximized;
  } else {
    const POINT target_point = {static_cast<LONG>(origin.x),
                                static_cast<LONG>(origin.y)};
    HMONITOR monitor =
        MonitorFromPoint(target_point, MONITOR_DEFAULTTONEAREST);
    UINT dpi = FlutterDesktopGetDpiForMonitor(monitor);
    double scale_factor = dpi / 96.0;

    // Never open larger than the monitor's work area: on a 175%-scaled laptop
    // a 1280x720 DIP window is 2240x1260 physical pixels and would hang off
    // the screen on all sides.
    MONITORINFO monitor_info = {};
    monitor_info.cbSize = sizeof(monitor_info);
    window_width = Scale(size.width, scale_factor);
    window_height = Scale(size.height, scale_factor);
    window_x = Scale(origin.x, scale_factor);
    window_y = Scale(origin.y, scale_factor);
    if (GetMonitorInfo(monitor, &monitor_info)) {
      const RECT work = monitor_info.rcWork;
      const int max_width = static_cast<int>((work.right - work.left) * 0.92);
      const int max_height = static_cast<int>((work.bottom - work.top) * 0.92);
      if (window_width > max_width) {
        window_width = max_width;
      }
      if (window_height > max_height) {
        window_height = max_height;
      }
      // Centre the window in the work area.
      window_x = work.left + (work.right - work.left - window_width) / 2;
      window_y = work.top + (work.bottom - work.top - window_height) / 2;
    }
    normal_rect_ = {window_x, window_y, window_x + window_width,
                    window_y + window_height};
  }

  HWND window = CreateWindow(window_class, title.c_str(), WS_OVERLAPPEDWINDOW,
                             window_x, window_y, window_width, window_height,
                             nullptr, nullptr, GetModuleHandle(nullptr), this);

  if (!window) {
    return false;
  }

  UpdateTheme(window);
  ApplyCustomFrame(window);
  // 提前触发 WM_NCCALCSIZE，确保 OnCreate 读取到的客户区即为无系统标题栏尺寸。
  SetWindowPos(window, nullptr, 0, 0, 0, 0,
               SWP_NOMOVE | SWP_NOSIZE | SWP_NOZORDER | SWP_FRAMECHANGED);

  return OnCreate();
}

bool Win32Window::Show() {
  if (!window_handle_) {
    return false;
  }
  const bool should_maximize = start_maximized_;
  start_maximized_ = false;
  return ShowWindow(window_handle_,
                    should_maximize ? SW_SHOWMAXIMIZED : SW_SHOWNORMAL);
}

void Win32Window::StartDragging() {
  if (!window_handle_ || is_fullscreen_) {
    return;
  }
  ReleaseCapture();
  SendMessage(window_handle_, WM_NCLBUTTONDOWN, HTCAPTION, 0);
}

void Win32Window::Minimize() {
  if (!window_handle_) {
    return;
  }
  ShowWindow(window_handle_, SW_MINIMIZE);
}

void Win32Window::ToggleMaximize() {
  if (!window_handle_ || is_fullscreen_) {
    return;
  }
  ShowWindow(window_handle_,
             IsZoomed(window_handle_) ? SW_RESTORE : SW_MAXIMIZE);
}

void Win32Window::Close() {
  if (!window_handle_) {
    return;
  }
  PostMessage(window_handle_, WM_CLOSE, 0, 0);
}

void Win32Window::ShowSystemMenu() {
  if (!window_handle_) {
    return;
  }
  HMENU menu = GetSystemMenu(window_handle_, FALSE);
  if (!menu) {
    return;
  }
  const bool zoomed = IsZoomed(window_handle_) != FALSE;
  EnableMenuItem(menu, SC_RESTORE,
                 MF_BYCOMMAND | (zoomed ? MF_ENABLED : MF_GRAYED));
  EnableMenuItem(
      menu, SC_MAXIMIZE,
      MF_BYCOMMAND | (zoomed || is_fullscreen_ ? MF_GRAYED : MF_ENABLED));
  EnableMenuItem(
      menu, SC_MOVE,
      MF_BYCOMMAND | (zoomed || is_fullscreen_ ? MF_GRAYED : MF_ENABLED));
  EnableMenuItem(
      menu, SC_SIZE,
      MF_BYCOMMAND | (zoomed || is_fullscreen_ ? MF_GRAYED : MF_ENABLED));

  POINT pt = {};
  GetCursorPos(&pt);
  const int cmd = TrackPopupMenu(menu, TPM_RIGHTBUTTON | TPM_RETURNCMD, pt.x,
                                 pt.y, 0, window_handle_, nullptr);
  if (cmd != 0) {
    PostMessage(window_handle_, WM_SYSCOMMAND, static_cast<WPARAM>(cmd), 0);
  }
}

void Win32Window::EnterFullscreen() {
  if (!window_handle_ || is_fullscreen_) {
    return;
  }
  was_maximized_before_fullscreen_ = (IsZoomed(window_handle_) != FALSE);
  if (!was_maximized_before_fullscreen_) {
    GetWindowRect(window_handle_, &normal_rect_);
  }
  is_fullscreen_ = true;

  const LONG_PTR style = GetWindowLongPtr(window_handle_, GWL_STYLE);
  SetWindowLongPtr(window_handle_, GWL_STYLE, style & ~WS_OVERLAPPEDWINDOW);

  HMONITOR monitor =
      MonitorFromWindow(window_handle_, MONITOR_DEFAULTTONEAREST);
  MONITORINFO mi = {};
  mi.cbSize = sizeof(mi);
  if (GetMonitorInfo(monitor, &mi)) {
    SetWindowPos(window_handle_, HWND_TOP, mi.rcMonitor.left, mi.rcMonitor.top,
                 mi.rcMonitor.right - mi.rcMonitor.left,
                 mi.rcMonitor.bottom - mi.rcMonitor.top,
                 SWP_NOOWNERZORDER | SWP_FRAMECHANGED);
  }

  if (child_content_ != nullptr) {
    const RECT rect = GetClientArea();
    MoveWindow(child_content_, rect.left, rect.top, rect.right - rect.left,
               rect.bottom - rect.top, TRUE);
    SetFocus(child_content_);
  }
  OnWindowStateChanged(false, true, is_focused_);
}

void Win32Window::ExitFullscreen() {
  if (!window_handle_ || !is_fullscreen_) {
    return;
  }
  is_fullscreen_ = false;

  const LONG_PTR style = GetWindowLongPtr(window_handle_, GWL_STYLE);
  SetWindowLongPtr(window_handle_, GWL_STYLE, style | WS_OVERLAPPEDWINDOW);

  if (was_maximized_before_fullscreen_) {
    SetWindowPos(window_handle_, nullptr, 0, 0, 0, 0,
                 SWP_NOMOVE | SWP_NOSIZE | SWP_NOZORDER | SWP_FRAMECHANGED);
    ShowWindow(window_handle_, SW_SHOWMAXIMIZED);
  } else {
    SetWindowPos(window_handle_, nullptr, normal_rect_.left, normal_rect_.top,
                 normal_rect_.right - normal_rect_.left,
                 normal_rect_.bottom - normal_rect_.top,
                 SWP_NOZORDER | SWP_FRAMECHANGED);
  }

  ApplyCustomFrame(window_handle_);
  if (child_content_ != nullptr) {
    const RECT rect = GetClientArea();
    MoveWindow(child_content_, rect.left, rect.top, rect.right - rect.left,
               rect.bottom - rect.top, TRUE);
    SetFocus(child_content_);
  }
  OnWindowStateChanged(IsZoomed(window_handle_) != FALSE, false, is_focused_);
}

bool Win32Window::IsMaximized() const {
  return window_handle_ != nullptr && !is_fullscreen_ &&
         IsZoomed(window_handle_) != FALSE;
}

bool Win32Window::IsFullscreen() const {
  return is_fullscreen_;
}

bool Win32Window::IsFocused() const {
  return is_focused_;
}

// static
LRESULT CALLBACK Win32Window::WndProc(HWND const window,
                                      UINT const message,
                                      WPARAM const wparam,
                                      LPARAM const lparam) noexcept {
  if (message == WM_NCCREATE) {
    auto window_struct = reinterpret_cast<CREATESTRUCT*>(lparam);
    SetWindowLongPtr(window, GWLP_USERDATA,
                     reinterpret_cast<LONG_PTR>(window_struct->lpCreateParams));

    auto that = static_cast<Win32Window*>(window_struct->lpCreateParams);
    EnableFullDpiSupportIfAvailable(window);
    that->window_handle_ = window;
  } else if (Win32Window* that = GetThisFromHandle(window)) {
    return that->MessageHandler(window, message, wparam, lparam);
  }

  return DefWindowProc(window, message, wparam, lparam);
}

// static
LRESULT CALLBACK Win32Window::ChildWindowProc(HWND hwnd,
                                              UINT message,
                                              WPARAM wparam,
                                              LPARAM lparam,
                                              UINT_PTR subclass_id,
                                              DWORD_PTR ref_data) noexcept {
  auto* that = reinterpret_cast<Win32Window*>(ref_data);
  if (message == WM_NCHITTEST && that != nullptr &&
      that->window_handle_ != nullptr && !that->is_fullscreen_ &&
      !IsZoomed(that->window_handle_)) {
    RECT win_rect = {};
    if (GetWindowRect(that->window_handle_, &win_rect)) {
      HMONITOR monitor =
          MonitorFromWindow(that->window_handle_, MONITOR_DEFAULTTONEAREST);
      const UINT dpi = FlutterDesktopGetDpiForMonitor(monitor);
      const double scale_factor = dpi > 0 ? dpi / 96.0 : 1.0;
      const int top_border = Scale(6, scale_factor);
      const int cursor_y = static_cast<int>(static_cast<short>(HIWORD(lparam)));
      if (cursor_y >= win_rect.top && cursor_y < win_rect.top + top_border) {
        return HTTRANSPARENT;
      }
    }
  } else if (message == WM_NCDESTROY) {
    RemoveWindowSubclass(hwnd, ChildWindowProc, subclass_id);
  }
  return DefSubclassProc(hwnd, message, wparam, lparam);
}

LRESULT
Win32Window::MessageHandler(HWND hwnd,
                            UINT const message,
                            WPARAM const wparam,
                            LPARAM const lparam) noexcept {
  switch (message) {
    case WM_DESTROY:
      window_handle_ = nullptr;
      Destroy();
      if (quit_on_close_) {
        PostQuitMessage(0);
      }
      return 0;

    case WM_CLOSE:
      PersistWindowState();
      break;

    case WM_NCCALCSIZE: {
      if (wparam == TRUE) {
        const LONG_PTR style = GetWindowLongPtr(hwnd, GWL_STYLE);
        if (is_fullscreen_ || (style & WS_OVERLAPPEDWINDOW) == 0) {
          return 0;
        }
        auto* params = reinterpret_cast<NCCALCSIZE_PARAMS*>(lparam);
        const RECT original = params->rgrc[0];
        DefWindowProc(hwnd, message, wparam, lparam);
        if (IsZoomed(hwnd)) {
          HMONITOR monitor = MonitorFromWindow(hwnd, MONITOR_DEFAULTTONEAREST);
          const UINT dpi = FlutterDesktopGetDpiForMonitor(monitor);
          const int frame_y =
              GetSystemMetricsForDpiCompat(SM_CYFRAME, dpi) +
              GetSystemMetricsForDpiCompat(SM_CXPADDEDBORDER, dpi);
          params->rgrc[0].top = original.top + frame_y;
          MONITORINFO mi = {};
          mi.cbSize = sizeof(mi);
          if (GetMonitorInfo(monitor, &mi) &&
              params->rgrc[0].top < mi.rcWork.top) {
            params->rgrc[0].top = mi.rcWork.top;
          }
        } else {
          // 仅收回顶部原生标题栏，保留左右下 3 个方向的原生缩放边缘。
          params->rgrc[0].top = original.top;
        }
        return 0;
      }
      break;
    }

    case WM_NCHITTEST: {
      const LRESULT hit = DefWindowProc(hwnd, message, wparam, lparam);
      if (!is_fullscreen_ && !IsZoomed(hwnd) && hit == HTCLIENT) {
        RECT win_rect = {};
        if (GetWindowRect(hwnd, &win_rect)) {
          HMONITOR monitor = MonitorFromWindow(hwnd, MONITOR_DEFAULTTONEAREST);
          const UINT dpi = FlutterDesktopGetDpiForMonitor(monitor);
          const double scale_factor = dpi > 0 ? dpi / 96.0 : 1.0;
          const int top_border = Scale(6, scale_factor);
          const int corner = Scale(12, scale_factor);
          const int cursor_x = static_cast<int>(static_cast<short>(LOWORD(lparam)));
          const int cursor_y = static_cast<int>(static_cast<short>(HIWORD(lparam)));
          if (cursor_y >= win_rect.top && cursor_y < win_rect.top + top_border) {
            if (cursor_x < win_rect.left + corner) {
              return HTTOPLEFT;
            }
            if (cursor_x >= win_rect.right - corner) {
              return HTTOPRIGHT;
            }
            return HTTOP;
          }
        }
      }
      return hit;
    }

    case WM_DWMCOMPOSITIONCHANGED:
      ApplyCustomFrame(hwnd);
      return 0;

    case WM_DPICHANGED: {
      auto newRectSize = reinterpret_cast<RECT*>(lparam);
      LONG newWidth = newRectSize->right - newRectSize->left;
      LONG newHeight = newRectSize->bottom - newRectSize->top;

      SetWindowPos(hwnd, nullptr, newRectSize->left, newRectSize->top, newWidth,
                   newHeight, SWP_NOZORDER | SWP_NOACTIVATE);
      if (!is_fullscreen_ && !IsZoomed(hwnd)) {
        normal_rect_ = *newRectSize;
      }
      return 0;
    }

    case WM_GETMINMAXINFO: {
      auto* minmax = reinterpret_cast<MINMAXINFO*>(lparam);
      HMONITOR monitor = MonitorFromWindow(hwnd, MONITOR_DEFAULTTONEAREST);
      UINT dpi = FlutterDesktopGetDpiForMonitor(monitor);
      double scale_factor = dpi > 0 ? dpi / 96.0 : 1.0;
      minmax->ptMinTrackSize.x = Scale(800, scale_factor);
      minmax->ptMinTrackSize.y = Scale(560, scale_factor);
      return 0;
    }

    case WM_MOVE: {
      if (IsWindowVisible(hwnd) && !is_fullscreen_ && !IsZoomed(hwnd) &&
          !IsIconic(hwnd)) {
        GetWindowRect(hwnd, &normal_rect_);
      }
      break;
    }

    case WM_EXITSIZEMOVE: {
      if (IsWindowVisible(hwnd) && !is_fullscreen_ && !IsZoomed(hwnd) &&
          !IsIconic(hwnd)) {
        GetWindowRect(hwnd, &normal_rect_);
      }
      PersistWindowState();
      break;
    }

    case WM_SIZE: {
      RECT rect = GetClientArea();
      if (child_content_ != nullptr) {
        // Size and position the child window.
        MoveWindow(child_content_, rect.left, rect.top, rect.right - rect.left,
                   rect.bottom - rect.top, TRUE);
      }
      if (IsWindowVisible(hwnd) && !is_fullscreen_) {
        if (wparam == SIZE_RESTORED) {
          GetWindowRect(hwnd, &normal_rect_);
        }
        if (wparam == SIZE_MAXIMIZED || wparam == SIZE_RESTORED) {
          OnWindowStateChanged(wparam == SIZE_MAXIMIZED, is_fullscreen_,
                               is_focused_);
          PersistWindowState();
        }
      }
      return 0;
    }

    case WM_ACTIVATE: {
      is_focused_ = (LOWORD(wparam) != WA_INACTIVE);
      if (is_focused_ && child_content_ != nullptr) {
        SetFocus(child_content_);
      }
      OnWindowStateChanged(IsZoomed(hwnd) != FALSE, is_fullscreen_, is_focused_);
      return 0;
    }

    case WM_DWMCOLORIZATIONCOLORCHANGED:
      UpdateTheme(hwnd);
      return 0;
  }

  return DefWindowProc(hwnd, message, wparam, lparam);
}

void Win32Window::Destroy() {
  if (child_content_ != nullptr && IsWindow(child_content_)) {
    RemoveWindowSubclass(child_content_, ChildWindowProc, kChildSubclassId);
  }
  child_content_ = nullptr;

  OnDestroy();

  if (window_handle_) {
    DestroyWindow(window_handle_);
    window_handle_ = nullptr;
  }
  if (g_active_window_count == 0) {
    WindowClassRegistrar::GetInstance()->UnregisterWindowClass();
  }
}

Win32Window* Win32Window::GetThisFromHandle(HWND const window) noexcept {
  return reinterpret_cast<Win32Window*>(
      GetWindowLongPtr(window, GWLP_USERDATA));
}

void Win32Window::SetChildContent(HWND content) {
  child_content_ = content;
  SetParent(content, window_handle_);
  SetWindowSubclass(content, ChildWindowProc, kChildSubclassId,
                    reinterpret_cast<DWORD_PTR>(this));
  RECT frame = GetClientArea();

  MoveWindow(content, frame.left, frame.top, frame.right - frame.left,
             frame.bottom - frame.top, true);

  SetFocus(child_content_);
}

RECT Win32Window::GetClientArea() {
  RECT frame;
  GetClientRect(window_handle_, &frame);
  return frame;
}

HWND Win32Window::GetHandle() {
  return window_handle_;
}

void Win32Window::SetQuitOnClose(bool quit_on_close) {
  quit_on_close_ = quit_on_close;
}

bool Win32Window::OnCreate() {
  // No-op; provided for subclasses.
  return true;
}

void Win32Window::OnDestroy() {
  // No-op; provided for subclasses.
}

void Win32Window::PersistWindowState() const {
  if (!window_handle_) {
    return;
  }
  RECT target = normal_rect_;
  if (!is_fullscreen_ && IsWindowVisible(window_handle_) &&
      !IsZoomed(window_handle_) && !IsIconic(window_handle_)) {
    GetWindowRect(window_handle_, &target);
  }
  WindowBoundsState state;
  state.x = target.left;
  state.y = target.top;
  state.width = target.right - target.left;
  state.height = target.bottom - target.top;
  state.maximized = is_fullscreen_ ? was_maximized_before_fullscreen_
                                   : (IsZoomed(window_handle_) != FALSE);
  state.valid = state.width >= 320 && state.height >= 240;
  SaveWindowState(state);
}

void Win32Window::UpdateTheme(HWND const window) {
  DWORD light_mode;
  DWORD light_mode_size = sizeof(light_mode);
  LSTATUS result = RegGetValue(HKEY_CURRENT_USER, kGetPreferredBrightnessRegKey,
                               kGetPreferredBrightnessRegValue,
                               RRF_RT_REG_DWORD, nullptr, &light_mode,
                               &light_mode_size);

  if (result == ERROR_SUCCESS) {
    BOOL enable_dark_mode = light_mode == 0;
    DwmSetWindowAttribute(window, DWMWA_USE_IMMERSIVE_DARK_MODE,
                          &enable_dark_mode, sizeof(enable_dark_mode));
  }
}
