import React, { useEffect, useRef, useState } from 'react';
import {
  CalendarDays,
  Camera,
  CloudSun,
  Cpu,
  Droplets,
  ExternalLink,
  Flame,
  Gauge,
  MapPin,
  Moon,
  Satellite,
  Sun,
  Thermometer,
  Waves,
  Wind,
} from 'lucide-react';
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { api } from '../../lib/api';
import { downloadChartAsPng } from '../../lib/exportChart';
import { formatReadingStatus, isEsp32Station, parseCoordinates } from '../../types/models';
import type { ReadingRow, SeriesPoint, Station, WeatherInfo } from '../../types/models';

interface Props {
  station: Station;
}

export const OverviewTab: React.FC<Props> = ({ station }) => {
  const [range, setRange] = useState<'1h' | '6h' | '24h' | '7d'>('6h');
  const [chartView, setChartView] = useState<'climate' | 'water'>('climate');
  const [series, setSeries] = useState<SeriesPoint[]>([]);
  const [readings, setReadings] = useState<ReadingRow[]>([]);
  const [weather, setWeather] = useState<WeatherInfo | null>(null);
  const [loadingChart, setLoadingChart] = useState(false);
  const chartBoxRef = useRef<HTMLDivElement>(null);

  const devId = station.device_id ?? station.id;
  const esp = isEsp32Station(station);

  useEffect(() => {
    let active = true;
    const loadSeries = async () => {
      setLoadingChart(true);
      try {
        const [pts, tbl] = await Promise.all([
          api.getSeries(devId, range),
          api.getReadingsTable(devId, 1),
        ]);
        if (!active) return;
        setSeries(pts);
        setReadings(tbl.rows.slice(0, 12));
      } catch {
        // ignore transient error
      } finally {
        if (active) setLoadingChart(false);
      }
    };
    loadSeries();
    const timer = setInterval(loadSeries, 10000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [devId, range]);

  useEffect(() => {
    let active = true;
    api.getWeather(station).then((w) => {
      if (active) setWeather(w);
    });
    return () => {
      active = false;
    };
  }, [station.id]);

  const dewGap =
    station.air_temp != null && station.dew_point != null
      ? Number((station.air_temp - station.dew_point).toFixed(1))
      : null;

  const st24 = station.stats24h;
  const geo = parseCoordinates(station.location);
  const isSatLoc =
    !esp && ((station.location || '').includes('Vệ tinh') || (station.gps_sats ?? 0) > 0);

  return (
    <div className="space-y-6">
      {/* Live GPS NEO-6M / Wi-Fi Location Banner */}
      <div className="tg-card p-4 border-sky-400/30 bg-gradient-to-r from-[#0C1826] via-[#0F1823] to-[#0B1620] flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3.5 min-w-0">
          <div
            className={`w-10 h-10 rounded-xl border flex items-center justify-center shrink-0 ${
              isSatLoc
                ? 'bg-sky-500/15 border-sky-400/40 text-sky-300'
                : 'bg-emerald-500/15 border-emerald-400/35 text-emerald-300'
            }`}
          >
            {isSatLoc ? <Satellite className="w-5 h-5" /> : <MapPin className="w-5 h-5" />}
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-[11px] font-extrabold uppercase tracking-wider text-sky-300">
                {isSatLoc ? 'Định vị Vệ tinh GPS U-blox NEO-6M' : 'Vị trí & Định vị Wi-Fi'}
              </span>
              <span
                className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                  isSatLoc
                    ? 'bg-sky-500/15 text-sky-200 border-sky-400/35'
                    : 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                }`}
              >
                {isSatLoc
                  ? (station.gps_sats ?? 0) > 0
                    ? `${station.gps_sats} VỆ TINH LIVE`
                    : 'CHỐT TỌA ĐỘ NEO-6M'
                  : 'GPS WI-FI'}
              </span>
            </div>
            <div className="text-sm font-bold text-white mt-0.5 truncate">
              {station.location || geo.address}
            </div>
            <div className="text-xs text-slate-400 font-mono-num mt-0.5">
              Tọa độ WGS84: {geo.lat.toFixed(6)}°N, {geo.lon.toFixed(6)}°E
              {!esp && station.gps_alt != null && station.gps_alt > 0
                ? ` · Độ cao: ${station.gps_alt.toFixed(1)} m`
                : ''}
            </div>
          </div>
        </div>

        <a
          href={`https://www.google.com/maps?q=${geo.lat.toFixed(6)},${geo.lon.toFixed(6)}`}
          target="_blank"
          rel="noreferrer"
          className="px-3.5 py-2 rounded-xl bg-sky-500/15 border border-sky-400/35 text-sky-200 text-xs font-bold flex items-center gap-1.5 hover:bg-sky-500/25 transition shrink-0"
        >
          <ExternalLink className="w-3.5 h-3.5" /> Mở Google Maps
        </a>
      </div>

      {/* Main Sensor Cards */}
      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-4">
        <div className="tg-card p-4 border-sky-500/25">
          <div className="flex items-center justify-between text-xs text-sky-300 font-semibold">
            <span>Nhiệt độ KK</span>
            <Thermometer className="w-4 h-4" />
          </div>
          <div className="mt-2 text-2xl font-extrabold font-mono-num text-white">
            {station.air_temp != null ? `${station.air_temp.toFixed(1)}°C` : '--'}
          </div>
          <div className="text-[11px] text-slate-400 mt-1">Ngưỡng: ≤ {station.air_temp_max}°C</div>
        </div>

        <div className="tg-card p-4 border-violet-500/25">
          <div className="flex items-center justify-between text-xs text-violet-300 font-semibold">
            <span>Độ ẩm KK</span>
            <Droplets className="w-4 h-4" />
          </div>
          <div className="mt-2 text-2xl font-extrabold font-mono-num text-white">
            {station.air_hum != null ? `${station.air_hum.toFixed(1)}%` : '--'}
          </div>
          <div className="text-[11px] text-slate-400 mt-1">Ngưỡng: ≤ {station.air_hum_max}%</div>
        </div>

        <div className="tg-card p-4 border-teal-500/25">
          <div className="flex items-center justify-between text-xs text-teal-300 font-semibold">
            <span>Điểm sương</span>
            <Waves className="w-4 h-4" />
          </div>
          <div className="mt-2 text-2xl font-extrabold font-mono-num text-white">
            {station.dew_point != null ? `${station.dew_point.toFixed(1)}°C` : '--'}
          </div>
          <div className="text-[11px] text-slate-400 mt-1">
            Biên sương: {dewGap != null ? `${dewGap}°C` : '--'}
          </div>
        </div>

        {!esp && (
          <>
            <div className="tg-card p-4 border-orange-500/25">
              <div className="flex items-center justify-between text-xs text-orange-300 font-semibold">
                <span>Nhiệt độ nước</span>
                <Flame className="w-4 h-4" />
              </div>
              <div className="mt-2 text-2xl font-extrabold font-mono-num text-white">
                {station.probe_temp != null ? `${station.probe_temp.toFixed(1)}°C` : '--'}
              </div>
              <div className="text-[11px] text-slate-400 mt-1">
                DS18B20 ({station.probe_temp_min}–{station.probe_temp_max}°C)
              </div>
            </div>

            <div className="tg-card p-4 border-cyan-500/25">
              <div className="flex items-center justify-between text-xs text-cyan-300 font-semibold">
                <span>Độ sạch nước TDS</span>
                <Gauge className="w-4 h-4" />
              </div>
              <div className="mt-2 text-2xl font-extrabold font-mono-num text-white">
                {station.tds != null ? `${station.tds} ppm` : '--'}
              </div>
              <div className="text-[11px] text-cyan-300 mt-1 truncate">
                {station.water_quality || `Ngưỡng ≤ ${station.tds_max ?? 300} ppm`}
              </div>
            </div>

            <div className="tg-card p-4 border-amber-500/25">
              <div className="flex items-center justify-between text-xs text-amber-300 font-semibold">
                <span>Độ tối MKE-S02</span>
                <Sun className="w-4 h-4" />
              </div>
              <div className="mt-2 text-2xl font-extrabold font-mono-num text-white">
                {station.light_pct}%
              </div>
              <div className="text-[11px] text-slate-400 mt-1">
                Raw: {station.light_raw} · {station.light_pct >= 55 ? 'Trời tối' : 'Đủ sáng'}
              </div>
            </div>
          </>
        )}
      </div>

      {/* Hardware Metadata + 24h Summary Bar */}
      <div className="tg-card p-4 flex flex-wrap items-center justify-between gap-4 text-xs text-slate-300">
        <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
          <span className="flex items-center gap-1.5">
            <Cpu className="w-4 h-4 text-sky-400" />
            Firmware: <strong className="font-mono-num text-white">{station.firmware || 'N/A'}</strong>
          </span>
          {!esp && (
            <>
              <span>
                Chip Pico: <strong className="font-mono-num text-white">{station.pico_temp != null ? `${station.pico_temp.toFixed(1)}°C` : '--'}</strong>
              </span>
              <span className="flex items-center gap-1.5">
                <Satellite className="w-4 h-4 text-emerald-400" />
                GPS:{' '}
                <strong className="font-mono-num text-white">
                  {(station.gps_sats ?? 0) > 0 ? `${station.gps_sats} vệ tinh` : 'NEO-6M (Chốt tọa độ)'}
                </strong>
                {station.gps_alt != null && station.gps_alt > 0 && (
                  <span className="text-slate-400 font-mono-num">({station.gps_alt.toFixed(1)}m)</span>
                )}
              </span>
            </>
          )}
          <span>
            Mã mời: <strong className="font-mono-num text-sky-300">{station.invite_code || `TG-S${station.id}-8842`}</strong>
          </span>
          <span>
            Chu kỳ: <strong className="font-mono-num text-white">{station.send_interval}s</strong>
          </span>
          <span>
            OLED: <strong className="text-amber-300">{station.oled_msg || '(Mặc định)'}</strong>
          </span>
        </div>

        {st24 && st24.n > 0 && (
          <div className="flex flex-wrap items-center gap-3 text-[11px] px-3 py-1.5 rounded-xl bg-[#141C26] border border-slate-800 font-mono-num">
            <span className="text-slate-400">24h ({st24.n} mẫu):</span>
            {st24.a_min != null && st24.a_max != null && (
              <span className="text-sky-300">KK {st24.a_min.toFixed(1)}–{st24.a_max.toFixed(1)}°C</span>
            )}
            {st24.h_avg != null && <span className="text-violet-300">Ẩm TB {st24.h_avg.toFixed(0)}%</span>}
            <span className="text-emerald-300">Bật Rơ-le: {st24.relay_on} lần</span>
          </div>
        )}
      </div>

      {/* High-Accuracy Weather Fusion Card (12h + 4-day Forecast) */}
      {weather && (
        <div className="tg-card p-5 bg-gradient-to-r from-[#0F1B2B] via-[#101824] to-[#0E1A22] border-sky-400/20 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3.5">
              <div
                className={`w-12 h-12 rounded-2xl border flex items-center justify-center ${
                  weather.current.is_day
                    ? 'bg-amber-400/15 border-amber-400/35 text-amber-300'
                    : 'bg-indigo-500/20 border-indigo-400/35 text-indigo-300'
                }`}
              >
                {weather.current.is_day ? <CloudSun className="w-7 h-7" /> : <Moon className="w-6 h-6" />}
              </div>
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <h4 className="text-sm font-bold text-white">
                    Thời tiết Khí tượng Ngoài trời — {weather.location_name}
                  </h4>
                  <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 font-bold">
                    {weather.current.is_day ? 'BAN NGÀY' : 'BAN ĐÊM'} · LIVE
                  </span>
                  <span className="text-[10px] px-2 py-0.5 rounded-full bg-sky-500/15 text-sky-300 font-semibold">
                    {weather.source}
                  </span>
                </div>
                <p className="text-xs text-slate-300 mt-1">{weather.comparison?.advice}</p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-5 text-sm">
              <div>
                <div className="text-[11px] text-slate-400">Ngoài trời</div>
                <div className="font-extrabold font-mono-num text-xl text-amber-300">
                  {weather.current.temp.toFixed(1)}°C
                </div>
                <div className="text-[11px] text-slate-400">
                  {weather.current.condition} · Cảm nhận {weather.current.feels_like.toFixed(1)}°C
                </div>
              </div>
              <div>
                <div className="text-[11px] text-slate-400">Độ ẩm / Điểm sương</div>
                <div className="font-bold font-mono-num text-slate-100">{weather.current.humidity}%</div>
                <div className="text-[11px] text-teal-300 font-mono-num">
                  Sương {weather.current.dew_point.toFixed(1)}°C
                </div>
              </div>
              <div>
                <div className="text-[11px] text-slate-400">Gió / Khí áp / UV</div>
                <div className="font-bold font-mono-num text-slate-100 flex items-center gap-1">
                  <Wind className="w-3.5 h-3.5 text-sky-400" /> {weather.current.wind_kmh} km/h
                </div>
                <div className="text-[11px] text-slate-400 font-mono-num">
                  {Math.round(weather.current.pressure_hpa)} hPa · UV {weather.current.uv_index}
                </div>
              </div>
              {weather.comparison?.delta_temp != null && (
                <div className="px-3 py-2 rounded-xl bg-slate-900/80 border border-slate-700/60">
                  <div className="text-[10px] text-slate-400 uppercase">Chênh lệch ΔT</div>
                  <div className="font-extrabold font-mono-num text-base text-sky-300">
                    {weather.comparison.delta_temp >= 0 ? `+${weather.comparison.delta_temp}` : weather.comparison.delta_temp}°C
                  </div>
                </div>
              )}
            </div>
          </div>

          {weather.hourly && weather.hourly.length > 0 && (
            <div className="pt-3 border-t border-slate-800/70">
              <div className="text-[11px] font-semibold text-slate-400 uppercase mb-2">Diễn biến 12 giờ tới</div>
              <div className="flex gap-2.5 overflow-x-auto pb-1">
                {weather.hourly.slice(0, 12).map((h, idx) => (
                  <div key={idx} className="min-w-[78px] px-2.5 py-2 rounded-xl bg-[#0B111A]/80 border border-slate-800 text-center shrink-0">
                    <div className="text-[11px] text-slate-400 font-mono-num">{h.time}</div>
                    <div className="text-sm font-bold font-mono-num text-white mt-0.5">{h.temp.toFixed(1)}°</div>
                    <div className="text-[10px] text-sky-400 mt-0.5">💧 {h.rain_prob}%</div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {weather.forecast && weather.forecast.length > 0 && (
            <div className="pt-3 border-t border-slate-800/70">
              <div className="text-[11px] font-semibold text-slate-400 uppercase mb-2 flex items-center gap-1.5">
                <CalendarDays className="w-3.5 h-3.5 text-sky-400" />
                Dự báo 4 ngày tới tại tọa độ trạm
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                {weather.forecast.slice(0, 4).map((d, idx) => (
                  <div key={d.date} className="p-3 rounded-xl bg-[#0B111A]/85 border border-slate-800 flex items-center justify-between">
                    <div>
                      <div className="text-xs font-bold text-white">{idx === 0 ? 'Hôm nay' : d.date.slice(5)}</div>
                      <div className="text-[11px] text-slate-400 truncate max-w-[115px]">{d.condition}</div>
                    </div>
                    <div className="text-right font-mono-num">
                      <div className="text-xs font-extrabold text-amber-300">
                        {Math.round(d.min_temp)}° – {Math.round(d.max_temp)}°
                      </div>
                      <div className="text-[10px] text-sky-400">💧{d.rain_prob}% · UV {d.uv_max}</div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Realtime Interactive Chart with Climate / Water TDS+Light Toggle */}
      <div ref={chartBoxRef} className="tg-card p-5">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <div>
            <h4 className="text-base font-bold text-white">Biểu đồ Biến thiên Cảm biến Thời gian thực</h4>
            <p className="text-xs text-slate-400">
              {loadingChart ? 'Đang tải chuỗi thời gian...' : `${series.length} điểm dữ liệu đã đồng bộ từ Cloud`}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {!esp && (
              <div className="flex rounded-xl bg-[#141C26] border border-slate-700/60 p-1">
                <button
                  onClick={() => setChartView('climate')}
                  className={`px-3 py-1 rounded-lg text-xs font-bold transition cursor-pointer ${
                    chartView === 'climate' ? 'bg-teal-400 text-[#04131D]' : 'text-slate-400 hover:text-white'
                  }`}
                >
                  Nhiệt / Ẩm / Nước
                </button>
                <button
                  onClick={() => setChartView('water')}
                  className={`px-3 py-1 rounded-lg text-xs font-bold transition cursor-pointer ${
                    chartView === 'water' ? 'bg-cyan-400 text-[#04131D]' : 'text-slate-400 hover:text-white'
                  }`}
                >
                  TDS (ppm) & Độ tối
                </button>
              </div>
            )}

            <div className="flex rounded-xl bg-[#141C26] border border-slate-700/60 p-1">
              {(['1h', '6h', '24h', '7d'] as const).map((r) => (
                <button
                  key={r}
                  onClick={() => setRange(r)}
                  className={`px-3 py-1 rounded-lg text-xs font-bold transition cursor-pointer ${
                    range === r ? 'bg-sky-500 text-[#04131D]' : 'text-slate-400 hover:text-white'
                  }`}
                >
                  {r}
                </button>
              ))}
            </div>

            <button
              onClick={() => downloadChartAsPng(chartBoxRef.current, `ThermoGuard_${station.name}_${range}.png`)}
              title="Tải ảnh biểu đồ PNG"
              className="p-2 rounded-xl bg-[#141C26] border border-slate-700/60 text-sky-300 hover:border-sky-400 cursor-pointer"
            >
              <Camera className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="h-80 w-full">
          {series.length === 0 ? (
            <div className="h-full flex items-center justify-center text-sm text-slate-500">
              Chưa có đủ điểm dữ liệu trong khung {range}.
            </div>
          ) : (
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={series} margin={{ top: 8, right: 16, left: -12, bottom: 4 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,178,210,0.1)" />
                <XAxis dataKey="label" stroke="#6F7F92" fontSize={11} minTickGap={24} />
                <YAxis stroke="#6F7F92" fontSize={11} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#0F151D',
                    border: '1px solid rgba(56,189,248,0.35)',
                    borderRadius: 12,
                    fontSize: 12,
                  }}
                />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                {chartView === 'climate' || esp ? (
                  <>
                    <Line type="monotone" dataKey="air_temp" name="Nhiệt độ KK (°C)" stroke="#38BDF8" strokeWidth={2.2} dot={false} />
                    <Line type="monotone" dataKey="air_hum" name="Độ ẩm (%)" stroke="#A78BFA" strokeWidth={2} dot={false} />
                    <Line type="monotone" dataKey="dew_point" name="Điểm sương (°C)" stroke="#2DD4BF" strokeWidth={1.8} dot={false} />
                    {!esp && (
                      <Line type="monotone" dataKey="probe_temp" name="Nước DS18 (°C)" stroke="#FB923C" strokeWidth={2.2} dot={false} />
                    )}
                  </>
                ) : (
                  <>
                    <Line type="monotone" dataKey="tds" name="Độ sạch nước TDS (ppm)" stroke="#06B6D4" strokeWidth={2.4} dot={false} />
                    <Line type="monotone" dataKey="light" name="Độ tối MKE-S02 (%)" stroke="#FBBF24" strokeWidth={2} dot={false} />
                  </>
                )}
              </LineChart>
            </ResponsiveContainer>
          )}
        </div>
      </div>

      {/* Recent Telemetry Table */}
      <div className="tg-card p-5 overflow-hidden">
        <h4 className="text-base font-bold text-white mb-3">Bảng Số liệu Đo Gần nhất</h4>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-800 text-slate-400 uppercase">
                <th className="py-2.5 pr-4">Thời gian</th>
                <th className="py-2.5 px-3">KK (°C)</th>
                <th className="py-2.5 px-3">Độ ẩm (%)</th>
                <th className="py-2.5 px-3">Sương (°C)</th>
                {!esp && <th className="py-2.5 px-3">Nước (°C)</th>}
                {!esp && <th className="py-2.5 px-3">TDS (ppm)</th>}
                {!esp && <th className="py-2.5 px-3">Độ tối</th>}
                <th className="py-2.5 px-3">Rơ-le</th>
                <th className="py-2.5 pl-3">Trạng thái</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70 font-mono-num">
              {readings.map((r) => {
                const st = formatReadingStatus(r.status);
                return (
                  <tr key={r.id} className="hover:bg-slate-800/35">
                    <td className="py-2.5 pr-4 text-slate-300">{r.recorded_at || '--'}</td>
                    <td className="py-2.5 px-3 text-sky-300">{r.air_temp != null ? r.air_temp.toFixed(1) : '--'}</td>
                    <td className="py-2.5 px-3 text-violet-300">{r.air_hum != null ? r.air_hum.toFixed(1) : '--'}</td>
                    <td className="py-2.5 px-3 text-teal-300">{r.dew_point != null ? r.dew_point.toFixed(1) : '--'}</td>
                    {!esp && <td className="py-2.5 px-3 text-orange-300">{r.probe_temp != null ? r.probe_temp.toFixed(1) : '--'}</td>}
                    {!esp && <td className="py-2.5 px-3 text-cyan-300">{r.tds != null ? r.tds : '--'}</td>}
                    {!esp && <td className="py-2.5 px-3 text-amber-300">{r.light_pct ?? 0}%</td>}
                    <td className="py-2.5 px-3">
                      <span
                        className={`px-2 py-0.5 rounded-md font-sans text-[11px] font-semibold ${
                          r.relay_state ? 'bg-emerald-500/15 text-emerald-300' : 'bg-slate-800 text-slate-400'
                        }`}
                      >
                        {r.relay_state ? 'BẬT' : 'TẮT'}
                      </span>
                    </td>
                    <td className="py-2.5 pl-3 font-sans">
                      <span className={`px-2 py-0.5 rounded-full border text-[10px] font-bold ${st.cls}`}>
                        {st.label}
                      </span>
                    </td>
                  </tr>
                );
              })}
              {readings.length === 0 && (
                <tr>
                  <td colSpan={9} className="py-8 text-center text-slate-500 font-sans">
                    Chưa có bản ghi lịch sử nào.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
