#include "flutter_window.h"

#include <flutter/standard_method_codec.h>

#include <optional>
#include <string>

#include "flutter/generated_plugin_registrant.h"

namespace {

flutter::EncodableValue BuildWindowStateMap(bool is_maximized,
                                            bool is_fullscreen,
                                            bool is_focused) {
  return flutter::EncodableValue(flutter::EncodableMap{
      {flutter::EncodableValue("isMaximized"),
       flutter::EncodableValue(is_maximized)},
      {flutter::EncodableValue("isFullscreen"),
       flutter::EncodableValue(is_fullscreen)},
      {flutter::EncodableValue("isFocused"),
       flutter::EncodableValue(is_focused)},
  });
}

}  // namespace

FlutterWindow::FlutterWindow(const flutter::DartProject& project)
    : project_(project) {}

FlutterWindow::~FlutterWindow() {}

bool FlutterWindow::OnCreate() {
  if (!Win32Window::OnCreate()) {
    return false;
  }

  RECT frame = GetClientArea();

  // The size here must match the window dimensions to avoid unnecessary surface
  // creation / destruction in the startup path.
  flutter_controller_ = std::make_unique<flutter::FlutterViewController>(
      frame.right - frame.left, frame.bottom - frame.top, project_);
  // Ensure that basic setup of the controller was successful.
  if (!flutter_controller_->engine() || !flutter_controller_->view()) {
    return false;
  }
  RegisterPlugins(flutter_controller_->engine());

  window_channel_ =
      std::make_unique<flutter::MethodChannel<flutter::EncodableValue>>(
          flutter_controller_->engine()->messenger(), "odvp/window",
          &flutter::StandardMethodCodec::GetInstance());
  window_channel_->SetMethodCallHandler(
      [this](const flutter::MethodCall<flutter::EncodableValue>& call,
             std::unique_ptr<flutter::MethodResult<flutter::EncodableValue>>
                 result) {
        const std::string& method = call.method_name();
        if (method == "getState") {
          result->Success(BuildWindowStateMap(IsMaximized(), IsFullscreen(),
                                              IsFocused()));
        } else if (method == "startDragging") {
          StartDragging();
          result->Success();
        } else if (method == "minimize") {
          Minimize();
          result->Success();
        } else if (method == "toggleMaximize") {
          ToggleMaximize();
          result->Success();
        } else if (method == "close") {
          Close();
          result->Success();
        } else if (method == "showSystemMenu") {
          ShowSystemMenu();
          result->Success();
        } else if (method == "enterFullscreen") {
          EnterFullscreen();
          result->Success();
        } else if (method == "exitFullscreen") {
          ExitFullscreen();
          result->Success();
        } else {
          result->NotImplemented();
        }
      });

  SetChildContent(flutter_controller_->view()->GetNativeWindow());

  flutter_controller_->engine()->SetNextFrameCallback([&]() {
    this->Show();
  });

  // Flutter can complete the first frame before the "show window" callback is
  // registered. The following call ensures a frame is pending to ensure the
  // window is shown. It is a no-op if the first frame hasn't completed yet.
  flutter_controller_->ForceRedraw();

  return true;
}

void FlutterWindow::OnDestroy() {
  window_channel_.reset();
  if (flutter_controller_) {
    flutter_controller_ = nullptr;
  }

  Win32Window::OnDestroy();
}

void FlutterWindow::OnWindowStateChanged(bool is_maximized,
                                         bool is_fullscreen,
                                         bool is_focused) {
  if (!window_channel_ || !flutter_controller_) {
    return;
  }
  if (has_sent_state_ && last_sent_maximized_ == is_maximized &&
      last_sent_fullscreen_ == is_fullscreen &&
      last_sent_focused_ == is_focused) {
    return;
  }
  has_sent_state_ = true;
  last_sent_maximized_ = is_maximized;
  last_sent_fullscreen_ = is_fullscreen;
  last_sent_focused_ = is_focused;

  window_channel_->InvokeMethod(
      "onStateChanged",
      std::make_unique<flutter::EncodableValue>(
          BuildWindowStateMap(is_maximized, is_fullscreen, is_focused)));
}

LRESULT
FlutterWindow::MessageHandler(HWND hwnd, UINT const message,
                              WPARAM const wparam,
                              LPARAM const lparam) noexcept {
  // Give Flutter, including plugins, an opportunity to handle window messages.
  if (flutter_controller_) {
    std::optional<LRESULT> result =
        flutter_controller_->HandleTopLevelWindowProc(hwnd, message, wparam,
                                                      lparam);
    if (result) {
      return *result;
    }
  }

  switch (message) {
    case WM_FONTCHANGE:
      flutter_controller_->engine()->ReloadSystemFonts();
      break;
  }

  return Win32Window::MessageHandler(hwnd, message, wparam, lparam);
}
