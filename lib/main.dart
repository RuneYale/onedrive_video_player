/// [INPUT]: depends on ProviderScope, MediaKit, DesktopWindowService, and OneDriveVideoApp
/// [OUTPUT]: application entrypoint initializing libmpv, desktop window bridge, and root widget
/// [POS]: lib/ bootstrap module
/// [PROTOCOL]: Update this header on change, then check GEMINI.md
library;

import 'dart:async';

import 'package:material_ui/material_ui.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:media_kit/media_kit.dart';

import 'app.dart';
import 'core/services/desktop_window_service.dart';

void main() {
  WidgetsFlutterBinding.ensureInitialized();
  MediaKit.ensureInitialized();
  unawaited(DesktopWindowService.instance.initialize());
  runApp(const ProviderScope(child: OneDriveVideoApp()));
}
