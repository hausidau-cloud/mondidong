import 'package:flutter/material.dart';
import 'package:local_auth/local_auth.dart';

import '../core/api.dart';
import '../core/fcm_service.dart';
import '../core/format.dart';
import '../core/native_bridge.dart';
import '../core/theme.dart';
import '../widgets/common.dart';
import 'analytics_screen.dart';
import 'devices_screen.dart';
import 'staff_screen.dart';

class SettingsScreen extends StatelessWidget {
  const SettingsScreen({super.key});

  @override
  Widget build(BuildContext context) {
    final u = Session.I.user;
    final w = MediaQuery.sizeOf(context).width;
    final pad = w >= 600 ? 24.0 : 16.0;
    final initials = (u?.fullName ?? '?').trim().split(RegExp(r'\s+')).where((e) => e.isNotEmpty).toList();
    final ini = initials.isEmpty ? '?' : initials.skip(initials.length > 1 ? initials.length - 2 : 0).map((e) => e[0]).join().toUpperCase();

    return Scaffold(
      appBar: AppBar(titleSpacing: pad, title: const Text('Tài khoản')),
      body: ListView(padding: EdgeInsets.fromLTRB(pad, 4, pad, 28), children: [
        Center(
          child: ConstrainedBox(
            constraints: const BoxConstraints(maxWidth: 720),
            child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
              Card(
                child: Padding(
                  padding: const EdgeInsets.all(18),
                  child: Row(children: [
                    Container(
                      width: 56,
                      height: 56,
                      alignment: Alignment.center,
                      decoration: const BoxDecoration(shape: BoxShape.circle, gradient: LinearGradient(colors: [AppColors.accent, AppColors.hum])),
                      child: Text(ini, style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 18, color: Color(0xFF04131D))),
                    ),
                    const SizedBox(width: 14),
                    Expanded(
                      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                        Text(u?.fullName ?? '', style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 17)),
                        Text('@${u?.username ?? ''} · ${Session.I.isAdmin ? 'Quản trị viên' : 'Kỹ thuật viên'}', style: const TextStyle(color: AppColors.muted)),
                        if (u?.email != null && u!.email!.isNotEmpty)
                          Padding(
                            padding: const EdgeInsets.only(top: 3),
                            child: Row(
                              children: [
                                const Icon(Icons.email_outlined, size: 13, color: AppColors.accent),
                                const SizedBox(width: 4),
                                Text(u.email!, style: const TextStyle(fontSize: 12, color: AppColors.text2)),
                              ],
                            ),
                          ),
                      ]),
                    ),
                  ]),
                ),
              ),
              const SizedBox(height: 16),
              // Card thông báo cảnh báo qua Gmail
              Card(
                child: Padding(
                  padding: const EdgeInsets.all(16),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Row(
                        children: [
                          Container(
                            padding: const EdgeInsets.all(8),
                            decoration: BoxDecoration(
                              color: const Color(0xFFEA4335).withValues(alpha: 0.15),
                              borderRadius: BorderRadius.circular(8),
                            ),
                            child: const Icon(Icons.mark_email_unread_rounded, color: Color(0xFFEA4335), size: 22),
                          ),
                          const SizedBox(width: 12),
                          const Expanded(
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Text('Cảnh báo vượt ngưỡng qua Gmail', style: TextStyle(fontWeight: FontWeight.w700, fontSize: 15)),
                                SizedBox(height: 2),
                                Text('Tự động gửi email khi nhiệt độ / độ ẩm nguy hiểm', style: TextStyle(color: AppColors.muted, fontSize: 12)),
                              ],
                            ),
                          ),
                        ],
                      ),
                      const SizedBox(height: 14),
                      Container(
                        padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
                        decoration: BoxDecoration(
                          color: AppColors.surface3,
                          borderRadius: BorderRadius.circular(10),
                          border: Border.all(color: AppColors.border.withValues(alpha: 0.5)),
                        ),
                        child: Row(
                          children: [
                            const Icon(Icons.alternate_email_rounded, size: 18, color: AppColors.accent),
                            const SizedBox(width: 10),
                            Expanded(
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  const Text('Gmail nhận cảnh báo:', style: TextStyle(fontSize: 11, color: AppColors.muted)),
                                  Text(
                                    u?.email != null && u!.email!.isNotEmpty ? u.email! : 'Chưa cài đặt (nhấn Cài đặt để thêm)',
                                    style: TextStyle(
                                      fontWeight: FontWeight.w600,
                                      fontSize: 13,
                                      color: u?.email != null && u!.email!.isNotEmpty ? AppColors.text : AppColors.warn,
                                    ),
                                  ),
                                ],
                              ),
                            ),
                            TextButton.icon(
                              style: TextButton.styleFrom(visualDensity: VisualDensity.compact),
                              icon: const Icon(Icons.edit_outlined, size: 14),
                              label: Text(u?.email != null && u!.email!.isNotEmpty ? 'Đổi' : 'Cài đặt'),
                              onPressed: () => _updateEmailDialog(context),
                            ),
                          ],
                        ),
                      ),
                      const SizedBox(height: 10),
                      SizedBox(
                        width: double.infinity,
                        child: OutlinedButton.icon(
                          style: OutlinedButton.styleFrom(
                            side: const BorderSide(color: Color(0xFFEA4335)),
                            foregroundColor: const Color(0xFFEA4335),
                            padding: const EdgeInsets.symmetric(vertical: 11),
                            shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10)),
                          ),
                          icon: const Icon(Icons.send_rounded, size: 16),
                          label: const Text('📧 Gửi Thử Email Cảnh Báo Ngay', style: TextStyle(fontWeight: FontWeight.w600, fontSize: 13)),
                          onPressed: () => _sendTestAlertEmail(context),
                        ),
                      ),
                    ],
                  ),
                ),
              ),
              const SizedBox(height: 16),
              Card(
                child: Column(children: [
                  ListTile(
                    leading: const Icon(Icons.dns_outlined, color: AppColors.accent),
                    title: const Text('Máy chủ Cloud API'),
                    subtitle: Text(Session.I.baseUrl, style: const TextStyle(color: AppColors.muted)),
                  ),
                  const Divider(),
                  ListTile(
                    leading: const Icon(Icons.notifications_active_rounded, color: AppColors.warn),
                    title: const Text('Thông báo đẩy (khi tắt App)'),
                    subtitle: const Text('Gửi thử Push FCM — rung/báo chuông cả khi đã thoát App', style: TextStyle(color: AppColors.muted, fontSize: 12.5)),
                    trailing: const Icon(Icons.chevron_right_rounded),
                    onTap: () async {
                      toast(context, 'Đang gửi thông báo thử...');
                      final msg = await FcmService.I.sendTest();
                      if (context.mounted) toast(context, msg);
                    },
                  ),
                  const Divider(),
                  StatefulBuilder(
                    builder: (ctx, setS) => SwitchListTile(
                      secondary: const Icon(Icons.record_voice_over_rounded, color: AppColors.warn),
                      title: const Text('Rung SOS & Đọc cảnh báo Tiếng Việt'),
                      subtitle: const Text('Tự rung SOS và đọc to khi có trạm vượt ngưỡng', style: TextStyle(color: AppColors.muted, fontSize: 12)),
                      value: NativeBridge.I.ttsEnabled,
                      onChanged: (v) async {
                        await NativeBridge.I.setTtsEnabled(v);
                        setS(() {});
                        if (v) {
                          NativeBridge.I.triggerDangerVoiceAndSos('Đã bật chế độ rung SOS và đọc cảnh báo tiếng Việt.');
                        }
                      },
                    ),
                  ),
                  const Divider(),
                  ListenableBuilder(
                    listenable: ThemeController.I,
                    builder: (ctx, _) => SwitchListTile(
                      secondary: Icon(
                        ThemeController.I.isDark ? Icons.dark_mode_rounded : Icons.light_mode_rounded,
                        color: AppColors.accent,
                      ),
                      title: Text(ThemeController.I.isDark ? 'Giao diện Tối (Dark Mode)' : 'Giao diện Sáng (Light Mode)'),
                      subtitle: const Text('Chuyển nhanh sang nền sáng khi xem ngoài trời nắng', style: TextStyle(color: AppColors.muted, fontSize: 12)),
                      value: !ThemeController.I.isDark,
                      onChanged: (_) => ThemeController.I.toggle(),
                    ),
                  ),
                  const Divider(),
                  ListTile(
                    leading: const Icon(Icons.insights_rounded, color: AppColors.ok),
                    title: const Text('Thống kê Điện năng (kWh) & Giờ nóng'),
                    subtitle: const Text('Xem bản đồ nhiệt 24h, ước tính điện năng và phân loại sự cố', style: TextStyle(color: AppColors.muted, fontSize: 12.5)),
                    trailing: const Icon(Icons.chevron_right_rounded),
                    onTap: () => Navigator.push(context, MaterialPageRoute(builder: (_) => const AnalyticsScreen())),
                  ),
                  const Divider(),
                  ListTile(
                    leading: const Icon(Icons.fingerprint_rounded, color: AppColors.air),
                    title: const Text('Sinh trắc học (Khuôn mặt & Vân tay)'),
                    subtitle: const Text('Đăng nhập nhanh 1-chạm không cần gõ mật khẩu', style: TextStyle(color: AppColors.muted, fontSize: 12.5)),
                    trailing: const Icon(Icons.chevron_right_rounded),
                    onTap: () => _testBiometrics(context),
                  ),
                  const Divider(),
                  ListTile(
                    leading: const Icon(Icons.password_rounded, color: AppColors.hum),
                    title: const Text('Đổi mật khẩu'),
                    trailing: const Icon(Icons.chevron_right_rounded),
                    onTap: () => _changePassword(context),
                  ),
                  const Divider(),
                  ListTile(
                    leading: const Icon(Icons.logout_rounded, color: AppColors.danger),
                    title: const Text('Đăng xuất', style: TextStyle(color: AppColors.danger, fontWeight: FontWeight.w600)),
                    onTap: () async {
                      final ok = await showDialog<bool>(
                        context: context,
                        builder: (c) => AlertDialog(
                          backgroundColor: AppColors.surface,
                          title: const Text('Đăng xuất?'),
                          content: const Text('Bạn sẽ cần đăng nhập lại để xem các trạm.'),
                          actions: [
                            TextButton(onPressed: () => Navigator.pop(c, false), child: const Text('Huỷ')),
                            FilledButton(onPressed: () => Navigator.pop(c, true), child: const Text('Đăng xuất')),
                          ],
                        ),
                      );
                      if (ok == true) await Session.I.logout();
                    },
                  ),
                ]),
              ),
              if (Session.I.isAdmin) ...[
                const SizedBox(height: 16),
                Card(
                  child: Column(children: [
                    ListTile(
                      leading: const Icon(Icons.developer_board_rounded, color: AppColors.probe),
                      title: const Text('Quản lý thiết bị phần cứng IoT'),
                      subtitle: const Text('Mã thiết bị Pico 2 W, API Key HMAC, thêm / xóa thiết bị', style: TextStyle(color: AppColors.muted, fontSize: 12.5)),
                      trailing: const Icon(Icons.chevron_right_rounded),
                      onTap: () => Navigator.push(context, MaterialPageRoute(builder: (_) => const DevicesScreen())),
                    ),
                    const Divider(height: 1),
                    ListTile(
                      leading: const Icon(Icons.people_alt_rounded, color: AppColors.accent),
                      title: const Text('Quản lý nhân sự & Phân công trạm'),
                      subtitle: const Text('Thêm nhân viên, đổi trạm phụ trách, xóa tài khoản', style: TextStyle(color: AppColors.muted, fontSize: 12.5)),
                      trailing: const Icon(Icons.chevron_right_rounded),
                      onTap: () => Navigator.push(context, MaterialPageRoute(builder: (_) => const StaffScreen())),
                    ),
                  ]),
                ),
              ],
              const SizedBox(height: 16),
              const SectionCard(
                title: 'Về hệ thống ThermoGuard',
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  _About(Icons.memory_rounded, 'Phần cứng',
                      'Trạm 1: Raspberry Pi Pico 2 W (SHT30, DS18B20, TDS Meter, GPS NEO-6M, Quang trở MKE-S02, OLED, Relay) · Trạm 2: ESP32 NodeMCU (DHT11, LED)'),
                  _About(Icons.storage_rounded, 'Nền tảng',
                      'App Flutter · Backend ASP.NET Core (.NET 9) · MySQL Cloud · MQTT Real-time & Firebase Push FCM'),
                  _About(Icons.functions_rounded, 'Điểm sương',
                      'Công thức Magnus-Tetens: Td = c·γ / (b − γ), cảnh báo sớm nguy cơ ngưng tụ hơi ẩm trên bo mạch'),
                  _About(Icons.auto_mode_rounded, 'Tự động hóa',
                      'Điều khiển vòng lặp khép kín 4 bước có biên trễ Hysteresis, ra lệnh giọng nói tiếng Việt & cập nhật OTA qua Wi-Fi'),
                ]),
              ),
            ]),
          ),
        ),
      ]),
    );
  }

  Future<void> _changePassword(BuildContext context) async {
    final oldC = TextEditingController(), newC = TextEditingController(), new2C = TextEditingController();
    await showDialog<void>(
      context: context,
      builder: (c) {
        String? err;
        bool busy = false;
        bool hide = true;
        return StatefulBuilder(builder: (c, set) {
          Future<void> submit() async {
            if (oldC.text.isEmpty) {
              set(() => err = 'Vui lòng nhập mật khẩu hiện tại');
              return;
            }
            if (newC.text.length < 6) {
              set(() => err = 'Mật khẩu mới tối thiểu 6 ký tự');
              return;
            }
            if (newC.text != new2C.text) {
              set(() => err = 'Mật khẩu nhập lại không khớp');
              return;
            }
            set(() {
              busy = true;
              err = null;
            });
            try {
              await Session.I.changePassword(oldC.text, newC.text);
              if (c.mounted) {
                Navigator.pop(c);
                toast(context, 'Đã đổi mật khẩu thành công');
              }
            } catch (e) {
              set(() {
                busy = false;
                err = e.toString().replaceFirst('ApiException: ', '').replaceFirst('Exception: ', '');
              });
            }
          }

          return AlertDialog(
            insetPadding: const EdgeInsets.symmetric(horizontal: 16, vertical: 20),
            backgroundColor: AppColors.surface,
            title: const Text('Đổi mật khẩu'),
            content: SingleChildScrollView(
              child: ConstrainedBox(
                constraints: const BoxConstraints(maxWidth: 360),
                child: Column(mainAxisSize: MainAxisSize.min, children: [
                  TextField(
                    controller: oldC,
                    obscureText: hide,
                    decoration: InputDecoration(
                      labelText: 'Mật khẩu hiện tại',
                      prefixIcon: const Icon(Icons.lock_outline_rounded),
                      suffixIcon: IconButton(
                        icon: Icon(hide ? Icons.visibility_outlined : Icons.visibility_off_outlined),
                        onPressed: () => set(() => hide = !hide),
                      ),
                    ),
                  ),
                  const SizedBox(height: 12),
                  TextField(
                    controller: newC,
                    obscureText: hide,
                    decoration: const InputDecoration(
                      labelText: 'Mật khẩu mới (tối thiểu 6 ký tự)',
                      prefixIcon: Icon(Icons.lock_reset_rounded),
                    ),
                  ),
                  const SizedBox(height: 12),
                  TextField(
                    controller: new2C,
                    obscureText: hide,
                    onSubmitted: (_) => submit(),
                    decoration: const InputDecoration(
                      labelText: 'Nhập lại mật khẩu mới',
                      prefixIcon: Icon(Icons.check_circle_outline_rounded),
                    ),
                  ),
                  if (err != null)
                    Padding(
                      padding: const EdgeInsets.only(top: 12),
                      child: Text(err!, style: const TextStyle(color: AppColors.danger, fontSize: 12.5)),
                    ),
                ]),
              ),
            ),
            actions: [
              TextButton(onPressed: busy ? null : () => Navigator.pop(c), child: const Text('Huỷ')),
              FilledButton(onPressed: busy ? null : submit, child: const Text('Cập nhật')),
            ],
          );
        });
      },
    );
  }

  Future<void> _updateEmailDialog(BuildContext context) async {
    final curEmail = Session.I.user?.email ?? '';
    final ctrl = TextEditingController(text: curEmail);
    await showDialog<void>(
      context: context,
      builder: (c) {
        String? err;
        bool busy = false;
        return StatefulBuilder(builder: (c, set) {
          Future<void> submit() async {
            final email = ctrl.text.trim();
            if (email.isEmpty || !email.contains('@')) {
              set(() => err = 'Vui lòng nhập địa chỉ Gmail hợp lệ');
              return;
            }
            set(() {
              busy = true;
              err = null;
            });
            try {
              final ok = await Session.I.updateProfile(email: email);
              if (c.mounted) {
                if (ok) {
                  Navigator.pop(c);
                  toast(context, 'Đã cập nhật email nhận cảnh báo: $email');
                } else {
                  set(() {
                    busy = false;
                    err = 'Không thể lưu email, vui lòng thử lại';
                  });
                }
              }
            } catch (e) {
              set(() {
                busy = false;
                err = e.toString();
              });
            }
          }

          return AlertDialog(
            insetPadding: const EdgeInsets.symmetric(horizontal: 16, vertical: 20),
            backgroundColor: AppColors.surface,
            title: const Text('Cài đặt Email nhận cảnh báo'),
            content: SingleChildScrollView(
              child: ConstrainedBox(
                constraints: const BoxConstraints(maxWidth: 360),
                child: Column(mainAxisSize: MainAxisSize.min, children: [
                const Text(
                  'Hệ thống sẽ tự động gửi email thông báo khẩn cấp tới địa chỉ này khi nhiệt độ hoặc độ ẩm vượt ngưỡng an toàn.',
                  style: TextStyle(fontSize: 13, color: AppColors.text2),
                ),
                const SizedBox(height: 16),
                TextField(
                  controller: ctrl,
                  keyboardType: TextInputType.emailAddress,
                  decoration: const InputDecoration(
                    labelText: 'Địa chỉ Gmail của bạn',
                    prefixIcon: Icon(Icons.email_outlined),
                    hintText: 'vidu@gmail.com',
                  ),
                ),
                if (err != null)
                  Padding(
                    padding: const EdgeInsets.only(top: 10),
                    child: Text(err!, style: const TextStyle(color: AppColors.danger, fontSize: 12.5)),
                  ),
                ]),
              ),
            ),
            actions: [
              TextButton(onPressed: busy ? null : () => Navigator.pop(c), child: const Text('Huỷ')),
              FilledButton(onPressed: busy ? null : submit, child: const Text('Lưu Email')),
            ],
          );
        });
      },
    );
  }

  Future<void> _sendTestAlertEmail(BuildContext context) async {
    final email = Session.I.user?.email?.trim();
    if (email == null || email.isEmpty || !email.contains('@')) {
      toast(context, 'Vui lòng cài đặt địa chỉ Gmail trước khi gửi thử');
      _updateEmailDialog(context);
      return;
    }

    toast(context, 'Đang gửi email cảnh báo thử nghiệm tới $email...');
    final ok = await Session.I.testAlertEmail(email);
    if (context.mounted) {
      if (ok) {
        toast(context, '✅ Đã gửi email cảnh báo vi phạm ngưỡng tới $email! Vui lòng kiểm tra Gmail.');
      } else {
        toast(context, 'Gửi email không thành công. Vui lòng kiểm tra mạng.', error: true);
      }
    }
  }

  Future<void> _testBiometrics(BuildContext context) async {
    try {
      final localAuth = LocalAuthentication();
      final canCheck = await localAuth.canCheckBiometrics;
      final isSupported = await localAuth.isDeviceSupported();
      if (!canCheck && !isSupported) {
        if (context.mounted) toast(context, 'Thiết bị không hỗ trợ cảm biến sinh trắc học', error: true);
        return;
      }
      final ok = await localAuth.authenticate(
        localizedReason: 'Kiểm tra nhận diện khuôn mặt / cảm biến vân tay',
        biometricOnly: false,
        persistAcrossBackgrounding: true,
      );
      if (ok && context.mounted) {
        toast(context, '✅ Xác thực sinh trắc học thành công! Cảm biến hoạt động hoàn hảo.');
      }
    } catch (e) {
      if (context.mounted) {
        toast(context, 'Lỗi cảm biến: $e', error: true);
      }
    }
  }
}

class _About extends StatelessWidget {
  final IconData icon;
  final String title, text;
  const _About(this.icon, this.title, this.text);

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 7),
      child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Icon(icon, size: 18, color: AppColors.accent),
        const SizedBox(width: 12),
        Expanded(
          child: Text.rich(TextSpan(children: [
            TextSpan(text: '$title: ', style: const TextStyle(fontWeight: FontWeight.w700)),
            TextSpan(text: text, style: const TextStyle(color: AppColors.text2)),
          ])),
        ),
      ]),
    );
  }
}
