import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import '../../core/api.dart';
import '../../core/format.dart';
import '../../core/theme.dart';
import '../../models/models.dart';
import '../../widgets/common.dart';
import '../staff_screen.dart';
import 'station_screen.dart';

class ConfigTab extends StatefulWidget {
  final Station station;
  final Future<void> Function() onSaved;
  const ConfigTab({super.key, required this.station, required this.onSaved});

  @override
  State<ConfigTab> createState() => _ConfigTabState();
}

class _ConfigTabState extends State<ConfigTab> with AutomaticKeepAliveClientMixin {
  final _form = GlobalKey<FormState>();
  late final Map<String, TextEditingController> _c;
  bool _busy = false, _dirty = false;

  static const _keys = ['probe_temp_min', 'probe_temp_max', 'tds_max', 'air_temp_max', 'air_hum_max', 'dew_margin', 'hysteresis', 'offline_after', 'offset_air', 'offset_probe'];

  @override
  bool get wantKeepAlive => true;

  @override
  void initState() {
    super.initState();
    _c = {for (final k in _keys) k: TextEditingController()};
    _fill(widget.station);
  }

  @override
  void didUpdateWidget(covariant ConfigTab old) {
    super.didUpdateWidget(old);
    if (!_dirty) _fill(widget.station); // khong ghi de khi nguoi dung dang sua
  }

  void _fill(Station s) {
    String n(double v) => v == v.roundToDouble() ? v.toStringAsFixed(0) : v.toStringAsFixed(2).replaceFirst(RegExp(r'0$'), '');
    _c['probe_temp_min']!.text = n(s.probeMin);
    _c['probe_temp_max']!.text = n(s.probeMax);
    _c['tds_max']!.text = n(s.tdsMax);
    _c['air_temp_max']!.text = n(s.airTempMax);
    _c['air_hum_max']!.text = n(s.airHumMax);
    _c['dew_margin']!.text = n(s.dewMargin);
    _c['hysteresis']!.text = n(s.hysteresis);
    _c['offline_after']!.text = '${s.offlineAfter}';
    _c['offset_air']!.text = n(s.offsetAir);
    _c['offset_probe']!.text = n(s.offsetProbe);
  }

  @override
  void dispose() {
    for (final c in _c.values) {
      c.dispose();
    }
    super.dispose();
  }

  Future<void> _save() async {
    if (!_form.currentState!.validate()) return;
    setState(() => _busy = true);
    try {
      final isEsp = widget.station.isEsp32;
      const espKeys = {'air_temp_max', 'air_hum_max', 'dew_margin', 'hysteresis', 'offline_after', 'offset_air'};
      final activeKeys = isEsp ? _keys.where(espKeys.contains) : _keys;
      final payload = <String, dynamic>{};
      for (final k in activeKeys) {
        final text = _c[k]!.text.trim().replaceAll(',', '.');
        final numVal = double.tryParse(text);
        if (numVal != null) {
          payload[k] = (k == 'offline_after' || k == 'tds_max') ? numVal.round() : numVal;
        }
      }
      await Session.I.saveThresholds(widget.station.id, payload);
      _dirty = false;
      if (mounted) toast(context, 'Đã lưu cấu hình — áp dụng từ lần đo kế tiếp');
      await widget.onSaved();
    } catch (e) {
      if (mounted) toast(context, e.toString(), error: true);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    super.build(context);
    final s = widget.station;
    final admin = Session.I.isAdmin;
    final p = ProfileStyle.of(s.profile);

    Widget field(String k, String label, String unit, {String? hint, bool integer = false}) => TextFormField(
          controller: _c[k],
          enabled: !_busy,
          keyboardType: TextInputType.numberWithOptions(decimal: !integer, signed: k.startsWith('offset')),
          onChanged: (_) => _dirty = true,
          validator: (v) {
            final x = double.tryParse((v ?? '').trim().replaceAll(',', '.'));
            if (x == null) return 'Vui lòng nhập số hợp lệ';
            if (integer && x <= 0) return 'Phải lớn hơn 0';
            if (k == 'air_hum_max' && (x < 0 || x > 100)) return 'Nhập trong khoảng 0–100%';
            if (k.startsWith('offset') && x.abs() > 10) return 'Trong khoảng ±10';
            if (k == 'probe_temp_max') {
              final mn = double.tryParse(_c['probe_temp_min']!.text.replaceAll(',', '.'));
              if (mn != null && x <= mn) return 'Phải lớn hơn ngưỡng dưới';
            }
            return null;
          },
          style: const TextStyle(fontFeatures: tabular, fontWeight: FontWeight.w600),
          decoration: InputDecoration(labelText: label, suffixText: unit, helperText: hint, helperMaxLines: 2),
        );

    Widget grid(List<Widget> children) => LayoutBuilder(builder: (ctx, c) {
          final cols = c.maxWidth >= 640 ? 2 : 1;
          final w = (c.maxWidth - 14 * (cols - 1)) / cols;
          return Wrap(spacing: 14, runSpacing: 16, children: [for (final ch in children) SizedBox(width: w, child: ch)]);
        });

    return TabBody(children: [
      Form(
        key: _form,
        autovalidateMode: AutovalidateMode.onUserInteraction,
        child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          SectionCard(
            title: 'Ngưỡng cảnh báo',
            subtitle: s.isEsp32 ? 'ESP32 NodeMCU · Cảm biến DHT11 & LED' : p.label,
            trailing: FilledButton.icon(
              style: FilledButton.styleFrom(minimumSize: const Size(0, 40)),
              onPressed: _busy ? null : _save,
              icon: _busy
                  ? const SizedBox(width: 16, height: 16, child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white))
                  : const Icon(Icons.save_rounded, size: 18),
              label: const Text('Lưu'),
            ),
            child: grid([
              if (s.isEsp32) ...[
                field('air_temp_max', 'Nhiệt độ không khí tối đa', '°C', hint: 'DHT11 · Vượt ngưỡng → Bật đèn LED cảnh báo'),
                field('air_hum_max', 'Độ ẩm không khí tối đa', '%', hint: 'DHT11 · Vượt ngưỡng → Bật đèn LED cảnh báo'),
                field('dew_margin', 'Biên cảnh báo đọng sương (T − Td)', '°C', hint: 'Nhỏ hơn → nguy cơ đọng ẩm mốc'),
                field('hysteresis', 'Độ trễ tắt LED cảnh báo', '°C', hint: 'Chống đèn LED chớp tắt liên tục'),
                field('offline_after', 'Báo mất kết nối sau', 'giây', integer: true),
              ] else ...[
                field('probe_temp_min', '${p.probeLabel} tối thiểu', '°C', hint: s.profile == 'pharma' ? 'Vắc-xin: 2°C' : 'DS18B20'),
                field('probe_temp_max', '${p.probeLabel} tối đa', '°C',
                    hint: s.profile == 'pharma' ? 'Vắc-xin: 8°C' : 'Vượt ngưỡng → bật ${p.relayVerb.toLowerCase()}'),
                field('tds_max', 'Ngưỡng TDS nước tối đa', 'ppm',
                    integer: true, hint: 'Mặc định 300 ppm · Vượt ngưỡng → báo ô nhiễm & bật bơm lọc'),
                field('air_temp_max', 'Nhiệt độ không khí tối đa', '°C', hint: 'SHT30'),
                field('air_hum_max', 'Độ ẩm tối đa', '%', hint: 'SHT30'),
                field('dew_margin', 'Biên cảnh báo đọng sương (T − Td)', '°C', hint: s.profile == 'aquarium' ? 'Hồ cá: đặt 0 để tắt' : 'Nhỏ hơn → nguy cơ đọng nước'),
                field('hysteresis', 'Độ trễ tắt relay', '°C', hint: 'Chống relay bật/tắt liên tục'),
                field('offline_after', 'Báo mất kết nối sau', 'giây', integer: true),
              ],
            ]),
          ),
          const SizedBox(height: 16),
          SectionCard(
            title: 'Hiệu chỉnh cảm biến',
            subtitle: 'Cộng thêm vào giá trị đo (bù sai số)',
            child: grid([
              if (s.isEsp32) ...[
                field('offset_air', 'Bù nhiệt độ DHT11', '°C', hint: 'VD: −0.5 nếu DHT11 đo cao hơn nhiệt kế chuẩn'),
              ] else ...[
                field('offset_air', 'Bù nhiệt độ SHT30', '°C', hint: 'VD: −0.5 nếu SHT30 đo cao hơn nhiệt kế chuẩn'),
                field('offset_probe', 'Bù nhiệt độ DS18B20', '°C'),
              ],
            ]),
          ),
        ]),
      ),
      const SizedBox(height: 16),
      _deviceInfo(s, admin),
    ]);
  }

  String _serverBase() {
    final host = Uri.parse(Session.I.baseUrl);
    final scheme = host.scheme.isNotEmpty ? host.scheme : 'https';
    final h = (host.host == 'localhost' || host.host == '127.0.0.1' || host.host == '10.0.2.2') ? 'IP_MAY_TINH' : host.host;
    final port = host.hasPort ? ':${host.port}' : '';
    return '$scheme://$h$port';
  }

  String _snippet(Station s, String apiKey) => '''WIFI_SSID   = "Ten_WiFi"
WIFI_PASS   = "Mat_khau_WiFi"
SERVER_URL  = "${_serverBase()}"
DEVICE_CODE = "${s.code}"
API_KEY     = "$apiKey"''';

  /// Hop thoai nhap lai mat khau cho thao tac nhay cam (xem/doi key)
  Future<String?> _askPassword(String title, String action) async {
    final c = TextEditingController();
    final pw = await showDialog<String>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: Text(title),
        content: TextField(
          controller: c,
          obscureText: true,
          autofocus: true,
          decoration: const InputDecoration(labelText: 'Mật khẩu của bạn', helperText: 'Xác nhận lại để bảo vệ API key'),
          onSubmitted: (v) => Navigator.pop(ctx, v),
        ),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx), child: const Text('Hủy')),
          FilledButton(onPressed: () => Navigator.pop(ctx, c.text), child: Text(action)),
        ],
      ),
    );
    c.dispose();
    return (pw == null || pw.isEmpty) ? null : pw;
  }

  void _showSnippet(Station s, String key) {
    final snippet = _snippet(s, key);
    showDialog(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Nội dung config.py'),
        content: SingleChildScrollView(
          child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text(
              'Mở Thonny kết nối mạch ${s.isEsp32 ? "ESP32" : "Pico 2 W"} và dán nội dung này vào file config.py:',
              style: const TextStyle(fontSize: 12.5, color: AppColors.text2),
            ),
            const SizedBox(height: 10),
            Container(
              padding: const EdgeInsets.all(12),
              decoration: BoxDecoration(color: AppColors.bg, borderRadius: BorderRadius.circular(12), border: Border.all(color: AppColors.border)),
              child: SelectableText(snippet, style: const TextStyle(fontFamily: 'monospace', fontSize: 12.5, color: AppColors.text2, height: 1.5)),
            ),
            const SizedBox(height: 8),
            const Text('API key là bí mật — đừng gửi file này cho người khác (kể cả thầy chấm bài).', style: TextStyle(fontSize: 12, color: AppColors.warn)),
          ]),
        ),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx), child: const Text('Đóng')),
          FilledButton.icon(
            onPressed: () async {
              await Clipboard.setData(ClipboardData(text: snippet));
              if (ctx.mounted) Navigator.pop(ctx);
              if (mounted) toast(context, 'Đã sao chép config.py');
            },
            icon: const Icon(Icons.copy_rounded, size: 18),
            label: const Text('Sao chép'),
          ),
        ],
      ),
    );
  }

  Future<void> _revealKey(Station s) async {
    final pw = await _askPassword('Xem API key của ${s.code}', 'Xem');
    if (pw == null) return;
    setState(() => _busy = true);
    try {
      _showSnippet(s, await Session.I.revealKey(s.id, pw));
    } catch (e) {
      if (mounted) toast(context, e.toString(), error: true);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _rotateKey(Station s) async {
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Đổi API key mới?'),
        content: const Text('Key cũ sẽ hết hiệu lực ngay. Bạn phải nạp lại config.py cho Pico thì trạm mới gửi dữ liệu được. Dùng khi nghi ngờ key bị lộ.'),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Hủy')),
          FilledButton(onPressed: () => Navigator.pop(ctx, true), child: const Text('Đổi key')),
        ],
      ),
    );
    if (ok != true) return;
    final pw = await _askPassword('Xác nhận đổi key ${s.code}', 'Đổi key');
    if (pw == null) return;
    setState(() => _busy = true);
    try {
      final key = await Session.I.rotateKey(s.id, pw);
      await widget.onSaved();
      if (mounted) _showSnippet(s, key);
    } catch (e) {
      if (mounted) toast(context, e.toString(), error: true);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _unlockIp(Station s) async {
    setState(() => _busy = true);
    try {
      await Session.I.setIpLock(s.id, unlock: true);
      await widget.onSaved();
      if (mounted) toast(context, 'Đã mở khóa — trạm sẽ ghim lại IP ở gói hợp lệ kế tiếp');
    } catch (e) {
      if (mounted) toast(context, e.toString(), error: true);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _triggerOta(Station s) async {
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Cập nhật Firmware OTA (Wi-Fi)?'),
        content: Text(
          'Hệ thống sẽ gửi lệnh qua MQTT & Cloud để mạch "${s.name}" (${s.code}) tự động tải bản main.py mới nhất từ GitHub qua Wi-Fi và khởi động lại (không cần cắm cáp).',
        ),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Hủy')),
          FilledButton.icon(
            onPressed: () => Navigator.pop(ctx, true),
            icon: const Icon(Icons.system_update_alt_rounded, size: 18),
            label: const Text('Cập nhật ngay'),
          ),
        ],
      ),
    );
    if (ok != true) return;
    setState(() => _busy = true);
    try {
      final msg = await Session.I.triggerOta(s.id, deviceCode: s.code);
      if (mounted) toast(context, msg);
    } catch (e) {
      if (mounted) toast(context, e.toString(), error: true);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _deleteStation(Station s) async {
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(20)),
        backgroundColor: AppColors.surface,
        title: Row(children: [
          Container(
            padding: const EdgeInsets.all(8),
            decoration: BoxDecoration(color: AppColors.danger.withValues(alpha: 0.15), borderRadius: BorderRadius.circular(10)),
            child: const Icon(Icons.warning_amber_rounded, color: AppColors.danger, size: 22),
          ),
          const SizedBox(width: 12),
          const Expanded(child: Text('Xác nhận xóa trạm', style: TextStyle(fontSize: 17, fontWeight: FontWeight.w800))),
        ]),
        content: Text(
          'Bạn có chắc chắn muốn xóa trạm "${s.name}" (${s.code}) khỏi hệ thống?\nToàn bộ phân công và dữ liệu liên quan sẽ bị xóa khỏi Database.',
          style: const TextStyle(fontSize: 13.5, height: 1.4),
        ),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Hủy', style: TextStyle(color: AppColors.muted))),
          FilledButton(
            onPressed: () => Navigator.pop(ctx, true),
            style: FilledButton.styleFrom(backgroundColor: AppColors.danger, shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12))),
            child: const Text('Xóa trạm'),
          ),
        ],
      ),
    );
    if (ok != true) return;
    setState(() => _busy = true);
    try {
      await Session.I.deleteStation(s.id);
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('Đã xóa trạm "${s.name}" thành công!')));
      Navigator.of(context).pop();
    } catch (e) {
      if (mounted) {
        setState(() => _busy = false);
        toast(context, e.toString(), error: true);
      }
    }
  }

  Widget _deviceInfo(Station s, bool admin) {
    Widget row(String k, String v) => Padding(
          padding: const EdgeInsets.symmetric(vertical: 6),
          child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
            SizedBox(width: 120, child: Text(k, style: const TextStyle(color: AppColors.muted, fontSize: 13))),
            Expanded(child: Text(v, style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w600))),
          ]),
        );
    final locked = (s.ipLock ?? 'exact') == 'exact';
    return SectionCard(
      title: s.isEsp32 ? 'Thông tin trạm & cấu hình ESP32' : 'Thông tin trạm & cấu hình Pico 2 W',
      subtitle: s.description,
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        row('Mã trạm', s.code),
        row('Vị trí', s.location ?? '—'),
        row('Tải relay', s.relayLabel),
        row('Chu kỳ gửi', '${s.sendInterval} giây'),
        row('Firmware', s.firmware ?? '—'),
        row('Lần cuối', '${ddmmHhmm(s.lastSeen)} (${ago(s.lastSeen)})'),
        row('Nhân viên trực', s.viewers.isEmpty ? 'Chưa phân công (Unassigned)' : s.viewers.map((u) => u.fullName).join(', ')),
        if (admin) ...[
          const Divider(height: 28),
          Row(children: [
            const Icon(Icons.shield_rounded, size: 18, color: AppColors.accent),
            const SizedBox(width: 8),
            const Expanded(child: Text('Bảo mật & Phân công trạm', style: TextStyle(fontWeight: FontWeight.w700))),
            Chip(
              visualDensity: VisualDensity.compact,
              label: Text(locked ? 'Khóa theo IP' : 'Không khóa IP', style: const TextStyle(fontSize: 12)),
              avatar: Icon(locked ? Icons.lock_rounded : Icons.lock_open_rounded, size: 15),
            ),
          ]),
          const SizedBox(height: 6),
          row('IP được phép', s.allowedIp ?? '(chưa ghim — gói đầu tiên sẽ ghim)'),
          row('IP gần nhất', s.lastIp ?? '—'),
          row('Phiên bản key', 'v${s.keyVersion}'),
          row('Kiểu xác thực', (s.ingestAuth ?? 'hmac') == 'hmac' ? 'Ký HMAC (an toàn)' : 'API key trần (cũ)'),
          const SizedBox(height: 10),
          Wrap(spacing: 10, runSpacing: 10, children: [
            OutlinedButton.icon(
              onPressed: () => Navigator.push(context, MaterialPageRoute(builder: (_) => const StaffScreen())),
              icon: const Icon(Icons.people_alt_rounded, size: 18),
              label: const Text('Phân công nhân sự'),
            ),
            OutlinedButton.icon(onPressed: _busy ? null : () => _revealKey(s), icon: const Icon(Icons.vpn_key_rounded, size: 18), label: const Text('Xem / sao chép config.py')),
            OutlinedButton.icon(
              onPressed: _busy ? null : () => _triggerOta(s),
              icon: const Icon(Icons.system_update_alt_rounded, size: 18),
              label: const Text('Cập nhật Firmware OTA'),
              style: OutlinedButton.styleFrom(foregroundColor: const Color(0xFF06B6D4)),
            ),
            OutlinedButton.icon(
              onPressed: _busy ? null : () => _rotateKey(s),
              icon: const Icon(Icons.autorenew_rounded, size: 18),
              label: const Text('Đổi API key'),
              style: OutlinedButton.styleFrom(foregroundColor: AppColors.warn),
            ),
            if (locked && s.allowedIp != null)
              OutlinedButton.icon(onPressed: _busy ? null : () => _unlockIp(s), icon: const Icon(Icons.lock_reset_rounded, size: 18), label: const Text('Mở khóa IP')),
            OutlinedButton.icon(
              onPressed: _busy ? null : () => _deleteStation(s),
              icon: const Icon(Icons.delete_forever_rounded, size: 18),
              label: const Text('Xóa trạm này'),
              style: OutlinedButton.styleFrom(foregroundColor: AppColors.danger),
            ),
          ]),
          if (s.securityEvents.isNotEmpty) ...[
            const SizedBox(height: 16),
            const Text('Cảnh báo bảo mật gần đây (gói giả mạo bị chặn):', style: TextStyle(fontSize: 12.5, color: AppColors.text2)),
            const SizedBox(height: 6),
            for (final ev in s.securityEvents.take(6))
              Padding(
                padding: const EdgeInsets.symmetric(vertical: 3),
                child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  const Icon(Icons.block_rounded, size: 14, color: AppColors.danger),
                  const SizedBox(width: 6),
                  Expanded(
                    child: Text('${ev.label}${ev.ip != null ? ' — ${ev.ip}' : ''}  ·  ${ddmmHhmm(ev.at)}',
                        style: const TextStyle(fontSize: 12, color: AppColors.text2)),
                  ),
                ]),
              ),
          ],
        ],
      ]),
    );
  }
}
