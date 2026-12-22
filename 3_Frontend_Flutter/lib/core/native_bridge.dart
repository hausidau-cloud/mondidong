import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:shared_preferences/shared_preferences.dart';

import '../models/models.dart';

/// Quản lý chế độ Sáng / Tối (Dark / Light Mode) toàn ứng dụng
class ThemeController extends ChangeNotifier {
  ThemeController._();
  static final ThemeController I = ThemeController._();

  ThemeMode _mode = ThemeMode.dark;
  ThemeMode get mode => _mode;
  bool get isDark => _mode == ThemeMode.dark;

  Future<void> load() async {
    try {
      final sp = await SharedPreferences.getInstance();
      final saved = sp.getString('tg_theme_mode');
      _mode = saved == 'light' ? ThemeMode.light : ThemeMode.dark;
      notifyListeners();
    } catch (_) {}
  }

  Future<void> toggle() async {
    _mode = isDark ? ThemeMode.light : ThemeMode.dark;
    notifyListeners();
    try {
      final sp = await SharedPreferences.getInstance();
      await sp.setString('tg_theme_mode', isDark ? 'dark' : 'light');
    } catch (_) {}
  }
}

/// Cầu nối Native Android: Rung SOS, Đọc giọng nói Tiếng Việt (TTS) & Cập nhật Home Screen Widget
class NativeBridge {
  NativeBridge._();
  static final NativeBridge I = NativeBridge._();

  static const _ch = MethodChannel('thermoguard/native');
  bool ttsEnabled = true;

  Future<void> loadPrefs() async {
    try {
      final sp = await SharedPreferences.getInstance();
      ttsEnabled = sp.getBool('tg_tts_sos_enabled') ?? true;
    } catch (_) {}
  }

  Future<void> setTtsEnabled(bool val) async {
    ttsEnabled = val;
    try {
      final sp = await SharedPreferences.getInstance();
      await sp.setBool('tg_tts_sos_enabled', val);
    } catch (_) {}
  }

  Future<void> speakVietnamese(String text) async {
    if (text.trim().isEmpty) return;
    try {
      await _ch.invokeMethod('speakVi', {'text': text.trim()});
    } catch (_) {}
  }

  Future<void> vibrateSos() async {
    try {
      await _ch.invokeMethod('vibrateSos');
    } catch (_) {
      await HapticFeedback.heavyImpact();
    }
  }

  Future<void> triggerDangerVoiceAndSos(String spokenText) async {
    if (!ttsEnabled) return;
    await vibrateSos();
    await speakVietnamese(spokenText);
  }

  Future<void> updateHomeWidget(Station s) async {
    try {
      final now = DateTime.now();
      final hh = now.hour.toString().padLeft(2, '0');
      final mm = now.minute.toString().padLeft(2, '0');
      await _ch.invokeMethod('updateWidget', {
        'station': s.name,
        'temp': s.airTemp != null ? '${s.airTemp!.toStringAsFixed(1)}°C' : '--°C',
        'hum': s.airHum != null ? '${s.airHum!.toStringAsFixed(0)}%' : '--%',
        'tds': s.tds != null ? '${s.tds} ppm' : '--',
        'relay': s.relayOn ? 'BẬT (${s.relayMode})' : 'TẮT (${s.relayMode})',
        'status': !s.online
            ? 'OFFLINE'
            : s.status == 'DANGER'
                ? 'NGUY HIỂM'
                : s.status == 'WARNING'
                    ? 'CẢNH BÁO'
                    : 'ỔN ĐỊNH',
        'updatedAt': '$hh:$mm',
      });
    } catch (_) {}
  }
}
