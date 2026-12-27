import 'dart:io';

import 'package:flutter/foundation.dart';

/// In debug usa il server locale. Per un dispositivo fisico si può impostare
/// --dart-define=TASKLY_API_BASE=... includendo il percorso /api.
class Config {
  Config._();

  static String get apiBase {
    const override = String.fromEnvironment('TASKLY_API_BASE');
    if (override.isNotEmpty) {
      final uri = Uri.parse(override);
      if (!uri.hasAuthority || (!kDebugMode && uri.scheme != 'https')) {
        throw ArgumentError('TASKLY_API_BASE non valido');
      }
      return override.replaceFirst(RegExp(r'/+$'), '');
    }
    if (!kDebugMode) return 'https://taskly-productivity.vercel.app/api';
    if (!kIsWeb && Platform.isAndroid) return 'http://10.0.2.2:3000/api';
    return 'http://localhost:3000/api';
  }
}
