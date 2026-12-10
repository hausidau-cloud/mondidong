import 'dart:async';

import 'package:firebase_core/firebase_core.dart';
import 'package:firebase_messaging/firebase_messaging.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter_dotenv/flutter_dotenv.dart';

import 'api.dart';

/// Push Notification qua Firebase Cloud Messaging (FCM).
/// Giup dien thoai rung / bao chuong khi co canh bao ke ca khi da tat han App.
///
/// Cau hinh trong file `.env` (lay tu file google-services.json cua Firebase):
///   FIREBASE_PROJECT_ID=...      (project_info.project_id)
///   FIREBASE_APP_ID=...          (client[0].client_info.mobilesdk_app_id)
///   FIREBASE_API_KEY=...         (client[0].api_key[0].current_key)
///   FIREBASE_SENDER_ID=...       (project_info.project_number)
///
/// Chua cau hinh -> service tu bo qua, App van chay binh thuong.
class FcmService {
  FcmService._();
  static final FcmService I = FcmService._();

  bool _initTried = false;
  bool enabled = false;
  String? _token;
  StreamSubscription<String>? _refreshSub;

  static String? _env(String k) {
    final v = dotenv.env[k]?.trim();
    return (v == null || v.isEmpty) ? null : v;
  }

  /// Khoi tao Firebase tu .env. Tra ve true neu da san sang.
  Future<bool> _init() async {
    if (enabled) return true;
    if (_initTried || kIsWeb) return false;
    _initTried = true;
    try {
      final projectId = _env('FIREBASE_PROJECT_ID');
      final appId = _env('FIREBASE_APP_ID');
      final apiKey = _env('FIREBASE_API_KEY');
      final senderId = _env('FIREBASE_SENDER_ID');
      if (projectId == null || appId == null || apiKey == null || senderId == null) {
        debugPrint('>> FCM: chua cau hinh FIREBASE_* trong .env, bo qua push');
        return false;
      }
      await Firebase.initializeApp(
        options: FirebaseOptions(
          apiKey: apiKey,
          appId: appId,
          messagingSenderId: senderId,
          projectId: projectId,
        ),
      );
      await FirebaseMessaging.instance.requestPermission(alert: true, badge: true, sound: true);
      enabled = true;
      return true;
    } catch (e) {
      debugPrint('>> FCM init loi: $e');
      return false;
    }
  }

  /// Goi sau khi dang nhap: lay FCM token va gui len may chu de nhan canh bao.
  Future<void> registerWithServer() async {
    if (!await _init()) return;
    try {
      // ignore: deprecated_member_use
      final token = await FirebaseMessaging.instance.getToken();
      if (token == null) return;
      _token = token;
      await Session.I.post('push/register', {'token': token});
      // ignore: deprecated_member_use
      _refreshSub ??= FirebaseMessaging.instance.onTokenRefresh.listen((t) async {
        _token = t;
        try {
          await Session.I.post('push/register', {'token': t});
        } catch (_) {}
      });
    } catch (e) {
      debugPrint('>> FCM dang ky token loi: $e');
    }
  }

  /// Goi khi dang xuat: ngung nhan canh bao tren may nay.
  Future<void> unregisterFromServer() async {
    final t = _token;
    if (!enabled || t == null) return;
    try {
      await Session.I.post('push/unregister', {'token': t});
    } catch (_) {}
  }

  /// Gui thu 1 thong bao Push tu may chu. Tra ve thong diep ket qua de hien cho nguoi dung.
  Future<String> sendTest() async {
    if (!await _init()) {
      return 'App chưa cấu hình Firebase (thiếu FIREBASE_* trong file .env).';
    }
    await registerWithServer();
    try {
      final j = await Session.I.post('push/test?delay=15', {});
      if (j['ok'] == true) {
        return 'Đã hẹn gửi sau ${j['scheduled_in'] ?? 15}s — hãy VUỐT TẮT HẲN App ngay bây giờ để thử!';
      }
      return (j['message'] ?? 'Máy chủ chưa gửi được Push').toString();
    } catch (e) {
      return 'Lỗi: $e';
    }
  }
}
