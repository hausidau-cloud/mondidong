import 'package:flutter/material.dart';

import '../core/api.dart';
import '../core/theme.dart';
import '../models/models.dart';

IconData _weatherIconData(String code) => switch (code) {
      'sunny' => Icons.wb_sunny_rounded,
      'partly_cloudy' => Icons.wb_cloudy_rounded,
      'cloudy' => Icons.cloud_rounded,
      'fog' => Icons.foggy,
      'drizzle' => Icons.grain_rounded,
      'rain' => Icons.water_drop_rounded,
      'heavy_rain' => Icons.umbrella_rounded,
      'thunder' => Icons.thunderstorm_rounded,
      _ => Icons.wb_cloudy_rounded,
    };

Color _weatherColor(String code) => switch (code) {
      'sunny' => const Color(0xFFFACC15),
      'partly_cloudy' => const Color(0xFF38BDF8),
      'cloudy' => const Color(0xFF94A3B8),
      'rain' || 'heavy_rain' || 'drizzle' => const Color(0xFF06B6D4),
      'thunder' => const Color(0xFFA855F7),
      _ => const Color(0xFF38BDF8),
    };

/// Banner thoi tiet khi tuong gon tren man hinh Tong quan he thong (HubScreen)
class HubWeatherBanner extends StatefulWidget {
  final List<Station> stations;
  const HubWeatherBanner({super.key, required this.stations});

  @override
  State<HubWeatherBanner> createState() => _HubWeatherBannerState();
}

class _HubWeatherBannerState extends State<HubWeatherBanner> {
  WeatherInfo? _weather;
  bool _loading = true;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    try {
      final first = widget.stations.isNotEmpty ? widget.stations.first : null;
      final w = await Session.I.stationWeather(first);
      if (mounted) {
        setState(() {
          _weather = w;
          _loading = false;
        });
      }
    } catch (_) {
      if (mounted) setState(() => _loading = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    if (_loading && _weather == null) return const SizedBox.shrink();
    final w = _weather;
    if (w == null) return const SizedBox.shrink();

    final c = _weatherColor(w.icon);
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
      decoration: BoxDecoration(
        gradient: LinearGradient(
          begin: Alignment.topLeft,
          end: Alignment.bottomRight,
          colors: [
            const Color(0xFF0284C7).withValues(alpha: 0.16),
            AppColors.surface,
          ],
        ),
        borderRadius: BorderRadius.circular(18),
        border: Border.all(color: const Color(0xFF38BDF8).withValues(alpha: 0.3)),
      ),
      child: Row(
        children: [
          Container(
            width: 42,
            height: 42,
            decoration: BoxDecoration(
              color: c.withValues(alpha: 0.16),
              borderRadius: BorderRadius.circular(12),
            ),
            child: Icon(_weatherIconData(w.icon), color: c, size: 24),
          ),
          const SizedBox(width: 12),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  children: [
                    const Text(
                      'THỜI TIẾT KHU VỰC (API LIVE)',
                      style: TextStyle(fontSize: 10, fontWeight: FontWeight.w800, color: Color(0xFF38BDF8), letterSpacing: 0.5),
                    ),
                    const SizedBox(width: 6),
                    Flexible(
                      child: Text(
                        '· ${w.locationName}',
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: const TextStyle(fontSize: 10.5, color: AppColors.muted),
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 2),
                Text(
                  '${w.condition} · Ẩm ${w.humidity}% · Gió ${w.windKmh.toStringAsFixed(0)} km/h · UV ${w.uvIndex.toStringAsFixed(0)}',
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: const TextStyle(fontSize: 12.5, fontWeight: FontWeight.w600, color: AppColors.text),
                ),
              ],
            ),
          ),
          const SizedBox(width: 8),
          Column(
            crossAxisAlignment: CrossAxisAlignment.end,
            children: [
              Text(
                '${w.temp.toStringAsFixed(1)}°C',
                style: TextStyle(fontSize: 20, fontWeight: FontWeight.w800, color: c),
              ),
              Text(
                'Cảm giác ${w.feelsLike.toStringAsFixed(0)}°',
                style: const TextStyle(fontSize: 10, color: AppColors.muted),
              ),
            ],
          ),
        ],
      ),
    );
  }
}

/// The Thoi tiet Khi tuong Ngoai troi & Doi chieu Vi khi hau trong chi tiet tram (OverviewTab)
class StationWeatherCard extends StatefulWidget {
  final Station station;
  const StationWeatherCard({super.key, required this.station});

  @override
  State<StationWeatherCard> createState() => _StationWeatherCardState();
}

class _StationWeatherCardState extends State<StationWeatherCard> {
  WeatherInfo? _weather;
  bool _loading = true;

  @override
  void initState() {
    super.initState();
    _load();
  }

  @override
  void didUpdateWidget(covariant StationWeatherCard oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.station.id != widget.station.id || oldWidget.station.location != widget.station.location) {
      _load();
    }
  }

  Future<void> _load() async {
    try {
      final w = await Session.I.stationWeather(widget.station);
      if (mounted) {
        setState(() {
          _weather = w;
          _loading = false;
        });
      }
    } catch (_) {
      if (mounted) setState(() => _loading = false);
    }
  }

  String _fmtDateShort(String iso, int idx) {
    if (idx == 0) return 'Hôm nay';
    if (idx == 1) return 'Ngày mai';
    final parts = iso.split('-');
    if (parts.length == 3) return '${parts[2]}/${parts[1]}';
    return iso;
  }

  @override
  Widget build(BuildContext context) {
    if (_loading && _weather == null) {
      return Container(
        padding: const EdgeInsets.all(14),
        decoration: BoxDecoration(
          color: AppColors.surface,
          borderRadius: BorderRadius.circular(16),
          border: Border.all(color: AppColors.border),
        ),
        child: const Row(
          children: [
            SizedBox(width: 18, height: 18, child: CircularProgressIndicator(strokeWidth: 2)),
            SizedBox(width: 12),
            Text('Đang đồng bộ API thời tiết ngoài trời...', style: TextStyle(fontSize: 12.5, color: AppColors.muted)),
          ],
        ),
      );
    }

    final w = _weather;
    if (w == null) return const SizedBox.shrink();

    final c = _weatherColor(w.icon);
    final inTemp = widget.station.airTemp ?? widget.station.probeTemp;
    final dTemp = inTemp != null ? (inTemp - w.temp) : w.deltaTemp;

    return Container(
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(
        gradient: LinearGradient(
          begin: Alignment.topLeft,
          end: Alignment.bottomRight,
          colors: [
            const Color(0xFF0284C7).withValues(alpha: 0.14),
            AppColors.surface,
          ],
        ),
        borderRadius: BorderRadius.circular(16),
        border: Border.all(color: const Color(0xFF38BDF8).withValues(alpha: 0.35)),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Container(
                padding: const EdgeInsets.all(8),
                decoration: BoxDecoration(
                  color: c.withValues(alpha: 0.18),
                  borderRadius: BorderRadius.circular(12),
                ),
                child: Icon(_weatherIconData(w.icon), color: c, size: 24),
              ),
              const SizedBox(width: 12),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    const Text(
                      'THỜI TIẾT NGOÀI TRỜI (OPEN-METEO API)',
                      style: TextStyle(fontSize: 10.5, fontWeight: FontWeight.w800, color: Color(0xFF38BDF8), letterSpacing: 0.5),
                    ),
                    const SizedBox(height: 2),
                    Text(
                      '${w.condition} · ${w.locationName}',
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: const TextStyle(fontSize: 13.5, fontWeight: FontWeight.w700, color: AppColors.text),
                    ),
                  ],
                ),
              ),
              Column(
                crossAxisAlignment: CrossAxisAlignment.end,
                children: [
                  Text(
                    '${w.temp.toStringAsFixed(1)}°C',
                    style: TextStyle(fontSize: 22, fontWeight: FontWeight.w900, color: c),
                  ),
                  Text(
                    'Cảm giác ${w.feelsLike.toStringAsFixed(1)}°C',
                    style: const TextStyle(fontSize: 10.5, color: AppColors.muted),
                  ),
                ],
              ),
              IconButton(
                visualDensity: VisualDensity.compact,
                icon: const Icon(Icons.refresh_rounded, size: 18, color: AppColors.muted),
                tooltip: 'Cập nhật thời tiết',
                onPressed: _load,
              ),
            ],
          ),
          const SizedBox(height: 10),

          // Chi so khi tuong phu
          Wrap(
            spacing: 8,
            runSpacing: 6,
            children: [
              _chip(Icons.water_drop_outlined, 'Ẩm ngoài trời: ${w.humidity}%', const Color(0xFF38BDF8)),
              _chip(Icons.air_rounded, 'Gió: ${w.windKmh.toStringAsFixed(1)} km/h', const Color(0xFF34D399)),
              _chip(Icons.wb_sunny_outlined, 'UV: ${w.uvIndex.toStringAsFixed(1)}', const Color(0xFFFACC15)),
              if (dTemp != null)
                _chip(
                  Icons.compare_arrows_rounded,
                  'Chênh lệch trong trạm: ${dTemp >= 0 ? "+${dTemp.toStringAsFixed(1)}" : dTemp.toStringAsFixed(1)}°C',
                  dTemp.abs() >= 2.5 ? AppColors.warn : AppColors.ok,
                ),
            ],
          ),
          const SizedBox(height: 10),

          // Nhan xet doi chieu trong tram vs ngoai troi
          Container(
            width: double.infinity,
            padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 8),
            decoration: BoxDecoration(
              color: AppColors.surface2,
              borderRadius: BorderRadius.circular(10),
              border: Border.all(color: AppColors.border),
            ),
            child: Row(
              children: [
                const Icon(Icons.tips_and_updates_rounded, size: 15, color: Color(0xFF38BDF8)),
                const SizedBox(width: 8),
                Expanded(
                  child: Text(
                    w.advice,
                    style: const TextStyle(fontSize: 11.5, color: AppColors.text2, height: 1.35),
                  ),
                ),
              ],
            ),
          ),

          // Du bao 4 ngay toi
          if (w.forecast.isNotEmpty) ...[
            const SizedBox(height: 12),
            Row(
              children: [
                for (var i = 0; i < w.forecast.length && i < 4; i++)
                  Expanded(
                    child: Container(
                      margin: EdgeInsets.only(right: i < 3 ? 6 : 0),
                      padding: const EdgeInsets.symmetric(vertical: 8, horizontal: 4),
                      decoration: BoxDecoration(
                        color: AppColors.surface2.withValues(alpha: 0.7),
                        borderRadius: BorderRadius.circular(10),
                        border: Border.all(color: AppColors.border),
                      ),
                      child: Column(
                        children: [
                          Text(
                            _fmtDateShort(w.forecast[i].date, i),
                            style: const TextStyle(fontSize: 10.5, fontWeight: FontWeight.w700, color: AppColors.text2),
                          ),
                          const SizedBox(height: 4),
                          Icon(_weatherIconData(w.forecast[i].icon), size: 18, color: _weatherColor(w.forecast[i].icon)),
                          const SizedBox(height: 4),
                          Text(
                            '${w.forecast[i].minTemp.round()}°–${w.forecast[i].maxTemp.round()}°',
                            style: const TextStyle(fontSize: 11, fontWeight: FontWeight.w800, color: AppColors.text),
                          ),
                          Text(
                            '☔ ${w.forecast[i].rainProb}%',
                            style: const TextStyle(fontSize: 9.5, color: Color(0xFF38BDF8)),
                          ),
                        ],
                      ),
                    ),
                  ),
              ],
            ),
          ],
        ],
      ),
    );
  }

  Widget _chip(IconData icon, String text, Color color) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
      decoration: BoxDecoration(
        color: color.withValues(alpha: 0.12),
        borderRadius: BorderRadius.circular(8),
        border: Border.all(color: color.withValues(alpha: 0.3)),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          Icon(icon, size: 13, color: color),
          const SizedBox(width: 4),
          Text(text, style: TextStyle(fontSize: 11, fontWeight: FontWeight.w700, color: color)),
        ],
      ),
    );
  }
}
