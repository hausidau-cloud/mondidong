import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:shared_preferences/shared_preferences.dart';

import '../core/api.dart';
import '../core/fcm_service.dart';
import '../core/native_bridge.dart';
import '../core/notification_service.dart';
import '../core/theme.dart';
import '../widgets/common.dart';
import 'alerts_screen.dart';
import 'hub_screen.dart';
import 'map_screen.dart';
import 'messages_screen.dart';
import 'settings_screen.dart';
import '../widgets/voice_control_dialog.dart';

class HomeShell extends StatefulWidget {
  const HomeShell({super.key});

  @override
  State<HomeShell> createState() => _HomeShellState();
}

class _HomeShellState extends State<HomeShell> with WidgetsBindingObserver {
  int _tab = 0;
  int _openAlerts = 0;
  int _unreadMessages = 0;
  int _lastReadMsgId = 0;
  int _latestMsgId = 0;
  int? _lastNotifiedMsgId;
  Set<int>? _seen;
  final Set<int> _emailedAlertIds = {};
  Timer? _timer;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    NotificationService.I.init();
    FcmService.I.registerWithServer();
    _loadReadState();
    _startPolling();
  }

  void _startPolling() {
    _timer?.cancel();
    _poll();
    _timer = Timer.periodic(const Duration(seconds: 4), (_) => _poll());
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.resumed) {
      _startPolling();
    } else if (state == AppLifecycleState.paused || state == AppLifecycleState.inactive || state == AppLifecycleState.hidden) {
      // Tối ưu pin & 4G: tạm dừng polling khi App ẩn nền (đã có Firebase FCM lo cảnh báo nền)
      _timer?.cancel();
      _timer = null;
    }
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    _timer?.cancel();
    ScaffoldMessenger.of(context).clearSnackBars();
    super.dispose();
  }

  Future<void> _loadReadState() async {
    try {
      final sp = await SharedPreferences.getInstance();
      final saved = sp.getInt('last_read_team_message_id');
      if (saved != null) {
        _lastReadMsgId = saved;
      }
    } catch (_) {}
  }

  void _setTab(int i) {
    setState(() {
      _tab = i;
      if (_tab == 3) {
        _unreadMessages = 0;
        if (_latestMsgId > _lastReadMsgId) {
          _lastReadMsgId = _latestMsgId;
          SharedPreferences.getInstance().then((sp) {
            sp.setInt('last_read_team_message_id', _lastReadMsgId);
          });
        }
      }
    });
  }

  /// Kiem tra canh bao va tin nhan moi de bao ngay
  Future<void> _poll() async {
    if (!Session.I.loggedIn) return;
    try {
      // 1. Kiem tra canh bao
      final a = await Session.I.alerts(state: 'open', limit: 20);
      if (!mounted || !Session.I.loggedIn) return;

      // Thong bao canh bao cho tat ca cac tram doi voi moi tai khoan
      final userRows = a.rows;

      final ids = userRows.map((e) => e.id).toSet();
      if (_seen != null) {
        final fresh = userRows.where((r) => !_seen!.contains(r.id)).toList();
        if (fresh.isNotEmpty && Session.I.loggedIn) {
          final r = fresh.first;
          final danger = r.level == 'DANGER';
          if (danger) {
            NativeBridge.I.triggerDangerVoiceAndSos(
              'Cảnh báo khẩn cấp từ hệ thống ThermoGuard. ${r.deviceName}: ${r.message}',
            );
          } else {
            HapticFeedback.heavyImpact();
            NativeBridge.I.speakVietnamese('Cảnh báo tại ${r.deviceName}. ${r.message}');
          }
          NotificationService.I.showAlert(
            id: r.id,
            title: '${danger ? "🚨 KHẨN CẤP" : "⚠️ CẢNH BÁO"}: ${r.deviceName}',
            body: r.message,
            isDanger: danger,
          );
          ScaffoldMessenger.of(context).showSnackBar(SnackBar(
            duration: const Duration(seconds: 6),
            backgroundColor: danger ? const Color(0xFF3A1320) : AppColors.surface3,
            content: Row(children: [
              Icon(danger ? Icons.emergency_rounded : Icons.warning_amber_rounded, color: danger ? AppColors.danger : AppColors.warn),
              const SizedBox(width: 12),
              Expanded(
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, mainAxisSize: MainAxisSize.min, children: [
                  Text(r.deviceName, style: const TextStyle(fontWeight: FontWeight.w700, color: AppColors.text)),
                  Text(r.message, style: const TextStyle(color: AppColors.text2, fontSize: 12.5)),
                ]),
              ),
            ]),
            action: SnackBarAction(label: 'XEM', onPressed: () => _setTab(2)),
          ));
        }
        _seen!.addAll(ids);
      } else {
        _seen = ids;
      }

      // TỰ ĐỘNG GỬI EMAIL CẢNH BÁO TỚI GMAIL NGƯỜI DÙNG KHI CÓ SỰ CỐ VƯỢT NGƯỠNG
      final userEmail = (Session.I.user?.email != null && Session.I.user!.email!.isNotEmpty)
          ? Session.I.user!.email!
          : 'hausidau@gmail.com';

      if (userEmail.contains('@') && Session.I.loggedIn) {
        for (final r in userRows) {
          if (!_emailedAlertIds.contains(r.id)) {
            _emailedAlertIds.add(r.id);
            Session.sendAlertEmailDirect(
              toEmail: userEmail,
              recipientName: Session.I.user?.fullName ?? 'Quản trị viên',
              stationName: r.deviceName,
              alertLevel: r.level,
              alertMessage: r.message,
              time: r.createdAt?.toString(),
            );
          }
        }
      }

      // 2. Kiem tra tin nhan moi de dem so tin chua doc
      int unread = 0;
      try {
        final msgs = await Session.I.teamMessages(limit: 50);
        if (msgs.isNotEmpty) {
          final maxId = msgs.map((m) => m.id).reduce((x, y) => x > y ? x : y);
          _latestMsgId = maxId;

          // Luon lay gia tri thuc te da doc tu SharedPreferences
          final sp = await SharedPreferences.getInstance();
          _lastReadMsgId = sp.getInt('last_read_team_message_id') ?? 0;

          if (_tab == 3) {
            // Dang o tab Tin nhan -> coi nhu da doc
            unread = 0;
            if (maxId > _lastReadMsgId) {
              _lastReadMsgId = maxId;
              await sp.setInt('last_read_team_message_id', maxId);
            }
          } else {
            // Dang o tab khac: dem tin nhan chua doc
            final currentUserId = Session.I.user?.id ?? 0;
            final incomingList = msgs.where((m) => currentUserId == 0 || m.userId != currentUserId).toList();
            final targetList = incomingList.isNotEmpty ? incomingList : msgs;
            final unreadList = targetList.where((m) => m.id > _lastReadMsgId).toList();
            unread = unreadList.length;

            if (unreadList.isNotEmpty) {
              final newest = unreadList.last;
              if (_lastNotifiedMsgId == null || newest.id > _lastNotifiedMsgId!) {
                _lastNotifiedMsgId = newest.id;
                final isIncident = newest.category == 'INCIDENT';
                HapticFeedback.mediumImpact();
                if (mounted) {
                  ScaffoldMessenger.of(context).showSnackBar(SnackBar(
                    duration: const Duration(seconds: 4),
                    backgroundColor: isIncident ? const Color(0xFF3A1320) : AppColors.surface3,
                    content: Row(children: [
                      Icon(
                        isIncident ? Icons.emergency_rounded : Icons.forum_rounded,
                        color: isIncident ? AppColors.danger : const Color(0xFF38BDF8),
                        size: 20,
                      ),
                      const SizedBox(width: 10),
                      Expanded(
                        child: Column(crossAxisAlignment: CrossAxisAlignment.start, mainAxisSize: MainAxisSize.min, children: [
                          Text('${newest.senderName} (${newest.category})', style: const TextStyle(fontWeight: FontWeight.w700, color: AppColors.text, fontSize: 13)),
                          Text(newest.content, maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(color: AppColors.text2, fontSize: 12)),
                        ]),
                      ),
                    ]),
                    action: SnackBarAction(label: 'XEM', onPressed: () => _setTab(3)),
                  ));
                }
              }
            }
          }
        }
      } catch (_) {}

      if (mounted) {
        setState(() {
          _openAlerts = a.openTotal > 0 ? a.openTotal : userRows.length;
          _unreadMessages = unread;
        });
      }
    } catch (_) {
      // Bo qua: man hinh con se tu bao loi ket noi
    }
  }

  @override
  Widget build(BuildContext context) {
    final wide = MediaQuery.sizeOf(context).width >= 900;
    final pages = [
      const HubScreen(),
      const MapScreen(),
      AlertsScreen(onChanged: _poll),
      MessagesScreen(
        isActive: _tab == 3,
        onLatestMessageSeen: (latestId) {
          _lastReadMsgId = latestId;
          _latestMsgId = latestId;
          if (mounted && _unreadMessages > 0 && _tab == 3) {
            setState(() => _unreadMessages = 0);
          }
          SharedPreferences.getInstance().then((sp) {
            sp.setInt('last_read_team_message_id', latestId);
          });
        },
      ),
      const SettingsScreen(),
    ];
    Widget alertBadge(IconData i) => Badge(
          isLabelVisible: _openAlerts > 0,
          backgroundColor: AppColors.danger,
          label: Text('$_openAlerts'),
          child: Icon(i),
        );
    Widget messageBadge(IconData i) => Badge(
          isLabelVisible: _unreadMessages > 0,
          backgroundColor: AppColors.danger,
          label: Text('$_unreadMessages'),
          child: Icon(i),
        );

    final body = IndexedStack(index: _tab, children: pages);

    final voiceFab = _tab == 0
        ? FloatingActionButton.extended(
            heroTag: 'home_shell_voice_fab',
            backgroundColor: AppColors.primary,
            elevation: 5,
            icon: const Icon(Icons.mic_rounded, color: Colors.white, size: 22),
            label: const Text(
              'Giọng nói AI',
              style: TextStyle(color: Colors.white, fontWeight: FontWeight.bold, fontSize: 13.5),
            ),
            onPressed: () => showVoiceControlDialog(context, null),
          )
        : null;

    if (wide) {
      return Scaffold(
        body: Row(children: [
          NavigationRail(
            selectedIndex: _tab,
            onDestinationSelected: _setTab,
            labelType: NavigationRailLabelType.all,
            minWidth: 92,
            leading: const Padding(padding: EdgeInsets.only(top: 12, bottom: 20), child: BrandLogo(size: 42)),
            destinations: [
              const NavigationRailDestination(icon: Icon(Icons.space_dashboard_outlined), selectedIcon: Icon(Icons.space_dashboard_rounded), label: Text('Tổng quan')),
              const NavigationRailDestination(icon: Icon(Icons.map_outlined), selectedIcon: Icon(Icons.map_rounded), label: Text('Bản đồ GIS')),
              NavigationRailDestination(icon: alertBadge(Icons.notifications_none_rounded), selectedIcon: alertBadge(Icons.notifications_rounded), label: const Text('Cảnh báo')),
              NavigationRailDestination(icon: messageBadge(Icons.forum_outlined), selectedIcon: messageBadge(Icons.forum_rounded), label: const Text('Tin nhắn')),
              const NavigationRailDestination(icon: Icon(Icons.person_outline_rounded), selectedIcon: Icon(Icons.person_rounded), label: Text('Tài khoản')),
            ],
          ),
          const VerticalDivider(width: 1, color: AppColors.border),
          Expanded(child: body),
        ]),
        floatingActionButton: voiceFab,
      );
    }

    return Scaffold(
      body: body,
      floatingActionButton: voiceFab,
      bottomNavigationBar: NavigationBar(
        selectedIndex: _tab,
        onDestinationSelected: _setTab,
        destinations: [
          const NavigationDestination(icon: Icon(Icons.space_dashboard_outlined), selectedIcon: Icon(Icons.space_dashboard_rounded), label: 'Tổng quan'),
          const NavigationDestination(icon: Icon(Icons.map_outlined), selectedIcon: Icon(Icons.map_rounded), label: 'Bản đồ GIS'),
          NavigationDestination(icon: alertBadge(Icons.notifications_none_rounded), selectedIcon: alertBadge(Icons.notifications_rounded), label: 'Cảnh báo'),
          NavigationDestination(icon: messageBadge(Icons.forum_outlined), selectedIcon: messageBadge(Icons.forum_rounded), label: 'Tin nhắn'),
          const NavigationDestination(icon: Icon(Icons.person_outline_rounded), selectedIcon: Icon(Icons.person_rounded), label: 'Tài khoản'),
        ],
      ),
    );
  }
}
