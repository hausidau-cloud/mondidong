import 'package:flutter/material.dart';

import '../core/api.dart';
import '../core/theme.dart';
import '../models/models.dart';

IconData _weatherIconData(String code) => switch (code) {
      'sunny' => Icons.wb_sunny_rounded,
      'clear_night' => Icons.nights_stay_rounded,
      'partly_cloudy' => Icons.wb_cloudy_rounded,
      'partly_cloudy_night' => Icons.bedtime_rounded,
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
      'clear_night' || 'partly_cloudy_night' => const Color(0xFF818CF8),
      'partly_cloudy' => const Color(0xFF38BDF8),
      'cloudy' || 'fog' => const Color(0xFF94A3B8),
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
  String _lastLocKey = '';

  @override
  void initState() {
    super.initState();
    _load();
  }

  @override
  void didUpdateWidget(covariant HubWeatherBanner oldWidget) {
    super.didUpdateWidget(oldWidget);
    final first = widget.stations.isNotEmpty ? widget.stations.first : null;
    final key = '${first?.id}_${first?.location}';
    if (key != _lastLocKey && first != null) {
      _load();
    }
  }

  Future<void> _load() async {
    try {
      final first = widget.stations.isNotEmpty ? widget.stations.first : null;
      _lastLocKey = '${first?.id}_${first?.location}';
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
            (w.isDay ? const Color(0xFF0284C7) : const Color(0xFF4338CA)).withValues(alpha: 0.18),
            AppColors.surface,
          ],
        ),
        borderRadius: BorderRadius.circular(18),
        border: Border.all(color: c.withValues(alpha: 0.35)),
      ),
      child: Row(
        children: [
          Container(
            width: 44,
            height: 44,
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
                    Container(
                      padding: const EdgeInsets.symmetric(horizontal: 5, vertical: 1.5),
                      decoration: BoxDecoration(
                        color: AppColors.ok.withValues(alpha: 0.18),
                        borderRadius: BorderRadius.circular(5),
                      ),
                      child: const Text(
                        'LIVE GPS',
                        style: TextStyle(fontSize: 9, fontWeight: FontWeight.w900, color: AppColors.ok, letterSpacing: 0.4),
                      ),
                    ),
                    const SizedBox(width: 6),
                    Expanded(
                      child: Text(
                        '${w.locationName}${w.observationTime.isNotEmpty ? " · ${w.observationTime}" : ""}',
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: const TextStyle(fontSize: 11, fontWeight: FontWeight.w700, color: Color(0xFF38BDF8)),
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 3),
                Text(
                  '${w.condition} · Ẩm ${w.humidity}% · Gió ${w.windKmh.toStringAsFixed(1)} km/h · Áp ${w.pressureHpa.round()} hPa',
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w600, color: AppColors.text),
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
                style: TextStyle(fontSize: 20, fontWeight: FontWeight.w900, color: c),
              ),
              Text(
                'Cảm giác ${w.feelsLike.toStringAsFixed(1)}°',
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
    if (mounted) setState(() => _loading = true);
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
            Text('Đang định vị GPS & đồng bộ trạm khí tượng...', style: TextStyle(fontSize: 12.5, color: AppColors.muted)),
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
            (w.isDay ? const Color(0xFF0284C7) : const Color(0xFF4338CA)).withValues(alpha: 0.16),
            AppColors.surface,
          ],
        ),
        borderRadius: BorderRadius.circular(16),
        border: Border.all(color: c.withValues(alpha: 0.35)),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Container(
                padding: const EdgeInsets.all(9),
                decoration: BoxDecoration(
                  color: c.withValues(alpha: 0.18),
                  borderRadius: BorderRadius.circular(12),
                ),
                child: Icon(_weatherIconData(w.icon), color: c, size: 25),
              ),
              const SizedBox(width: 11),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Row(
                      children: [
                        Container(
                          padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 1.5),
                          decoration: BoxDecoration(
                            color: (w.isLive ? AppColors.ok : AppColors.warn).withValues(alpha: 0.18),
                            borderRadius: BorderRadius.circular(5),
                          ),
                          child: Text(
                            w.isLive ? 'LIVE · ${w.isDay ? "BAN NGÀY" : "BAN ĐÊM"}' : 'DỰ PHÒNG',
                            style: TextStyle(
                              fontSize: 9,
                              fontWeight: FontWeight.w900,
                              color: w.isLive ? AppColors.ok : AppColors.warn,
                              letterSpacing: 0.4,
                            ),
                          ),
                        ),
                        if (w.observationTime.isNotEmpty) ...[
                          const SizedBox(width: 6),
                          Flexible(
                            child: Text(
                              'Quan trắc ${w.observationTime}',
                              maxLines: 1,
                              overflow: TextOverflow.ellipsis,
                              style: const TextStyle(fontSize: 10, color: AppColors.muted, fontWeight: FontWeight.w600),
                            ),
                          ),
                        ],
                      ],
                    ),
                    const SizedBox(height: 3),
                    Text(
                      '${w.condition} · ${w.locationName}',
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: const TextStyle(fontSize: 13.5, fontWeight: FontWeight.w800, color: AppColors.text),
                    ),
                    Text(
                      '${w.coordSource} (${w.lat.toStringAsFixed(4)}, ${w.lon.toStringAsFixed(4)})',
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: const TextStyle(fontSize: 10, color: AppColors.muted),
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
                    style: const TextStyle(fontSize: 10.5, color: AppColors.muted, fontWeight: FontWeight.w600),
                  ),
                ],
              ),
              IconButton(
                visualDensity: VisualDensity.compact,
                icon: _loading
                    ? const SizedBox(width: 15, height: 15, child: CircularProgressIndicator(strokeWidth: 2))
                    : const Icon(Icons.refresh_rounded, size: 18, color: AppColors.muted),
                tooltip: 'Cập nhật thời tiết thực tế',
                onPressed: _loading ? null : _load,
              ),
            ],
          ),
          const SizedBox(height: 11),

          // Chi so khi tuong chuyen sau
          Wrap(
            spacing: 7,
            runSpacing: 6,
            children: [
              _chip(Icons.water_drop_outlined, 'Ẩm: ${w.humidity}%', const Color(0xFF38BDF8)),
              _chip(Icons.thermostat_rounded, 'Điểm sương: ${w.dewPoint.toStringAsFixed(1)}°C', const Color(0xFF22D3EE)),
              _chip(Icons.speed_rounded, 'Áp suất: ${w.pressureHpa.toStringAsFixed(1)} hPa', const Color(0xFFA78BFA)),
              _chip(Icons.air_rounded, 'Gió: ${w.windKmh.toStringAsFixed(1)} km/h', const Color(0xFF34D399)),
              _chip(Icons.cloud_outlined, 'Mây: ${w.cloudCover}%', const Color(0xFF94A3B8)),
              _chip(Icons.wb_sunny_outlined, 'UV: ${w.uvIndex.toStringAsFixed(1)}', const Color(0xFFFACC15)),
              if (w.precipitationMm > 0)
                _chip(Icons.umbrella_rounded, 'Lượng mưa: ${w.precipitationMm.toStringAsFixed(1)} mm', const Color(0xFF06B6D4)),
              if (dTemp != null)
                _chip(
                  Icons.compare_arrows_rounded,
                  'Trong trạm: ${dTemp >= 0 ? "+${dTemp.toStringAsFixed(1)}" : dTemp.toStringAsFixed(1)}°C',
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

          // Du bao theo gio (12 gio toi)
          if (w.hourly.isNotEmpty) ...[
            const SizedBox(height: 12),
            const Text(
              'DIỄN BIẾN 12 GIỜ TỚI',
              style: TextStyle(fontSize: 10, fontWeight: FontWeight.w800, color: AppColors.muted, letterSpacing: 0.5),
            ),
            const SizedBox(height: 6),
            SingleChildScrollView(
              scrollDirection: Axis.horizontal,
              child: Row(
                children: [
                  for (var i = 0; i < w.hourly.length; i++)
                    Container(
                      width: 62,
                      margin: EdgeInsets.only(right: i < w.hourly.length - 1 ? 6 : 0),
                      padding: const EdgeInsets.symmetric(vertical: 8, horizontal: 4),
                      decoration: BoxDecoration(
                        color: i == 0
                            ? c.withValues(alpha: 0.14)
                            : AppColors.surface2.withValues(alpha: 0.65),
                        borderRadius: BorderRadius.circular(10),
                        border: Border.all(
                          color: i == 0 ? c.withValues(alpha: 0.45) : AppColors.border,
                        ),
                      ),
                      child: Column(
                        children: [
                          Text(
                            w.hourly[i].time,
                            style: TextStyle(
                              fontSize: 10,
                              fontWeight: i == 0 ? FontWeight.w800 : FontWeight.w600,
                              color: i == 0 ? c : AppColors.text2,
                            ),
                          ),
                          const SizedBox(height: 5),
                          Icon(
                            _weatherIconData(w.hourly[i].icon),
                            size: 17,
                            color: _weatherColor(w.hourly[i].icon),
                          ),
                          const SizedBox(height: 5),
                          Text(
                            '${w.hourly[i].temp.toStringAsFixed(1)}°',
                            style: const TextStyle(fontSize: 11.5, fontWeight: FontWeight.w800, color: AppColors.text),
                          ),
                          const SizedBox(height: 2),
                          Text(
                            '💧${w.hourly[i].rainProb}%',
                            style: const TextStyle(fontSize: 9.5, color: Color(0xFF38BDF8)),
                          ),
                        ],
                      ),
                    ),
                ],
              ),
            ),
          ],

          // Du bao 4 ngay toi
          if (w.forecast.isNotEmpty) ...[
            const SizedBox(height: 12),
            const Text(
              'DỰ BÁO 4 NGÀY TỚI',
              style: TextStyle(fontSize: 10, fontWeight: FontWeight.w800, color: AppColors.muted, letterSpacing: 0.5),
            ),
            const SizedBox(height: 6),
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
