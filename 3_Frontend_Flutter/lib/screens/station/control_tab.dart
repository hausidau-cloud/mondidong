import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import '../../core/api.dart';
import '../../core/format.dart';
import '../../core/theme.dart';
import '../../models/models.dart';
import '../../widgets/common.dart';
import '../../widgets/device_visuals.dart';
import '../../widgets/voice_control_dialog.dart';
import 'station_screen.dart';

class ControlTab extends StatefulWidget {
  final Station station;
  final List<AlertItem> alerts;
  final Future<void> Function() onChanged;
  const ControlTab({super.key, required this.station, required this.alerts, required this.onChanged});

  @override
  State<ControlTab> createState() => _ControlTabState();
}

class _CondSpec {
  final String code;
  final String label;
  final String unit;
  final double defaultVal;
  final double step;
  final String defaultTarget;
  final IconData icon;
  final Color color;
  final bool picoOnly;

  const _CondSpec({
    required this.code,
    required this.label,
    required this.unit,
    required this.defaultVal,
    required this.step,
    required this.defaultTarget,
    required this.icon,
    required this.color,
    this.picoOnly = false,
  });
}

class _ControlTabState extends State<ControlTab> with AutomaticKeepAliveClientMixin {
  static const List<_CondSpec> _allConditions = [
    _CondSpec(
      code: 'TEMP_GT',
      label: 'Nhiệt độ cao (≥)',
      unit: '°C',
      defaultVal: 35.0,
      step: 0.5,
      defaultTarget: 'misting',
      icon: Icons.thermostat_rounded,
      color: Color(0xFFF97316),
    ),
    _CondSpec(
      code: 'HUM_LT',
      label: 'Độ ẩm khô (≤)',
      unit: '%',
      defaultVal: 50.0,
      step: 5.0,
      defaultTarget: 'misting',
      icon: Icons.water_drop_outlined,
      color: Color(0xFF38BDF8),
    ),
    _CondSpec(
      code: 'HUM_GT',
      label: 'Độ ẩm cao (≥)',
      unit: '%',
      defaultVal: 80.0,
      step: 5.0,
      defaultTarget: 'fan',
      icon: Icons.water_drop_rounded,
      color: Color(0xFF06B6D4),
    ),
    _CondSpec(
      code: 'PROBE_GT',
      label: 'Nước nóng (≥)',
      unit: '°C',
      defaultVal: 35.0,
      step: 0.5,
      defaultTarget: 'misting',
      icon: Icons.waves_rounded,
      color: Color(0xFFFB923C),
      picoOnly: true,
    ),
    _CondSpec(
      code: 'TDS_GT',
      label: 'Nước đục TDS (≥)',
      unit: 'ppm',
      defaultVal: 300.0,
      step: 20.0,
      defaultTarget: 'pump',
      icon: Icons.opacity_rounded,
      color: Color(0xFF22D3EE),
      picoOnly: true,
    ),
    _CondSpec(
      code: 'TEMP_LT',
      label: 'Trời lạnh (≤)',
      unit: '°C',
      defaultVal: 20.0,
      step: 0.5,
      defaultTarget: 'light',
      icon: Icons.ac_unit_rounded,
      color: Color(0xFF60A5FA),
    ),
    _CondSpec(
      code: 'LIGHT_GT',
      label: 'Trời tối (Độ tối ≥)',
      unit: '%',
      defaultVal: 45.0,
      step: 5.0,
      defaultTarget: 'light',
      icon: Icons.nights_stay_rounded,
      color: Color(0xFFFACC15),
      picoOnly: true,
    ),
    _CondSpec(
      code: 'LIGHT_LT',
      label: 'Trời sáng (Độ tối ≤)',
      unit: '%',
      defaultVal: 25.0,
      step: 5.0,
      defaultTarget: 'light',
      icon: Icons.wb_sunny_rounded,
      color: Color(0xFFFDE047),
      picoOnly: true,
    ),
  ];

  final _msg = TextEditingController();
  final _threshCtrl = TextEditingController(text: '35.0');

  bool _busy = false;
  bool _actuatorsLoaded = false;
  List<RelaySchedule> _schedules = [];
  List<StationActuator> _actuators = [];
  List<AutomationRule> _automations = [];

  // Trạng thái bộ cài nhanh 3 bước
  String? _editingRuleId;
  String _selCond = 'TEMP_GT';
  bool _selNotify = true;
  bool _selRunOnce = false;
  String _selTarget = 'misting';
  int _selDuration = 30; // giây (0 = chạy tới khi hạ dưới ngưỡng)

  @override
  bool get wantKeepAlive => true;

  @override
  void initState() {
    super.initState();
    if (widget.station.isEsp32) {
      _selTarget = 'relay';
    }
    _loadSchedules();
    _loadActuators();
    _loadAutomations();
  }

  @override
  void didUpdateWidget(covariant ControlTab oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.station.lastSeen != widget.station.lastSeen ||
        oldWidget.station.airTemp != widget.station.airTemp ||
        oldWidget.station.relayOn != widget.station.relayOn) {
      if (!_busy) {
        _loadActuators();
        _loadAutomations();
      }
    }
  }

  @override
  void dispose() {
    _msg.dispose();
    _threshCtrl.dispose();
    super.dispose();
  }

  List<StationActuator> get _displayActuators {
    if (_actuatorsLoaded || _actuators.isNotEmpty) return _actuators;
    return [
      StationActuator(
        id: 'misting',
        name: 'Hệ thống Phun sương / Rơ-le 5V (GP13)',
        type: 'MISTING',
        state: false,
        mode: 'AUTO',
        level: 1,
        icon: 'water_drop',
        description: 'Nối trực tiếp Rơ-le 5V chân GP13 — tự động hoặc chỉnh tay qua MQTT',
        updatedAt: '',
      ),
    ];
  }

  String _shortActuatorName(String id, Station s) {
    final found = _actuators.where((a) => a.id == id).firstOrNull;
    if (found != null && found.name.isNotEmpty) return found.name;
    return switch (id) {
      'misting' => 'Phun sương',
      'fan' => 'Quạt thông gió',
      'pump' => 'Máy bơm nước',
      'light' => 'Đèn sưởi / sáng',
      'siren' => 'Còi báo động',
      'relay' => s.isEsp32 ? 'Đèn LED cảnh báo' : 'Rơ-le nguồn',
      'none' => 'Chỉ thông báo',
      _ => id,
    };
  }

  Color _actuatorColor(String idOrType) => switch (idOrType.toLowerCase()) {
        'misting' => const Color(0xFF38BDF8),
        'fan' => const Color(0xFF34D399),
        'light' => const Color(0xFFFBBF24),
        'pump' => const Color(0xFF60A5FA),
        'siren' => const Color(0xFFEF4444),
        'relay' => AppColors.ok,
        _ => AppColors.accent,
      };

  IconData _actuatorIcon(String idOrType) => switch (idOrType.toLowerCase()) {
        'misting' => Icons.water_drop_rounded,
        'fan' => Icons.air_rounded,
        'light' => Icons.lightbulb_rounded,
        'pump' => Icons.opacity_rounded,
        'siren' => Icons.campaign_rounded,
        'relay' => Icons.power_settings_new_rounded,
        'none' => Icons.notifications_active_rounded,
        _ => Icons.bolt_rounded,
      };

  _CondSpec _specOf(String code) =>
      _allConditions.firstWhere((c) => c.code == code, orElse: () => _allConditions.first);

  String? _currentReadingLabel(Station s, String condCode) {
    switch (condCode) {
      case 'TEMP_GT':
      case 'TEMP_LT':
        final v = s.airTemp ?? s.probeTemp;
        return v != null ? 'Hiện tại: ${v.toStringAsFixed(1)}°C' : null;
      case 'PROBE_GT':
      case 'PROBE_LT':
        return s.probeTemp != null ? 'Nước hiện tại: ${s.probeTemp!.toStringAsFixed(1)}°C' : null;
      case 'HUM_GT':
      case 'HUM_LT':
        return s.airHum != null ? 'Độ ẩm hiện tại: ${s.airHum!.toStringAsFixed(0)}%' : null;
      case 'TDS_GT':
        return s.tds != null ? 'TDS hiện tại: ${s.tds} ppm' : null;
      case 'LIGHT_LT':
      case 'LIGHT_GT':
        return 'Độ tối hiện tại: ${s.lightPct}% (Tối tăng · Sáng giảm)';
      default:
        return null;
    }
  }

  Future<void> _loadActuators() async {
    try {
      final list = await Session.I.stationActuators(widget.station.id);
      if (mounted) {
        setState(() {
          _actuators = list;
          _actuatorsLoaded = true;
        });
      }
    } catch (_) {}
  }

  Future<void> _loadAutomations() async {
    try {
      final list = await Session.I.stationAutomations(widget.station.id);
      if (mounted) {
        // Ẩn các quy tắc mô phỏng cũ (GAS, AQI, SOIL, WATER) để danh sách gọn sạch
        const unsupported = {'GAS_GT', 'AQI_GT', 'SOIL_LT', 'WATER_LT'};
        setState(() {
          _automations = list.where((r) => !unsupported.contains(r.conditionType)).toList();
        });
      }
    } catch (_) {}
  }

  Future<void> _loadSchedules() async {
    try {
      final list = await Session.I.relaySchedules(widget.station.id);
      if (mounted) setState(() => _schedules = list);
    } catch (_) {}
  }

  Future<void> _mode(String m) async {
    setState(() => _busy = true);
    try {
      final note = await Session.I.setRelayMode(widget.station.id, m);
      if (mounted) toast(context, 'Đã chuyển sang ${_modeLabel(m)}. $note');
      await Future.wait([widget.onChanged(), _loadActuators()]);
    } catch (e) {
      if (mounted) toast(context, e.toString(), error: true);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  static String _modeLabel(String m) =>
      switch (m) { 'ON' => 'BẬT thủ công', 'OFF' => 'TẮT thủ công', _ => 'Tự động' };

  Future<void> _toggleActuator(StationActuator act, bool newState) async {
    HapticFeedback.lightImpact();
    final list = _displayActuators;
    final idx = list.indexWhere((a) => a.id == act.id);
    if (idx != -1) {
      final copy = List<StationActuator>.from(list);
      copy[idx] = StationActuator(
        id: act.id,
        name: act.name,
        type: act.type,
        state: newState,
        mode: 'MANUAL',
        level: act.level,
        icon: act.icon,
        description: act.description,
        updatedAt: act.updatedAt,
      );
      setState(() => _actuators = copy);
    }

    try {
      final updated = await Session.I.updateActuator(
        stationId: widget.station.id,
        actuatorId: act.id,
        state: newState,
        mode: 'MANUAL',
      );
      if (mounted && updated != null) {
        toast(context, 'Đã ${newState ? "BẬT" : "TẮT"} ${act.name}');
        await Future.wait([_loadActuators(), widget.onChanged()]);
      }
    } catch (e) {
      if (mounted) {
        toast(context, 'Lỗi điều khiển: $e', error: true);
        _loadActuators();
      }
    }
  }

  Future<void> _setActuatorMode(StationActuator act, String mode) async {
    HapticFeedback.selectionClick();
    try {
      final updated = await Session.I.updateActuator(
        stationId: widget.station.id,
        actuatorId: act.id,
        mode: mode,
      );
      if (mounted && updated != null) {
        toast(context, '${act.name}: chuyển sang ${mode == "AUTO" ? "Tự động (AUTO)" : "Chỉnh tay (MANUAL)"}');
        await Future.wait([_loadActuators(), widget.onChanged()]);
      }
    } catch (e) {
      if (mounted) toast(context, 'Lỗi đổi chế độ: $e', error: true);
    }
  }

  Future<void> _deleteActuator(StationActuator act) async {
    final confirm = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        backgroundColor: AppColors.surface,
        title: const Text('Xóa thiết bị chấp hành?', style: TextStyle(fontSize: 16, fontWeight: FontWeight.w800)),
        content: Text('Bạn có chắc muốn xóa "${act.name}" khỏi trạm này không? (Đồng bộ ngay với Web & Cloud)'),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Hủy')),
          FilledButton(
            style: FilledButton.styleFrom(backgroundColor: AppColors.danger),
            onPressed: () => Navigator.pop(ctx, true),
            child: const Text('Xóa'),
          ),
        ],
      ),
    );
    if (confirm != true) return;
    try {
      await Session.I.deleteActuator(widget.station.id, act.id);
      if (mounted) {
        toast(context, 'Đã xóa "${act.name}"');
        await _loadActuators();
      }
    } catch (e) {
      if (mounted) toast(context, 'Lỗi xóa: $e', error: true);
    }
  }

  Future<void> _showActuatorEditorDialog({StationActuator? existing}) async {
    final nameCtrl = TextEditingController(text: existing?.name ?? '');
    final descCtrl = TextEditingController(text: existing?.description ?? '');
    String selType = (existing?.type ?? 'MISTING').toUpperCase();
    if (!const {'MISTING', 'FAN', 'LIGHT', 'PUMP', 'SIREN'}.contains(selType)) {
      selType = 'MISTING';
    }
    String selMode = (existing?.mode ?? 'AUTO').toUpperCase() == 'MANUAL' ? 'MANUAL' : 'AUTO';

    final saved = await showDialog<bool>(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setDlg) => AlertDialog(
          backgroundColor: AppColors.surface,
          shape: RoundedRectangleBorder(
            borderRadius: BorderRadius.circular(18),
            side: const BorderSide(color: AppColors.border),
          ),
          title: Text(
            existing != null ? 'Sửa Cơ cấu Chấp hành' : 'Thêm Cơ cấu Chấp hành',
            style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w800),
          ),
          content: SingleChildScrollView(
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                TextField(
                  controller: nameCtrl,
                  decoration: const InputDecoration(
                    labelText: 'Tên thiết bị *',
                    hintText: 'VD: Hệ thống Phun sương 5V',
                    isDense: true,
                  ),
                ),
                const SizedBox(height: 12),
                DropdownButtonFormField<String>(
                  initialValue: selType,
                  dropdownColor: AppColors.surface2,
                  decoration: const InputDecoration(labelText: 'Loại thiết bị', isDense: true),
                  items: const [
                    DropdownMenuItem(value: 'MISTING', child: Text('Phun sương / Rơ-le 5V')),
                    DropdownMenuItem(value: 'FAN', child: Text('Quạt thông gió đối lưu')),
                    DropdownMenuItem(value: 'LIGHT', child: Text('Đèn sưởi / chiếu sáng')),
                    DropdownMenuItem(value: 'PUMP', child: Text('Máy bơm nước / lọc')),
                    DropdownMenuItem(value: 'SIREN', child: Text('Còi hú / đèn báo động')),
                  ],
                  onChanged: (v) => setDlg(() => selType = v ?? 'MISTING'),
                ),
                const SizedBox(height: 12),
                DropdownButtonFormField<String>(
                  initialValue: selMode,
                  dropdownColor: AppColors.surface2,
                  decoration: const InputDecoration(labelText: 'Chế độ điều khiển', isDense: true),
                  items: const [
                    DropdownMenuItem(value: 'AUTO', child: Text('Tự động (AUTO)')),
                    DropdownMenuItem(value: 'MANUAL', child: Text('Chỉnh tay (MANUAL)')),
                  ],
                  onChanged: (v) => setDlg(() => selMode = v ?? 'AUTO'),
                ),
                const SizedBox(height: 12),
                TextField(
                  controller: descCtrl,
                  decoration: const InputDecoration(
                    labelText: 'Mô tả ngắn',
                    hintText: 'VD: Nối chân GP13 Pico 2 W...',
                    isDense: true,
                  ),
                ),
              ],
            ),
          ),
          actions: [
            TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Hủy')),
            FilledButton(
              onPressed: () {
                if (nameCtrl.text.trim().isEmpty) return;
                Navigator.pop(ctx, true);
              },
              child: Text(existing != null ? 'Lưu thay đổi' : 'Thêm thiết bị'),
            ),
          ],
        ),
      ),
    );

    if (saved == true && nameCtrl.text.trim().isNotEmpty) {
      try {
        await Session.I.saveActuatorConfig(
          stationId: widget.station.id,
          id: existing?.id,
          name: nameCtrl.text.trim(),
          type: selType,
          mode: selMode,
          description: descCtrl.text.trim(),
        );
        if (mounted) {
          toast(context, 'Đã lưu thiết bị "${nameCtrl.text.trim()}" (đồng bộ Web & Cloud)!');
          await _loadActuators();
        }
      } catch (e) {
        if (mounted) toast(context, 'Lỗi lưu thiết bị: $e', error: true);
      }
    }
    nameCtrl.dispose();
    descCtrl.dispose();
  }

  void _selectCondition(String code, Station s) {
    final spec = _specOf(code);
    setState(() {
      _selCond = code;
      final fmtVal = spec.step >= 1 ? spec.defaultVal.toStringAsFixed(0) : spec.defaultVal.toStringAsFixed(1);
      _threshCtrl.text = fmtVal;
      if (_editingRuleId == null) {
        _selTarget = s.isEsp32 ? 'relay' : spec.defaultTarget;
      }
    });
  }

  void _stepThreshold(double delta) {
    final spec = _specOf(_selCond);
    final cur = double.tryParse(_threshCtrl.text.replaceAll(',', '.')) ?? spec.defaultVal;
    final next = (cur + delta).clamp(0.0, 2000.0);
    setState(() {
      _threshCtrl.text = spec.step >= 1 ? next.toStringAsFixed(0) : next.toStringAsFixed(1);
    });
  }

  void _startEditRule(AutomationRule rule) {
    final spec = _specOf(rule.conditionType);
    setState(() {
      _editingRuleId = rule.id;
      _selCond = rule.conditionType;
      _threshCtrl.text = spec.step >= 1
          ? rule.thresholdValue.toStringAsFixed(0)
          : rule.thresholdValue.toStringAsFixed(1);
      _selNotify = rule.notifyAlert;
      _selRunOnce = rule.runOnce;
      _selTarget = rule.targetId;
      _selDuration = rule.durationSeconds;
    });
    toast(context, 'Đang chỉnh sửa "${rule.conditionText}" — bấm Cập nhật để lưu');
  }

  void _cancelEdit() {
    final spec = _specOf(_selCond);
    setState(() {
      _editingRuleId = null;
      _selRunOnce = false;
      _threshCtrl.text = spec.step >= 1 ? spec.defaultVal.toStringAsFixed(0) : spec.defaultVal.toStringAsFixed(1);
    });
  }

  String _smartLogicPreview() {
    final spec = _specOf(_selCond);
    final t = double.tryParse(_threshCtrl.text.replaceAll(',', '.')) ?? spec.defaultVal;
    final tStr = spec.step >= 1 ? t.toStringAsFixed(0) : t.toStringAsFixed(1);
    if (_selRunOnce) {
      return 'Chế độ 1 lần: Chạm $tStr${spec.unit} sẽ báo thông báo & chạy thiết bị đúng 1 lần rồi tự gạt tắt công tắc.';
    }
    String safeStr;
    switch (_selCond) {
      case 'TEMP_GT':
      case 'PROBE_GT':
        safeStr = '≤ ${(t - 1.0).toStringAsFixed(1)}°C';
        break;
      case 'TEMP_LT':
        safeStr = '≥ ${(t + 1.0).toStringAsFixed(1)}°C';
        break;
      case 'HUM_GT':
        safeStr = '≤ ${(t - 4).clamp(0, 100).toStringAsFixed(0)}%';
        break;
      case 'HUM_LT':
        safeStr = '≥ ${(t + 4).clamp(0, 100).toStringAsFixed(0)}%';
        break;
      case 'TDS_GT':
        safeStr = '≤ ${(t - 25).clamp(0, 2000).toStringAsFixed(0)} ppm';
        break;
      case 'LIGHT_GT':
        safeStr = '≤ ${(t - 10).clamp(0, 100).toStringAsFixed(0)}%';
        break;
      case 'LIGHT_LT':
        safeStr = '≥ ${(t + 10).clamp(0, 100).toStringAsFixed(0)}%';
        break;
      default:
        safeStr = 'mức an toàn';
    }
    return 'Vòng lặp 4 bước: Chạm $tStr${spec.unit} báo 1 lần & bật thiết bị (không spam) · Quá 5p chưa hạ sẽ nhắc khẩn · Hạ về $safeStr tự tắt & báo ổn định.';
  }

  Future<void> _saveQuickRule(Station s) async {
    final spec = _specOf(_selCond);
    final val = double.tryParse(_threshCtrl.text.trim().replaceAll(',', '.'));
    if (val == null) {
      toast(context, 'Vui lòng nhập số mức ngưỡng hợp lệ', error: true);
      return;
    }
    if (!_selNotify && _selTarget == 'none') {
      toast(context, 'Hãy bật Gửi thông báo hoặc chọn 1 thiết bị cần bật', error: true);
      return;
    }

    final valText = (val % 1 == 0) ? val.toInt().toString() : val.toStringAsFixed(1);
    final targetLabel = _shortActuatorName(_selTarget, s);
    final autoName = _selTarget == 'none'
        ? 'Cảnh báo khi ${spec.label.replaceAll(' (≥)', '').replaceAll(' (≤)', '').toLowerCase()} ($valText${spec.unit})'
        : '${spec.label.replaceAll(' (≥)', '').replaceAll(' (≤)', '')} $valText${spec.unit} → $targetLabel';

    final iconName = _selCond == 'TDS_GT'
        ? 'tds'
        : (_selTarget == 'misting'
            ? 'water_drop'
            : (_selTarget == 'fan'
                ? 'ac_unit'
                : (_selTarget == 'light'
                    ? 'lightbulb'
                    : (_selTarget == 'pump'
                        ? 'eco'
                        : (_selTarget == 'siren' ? 'warning' : 'bolt')))));

    final isTurnOffAction = _selCond == 'LIGHT_LT' && _selTarget == 'light';
    final rule = AutomationRule(
      id: _editingRuleId ?? '',
      stationId: s.id,
      name: autoName,
      icon: iconName,
      isEnabled: true,
      conditionType: _selCond,
      thresholdValue: val,
      actionType: _selTarget == 'relay'
          ? (isTurnOffAction ? 'RELAY_OFF' : 'RELAY_ON')
          : (isTurnOffAction ? 'ACTUATOR_OFF' : 'ACTUATOR_ON'),
      targetId: _selTarget,
      targetName: targetLabel,
      targetLevel: _selTarget == 'fan' ? 2 : (_selTarget == 'light' ? (isTurnOffAction ? 0 : 100) : 1),
      durationSeconds: isTurnOffAction ? 0 : _selDuration,
      notifyAlert: _selNotify,
      runOnce: _selRunOnce,
      createdAt: '',
    );

    setState(() => _busy = true);
    try {
      final ok = await Session.I.saveAutomation(rule);
      if (mounted) {
        if (ok) {
          final wasEdit = _editingRuleId != null;
          setState(() => _editingRuleId = null);
          toast(context, wasEdit ? '✅ Đã cập nhật mức tự động!' : '✅ Đã lưu & bật tự động theo ngưỡng!');
          await _loadAutomations();
        } else {
          toast(context, 'Không lưu được cài đặt', error: true);
        }
      }
    } catch (e) {
      if (mounted) toast(context, e.toString(), error: true);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _toggleAutomation(AutomationRule rule, bool enabled) async {
    setState(() => rule.isEnabled = enabled);
    try {
      final ok = await Session.I.toggleAutomation(rule.id, enabled);
      if (ok) {
        if (mounted) toast(context, enabled ? 'Đã BẬT quy tắc tự động' : 'Đã TẠM DỪNG quy tắc');
      } else {
        setState(() => rule.isEnabled = !enabled);
      }
    } catch (e) {
      setState(() => rule.isEnabled = !enabled);
      if (mounted) toast(context, e.toString(), error: true);
    }
  }

  Future<void> _runAutomation(AutomationRule rule) async {
    setState(() => _busy = true);
    try {
      final ok = await Session.I.runAutomation(rule.id);
      if (mounted) {
        if (ok) {
          toast(context, '⚡ Đang chạy thử: ${rule.actionText}');
          await Future.wait([_loadActuators(), _loadAutomations(), widget.onChanged()]);
        } else {
          toast(context, 'Không thể chạy thử', error: true);
        }
      }
    } catch (e) {
      if (mounted) toast(context, e.toString(), error: true);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _deleteAutomation(AutomationRule rule) async {
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Xóa mức tự động này?'),
        content: Text('Xóa quy tắc "${rule.conditionText} → ${rule.actionText}"?'),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Hủy')),
          FilledButton(
            style: FilledButton.styleFrom(backgroundColor: AppColors.danger),
            onPressed: () => Navigator.pop(ctx, true),
            child: const Text('Xóa'),
          ),
        ],
      ),
    );
    if (ok != true) return;

    setState(() => _busy = true);
    try {
      final res = await Session.I.deleteAutomation(rule.id);
      if (mounted) {
        if (res) {
          if (_editingRuleId == rule.id) _editingRuleId = null;
          toast(context, 'Đã xóa mức tự động');
          _loadAutomations();
        } else {
          toast(context, 'Không thể xóa', error: true);
        }
      }
    } catch (e) {
      if (mounted) toast(context, e.toString(), error: true);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _setCountdown(int minutes, String mode) async {
    setState(() => _busy = true);
    try {
      final ok = await Session.I.createRelaySchedule(
        stationId: widget.station.id,
        minutes: minutes,
        targetMode: mode,
      );
      if (mounted) {
        if (ok) {
          toast(context, '⏱️ Đã hẹn chuyển sang $mode sau $minutes phút');
          _loadSchedules();
        } else {
          toast(context, 'Không thể đặt hẹn giờ', error: true);
        }
      }
    } catch (e) {
      if (mounted) toast(context, e.toString(), error: true);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _setDailySchedule(TimeOfDay tod, String mode) async {
    setState(() => _busy = true);
    try {
      final now = DateTime.now();
      var target = DateTime(now.year, now.month, now.day, tod.hour, tod.minute);
      if (!target.isAfter(now)) {
        target = target.add(const Duration(days: 1));
      }
      final diffMins = target.difference(now).inMinutes.clamp(1, 1440);
      final hh = tod.hour.toString().padLeft(2, '0');
      final mm = tod.minute.toString().padLeft(2, '0');
      await Session.I.post('control/schedule', {
        'station_id': widget.station.id,
        'minutes': diffMins,
        'target_mode': mode,
        'type': 'DAILY',
        'time_of_day': '$hh:$mm',
      });
      if (mounted) {
        toast(context, '⏰ Đã đặt lịch hàng ngày $hh:$mm → $mode');
        _loadSchedules();
      }
    } catch (e) {
      if (mounted) toast(context, e.toString(), error: true);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _pickCustomDailySchedule() async {
    final picked = await showTimePicker(
      context: context,
      initialTime: const TimeOfDay(hour: 7, minute: 0),
      helpText: 'Chọn giờ kích hoạt hàng ngày',
    );
    if (picked == null || !mounted) return;
    final mode = await showModalBottomSheet<String>(
      context: context,
      backgroundColor: AppColors.surface,
      shape: const RoundedRectangleBorder(borderRadius: BorderRadius.vertical(top: Radius.circular(18))),
      builder: (ctx) => SafeArea(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            const Padding(
              padding: EdgeInsets.all(14),
              child: Text('Chọn thao tác tại giờ đã đặt', style: TextStyle(fontWeight: FontWeight.w700, fontSize: 15)),
            ),
            ListTile(
              leading: const Icon(Icons.flash_on_rounded, color: AppColors.ok),
              title: const Text('BẬT thiết bị / Phun sương (ON)'),
              onTap: () => Navigator.pop(ctx, 'ON'),
            ),
            ListTile(
              leading: const Icon(Icons.power_settings_new_rounded, color: AppColors.danger),
              title: const Text('TẮT thiết bị (OFF)'),
              onTap: () => Navigator.pop(ctx, 'OFF'),
            ),
            ListTile(
              leading: const Icon(Icons.auto_mode_rounded, color: AppColors.accent),
              title: const Text('Chuyển về TỰ ĐỘNG (AUTO)'),
              onTap: () => Navigator.pop(ctx, 'AUTO'),
            ),
          ],
        ),
      ),
    );
    if (mode != null && mounted) {
      await _setDailySchedule(picked, mode);
    }
  }

  Future<void> _cancelSchedule(int id) async {
    try {
      await Session.I.cancelRelaySchedule(id);
      if (mounted) {
        toast(context, 'Đã hủy hẹn giờ');
        _loadSchedules();
      }
    } catch (_) {}
  }

  Future<void> _sendOled(String text) async {
    setState(() => _busy = true);
    try {
      final shown = await Session.I.setOled(widget.station.id, text);
      if (mounted) toast(context, shown.isEmpty ? 'Đã xoá chữ trên OLED' : 'OLED sẽ hiện: "$shown"');
      _msg.clear();
      await widget.onChanged();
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
    final isEsp = s.isEsp32;

    return TabBody(
      onRefresh: () async {
        await Future.wait([
          widget.onChanged(),
          _loadActuators(),
          _loadAutomations(),
          _loadSchedules(),
        ]);
      },
      children: [
        // 1. BẬT / TẮT THIẾT BỊ TRỰC TIẾP (GỌN GÀNG 1 CHẠM)
        _buildDirectControlCard(s),
        const SizedBox(height: 14),

        // 2. CÀI ĐẶT TỰ ĐỘNG KHI VƯỢT MỨC (BÁO THÔNG BÁO + BẬT PHUN SƯƠNG / QUẠT / BƠM...)
        _buildSimpleThresholdCard(s),
        const SizedBox(height: 14),

        // 3. TIỆN ÍCH PHỤ (THU GỌN CHO ĐỠ RỐI MẮT)
        _collapsibleSection(
          icon: Icons.timer_outlined,
          iconColor: AppColors.warn,
          title: 'Hẹn giờ bật / tắt tự động',
          subtitle: _schedules.isEmpty ? 'Tắt hoặc bật sau 15p · 30p · 1 giờ' : 'Đang chạy ${_schedules.length} lịch hẹn',
          child: _schedulerContent(),
        ),
        if (!isEsp) ...[
          const SizedBox(height: 12),
          _collapsibleSection(
            icon: Icons.display_settings_rounded,
            iconColor: AppColors.accent,
            title: 'Màn hình OLED trên mạch Pico',
            subtitle: (s.oledMsg ?? '').isNotEmpty ? 'Đang hiện: ${s.oledMsg}' : 'Gửi dòng thông báo ra màn hình',
            child: _oledContent(s),
          ),
        ],
      ],
    );
  }

  Widget _buildDirectControlCard(Station s) {
    final isEsp = s.isEsp32;
    final actuators = _displayActuators;

    return SectionCard(
      title: 'Bật / Tắt Thiết bị',
      subtitle: isEsp ? 'Điều khiển đèn LED cảnh báo & Giọng nói' : 'Chạm để bật/tắt nhanh hoặc dùng giọng nói',
      trailing: FilledButton.tonalIcon(
        style: FilledButton.styleFrom(
          visualDensity: VisualDensity.compact,
          backgroundColor: const Color(0xFF0284C7).withValues(alpha: 0.18),
          foregroundColor: const Color(0xFF38BDF8),
        ),
        icon: const Icon(Icons.mic_rounded, size: 16),
        label: const Text('Giọng nói', style: TextStyle(fontSize: 12, fontWeight: FontWeight.w700)),
        onPressed: () => showVoiceControlDialog(
          context,
          s,
          onCommandExecuted: () async {
            await widget.onChanged();
            await _loadActuators();
            if (mounted) setState(() {});
          },
        ),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          // Khối Rơ-le / LED chính
          Container(
            padding: const EdgeInsets.all(12),
            decoration: BoxDecoration(
              color: AppColors.surface2,
              borderRadius: BorderRadius.circular(14),
              border: Border.all(
                color: s.relayOn ? AppColors.ok.withValues(alpha: 0.45) : AppColors.border,
              ),
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Row(
                  children: [
                    if (isEsp)
                      Container(
                        width: 44,
                        height: 44,
                        decoration: BoxDecoration(
                          color: s.relayOn ? const Color(0xFFFACC15) : AppColors.surface3,
                          shape: BoxShape.circle,
                        ),
                        child: Icon(Icons.lightbulb_rounded, size: 24, color: s.relayOn ? Colors.black : AppColors.muted),
                      )
                    else
                      SizedBox(width: 44, height: 44, child: FittedBox(child: RelayVisual(on: s.relayOn, profile: s.profile))),
                    const SizedBox(width: 12),
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            isEsp ? 'Đèn LED trên mạch ESP32' : (s.relayLabel.isNotEmpty ? s.relayLabel : 'Rơ-le nguồn chính'),
                            style: const TextStyle(fontSize: 13.5, fontWeight: FontWeight.w700, color: AppColors.text),
                          ),
                          const SizedBox(height: 2),
                          Text(
                            s.relayOn ? 'ĐANG BẬT · Chế độ ${_modeLabel(s.relayMode)}' : 'ĐANG TẮT · Chế độ ${_modeLabel(s.relayMode)}',
                            style: TextStyle(
                              fontSize: 12,
                              fontWeight: FontWeight.w700,
                              color: s.relayOn ? AppColors.ok : AppColors.muted,
                            ),
                          ),
                        ],
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 12),
                SegmentedButton<String>(
                  showSelectedIcon: false,
                  segments: const [
                    ButtonSegment(value: 'AUTO', label: Text('Tự động'), icon: Icon(Icons.auto_mode_rounded, size: 16)),
                    ButtonSegment(value: 'ON', label: Text('Bật'), icon: Icon(Icons.power_settings_new_rounded, size: 16)),
                    ButtonSegment(value: 'OFF', label: Text('Tắt'), icon: Icon(Icons.power_off_rounded, size: 16)),
                  ],
                  selected: {s.relayMode},
                  onSelectionChanged: _busy ? null : (v) => _mode(v.first),
                ),
              ],
            ),
          ),

          // Danh sách Cơ cấu Chấp hành tùy biến (Thêm / Sửa / Xóa + Tự động / Chỉnh tay) đồng bộ Web & Cloud
          if (!isEsp) ...[
            const SizedBox(height: 14),
            Row(
              mainAxisAlignment: MainAxisAlignment.spaceBetween,
              children: [
                Text(
                  'Cơ cấu chấp hành (${actuators.where((a) => a.state).length}/${actuators.length} bật)',
                  style: const TextStyle(fontSize: 12.5, fontWeight: FontWeight.w800, color: AppColors.text2),
                ),
                TextButton.icon(
                  style: TextButton.styleFrom(
                    visualDensity: VisualDensity.compact,
                    padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
                    foregroundColor: const Color(0xFF38BDF8),
                  ),
                  onPressed: () => _showActuatorEditorDialog(),
                  icon: const Icon(Icons.add_rounded, size: 17),
                  label: const Text('Thêm thiết bị', style: TextStyle(fontSize: 12, fontWeight: FontWeight.w700)),
                ),
              ],
            ),
            if (actuators.isEmpty)
              Container(
                padding: const EdgeInsets.all(14),
                decoration: BoxDecoration(
                  color: AppColors.surface2,
                  borderRadius: BorderRadius.circular(12),
                  border: Border.all(color: AppColors.border),
                ),
                child: const Text(
                  'Chưa có cơ cấu chấp hành nào. Bấm "+ Thêm thiết bị" để cấu hình thiết bị đầu tiên cho trạm.',
                  style: TextStyle(fontSize: 12, color: AppColors.muted),
                ),
              )
            else
              Column(
                children: actuators.map((act) {
                  final color = _actuatorColor(act.type);
                  final isOn = act.state;
                  final isAuto = act.mode == 'AUTO';
                  return Container(
                    margin: const EdgeInsets.only(bottom: 10),
                    padding: const EdgeInsets.all(12),
                    decoration: BoxDecoration(
                      color: isOn ? color.withValues(alpha: 0.12) : AppColors.surface2,
                      borderRadius: BorderRadius.circular(14),
                      border: Border.all(
                        color: isOn ? color.withValues(alpha: 0.55) : AppColors.border,
                        width: isOn ? 1.3 : 1.0,
                      ),
                    ),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Row(
                          children: [
                            Container(
                              width: 38,
                              height: 38,
                              decoration: BoxDecoration(
                                color: isOn ? color.withValues(alpha: 0.24) : AppColors.surface3,
                                borderRadius: BorderRadius.circular(10),
                              ),
                              child: Icon(_actuatorIcon(act.type), size: 20, color: isOn ? color : AppColors.muted),
                            ),
                            const SizedBox(width: 10),
                            Expanded(
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  Text(
                                    act.name,
                                    maxLines: 1,
                                    overflow: TextOverflow.ellipsis,
                                    style: const TextStyle(fontSize: 13.5, fontWeight: FontWeight.w800, color: AppColors.text),
                                  ),
                                  Text(
                                    '${isOn ? "ĐANG BẬT" : "Đang tắt"} · ${isAuto ? "Tự động (AUTO)" : "Chỉnh tay (MANUAL)"}',
                                    style: TextStyle(
                                      fontSize: 11,
                                      fontWeight: FontWeight.w600,
                                      color: isOn ? color : AppColors.muted,
                                    ),
                                  ),
                                ],
                              ),
                            ),
                            Switch(
                              value: isOn,
                              activeThumbColor: color,
                              onChanged: _busy ? null : (v) => _toggleActuator(act, v),
                            ),
                          ],
                        ),
                        if (act.description.isNotEmpty) ...[
                          const SizedBox(height: 6),
                          Text(
                            act.description,
                            maxLines: 2,
                            overflow: TextOverflow.ellipsis,
                            style: const TextStyle(fontSize: 11.5, color: AppColors.muted),
                          ),
                        ],
                        const SizedBox(height: 8),
                        Row(
                          children: [
                            ChoiceChip(
                              label: const Text('Tự động', style: TextStyle(fontSize: 11, fontWeight: FontWeight.w700)),
                              selected: isAuto,
                              visualDensity: VisualDensity.compact,
                              showCheckmark: false,
                              selectedColor: const Color(0xFF0284C7).withValues(alpha: 0.25),
                              onSelected: (_) => _setActuatorMode(act, 'AUTO'),
                            ),
                            const SizedBox(width: 6),
                            ChoiceChip(
                              label: const Text('Chỉnh tay', style: TextStyle(fontSize: 11, fontWeight: FontWeight.w700)),
                              selected: !isAuto,
                              visualDensity: VisualDensity.compact,
                              showCheckmark: false,
                              selectedColor: const Color(0xFFF59E0B).withValues(alpha: 0.22),
                              onSelected: (_) => _setActuatorMode(act, 'MANUAL'),
                            ),
                            const Spacer(),
                            IconButton(
                              tooltip: 'Sửa thiết bị',
                              visualDensity: VisualDensity.compact,
                              icon: const Icon(Icons.edit_rounded, size: 18, color: Color(0xFFFBBF24)),
                              onPressed: () => _showActuatorEditorDialog(existing: act),
                            ),
                            IconButton(
                              tooltip: 'Xóa thiết bị',
                              visualDensity: VisualDensity.compact,
                              icon: const Icon(Icons.delete_outline_rounded, size: 18, color: AppColors.danger),
                              onPressed: () => _deleteActuator(act),
                            ),
                          ],
                        ),
                      ],
                    ),
                  );
                }).toList(),
              ),
            const SizedBox(height: 8),
            _buildAutoLampTile(s, actuators),
          ],
        ],
      ),
    );
  }

  Future<void> _setLampMode(StationActuator lamp, String mode, {bool? state, int? level}) async {
    HapticFeedback.selectionClick();
    try {
      await Session.I.updateActuator(
        stationId: widget.station.id,
        actuatorId: 'light',
        state: state,
        mode: mode,
        level: level,
      );
      if (mounted) {
        final msg = mode == 'AUTO'
            ? 'Đèn đã chuyển sang Tự động: Trời tối tự tăng sáng · Trời sáng tự giảm/tắt'
            : (state == true ? 'Đã bật Đèn 100%' : 'Đã tắt Đèn');
        toast(context, msg);
        await Future.wait([_loadActuators(), widget.onChanged()]);
      }
    } catch (e) {
      if (mounted) toast(context, 'Lỗi điều khiển đèn: $e', error: true);
    }
  }

  Widget _buildAutoLampTile(Station s, List<StationActuator> actuators) {
    final lamp = actuators.firstWhere(
      (a) => a.id == 'light' || a.type.toUpperCase() == 'LIGHT',
      orElse: () => StationActuator(
        id: 'light',
        name: 'Đèn Tự động (MKE-S02)',
        type: 'LIGHT',
        state: false,
        mode: 'AUTO',
        level: 2,
        icon: 'lightbulb',
        description: 'Tự tăng sáng khi trời tối',
        updatedAt: '',
      ),
    );
    final isAuto = lamp.mode == 'AUTO';
    final darkPct = s.lightPct.clamp(0, 100);
    // Ở chế độ Tự động: trời càng tối (darkPct tăng) độ sáng đèn càng tăng; trời sáng (< 25%) đèn giảm về 0%
    final lampBrightness = isAuto
        ? (darkPct < 25 ? 0 : darkPct)
        : (lamp.state ? (lamp.level > 3 ? lamp.level : 100) : 0);
    final isLit = lampBrightness > 0;
    const lampColor = Color(0xFFFACC15);

    return Container(
      padding: const EdgeInsets.all(12),
      decoration: BoxDecoration(
        color: isLit ? lampColor.withValues(alpha: 0.10) : AppColors.surface2,
        borderRadius: BorderRadius.circular(14),
        border: Border.all(
          color: isLit ? lampColor.withValues(alpha: 0.5) : AppColors.border,
          width: isLit ? 1.3 : 1.0,
        ),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Container(
                width: 38,
                height: 38,
                decoration: BoxDecoration(
                  color: isLit ? lampColor.withValues(alpha: 0.25) : AppColors.surface3,
                  borderRadius: BorderRadius.circular(10),
                ),
                child: Icon(Icons.lightbulb_rounded, size: 22, color: isLit ? lampColor : AppColors.muted),
              ),
              const SizedBox(width: 10),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    const Text(
                      'Đèn chiếu sáng (Tối tự tăng · Sáng tự giảm)',
                      style: TextStyle(fontSize: 13, fontWeight: FontWeight.w700, color: AppColors.text),
                    ),
                    const SizedBox(height: 2),
                    Text(
                      'Độ tối MKE-S02: $darkPct%  ➔  Đèn sáng: $lampBrightness%',
                      style: TextStyle(
                        fontSize: 11.5,
                        fontWeight: FontWeight.w700,
                        color: isLit ? lampColor : AppColors.muted,
                      ),
                    ),
                  ],
                ),
              ),
            ],
          ),
          const SizedBox(height: 8),
          ClipRRect(
            borderRadius: BorderRadius.circular(99),
            child: LinearProgressIndicator(
              value: lampBrightness / 100.0,
              minHeight: 7,
              backgroundColor: AppColors.surface3,
              valueColor: const AlwaysStoppedAnimation<Color>(lampColor),
            ),
          ),
          const SizedBox(height: 9),
          Wrap(
            spacing: 7,
            runSpacing: 6,
            children: [
              ChoiceChip(
                visualDensity: VisualDensity.compact,
                label: const Text('Tự động theo sáng/tối', style: TextStyle(fontSize: 11.5)),
                selected: isAuto,
                selectedColor: lampColor.withValues(alpha: 0.22),
                side: BorderSide(color: isAuto ? lampColor : AppColors.border),
                onSelected: _busy ? null : (_) => _setLampMode(lamp, 'AUTO', state: darkPct >= 25, level: darkPct < 25 ? 0 : darkPct),
              ),
              ChoiceChip(
                visualDensity: VisualDensity.compact,
                label: const Text('Bật 100%', style: TextStyle(fontSize: 11.5)),
                selected: !isAuto && lamp.state,
                selectedColor: lampColor.withValues(alpha: 0.22),
                side: BorderSide(color: (!isAuto && lamp.state) ? lampColor : AppColors.border),
                onSelected: _busy ? null : (_) => _setLampMode(lamp, 'MANUAL', state: true, level: 100),
              ),
              ChoiceChip(
                visualDensity: VisualDensity.compact,
                label: const Text('Tắt 0%', style: TextStyle(fontSize: 11.5)),
                selected: !isAuto && !lamp.state,
                onSelected: _busy ? null : (_) => _setLampMode(lamp, 'MANUAL', state: false, level: 0),
              ),
            ],
          ),
        ],
      ),
    );
  }

  Widget _buildSimpleThresholdCard(Station s) {
    final isEsp = s.isEsp32;
    final availableConds = _allConditions.where((c) => !isEsp || !c.picoOnly).toList();
    final spec = _specOf(_selCond);
    final readingNow = _currentReadingLabel(s, _selCond);

    final deviceTargets = isEsp
        ? const ['relay', 'none']
        : const ['misting', 'fan', 'pump', 'light', 'siren', 'relay', 'none'];

    const durations = [
      (30, '30 giây'),
      (60, '1 phút'),
      (180, '3 phút'),
      (0, 'Tới khi hạ mức'),
    ];

    return SectionCard(
      title: 'Tự động Cảnh báo & Xử lý theo Ngưỡng',
      subtitle: 'Ví dụ: Đến 35°C thì báo thông báo về máy + tự bật Phun sương',
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          // KHUNG CÀI NHANH 3 BƯỚC ĐƠN GIẢN
          Container(
            padding: const EdgeInsets.all(13),
            decoration: BoxDecoration(
              color: AppColors.surface2,
              borderRadius: BorderRadius.circular(14),
              border: Border.all(
                color: _editingRuleId != null
                    ? AppColors.warn.withValues(alpha: 0.6)
                    : spec.color.withValues(alpha: 0.35),
                width: 1.2,
              ),
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                // Bước 1: Chọn thông số
                Row(
                  children: [
                    Text(
                      _editingRuleId != null ? '✏️ ĐANG SỬA MỨC TỰ ĐỘNG' : '1. KHI THÔNG SỐ CHẠM MỨC:',
                      style: TextStyle(
                        fontSize: 11,
                        fontWeight: FontWeight.w800,
                        color: _editingRuleId != null ? AppColors.warn : AppColors.accent,
                        letterSpacing: 0.4,
                      ),
                    ),
                    const Spacer(),
                    if (readingNow != null)
                      Container(
                        padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 2.5),
                        decoration: BoxDecoration(
                          color: spec.color.withValues(alpha: 0.14),
                          borderRadius: BorderRadius.circular(99),
                        ),
                        child: Text(
                          readingNow,
                          style: TextStyle(fontSize: 10.5, fontWeight: FontWeight.w700, color: spec.color),
                        ),
                      ),
                  ],
                ),
                const SizedBox(height: 8),
                SingleChildScrollView(
                  scrollDirection: Axis.horizontal,
                  child: Row(
                    children: availableConds.map((c) {
                      final selected = c.code == _selCond;
                      return Padding(
                        padding: const EdgeInsets.only(right: 7),
                        child: ChoiceChip(
                          visualDensity: VisualDensity.compact,
                          avatar: Icon(c.icon, size: 15, color: selected ? c.color : AppColors.muted),
                          label: Text(
                            c.label,
                            style: TextStyle(
                              fontSize: 12,
                              fontWeight: selected ? FontWeight.w800 : FontWeight.w600,
                              color: selected ? AppColors.text : AppColors.text2,
                            ),
                          ),
                          selected: selected,
                          selectedColor: c.color.withValues(alpha: 0.22),
                          side: BorderSide(color: selected ? c.color : AppColors.border),
                          onSelected: _busy ? null : (_) => _selectCondition(c.code, s),
                        ),
                      );
                    }).toList(),
                  ),
                ),

                const SizedBox(height: 12),

                // Bước 2: Chỉnh số mức ngưỡng
                const Text(
                  '2. ĐẶT MỨC NGƯỠNG:',
                  style: TextStyle(fontSize: 11, fontWeight: FontWeight.w800, color: AppColors.accent, letterSpacing: 0.4),
                ),
                const SizedBox(height: 6),
                Row(
                  children: [
                    IconButton.filledTonal(
                      onPressed: _busy ? null : () => _stepThreshold(-spec.step),
                      icon: const Icon(Icons.remove_rounded, size: 20),
                      tooltip: 'Giảm',
                    ),
                    const SizedBox(width: 10),
                    Expanded(
                      child: TextField(
                        controller: _threshCtrl,
                        onChanged: (_) => setState(() {}),
                        textAlign: TextAlign.center,
                        keyboardType: const TextInputType.numberWithOptions(decimal: true),
                        style: TextStyle(fontSize: 20, fontWeight: FontWeight.w900, color: spec.color),
                        decoration: InputDecoration(
                          isDense: true,
                          contentPadding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
                          suffixText: spec.unit,
                          suffixStyle: const TextStyle(fontSize: 14, fontWeight: FontWeight.w700, color: AppColors.text2),
                          filled: true,
                          fillColor: AppColors.surface,
                          border: OutlineInputBorder(borderRadius: BorderRadius.circular(12)),
                        ),
                      ),
                    ),
                    const SizedBox(width: 10),
                    IconButton.filledTonal(
                      onPressed: _busy ? null : () => _stepThreshold(spec.step),
                      icon: const Icon(Icons.add_rounded, size: 20),
                      tooltip: 'Tăng',
                    ),
                  ],
                ),

                const SizedBox(height: 12),

                // Bước 3: Chọn Thông báo + Thiết bị chạy
                const Text(
                  '3. VƯỢT MỨC NÀY THÌ LÀM GÌ:',
                  style: TextStyle(fontSize: 11, fontWeight: FontWeight.w800, color: AppColors.ok, letterSpacing: 0.4),
                ),
                const SizedBox(height: 6),

                // Công tắc Gửi thông báo cảnh báo
                InkWell(
                  borderRadius: BorderRadius.circular(10),
                  onTap: _busy ? null : () => setState(() => _selNotify = !_selNotify),
                  child: Container(
                    padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
                    decoration: BoxDecoration(
                      color: _selNotify ? AppColors.warn.withValues(alpha: 0.12) : AppColors.surface,
                      borderRadius: BorderRadius.circular(10),
                      border: Border.all(
                        color: _selNotify ? AppColors.warn.withValues(alpha: 0.45) : AppColors.border,
                      ),
                    ),
                    child: Row(
                      children: [
                        Icon(
                          _selNotify ? Icons.notifications_active_rounded : Icons.notifications_off_outlined,
                          size: 18,
                          color: _selNotify ? AppColors.warn : AppColors.muted,
                        ),
                        const SizedBox(width: 8),
                        const Expanded(
                          child: Text(
                            'Gửi thông báo cảnh báo (Điện thoại + Gmail)',
                            style: TextStyle(fontSize: 12.5, fontWeight: FontWeight.w700, color: AppColors.text),
                          ),
                        ),
                        Switch.adaptive(
                          value: _selNotify,
                          activeThumbColor: AppColors.warn,
                          onChanged: _busy ? null : (v) => setState(() => _selNotify = v),
                        ),
                      ],
                    ),
                  ),
                ),

                const SizedBox(height: 8),
                const Text(
                  'Và tự động bật thiết bị:',
                  style: TextStyle(fontSize: 11.5, fontWeight: FontWeight.w600, color: AppColors.text2),
                ),
                const SizedBox(height: 6),
                Wrap(
                  spacing: 7,
                  runSpacing: 7,
                  children: deviceTargets.map((tid) {
                    final selected = _selTarget == tid;
                    final col = _actuatorColor(tid);
                    return ChoiceChip(
                      visualDensity: VisualDensity.compact,
                      avatar: Icon(_actuatorIcon(tid), size: 15, color: selected ? col : AppColors.muted),
                      label: Text(
                        _shortActuatorName(tid, s),
                        style: TextStyle(
                          fontSize: 12,
                          fontWeight: selected ? FontWeight.w800 : FontWeight.w600,
                          color: selected ? AppColors.text : AppColors.text2,
                        ),
                      ),
                      selected: selected,
                      selectedColor: col.withValues(alpha: 0.22),
                      side: BorderSide(color: selected ? col : AppColors.border),
                      onSelected: _busy ? null : (_) => setState(() => _selTarget = tid),
                    );
                  }).toList(),
                ),

                if (_selTarget != 'none' && _selTarget != 'relay') ...[
                  const SizedBox(height: 8),
                  SingleChildScrollView(
                    scrollDirection: Axis.horizontal,
                    child: Row(
                      children: [
                        const Text('Nhịp chạy: ', style: TextStyle(fontSize: 11.5, color: AppColors.text2)),
                        const SizedBox(width: 4),
                        for (final (sec, lbl) in durations)
                          Padding(
                            padding: const EdgeInsets.only(right: 6),
                            child: ChoiceChip(
                              visualDensity: VisualDensity.compact,
                              label: Text(lbl, style: const TextStyle(fontSize: 11)),
                              selected: _selDuration == sec,
                              onSelected: _busy ? null : (_) => setState(() => _selDuration = sec),
                            ),
                          ),
                      ],
                    ),
                  ),
                ],

                const SizedBox(height: 10),
                const Text(
                  '4. KIỂU VẬN HÀNH:',
                  style: TextStyle(fontSize: 11, fontWeight: FontWeight.w800, color: Color(0xFF38BDF8), letterSpacing: 0.4),
                ),
                const SizedBox(height: 6),
                SegmentedButton<bool>(
                  showSelectedIcon: false,
                  segments: const [
                    ButtonSegment<bool>(
                      value: false,
                      icon: Icon(Icons.loop_rounded, size: 15),
                      label: Text('Canh liên tục (Khép kín)', style: TextStyle(fontSize: 11.5)),
                    ),
                    ButtonSegment<bool>(
                      value: true,
                      icon: Icon(Icons.looks_one_rounded, size: 15),
                      label: Text('Báo 1 lần rồi tự tắt', style: TextStyle(fontSize: 11.5)),
                    ),
                  ],
                  selected: {_selRunOnce},
                  onSelectionChanged: _busy ? null : (v) => setState(() => _selRunOnce = v.first),
                ),
                const SizedBox(height: 8),
                Container(
                  padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 7),
                  decoration: BoxDecoration(
                    color: AppColors.surface,
                    borderRadius: BorderRadius.circular(9),
                    border: Border.all(color: AppColors.border),
                  ),
                  child: Row(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      const Padding(
                        padding: EdgeInsets.only(top: 1),
                        child: Icon(Icons.auto_fix_high_rounded, size: 14, color: Color(0xFF38BDF8)),
                      ),
                      const SizedBox(width: 7),
                      Expanded(
                        child: Text(
                          _smartLogicPreview(),
                          style: const TextStyle(fontSize: 11, color: AppColors.text2, height: 1.35),
                        ),
                      ),
                    ],
                  ),
                ),

                const SizedBox(height: 12),
                Row(
                  children: [
                    if (_editingRuleId != null) ...[
                      OutlinedButton(
                        onPressed: _busy ? null : _cancelEdit,
                        child: const Text('Hủy'),
                      ),
                      const SizedBox(width: 8),
                    ],
                    Expanded(
                      child: FilledButton.icon(
                        onPressed: _busy ? null : () => _saveQuickRule(s),
                        icon: Icon(_editingRuleId != null ? Icons.save_rounded : Icons.bolt_rounded, size: 18),
                        label: Text(
                          _editingRuleId != null ? 'Cập nhật mức này' : 'Lưu & Bật tự động',
                          style: const TextStyle(fontWeight: FontWeight.w800),
                        ),
                      ),
                    ),
                  ],
                ),
              ],
            ),
          ),

          // DANH SÁCH CÁC MỨC ĐANG CÀI ĐẶT
          if (_automations.isNotEmpty) ...[
            const SizedBox(height: 14),
            Text(
              'CÁC MỨC TỰ ĐỘNG ĐANG CÀI (${_automations.where((r) => r.isEnabled).length}/${_automations.length} đang bật):',
              style: const TextStyle(fontSize: 11, fontWeight: FontWeight.w800, color: AppColors.muted, letterSpacing: 0.4),
            ),
            const SizedBox(height: 8),
            ..._automations.map((rule) => _buildSimpleRuleRow(rule, s)),
          ],
        ],
      ),
    );
  }

  Widget _buildSimpleRuleRow(AutomationRule rule, Station s) {
    final spec = _specOf(rule.conditionType);
    final color = _actuatorColor(rule.targetId);
    final isEditing = _editingRuleId == rule.id;

    return Container(
      margin: const EdgeInsets.only(bottom: 9),
      padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
      decoration: BoxDecoration(
        color: rule.isEnabled ? AppColors.surface2 : AppColors.surface2.withValues(alpha: 0.5),
        borderRadius: BorderRadius.circular(13),
        border: Border.all(
          color: isEditing
              ? AppColors.warn
              : (rule.isEnabled ? color.withValues(alpha: 0.4) : AppColors.border),
          width: isEditing ? 1.5 : 1.0,
        ),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Container(
                width: 34,
                height: 34,
                decoration: BoxDecoration(
                  color: (rule.isEnabled ? spec.color : AppColors.muted).withValues(alpha: 0.16),
                  borderRadius: BorderRadius.circular(9),
                ),
                child: Icon(spec.icon, size: 18, color: rule.isEnabled ? spec.color : AppColors.muted),
              ),
              const SizedBox(width: 10),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      'Khi ${rule.conditionText}',
                      style: TextStyle(
                        fontSize: 13.5,
                        fontWeight: FontWeight.w800,
                        color: rule.isEnabled ? AppColors.text : AppColors.muted,
                      ),
                    ),
                    const SizedBox(height: 2),
                    Text(
                      '➔ ${rule.actionText}',
                      style: TextStyle(
                        fontSize: 12,
                        fontWeight: FontWeight.w700,
                        color: rule.isEnabled ? color : AppColors.muted,
                      ),
                    ),
                  ],
                ),
              ),
              Switch.adaptive(
                value: rule.isEnabled,
                activeThumbColor: color,
                onChanged: _busy ? null : (v) => _toggleAutomation(rule, v),
              ),
            ],
          ),
          const SizedBox(height: 6),
          Row(
            children: [
              Expanded(
                child: Row(
                  children: [
                    Container(
                      width: 7,
                      height: 7,
                      decoration: BoxDecoration(
                        shape: BoxShape.circle,
                        color: !rule.isEnabled
                            ? AppColors.muted
                            : (rule.isActiveIncident ? AppColors.warn : AppColors.ok),
                      ),
                    ),
                    const SizedBox(width: 6),
                    Expanded(
                      child: Text(
                        (rule.activeStateText != null && rule.activeStateText!.isNotEmpty)
                            ? rule.activeStateText!
                            : (!rule.isEnabled
                                ? 'Đang tạm dừng'
                                : (rule.triggerCount > 0
                                    ? 'Đang canh ngưỡng · Đã xử lý ${rule.triggerCount} lần'
                                    : 'Đang canh ngưỡng tự động')),
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: TextStyle(
                          fontSize: 11,
                          fontWeight: rule.isActiveIncident ? FontWeight.w700 : FontWeight.w500,
                          color: !rule.isEnabled
                              ? AppColors.muted
                              : (rule.isActiveIncident ? AppColors.warn : AppColors.text2),
                        ),
                      ),
                    ),
                  ],
                ),
              ),
              TextButton.icon(
                style: TextButton.styleFrom(
                  visualDensity: VisualDensity.compact,
                  padding: const EdgeInsets.symmetric(horizontal: 8),
                ),
                onPressed: _busy ? null : () => _startEditRule(rule),
                icon: const Icon(Icons.edit_outlined, size: 14),
                label: const Text('Sửa', style: TextStyle(fontSize: 11.5)),
              ),
              TextButton.icon(
                style: TextButton.styleFrom(
                  visualDensity: VisualDensity.compact,
                  padding: const EdgeInsets.symmetric(horizontal: 8),
                  foregroundColor: color,
                ),
                onPressed: _busy ? null : () => _runAutomation(rule),
                icon: const Icon(Icons.play_arrow_rounded, size: 15),
                label: const Text('Thử', style: TextStyle(fontSize: 11.5)),
              ),
              IconButton(
                visualDensity: VisualDensity.compact,
                icon: const Icon(Icons.delete_outline_rounded, size: 17, color: AppColors.text3),
                tooltip: 'Xóa',
                onPressed: _busy ? null : () => _deleteAutomation(rule),
              ),
            ],
          ),
        ],
      ),
    );
  }

  Widget _collapsibleSection({
    required IconData icon,
    required Color iconColor,
    required String title,
    required String subtitle,
    required Widget child,
  }) {
    return Container(
      decoration: BoxDecoration(
        color: AppColors.surface,
        borderRadius: BorderRadius.circular(16),
        border: Border.all(color: AppColors.border),
      ),
      child: Theme(
        data: Theme.of(context).copyWith(dividerColor: Colors.transparent),
        child: ExpansionTile(
          tilePadding: const EdgeInsets.symmetric(horizontal: 14, vertical: 4),
          childrenPadding: const EdgeInsets.fromLTRB(14, 0, 14, 14),
          leading: Container(
            width: 38,
            height: 38,
            decoration: BoxDecoration(
              color: iconColor.withValues(alpha: 0.15),
              borderRadius: BorderRadius.circular(10),
            ),
            child: Icon(icon, color: iconColor, size: 20),
          ),
          title: Text(title, style: const TextStyle(fontSize: 13.5, fontWeight: FontWeight.w700, color: AppColors.text)),
          subtitle: Text(subtitle, maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 11.5, color: AppColors.muted)),
          children: [child],
        ),
      ),
    );
  }

  Widget _schedulerContent() {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Wrap(
          spacing: 8,
          runSpacing: 8,
          children: [
            ActionChip(
              avatar: const Icon(Icons.timer_outlined, size: 16, color: AppColors.warn),
              label: const Text('Tắt sau 15p'),
              onPressed: _busy ? null : () => _setCountdown(15, 'OFF'),
            ),
            ActionChip(
              avatar: const Icon(Icons.timer_outlined, size: 16, color: AppColors.warn),
              label: const Text('Tắt sau 30p'),
              onPressed: _busy ? null : () => _setCountdown(30, 'OFF'),
            ),
            ActionChip(
              avatar: const Icon(Icons.timer_outlined, size: 16, color: AppColors.warn),
              label: const Text('Tắt sau 1 giờ'),
              onPressed: _busy ? null : () => _setCountdown(60, 'OFF'),
            ),
            ActionChip(
              avatar: const Icon(Icons.flash_on_rounded, size: 16, color: AppColors.ok),
              label: const Text('Bật sau 15p'),
              onPressed: _busy ? null : () => _setCountdown(15, 'ON'),
            ),
          ],
        ),
        const SizedBox(height: 12),
        const Text(
          'Lịch cố định hàng ngày (Daily Schedule)',
          style: TextStyle(fontSize: 12, fontWeight: FontWeight.w700, color: AppColors.accent),
        ),
        const SizedBox(height: 6),
        Wrap(
          spacing: 8,
          runSpacing: 8,
          children: [
            ActionChip(
              avatar: const Icon(Icons.wb_sunny_outlined, size: 15, color: AppColors.ok),
              label: const Text('07:00 Bật'),
              onPressed: _busy ? null : () => _setDailySchedule(const TimeOfDay(hour: 7, minute: 0), 'ON'),
            ),
            ActionChip(
              avatar: const Icon(Icons.nights_stay_outlined, size: 15, color: AppColors.danger),
              label: const Text('17:30 Tắt'),
              onPressed: _busy ? null : () => _setDailySchedule(const TimeOfDay(hour: 17, minute: 30), 'OFF'),
            ),
            ActionChip(
              avatar: const Icon(Icons.schedule_rounded, size: 15, color: AppColors.accent),
              label: const Text('Chọn giờ...'),
              onPressed: _busy ? null : _pickCustomDailySchedule,
            ),
          ],
        ),
        if (_schedules.isNotEmpty) ...[
          const SizedBox(height: 12),
          ..._schedules.map((sc) {
            final minsLeft = (sc.secondsRemaining / 60).ceil();
            return Container(
              margin: const EdgeInsets.only(bottom: 6),
              padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
              decoration: BoxDecoration(
                color: AppColors.surface2,
                borderRadius: BorderRadius.circular(10),
                border: Border.all(color: AppColors.border),
              ),
              child: Row(
                children: [
                  const Icon(Icons.hourglass_top_rounded, size: 17, color: AppColors.warn),
                  const SizedBox(width: 8),
                  Expanded(
                    child: Text(
                      sc.type.toUpperCase() == 'DAILY' && sc.timeOfDay.isNotEmpty
                          ? 'Hàng ngày ${sc.timeOfDay} → ${sc.targetMode == "ON" ? "BẬT" : (sc.targetMode == "OFF" ? "TẮT" : "AUTO")} (~$minsLeft phút)'
                          : '${sc.targetMode == "ON" ? "BẬT" : (sc.targetMode == "OFF" ? "TẮT" : "AUTO")} sau ~$minsLeft phút',
                      style: const TextStyle(fontSize: 12.5, fontWeight: FontWeight.w600),
                    ),
                  ),
                  IconButton(
                    visualDensity: VisualDensity.compact,
                    icon: const Icon(Icons.close_rounded, size: 17, color: AppColors.danger),
                    onPressed: () => _cancelSchedule(sc.id),
                  ),
                ],
              ),
            );
          }),
        ],
      ],
    );
  }

  Widget _oledContent(Station s) {
    final top = widget.alerts.isEmpty
        ? null
        : (widget.alerts.firstWhere((a) => a.level == 'DANGER', orElse: () => widget.alerts.first).type);
    const quick = ['DANG BAO TRI', 'KHONG MO CUA TU', 'LIEN HE KY THUAT'];
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Center(child: FittedBox(child: OledPreview(s: s, topAlert: top))),
        const SizedBox(height: 12),
        TextField(
          controller: _msg,
          enabled: !_busy,
          maxLength: 21,
          textCapitalization: TextCapitalization.characters,
          onSubmitted: (v) => _sendOled(v),
          decoration: InputDecoration(
            labelText: 'Gửi dòng chữ lên OLED (tối đa 21 ký tự)',
            prefixIcon: const Icon(Icons.short_text_rounded),
            suffixIcon: IconButton(
              icon: const Icon(Icons.send_rounded),
              onPressed: !_busy ? () => _sendOled(_msg.text) : null,
            ),
          ),
        ),
        Wrap(
          spacing: 8,
          runSpacing: 8,
          children: [
            for (final q in quick)
              ActionChip(
                label: Text(q, style: const TextStyle(fontSize: 11.5)),
                onPressed: !_busy ? () => _sendOled(q) : null,
              ),
            if ((s.oledMsg ?? '').isNotEmpty)
              ActionChip(
                avatar: const Icon(Icons.clear_rounded, size: 15, color: AppColors.danger),
                label: const Text('Xoá chữ', style: TextStyle(fontSize: 11.5)),
                onPressed: !_busy ? () => _sendOled('') : null,
              ),
          ],
        ),
      ],
    );
  }
}
