import 'package:flutter/material.dart';

import '../../core/api.dart';
import '../../core/format.dart';
import '../../core/theme.dart';
import '../../models/models.dart';
import '../../widgets/common.dart';
import '../../widgets/report_dialog.dart';
import '../alerts_screen.dart';
import 'station_screen.dart';

class LogsTab extends StatefulWidget {
  final Station station;
  const LogsTab({super.key, required this.station});

  @override
  State<LogsTab> createState() => _LogsTabState();
}

class _LogsTabState extends State<LogsTab> with AutomaticKeepAliveClientMixin {
  String _view = 'alerts';
  List<AlertItem>? _alerts;
  List<RelayLog>? _relayLogs;
  Paged<Reading>? _readings;
  int _page = 1;
  String? _error;

  @override
  bool get wantKeepAlive => true;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    try {
      if (_view == 'alerts') {
        final a = await Session.I.alerts(state: 'all', deviceId: widget.station.id, limit: 50);
        if (mounted) setState(() => _alerts = a.rows);
      } else if (_view == 'relay') {
        final st = await Session.I.station(widget.station.id);
        if (mounted) setState(() => _relayLogs = st.relayLogs);
      } else if (_view == 'data') {
        final r = await Session.I.readings(widget.station.id, page: _page);
        if (mounted) setState(() => _readings = r);
      }
      if (mounted) setState(() => _error = null);
    } catch (e) {
      if (mounted) setState(() => _error = e.toString());
    }
  }

  @override
  Widget build(BuildContext context) {
    super.build(context);
    final isEsp = widget.station.isEsp32;
    return TabBody(onRefresh: _load, children: [
      Wrap(
        spacing: 10,
        runSpacing: 10,
        alignment: WrapAlignment.spaceBetween,
        crossAxisAlignment: WrapCrossAlignment.center,
        children: [
          SegmentedButton<String>(
            showSelectedIcon: false,
            segments: [
              const ButtonSegment(value: 'alerts', label: Text('Cảnh báo'), icon: Icon(Icons.notifications_outlined, size: 18)),
              ButtonSegment(value: 'relay', label: Text(isEsp ? 'Đèn LED' : 'Relay'), icon: Icon(isEsp ? Icons.lightbulb_rounded : Icons.bolt_rounded, size: 18)),
              const ButtonSegment(value: 'data', label: Text('Dữ liệu đo'), icon: Icon(Icons.table_rows_outlined, size: 18)),
            ],
            selected: {_view},
            onSelectionChanged: (v) {
              setState(() => _view = v.first);
              _load();
            },
          ),
          FilledButton.icon(
            onPressed: () => showStationReportDialog(context, widget.station),
            icon: const Icon(Icons.file_download_rounded, size: 18),
            label: const Text('Xuất file Báo cáo', style: TextStyle(fontWeight: FontWeight.w700, fontSize: 12.5)),
            style: FilledButton.styleFrom(
              backgroundColor: const Color(0xFF10B981),
              foregroundColor: Colors.white,
              padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
              shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
            ),
          ),
        ],
      ),
      const SizedBox(height: 14),
      if (_error != null) Padding(padding: const EdgeInsets.only(bottom: 12), child: ErrorBanner(_error!, onRetry: _load)),
      switch (_view) {
        'relay' => _relay(),
        'data' => _data(),
        _ => _alertList(),
      },
    ]);
  }

  Widget _alertList() {
    final a = _alerts;
    if (a == null) return const Padding(padding: EdgeInsets.all(40), child: Center(child: CircularProgressIndicator()));
    if (a.isEmpty) return const Card(child: EmptyState(icon: Icons.verified_rounded, text: 'Trạm này chưa có cảnh báo nào'));
    return Column(children: [
      for (final x in a) Padding(padding: const EdgeInsets.only(bottom: 10), child: AlertTile(alert: x, onChanged: _load, showDevice: false)),
    ]);
  }

  Widget _relay() {
    final isEsp = widget.station.isEsp32;
    final logs = _relayLogs ?? widget.station.relayLogs;
    if (logs.isEmpty) return Card(child: EmptyState(icon: isEsp ? Icons.lightbulb_rounded : Icons.bolt_rounded, text: isEsp ? 'Chưa có lần bật/tắt đèn LED nào' : 'Chưa có lần bật/tắt nào'));
    return Card(
      child: Column(children: [
        for (var i = 0; i < logs.length; i++) ...[
          if (i > 0) const Divider(),
          Builder(builder: (_) {
            final actStr = logs[i].action.toUpperCase();
            final isOn = actStr == 'ON' || actStr.endsWith('_ON');
            return ListTile(
              leading: Container(
                width: 38,
                height: 38,
                decoration: BoxDecoration(
                  color: (isOn ? (isEsp ? const Color(0xFFFACC15) : AppColors.ok) : AppColors.off).withValues(alpha: 0.14),
                  borderRadius: BorderRadius.circular(10),
                ),
                child: Icon(
                  isEsp ? Icons.lightbulb_rounded : (isOn ? Icons.power_settings_new_rounded : Icons.power_off_rounded),
                  color: isOn ? (isEsp ? const Color(0xFFFACC15) : AppColors.ok) : AppColors.muted,
                  size: 20,
                ),
              ),
              title: Text('${isOn ? 'BẬT' : 'TẮT'} · ${logs[i].reason}', style: const TextStyle(fontSize: 13.5, fontWeight: FontWeight.w600)),
              subtitle: Text(
                '${logs[i].source == 'AUTO' ? 'Tự động' : 'Thủ công'}${logs[i].by != null ? ' · ${logs[i].by}' : ''} · ${ddmmHhmm(logs[i].at)}',
                style: const TextStyle(fontSize: 12, color: AppColors.muted),
              ),
            );
          }),
        ],
      ]),
    );
  }

  Widget _data() {
    final isEsp = widget.station.isEsp32;
    final r = _readings;
    if (r == null) return const Padding(padding: EdgeInsets.all(40), child: Center(child: CircularProgressIndicator()));
    if (r.rows.isEmpty) return const Card(child: EmptyState(icon: Icons.table_rows_outlined, text: 'Chưa có dữ liệu đo'));
    const h = TextStyle(fontSize: 11, color: AppColors.muted, fontWeight: FontWeight.w700, letterSpacing: 0.5);
    const c = TextStyle(fontSize: 13, fontFeatures: tabular);
    return Card(
      clipBehavior: Clip.antiAlias,
      child: Column(children: [
        SingleChildScrollView(
          scrollDirection: Axis.horizontal,
          child: DataTable(
            headingRowColor: const WidgetStatePropertyAll(AppColors.surface2),
            headingRowHeight: 40,
            dataRowMinHeight: 40,
            dataRowMaxHeight: 44,
            columnSpacing: 22,
            columns: [
              const DataColumn(label: Text('THỜI GIAN', style: h)),
              DataColumn(label: Text(isEsp ? 'NHIỆT ĐỘ °C' : 'KK °C', style: h), numeric: true),
              DataColumn(label: Text(isEsp ? 'ĐỘ ẨM %' : 'ẨM %', style: h), numeric: true),
              const DataColumn(label: Text('SƯƠNG °C', style: h), numeric: true),
              if (!isEsp) const DataColumn(label: Text('NƯỚC °C', style: h), numeric: true),
              if (!isEsp) const DataColumn(label: Text('TDS (PPM)', style: h), numeric: true),
              if (!isEsp) const DataColumn(label: Text('PICO °C', style: h), numeric: true),
              if (!isEsp) const DataColumn(label: Text('ĐỘ TỐI', style: h), numeric: true),
              DataColumn(label: Text(isEsp ? 'ĐÈN LED' : 'RELAY', style: h)),
              const DataColumn(label: Text('TRẠNG THÁI', style: h)),
            ],
            rows: [
              for (final x in r.rows)
                DataRow(cells: [
                  DataCell(Text(ddmmHhmm(x.at), style: c)),
                  DataCell(Text(fmt(x.airTemp), style: c.copyWith(color: AppColors.air))),
                  DataCell(Text(fmt(x.airHum), style: c.copyWith(color: AppColors.hum))),
                  DataCell(Text(fmt(x.dewPoint), style: c.copyWith(color: AppColors.dew))),
                  if (!isEsp) DataCell(Text(fmt(x.probeTemp), style: c.copyWith(color: AppColors.probe, fontWeight: FontWeight.w700))),
                  if (!isEsp) DataCell(Text(x.tds != null ? '${x.tds}' : '—', style: c.copyWith(color: const Color(0xFF22D3EE), fontWeight: FontWeight.w700))),
                  if (!isEsp) DataCell(Text(fmt(x.picoTemp), style: c.copyWith(color: AppColors.accent))),
                  if (!isEsp) DataCell(Text('${x.lightPct}%', style: c.copyWith(color: const Color(0xFFFACC15)))),
                  DataCell(Text(x.relay ? 'BẬT' : 'TẮT', style: c.copyWith(color: x.relay ? (isEsp ? const Color(0xFFFACC15) : AppColors.ok) : AppColors.muted))),
                  DataCell(StatusPill(x.status, dense: true)),
                ]),
            ],
          ),
        ),
        const Divider(),
        Padding(
          padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
          child: Row(children: [
            Expanded(child: Text('${r.total} bản ghi · Trang ${r.page}/${r.pages}', style: const TextStyle(fontSize: 12, color: AppColors.muted))),
            IconButton(
              onPressed: r.page > 1
                  ? () {
                      _page = r.page - 1;
                      _load();
                    }
                  : null,
              icon: const Icon(Icons.chevron_left_rounded),
            ),
            IconButton(
              onPressed: r.page < r.pages
                  ? () {
                      _page = r.page + 1;
                      _load();
                    }
                  : null,
              icon: const Icon(Icons.chevron_right_rounded),
            ),
          ]),
        ),
      ]),
    );
  }
}
