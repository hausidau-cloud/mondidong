import 'package:flutter/material.dart';
import 'package:url_launcher/url_launcher.dart';

import '../core/api.dart';
import '../core/theme.dart';
import '../models/models.dart';

Future<void> showStationReportDialog(BuildContext context, Station station) {
  return showDialog(
    context: context,
    builder: (ctx) => _StationReportModal(station: station),
  );
}

class _StationReportModal extends StatefulWidget {
  final Station station;
  const _StationReportModal({required this.station});

  @override
  State<_StationReportModal> createState() => _StationReportModalState();
}

class _StationReportModalState extends State<_StationReportModal> {
  StationReport? _report;
  bool _loading = true;
  String? _error;
  String _preset = 'all';
  DateTime? _from;
  DateTime? _to;

  @override
  void initState() {
    super.initState();
    _fetch();
  }

  String _fmtDt(DateTime? d, {String empty = 'Tất cả'}) {
    if (d == null) return empty;
    String two(int n) => n.toString().padLeft(2, '0');
    return '${two(d.day)}/${two(d.month)}/${d.year} ${two(d.hour)}:${two(d.minute)}';
  }

  void _applyPreset(String p) {
    final now = DateTime.now();
    DateTime? f;
    DateTime? t = now;
    switch (p) {
      case '1h':
        f = now.subtract(const Duration(hours: 1));
        break;
      case 'today':
        f = DateTime(now.year, now.month, now.day, 0, 0);
        t = DateTime(now.year, now.month, now.day, 23, 59);
        break;
      case '7d':
        f = DateTime(now.year, now.month, now.day).subtract(const Duration(days: 6));
        t = DateTime(now.year, now.month, now.day, 23, 59);
        break;
      case '30d':
        f = DateTime(now.year, now.month, now.day).subtract(const Duration(days: 29));
        t = DateTime(now.year, now.month, now.day, 23, 59);
        break;
      case 'all':
      default:
        f = null;
        t = null;
        break;
    }
    setState(() {
      _preset = p;
      _from = f;
      _to = t;
    });
    _fetch();
  }

  Future<void> _pickDateTime({required bool isStart}) async {
    final now = DateTime.now();
    final init = isStart ? (_from ?? now.subtract(const Duration(days: 1))) : (_to ?? now);
    final pickedDate = await showDatePicker(
      context: context,
      initialDate: init.isAfter(now.add(const Duration(days: 365))) ? now : init,
      firstDate: DateTime(2024, 1, 1),
      lastDate: DateTime(now.year + 2, 12, 31),
      helpText: isStart ? 'CHỌN NGÀY BẮT ĐẦU' : 'CHỌN NGÀY KẾT THÚC',
    );
    if (pickedDate == null || !mounted) return;

    final pickedTime = await showTimePicker(
      context: context,
      initialTime: TimeOfDay.fromDateTime(init),
      helpText: isStart ? 'CHỌN GIỜ BẮT ĐẦU' : 'CHỌN GIỜ KẾT THÚC',
    );
    final tod = pickedTime ?? (isStart ? const TimeOfDay(hour: 0, minute: 0) : const TimeOfDay(hour: 23, minute: 59));
    final result = DateTime(pickedDate.year, pickedDate.month, pickedDate.day, tod.hour, tod.minute);

    setState(() {
      _preset = 'custom';
      if (isStart) {
        _from = result;
        if (_to != null && _to!.isBefore(result)) _to = DateTime(result.year, result.month, result.day, 23, 59);
      } else {
        _to = result;
        if (_from != null && _from!.isAfter(result)) _from = DateTime(result.year, result.month, result.day, 0, 0);
      }
    });
    _fetch();
  }

  Future<void> _fetch() async {
    setState(() => _loading = true);
    try {
      final r = await Session.I.stationReport(widget.station.id, from: _from, to: _to);
      if (!mounted) return;
      setState(() {
        _report = r;
        _loading = false;
        _error = null;
      });
    } catch (e) {
      if (mounted) {
        setState(() {
          _error = e.toString();
          _loading = false;
        });
      }
    }
  }

  Future<void> _downloadCsv() async {
    final url = Session.I.csvReportUrl(widget.station.id, from: _from, to: _to);
    final uri = Uri.parse(url);
    try {
      final ok = await launchUrl(uri, mode: LaunchMode.externalApplication);
      if (!ok && mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(content: Text('Không thể mở liên kết tải tệp CSV')),
        );
      }
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('Lỗi tải CSV: $e')));
      }
    }
  }

  Future<void> _openPdfReport() async {
    final url = Session.I.htmlReportUrl(widget.station.id, from: _from, to: _to);
    final uri = Uri.parse(url);
    try {
      final ok = await launchUrl(uri, mode: LaunchMode.externalApplication);
      if (!ok && mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(content: Text('Không thể mở liên kết báo cáo PDF')),
        );
      }
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('Lỗi mở PDF: $e')));
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    return Dialog(
      backgroundColor: AppColors.surface,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(20),
        side: const BorderSide(color: AppColors.border),
      ),
      insetPadding: const EdgeInsets.symmetric(horizontal: 16, vertical: 24),
      child: ConstrainedBox(
        constraints: const BoxConstraints(maxWidth: 580, maxHeight: 720),
        child: _loading
            ? const SizedBox(height: 240, child: Center(child: CircularProgressIndicator()))
            : _error != null
                ? Padding(
                    padding: const EdgeInsets.all(24),
                    child: Column(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        const Icon(Icons.error_outline_rounded, color: AppColors.danger, size: 40),
                        const SizedBox(height: 12),
                        Text('Không thể tải báo cáo: $_error', textAlign: TextAlign.center, style: const TextStyle(color: AppColors.text)),
                        const SizedBox(height: 16),
                        ElevatedButton(onPressed: _fetch, child: const Text('Thử lại')),
                      ],
                    ),
                  )
                : _buildContent(_report!),
      ),
    );
  }

  Widget _buildContent(StationReport r) {
    return Column(
      children: [
        // Modal Header
        Container(
          padding: const EdgeInsets.fromLTRB(20, 16, 16, 16),
          decoration: const BoxDecoration(
            border: Border(bottom: BorderSide(color: AppColors.border)),
          ),
          child: Row(
            children: [
              Container(
                padding: const EdgeInsets.all(8),
                decoration: BoxDecoration(
                  color: AppColors.primary.withValues(alpha: 0.15),
                  shape: BoxShape.circle,
                ),
                child: const Icon(Icons.assessment_rounded, color: AppColors.primary, size: 22),
              ),
              const SizedBox(width: 12),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      r.reportTitle,
                      style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 14.5, color: AppColors.text),
                    ),
                    Text(
                      r.projectName,
                      style: const TextStyle(fontSize: 12, color: AppColors.primaryLight, fontWeight: FontWeight.w600),
                    ),
                  ],
                ),
              ),
              IconButton(
                icon: const Icon(Icons.close_rounded, color: AppColors.text2),
                onPressed: () => Navigator.pop(context),
              ),
            ],
          ),
        ),

        // Scrollable Report Body
        Expanded(
          child: ListView(
            padding: const EdgeInsets.all(20),
            children: [
              // Bộ chọn khoảng thời gian xuất file báo cáo
              _sectionTitle('CHỌN KHOẢNG THỜI GIAN XUẤT FILE BÁO CÁO'),
              const SizedBox(height: 8),
              Container(
                padding: const EdgeInsets.all(12),
                decoration: BoxDecoration(
                  color: AppColors.surface2,
                  borderRadius: BorderRadius.circular(12),
                  border: Border.all(color: AppColors.primary.withValues(alpha: 0.35)),
                ),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Wrap(
                      spacing: 6,
                      runSpacing: 6,
                      children: [
                        for (final item in [
                          ('all', 'Tất cả'),
                          ('1h', '1 giờ qua'),
                          ('today', 'Hôm nay'),
                          ('7d', '7 ngày'),
                          ('30d', '30 ngày'),
                        ])
                          ChoiceChip(
                            label: Text(item.$2, style: const TextStyle(fontSize: 11.5, fontWeight: FontWeight.w700)),
                            selected: _preset == item.$1,
                            visualDensity: VisualDensity.compact,
                            onSelected: (_) => _applyPreset(item.$1),
                          ),
                      ],
                    ),
                    const SizedBox(height: 10),
                    Row(
                      children: [
                        Expanded(
                          child: InkWell(
                            borderRadius: BorderRadius.circular(10),
                            onTap: () => _pickDateTime(isStart: true),
                            child: Container(
                              padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 8),
                              decoration: BoxDecoration(
                                color: AppColors.surface,
                                borderRadius: BorderRadius.circular(10),
                                border: Border.all(color: AppColors.border),
                              ),
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  const Text('Từ thời điểm:', style: TextStyle(fontSize: 10.5, color: AppColors.muted)),
                                  const SizedBox(height: 2),
                                  Row(
                                    children: [
                                      const Icon(Icons.calendar_today_rounded, size: 13, color: AppColors.primaryLight),
                                      const SizedBox(width: 5),
                                      Expanded(
                                        child: Text(
                                          _fmtDt(_from, empty: 'Từ đầu'),
                                          style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w700, color: AppColors.text),
                                          overflow: TextOverflow.ellipsis,
                                        ),
                                      ),
                                    ],
                                  ),
                                ],
                              ),
                            ),
                          ),
                        ),
                        const Padding(
                          padding: EdgeInsets.symmetric(horizontal: 6),
                          child: Icon(Icons.arrow_forward_rounded, size: 16, color: AppColors.muted),
                        ),
                        Expanded(
                          child: InkWell(
                            borderRadius: BorderRadius.circular(10),
                            onTap: () => _pickDateTime(isStart: false),
                            child: Container(
                              padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 8),
                              decoration: BoxDecoration(
                                color: AppColors.surface,
                                borderRadius: BorderRadius.circular(10),
                                border: Border.all(color: AppColors.border),
                              ),
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  const Text('Đến thời điểm:', style: TextStyle(fontSize: 10.5, color: AppColors.muted)),
                                  const SizedBox(height: 2),
                                  Row(
                                    children: [
                                      const Icon(Icons.event_available_rounded, size: 13, color: AppColors.ok),
                                      const SizedBox(width: 5),
                                      Expanded(
                                        child: Text(
                                          _fmtDt(_to, empty: 'Hiện tại'),
                                          style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w700, color: AppColors.text),
                                          overflow: TextOverflow.ellipsis,
                                        ),
                                      ),
                                    ],
                                  ),
                                ],
                              ),
                            ),
                          ),
                        ),
                      ],
                    ),
                  ],
                ),
              ),
              const SizedBox(height: 18),

              // Thông tin định danh trạm & Tọa độ
              _sectionTitle('1. ĐỊNH DANH TRẠM & PHẦN CỨNG IOT'),
              const SizedBox(height: 8),
              Container(
                padding: const EdgeInsets.all(12),
                decoration: BoxDecoration(
                  color: AppColors.surface2,
                  borderRadius: BorderRadius.circular(12),
                  border: Border.all(color: AppColors.border),
                ),
                child: Column(
                  children: [
                    _infoRow('Tên trạm:', r.stationName),
                    _infoRow('Mã vi điều khiển:', r.deviceCode),
                    _infoRow('Firmware:', r.firmware),
                    _infoRow('Vị trí GIS:', r.location),
                    _infoRow('Trạng thái hiện tại:', r.status),
                    _infoRow('Thiết bị tải ngoại vi:', r.relayLabel),
                  ],
                ),
              ),
              const SizedBox(height: 18),

              // Thống kê số đo vi khí hậu
              _sectionTitle(_from == null && _to == null
                  ? '2. THỐNG KÊ VI KHÍ HẬU (TOÀN BỘ DỮ LIỆU)'
                  : '2. THỐNG KÊ VI KHÍ HẬU (THEO KHOẢNG ĐÃ CHỌN)'),
              const SizedBox(height: 8),
              Row(
                children: [
                  Expanded(
                    child: _statBox(
                      'Nhiệt độ khí (°C)',
                      'Min: ${r.minTemp ?? '--'}°C\nMax: ${r.maxTemp ?? '--'}°C\nTB: ${r.avgTemp ?? '--'}°C',
                      AppColors.primary,
                    ),
                  ),
                  const SizedBox(width: 10),
                  Expanded(
                    child: _statBox(
                      'Độ ẩm không khí (%)',
                      'Min: ${r.minHum ?? '--'}%\nMax: ${r.maxHum ?? '--'}%\nTB: ${r.avgHum ?? '--'}%',
                      Colors.cyan,
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 10),
              Container(
                padding: const EdgeInsets.all(12),
                decoration: BoxDecoration(
                  color: AppColors.surface2,
                  borderRadius: BorderRadius.circular(12),
                  border: Border.all(color: AppColors.border),
                ),
                child: Column(
                  children: [
                    _infoRow('Tổng số mẫu đo:', '${r.sampleCount} bản tin'),
                    _infoRow('Tỷ lệ Uptime:', '${r.uptimePercent}%'),
                    _infoRow('Số lần đóng/ngắt Rơ-le:', '${r.relaySwitchCount} lần'),
                    _infoRow('Sự cố cảnh báo kích hoạt:', '${r.totalAlerts} lần (Chưa giải quyết: ${r.unresolvedAlerts})'),
                  ],
                ),
              ),
              const SizedBox(height: 18),

              // Đánh giá kiểm định đồ án
              _sectionTitle('3. KẾT LUẬN KIỂM ĐỊNH ĐỒ ÁN CHUYÊN NGÀNH'),
              const SizedBox(height: 8),
              Container(
                padding: const EdgeInsets.all(14),
                decoration: BoxDecoration(
                  gradient: LinearGradient(
                    colors: [
                      AppColors.ok.withValues(alpha: 0.12),
                      AppColors.primary.withValues(alpha: 0.08),
                    ],
                  ),
                  borderRadius: BorderRadius.circular(12),
                  border: Border.all(color: AppColors.ok.withValues(alpha: 0.4)),
                ),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Row(
                      children: [
                        const Icon(Icons.verified_rounded, color: AppColors.ok, size: 20),
                        const SizedBox(width: 8),
                        Text(
                          'XẾP LOẠI: ${r.grade}',
                          style: const TextStyle(fontWeight: FontWeight.w900, fontSize: 15, color: AppColors.ok),
                        ),
                      ],
                    ),
                    const SizedBox(height: 8),
                    Text('• Tiêu chuẩn: ${r.standardCompliance}', style: const TextStyle(fontSize: 12.5, color: AppColors.text)),
                    const SizedBox(height: 4),
                    Text('• Độ tin cậy: ${r.stabilityRating}', style: const TextStyle(fontSize: 12.5, color: AppColors.text)),
                    const SizedBox(height: 6),
                    Text('• Nhận xét đồ án: ${r.examinerNotes}', style: const TextStyle(fontSize: 12, color: AppColors.text2, fontStyle: FontStyle.italic)),
                  ],
                ),
              ),
              const SizedBox(height: 12),
              Text(
                'Thời điểm kết xuất: ${r.generatedAt}',
                textAlign: TextAlign.center,
                style: const TextStyle(fontSize: 11, color: AppColors.text3),
              ),
            ],
          ),
        ),

        // Action Buttons Footer
        Container(
          padding: const EdgeInsets.all(16),
          decoration: const BoxDecoration(
            border: Border(top: BorderSide(color: AppColors.border)),
          ),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              Row(
                children: [
                  Expanded(
                    child: ElevatedButton.icon(
                      style: ElevatedButton.styleFrom(
                        backgroundColor: const Color(0xFF0284C7),
                        foregroundColor: Colors.white,
                        padding: const EdgeInsets.symmetric(vertical: 12),
                        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10)),
                      ),
                      icon: const Icon(Icons.picture_as_pdf_rounded, size: 18),
                      label: const Text('In / Lưu PDF A4', style: TextStyle(fontWeight: FontWeight.w700, fontSize: 13)),
                      onPressed: _openPdfReport,
                    ),
                  ),
                  const SizedBox(width: 10),
                  Expanded(
                    child: ElevatedButton.icon(
                      style: ElevatedButton.styleFrom(
                        backgroundColor: const Color(0xFF10B981),
                        foregroundColor: Colors.white,
                        padding: const EdgeInsets.symmetric(vertical: 12),
                        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10)),
                      ),
                      icon: const Icon(Icons.file_download_rounded, size: 18),
                      label: const Text('Tải File CSV', style: TextStyle(fontWeight: FontWeight.w700, fontSize: 13)),
                      onPressed: _downloadCsv,
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 6),
              SizedBox(
                width: double.infinity,
                child: TextButton(
                  onPressed: () => Navigator.pop(context),
                  child: const Text('Đóng', style: TextStyle(color: AppColors.text2)),
                ),
              ),
            ],
          ),
        ),
      ],
    );
  }

  Widget _sectionTitle(String title) {
    return Text(
      title,
      style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w800, color: AppColors.primaryLight, letterSpacing: 0.5),
    );
  }

  Widget _infoRow(String label, String value) {
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 3),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          SizedBox(
            width: 130,
            child: Text(label, style: const TextStyle(fontSize: 12, color: AppColors.text3)),
          ),
          Expanded(
            child: Text(
              value,
              style: const TextStyle(fontSize: 12.5, fontWeight: FontWeight.w600, color: AppColors.text),
            ),
          ),
        ],
      ),
    );
  }

  Widget _statBox(String title, String content, Color accent) {
    return Container(
      padding: const EdgeInsets.all(10),
      decoration: BoxDecoration(
        color: AppColors.surface2,
        borderRadius: BorderRadius.circular(10),
        border: Border.all(color: AppColors.border),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(title, style: TextStyle(fontSize: 11, fontWeight: FontWeight.w700, color: accent)),
          const SizedBox(height: 6),
          Text(
            content,
            style: const TextStyle(fontSize: 12, color: AppColors.text, height: 1.4, fontFeatures: tabular),
          ),
        ],
      ),
    );
  }
}
