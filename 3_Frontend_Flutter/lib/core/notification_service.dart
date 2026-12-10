import 'package:flutter/foundation.dart';
import 'package:flutter_local_notifications/flutter_local_notifications.dart';

class NotificationService {
  NotificationService._();
  static final NotificationService I = NotificationService._();

  final FlutterLocalNotificationsPlugin _plugin = FlutterLocalNotificationsPlugin();
  bool _ready = false;

  Future<void> init() async {
    if (_ready || kIsWeb) return;
    try {
      const androidInit = AndroidInitializationSettings('@mipmap/ic_launcher');
      const darwinInit = DarwinInitializationSettings(
        requestAlertPermission: true,
        requestBadgePermission: true,
        requestSoundPermission: true,
      );
      const settings = InitializationSettings(android: androidInit, iOS: darwinInit, macOS: darwinInit);
      await _plugin.initialize(settings: settings);

      final androidImpl = _plugin.resolvePlatformSpecificImplementation<AndroidFlutterLocalNotificationsPlugin>();
      await androidImpl?.requestNotificationsPermission();
      // Tao san kenh "Canh bao" de Push FCM (khi tat App) rung & keu chuong o muc cao nhat
      await androidImpl?.createNotificationChannel(const AndroidNotificationChannel(
        'thermoguard_alerts_v1',
        'Cảnh báo Trạm IoT',
        description: 'Thông báo sự cố nhiệt độ, độ ẩm, TDS và mất kết nối từ ThermoGuard',
        importance: Importance.max,
      ));
      _ready = true;
    } catch (_) {}
  }

  Future<void> showAlert({
    required int id,
    required String title,
    required String body,
    bool isDanger = true,
  }) async {
    if (kIsWeb) return;
    if (!_ready) await init();
    try {
      final androidDetails = AndroidNotificationDetails(
        'thermoguard_alerts_v1',
        'Cảnh báo Trạm IoT',
        channelDescription: 'Thông báo sự cố nhiệt độ, độ ẩm, TDS và mất kết nối từ ThermoGuard',
        importance: Importance.max,
        priority: Priority.high,
        enableVibration: true,
        playSound: true,
        visibility: NotificationVisibility.public,
      );
      const darwinDetails = DarwinNotificationDetails(presentAlert: true, presentBadge: true, presentSound: true);
      final details = NotificationDetails(android: androidDetails, iOS: darwinDetails, macOS: darwinDetails);
      await _plugin.show(id: id, title: title, body: body, notificationDetails: details);
    } catch (_) {}
  }
}
