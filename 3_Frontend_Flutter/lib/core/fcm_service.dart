import 'dart:async';

import 'package:firebase_core/firebase_core.dart';
import 'package:firebase_messaging/firebase_messaging.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter_dotenv/flutter_dotenv.dart';

import 'api.dart';
import 'notification_service.dart';

@pragma('vm:entry-point')
Future<void> _firebaseBackgroundHandler(RemoteMessage message) async {
  // Khi App da tat han, he dieu hanh Android tu hien thi notification tren thanh trang thai
  // theo kenh thermoguard_alerts_v1 da khai bao trong AndroidManifest.xml.
  if (Firebase.apps.isEmpty) {
    try {
      await Firebase.initializeApp();
    } catch (_) {}
  }
}

/// Push Notification qua Firebase Cloud Messaging (FCM).
/// Giup dien thoai rung / bao chuong khi co canh bao ke ca khi da tat han App.
class FcmService {
  FcmService._();
  static final FcmService I = FcmService._();

  bool _initTried = false;
  bool enabled = false;
  String? _token;
  StreamSubscription<String>? _refreshSub;
  StreamSubscription<RemoteMessage>? _fgSub;

  static String? _env(String k) {
    final v = dotenv.env[k]?.trim();
    return (v == null || v.isEmpty) ? null : v;
  }

  /// Khoi tao Firebase tu native strings.xml hoac .env. Tra ve true neu da san sang.
  Future<bool> _init() async {
    if (enabled) return true;
    if (_initTried || kIsWeb) return false;
    _initTried = true;
    try {
      if (Firebase.apps.isEmpty) {
        final projectId = _env('FIREBASE_PROJECT_ID');
        final appId = _env('FIREBASE_APP_ID');
        final apiKey = _env('FIREBASE_API_KEY');
        final senderId = _env('FIREBASE_SENDER_ID');
        if (projectId != null && appId != null && apiKey != null && senderId != null) {
          await Firebase.initializeApp(
            options: FirebaseOptions(
              apiKey: apiKey,
              appId: appId,
              messagingSenderId: senderId,
              projectId: projectId,
            ),
          );
        } else {
          await Firebase.initializeApp();
        }
      }

      FirebaseMessaging.onBackgroundMessage(_firebaseBackgroundHandler);
      await FirebaseMessaging.instance.requestPermission(alert: true, badge: true, sound: true);
      await FirebaseMessaging.instance.setForegroundNotificationPresentationOptions(
        alert: true,
        badge: true,
        sound: true,
      );

      // Khi App dang mo, van hien banner chuong/rung neu nhan Push FCM
      _fgSub ??= FirebaseMessaging.onMessage.listen((msg) {
        final n = msg.notification;
        if (n != null) {
          NotificationService.I.showAlert(
            id: DateTime.now().millisecondsSinceEpoch.remainder(100000),
            title: n.title ?? 'ThermoGuard IoT',
            body: n.body ?? '',
            isDanger: (msg.data['level'] ?? 'DANGER') == 'DANGER',
          );
        }
      });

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

  /// Gui thu 1 thong bao Push tu may chu (hen sau 10s de kip vuot tat App).
  Future<String> sendTest() async {
    _initTried = false;
    if (!await _init()) {
      return 'Không khởi tạo được Firebase trên thiết bị này.';
    }
    await registerWithServer();
    try {
      final j = await Session.I.post('push/test?delay=10', {});
      if (j['ok'] == true) {
        return 'Đã hẹn gửi sau ${j['scheduled_in'] ?? 10}s — hãy VUỐT TẮT HẲN App ngay bây giờ để thử!';
      }
      return (j['message'] ?? 'Máy chủ chưa gửi được Push').toString();
    } catch (e) {
      return 'Lỗi: $e';
    }
  }
}
