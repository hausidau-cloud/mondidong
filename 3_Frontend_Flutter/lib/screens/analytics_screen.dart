import 'package:flutter/material.dart';

import '../core/api.dart';
import '../core/theme.dart';
import '../models/models.dart';
import '../widgets/common.dart';

class AnalyticsScreen extends StatefulWidget {
  const AnalyticsScreen({super.key});

  @override
  State<AnalyticsScreen> createState() => _AnalyticsScreenState();
}

class _AnalyticsScreenState extends State<AnalyticsScreen> {
  List<Station> _stations = [];
  int? _selectedId;
  Series? _series;
  List<AlertItem> _alerts = [];
  int _wattage = 60;
  bool _loading = true;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    setState(() => _loading = true);
    try {
      final st = await Session.I.stations();
      final al = await Session.I.alerts(state: 'all', limit: 100);
      final targetId = _selectedId ?? (st.isNotEmpty ? st.first.id : null);
      Series? pts;
      if (targetId != null) {
        final chosen = st.firstWhere((e) => e.id == targetId, orElse: () => st.first);
        pts = await Session.I.series(chosen.id, '24h');
      }
      if (!mounted) return;
      setState(() {
        _stations = st;
        _selectedId = targetId;
        _series = pts;
        _alerts = al.rows;
        _loading = false;
      });
    } catch (_) {
      if (mounted) setState(() => _loading = false);
    }
  }

  Future<void> _selectStation(int id) async {
    setState(() {
      _selectedId = id;
      _loading = true;
    });
    try {
      final pts = await Session.I.series(id, '24h');
      if (mounted) {
        setState(() {
          _series = pts;
          _loading = false;
        });
      }
    } catch (_) {
      if (mounted) setState(() => _loading = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final active = _stations.isEmpty
        ? null
        : _stations.firstWhere((s) => s.id == _selectedId, orElse: () => _stations.first);

    // Group 24h series by hour
    final Map<String, List<double>> hourTemps = {};
    final Map<String, List<double>> hourHums = {};
    int relayOnCount = 0;
    final ser = _series;
    if (ser != null) {
      for (int i = 0; i < ser.t.length; i++) {
        final hh = '${ser.t[i].hour.toString().padLeft(2, '0')}h';
        final at = i < ser.airTemp.length ? ser.airTemp[i] : null;
        final ah = i < ser.airHum.length ? ser.airHum[i] : null;
        final rl = i < ser.relay.length ? ser.relay[i] : false;
        if (at != null) (hourTemps[hh] ??= []).add(at);
        if (ah != null) (hourHums[hh] ??= []).add(ah);
        if (rl) relayOnCount++;
      }
    }
    final hours = hourTemps.keys.toList()..sort();

    String hottestHour = '--';
    double hottestVal = 0;
    for (final h in hours) {
      final list = hourTemps[h]!;
      final avg = list.reduce((a, b) => a + b) / list.length;
      if (avg > hottestVal) {
        hottestVal = avg;
        hottestHour = h;
      }
    }

    // Energy estimate (kWh & VND)
    final totalRelayStats = _stations.fold<int>(0, (acc, s) => acc + (s.stats?.relayOn ?? 0));
    final estHoursOn = (totalRelayStats * 0.025).clamp(relayOnCount * 0.08, 24.0);
    final estKwh = (_wattage * estHoursOn) / 1000.0;
    final estCost = (estKwh * 2500).round();

    // Alert categories
    final Map<String, int> alertCats = {};
    for (final a in _alerts) {
      final t = a.type.toUpperCase();
      String lbl = 'Khác';
      if (t.contains('TEMP') || t.contains('PROBE')) {
        lbl = 'Quá nhiệt';
      } else if (t.contains('HUM')) {
        lbl = 'Độ ẩm cao';
      } else if (t.contains('TDS')) {
        lbl = 'Nước TDS bẩn';
      } else if (t.contains('DEW')) {
        lbl = 'Đọng sương';
      } else if (t.contains('OFFLINE')) {
        lbl = 'Mất kết nối';
      } else if (t.contains('AUTO')) {
        lbl = 'Luật tự động';
      }
      alertCats[lbl] = (alertCats[lbl] ?? 0) + 1;
    }

    return Scaffold(
      appBar: AppBar(
        title: const Text('Thống kê Điện năng & Giờ nóng'),
        actions: [
          IconButton(icon: const Icon(Icons.refresh_rounded), onPressed: _load),
        ],
      ),
      body: RefreshIndicator(
        onRefresh: _load,
        child: _loading && _stations.isEmpty
            ? const Center(child: CircularProgressIndicator())
            : ListView(
                padding: const EdgeInsets.fromLTRB(16, 8, 16, 28),
                children: [
                  // Station selector chips
                  if (_stations.length > 1)
                    SingleChildScrollView(
                      scrollDirection: Axis.horizontal,
                      child: Row(
                        children: _stations.map((s) {
                          final sel = s.id == active?.id;
                          return Padding(
                            padding: const EdgeInsets.only(right: 8, bottom: 12),
                            child: ChoiceChip(
                              label: Text(s.name),
                              selected: sel,
                              onSelected: (_) => _selectStation(s.id),
                            ),
                          );
                        }).toList(),
                      ),
                    ),

                  // KPI Summary Row
                  Row(
                    children: [
                      Expanded(
                        child: _KpiBox(
                          title: 'Ước tính điện 24h',
                          value: '${estKwh.toStringAsFixed(2)} kWh',
                          sub: '~$estCost đ (tải $_wattage W)',
                          color: AppColors.ok,
                          icon: Icons.bolt_rounded,
                        ),
                      ),
                      const SizedBox(width: 10),
                      Expanded(
                        child: _KpiBox(
                          title: 'Giờ nóng nhất',
                          value: hottestHour,
                          sub: hottestVal > 0 ? 'TB ${hottestVal.toStringAsFixed(1)}°C' : 'Chưa đủ mẫu',
                          color: AppColors.probe,
                          icon: Icons.local_fire_department_rounded,
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 12),

                  // Wattage slider card
                  SectionCard(
                    title: 'Công suất tải cơ cấu chấp hành ($_wattage W)',
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        const Text(
                          'Chỉnh công suất thực tế của máy phun sương / quạt / bơm để tính sát điện năng tiêu thụ:',
                          style: TextStyle(fontSize: 12, color: AppColors.text2),
                        ),
                        Slider(
                          value: _wattage.toDouble().clamp(15, 500),
                          min: 15,
                          max: 500,
                          divisions: 97,
                          label: '$_wattage W',
                          onChanged: (v) => setState(() => _wattage = v.round()),
                        ),
                      ],
                    ),
                  ),
                  const SizedBox(height: 12),

                  // Hourly Thermal Heatmap Grid
                  SectionCard(
                    title: 'Bản đồ Nhiệt theo Khung giờ (${active?.name ?? "Trạm"})',
                    child: hours.isEmpty
                        ? const Padding(
                            padding: EdgeInsets.symmetric(vertical: 16),
                            child: Center(
                              child: Text('Chưa có đủ dữ liệu chuỗi thời gian 24 giờ.', style: TextStyle(color: AppColors.muted)),
                            ),
                          )
                        : GridView.builder(
                            shrinkWrap: true,
                            physics: const NeverScrollableScrollPhysics(),
                            itemCount: hours.length,
                            gridDelegate: const SliverGridDelegateWithFixedCrossAxisCount(
                              crossAxisCount: 4,
                              mainAxisSpacing: 8,
                              crossAxisSpacing: 8,
                              childAspectRatio: 1.25,
                            ),
                            itemBuilder: (_, idx) {
                              final h = hours[idx];
                              final tList = hourTemps[h]!;
                              final avgT = tList.reduce((a, b) => a + b) / tList.length;
                              final hList = hourHums[h] ?? [];
                              final avgH = hList.isEmpty ? 0 : (hList.reduce((a, b) => a + b) / hList.length).round();
                              final color = avgT >= 35
                                  ? AppColors.danger
                                  : avgT >= 32
                                      ? AppColors.warn
                                      : AppColors.air;
                              return Container(
                                decoration: BoxDecoration(
                                  color: color.withValues(alpha: 0.14),
                                  borderRadius: BorderRadius.circular(12),
                                  border: Border.all(color: color.withValues(alpha: 0.4)),
                                ),
                                child: Column(
                                  mainAxisAlignment: MainAxisAlignment.center,
                                  children: [
                                    Text(h, style: TextStyle(fontSize: 10.5, color: color, fontWeight: FontWeight.w700)),
                                    Text(
                                      '${avgT.toStringAsFixed(1)}°',
                                      style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w800),
                                    ),
                                    Text('$avgH%', style: const TextStyle(fontSize: 10, color: AppColors.muted)),
                                  ],
                                ),
                              );
                            },
                          ),
                  ),
                  const SizedBox(height: 12),

                  // Alert Breakdown
                  SectionCard(
                    title: 'Phân loại Nguyên nhân Sự cố (${_alerts.length} cảnh báo)',
                    child: alertCats.isEmpty
                        ? const Padding(
                            padding: EdgeInsets.symmetric(vertical: 12),
                            child: Text('Không có sự cố nào được ghi nhận.', style: TextStyle(color: AppColors.muted)),
                          )
                        : Column(
                            children: alertCats.entries.map((e) {
                              final ratio = _alerts.isEmpty ? 0.0 : e.value / _alerts.length;
                              return Padding(
                                padding: const EdgeInsets.only(bottom: 10),
                                child: Column(
                                  crossAxisAlignment: CrossAxisAlignment.start,
                                  children: [
                                    Row(
                                      mainAxisAlignment: MainAxisAlignment.spaceBetween,
                                      children: [
                                        Text(e.key, style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w600)),
                                        Text(
                                          '${e.value} lần (${(ratio * 100).round()}%)',
                                          style: const TextStyle(fontSize: 12, color: AppColors.accent, fontWeight: FontWeight.w700),
                                        ),
                                      ],
                                    ),
                                    const SizedBox(height: 4),
                                    ClipRRect(
                                      borderRadius: BorderRadius.circular(6),
                                      child: LinearProgressIndicator(
                                        value: ratio,
                                        minHeight: 7,
                                        backgroundColor: AppColors.surface3,
                                        valueColor: const AlwaysStoppedAnimation(AppColors.accent),
                                      ),
                                    ),
                                  ],
                                ),
                              );
                            }).toList(),
                          ),
                  ),
                ],
              ),
      ),
    );
  }
}

class _KpiBox extends StatelessWidget {
  final String title;
  final String value;
  final String sub;
  final Color color;
  final IconData icon;
  const _KpiBox({
    required this.title,
    required this.value,
    required this.sub,
    required this.color,
    required this.icon,
  });

  @override
  Widget build(BuildContext context) {
    return Card(
      child: Padding(
        padding: const EdgeInsets.all(14),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                Icon(icon, size: 18, color: color),
                const SizedBox(width: 6),
                Expanded(
                  child: Text(title, style: const TextStyle(fontSize: 12, color: AppColors.muted, fontWeight: FontWeight.w600)),
                ),
              ],
            ),
            const SizedBox(height: 8),
            Text(value, style: TextStyle(fontSize: 20, fontWeight: FontWeight.w800, color: color)),
            const SizedBox(height: 2),
            Text(sub, style: const TextStyle(fontSize: 11.5, color: AppColors.text2)),
          ],
        ),
      ),
    );
  }
}
