import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Camera,
  Droplets,
  FileText,
  Flame,
  RefreshCw,
  Thermometer,
  TrendingUp,
  Zap,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useSession } from '../context/SessionContext';
import { api } from '../lib/api';
import { downloadChartAsPng, openMultiStationExecutiveReportA4 } from '../lib/exportChart';
import type { AlertItem, SeriesPoint } from '../types/models';

const PIE_COLORS = ['#F43F5E', '#FB923C', '#06B6D4', '#A78BFA', '#38BDF8', '#10B981'];

export const AnalyticsPage: React.FC = () => {
  const { stations, toast } = useSession();
  const [selectedStId, setSelectedStId] = useState<number>(() => stations[0]?.id || 0);
  const [series24h, setSeries24h] = useState<SeriesPoint[]>([]);
  const [alerts, setAlerts] = useState<AlertItem[]>([]);
  const [wattage, setWattage] = useState<number>(60); // Công suất tải bơm phun sương / quạt (W)
  const [loading, setLoading] = useState(false);

  const hourlyChartRef = useRef<HTMLDivElement>(null);
  const pieChartRef = useRef<HTMLDivElement>(null);

  const activeStation = stations.find((s) => s.id === selectedStId) || stations[0];

  const loadAnalytics = async () => {
    if (!activeStation) return;
    setLoading(true);
    try {
      const devId = activeStation.device_id ?? activeStation.id;
      const [pts, alertPage] = await Promise.all([
        api.getSeries(devId, '24h'),
        api.getAlerts({ state: 'all', limit: 100 }),
      ]);
      setSeries24h(pts);
      setAlerts(alertPage.rows || []);
    } catch {
      // ignore
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (activeStation) loadAnalytics();
  }, [activeStation?.id]);

  // Aggregate hourly thermal profile (00h..23h)
  const hourlyStats = useMemo(() => {
    const buckets: Record<string, { temps: number[]; hums: number[]; relayOn: number }> = {};
    series24h.forEach((p) => {
      const hh = (p.label || p.t.slice(11, 13) || '00').slice(0, 2) + 'h';
      if (!buckets[hh]) buckets[hh] = { temps: [], hums: [], relayOn: 0 };
      if (p.air_temp != null) buckets[hh].temps.push(p.air_temp);
      if (p.air_hum != null) buckets[hh].hums.push(p.air_hum);
      if (p.relay === 1) buckets[hh].relayOn += 1;
    });
    return Object.entries(buckets)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([hour, b]) => ({
        hour,
        avgTemp: b.temps.length ? Number((b.temps.reduce((x, y) => x + y, 0) / b.temps.length).toFixed(1)) : 0,
        maxTemp: b.temps.length ? Number(Math.max(...b.temps).toFixed(1)) : 0,
        avgHum: b.hums.length ? Number((b.hums.reduce((x, y) => x + y, 0) / b.hums.length).toFixed(0)) : 0,
        relayOn: b.relayOn,
      }));
  }, [series24h]);

  // Alert categorization pie data
  const alertPie = useMemo(() => {
    const counts: Record<string, number> = {};
    alerts.forEach((a) => {
      const t = (a.type || 'KHAC').toUpperCase();
      let label = 'Khác';
      if (t.includes('TEMP') || t.includes('PROBE')) label = 'Quá nhiệt';
      else if (t.includes('HUM')) label = 'Độ ẩm cao';
      else if (t.includes('TDS')) label = 'Nước TDS bẩn';
      else if (t.includes('DEW')) label = 'Đọng sương';
      else if (t.includes('OFFLINE')) label = 'Mất kết nối';
      else if (t.includes('AUTO')) label = 'Luật tự động';
      counts[label] = (counts[label] || 0) + 1;
    });
    return Object.entries(counts).map(([name, value]) => ({ name, value }));
  }, [alerts]);

  // Network-wide live averages & estimated energy consumption
  const temps = stations.map((s) => s.air_temp).filter((v): v is number => v != null);
  const hums = stations.map((s) => s.air_hum).filter((v): v is number => v != null);
  const avgNetTemp = temps.length ? temps.reduce((a, b) => a + b, 0) / temps.length : null;
  const avgNetHum = hums.length ? hums.reduce((a, b) => a + b, 0) / hums.length : null;

  const totalRelaySamples = stations.reduce((acc, s) => acc + (s.stats24h?.relay_on || 0), 0);
  const relayOnFromSeries = series24h.filter((p) => p.relay === 1).length;
  // Estimate active runtime in hours (each logged interval ~ 30s..60s averaged conservatively)
  const estHoursOn = Math.max(totalRelaySamples * 0.025, relayOnFromSeries * 0.08);
  const estKwh = (wattage * estHoursOn) / 1000;
  const estCostVnd = estKwh * 2500;

  const hottestHour = hourlyStats.reduce(
    (best, cur) => (cur.avgTemp > best.avgTemp ? cur : best),
    { hour: '--', avgTemp: 0, maxTemp: 0, avgHum: 0, relayOn: 0 }
  );

  return (
    <div className="space-y-6">
      {/* Top Action Header */}
      <div className="tg-card p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h3 className="text-base font-bold text-white flex items-center gap-2">
            <TrendingUp className="w-5 h-5 text-sky-400" />
            Phân tích Thống kê, Điện năng & Báo cáo Tổng hợp Đa trạm
          </h3>
          <p className="text-xs text-slate-400 mt-0.5">
            Tổng hợp hiệu suất 24 giờ, khung giờ nóng nhất, tỷ lệ nguyên nhân sự cố và xuất Biên bản A4 toàn hệ thống
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <select
            className="tg-input text-xs font-semibold py-2"
            value={activeStation?.id || 0}
            onChange={(e) => setSelectedStId(Number(e.target.value))}
          >
            {stations.map((s) => (
              <option key={s.id} value={s.id}>
                Phân tích: {s.name} ({s.device_code || s.id})
              </option>
            ))}
          </select>

          <button
            onClick={() => {
              openMultiStationExecutiveReportA4({ stations, alerts, estKwh, estCostVnd, wattage });
              toast('Đã mở Biên bản Tổng hợp Toàn hệ thống chuẩn A4!', 'success');
            }}
            className="px-4 py-2 rounded-xl bg-sky-500 text-[#04131D] text-xs font-bold flex items-center gap-1.5 hover:bg-sky-400 cursor-pointer"
          >
            <FileText className="w-4 h-4" /> Xuất Báo cáo Tổng hợp A4
          </button>

          <button
            onClick={loadAnalytics}
            className="p-2 rounded-xl bg-[#141C26] border border-slate-700 text-slate-300 hover:text-sky-300 cursor-pointer"
            title="Làm mới phân tích"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin text-sky-400' : ''}`} />
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="tg-card p-5">
          <div className="flex items-center justify-between text-xs text-slate-400 font-semibold">
            <span>Nhiệt độ TB toàn mạng</span>
            <Thermometer className="w-4 h-4 text-sky-400" />
          </div>
          <div className="mt-2 text-3xl font-extrabold font-mono-num text-white">
            {avgNetTemp != null ? `${avgNetTemp.toFixed(1)}°C` : '--'}
          </div>
          <div className="text-[11px] text-amber-300 mt-1">
            Đỉnh nóng 24h: {hottestHour.hour} ({hottestHour.avgTemp > 0 ? `${hottestHour.avgTemp}°C` : '--'})
          </div>
        </div>

        <div className="tg-card p-5">
          <div className="flex items-center justify-between text-xs text-slate-400 font-semibold">
            <span>Độ ẩm TB toàn mạng</span>
            <Droplets className="w-4 h-4 text-violet-400" />
          </div>
          <div className="mt-2 text-3xl font-extrabold font-mono-num text-white">
            {avgNetHum != null ? `${avgNetHum.toFixed(1)}%` : '--'}
          </div>
          <div className="text-[11px] text-slate-400 mt-1">Từ {stations.length} trạm đo thời gian thực</div>
        </div>

        <div className="tg-card p-5">
          <div className="flex items-center justify-between text-xs text-slate-400 font-semibold">
            <span>Ước tính Điện năng Rơ-le</span>
            <Zap className="w-4 h-4 text-emerald-400" />
          </div>
          <div className="mt-2 text-3xl font-extrabold font-mono-num text-emerald-400">
            {estKwh.toFixed(2)} <span className="text-sm">kWh</span>
          </div>
          <div className="text-[11px] text-slate-400 mt-1 flex items-center gap-1.5">
            <span>~{Math.round(estCostVnd).toLocaleString('vi-VN')}đ · Tải:</span>
            <input
              type="number"
              min={5}
              max={5000}
              value={wattage}
              onChange={(e) => setWattage(Math.max(5, Number(e.target.value) || 60))}
              className="w-14 px-1.5 py-0.5 rounded bg-[#141C26] border border-slate-700 text-sky-300 font-mono-num text-[11px]"
            />
            <span>W</span>
          </div>
        </div>

        <div className="tg-card p-5">
          <div className="flex items-center justify-between text-xs text-slate-400 font-semibold">
            <span>Tổng sự cố đã ghi nhận</span>
            <AlertTriangle className="w-4 h-4 text-rose-400" />
          </div>
          <div className="mt-2 text-3xl font-extrabold font-mono-num text-white">{alerts.length}</div>
          <div className="text-[11px] text-emerald-300 mt-1">
            Đã xử lý: {alerts.filter((a) => a.is_resolved).length} / {alerts.length}
          </div>
        </div>
      </div>

      {/* Charts Row */}
      <div className="grid xl:grid-cols-12 gap-5">
        {/* Hourly Thermal Profile Bar Chart */}
        <div ref={hourlyChartRef} className="xl:col-span-8 tg-card p-5">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
            <div>
              <h4 className="text-base font-bold text-white flex items-center gap-2">
                <Flame className="w-4 h-4 text-orange-400" />
                Phân bố Nhiệt độ & Độ ẩm theo Khung giờ ({activeStation?.name || 'Trạm'})
              </h4>
              <p className="text-xs text-slate-400">Giúp nhận diện khung giờ cao điểm cần tăng cường phun sương làm mát</p>
            </div>
            <button
              onClick={() => {
                downloadChartAsPng(hourlyChartRef.current, `ThermoGuard_Hourly_${activeStation?.name || 'Tram'}.png`);
                toast('Đang tải ảnh biểu đồ PNG!', 'success');
              }}
              className="px-3 py-1.5 rounded-xl bg-[#141C26] border border-slate-700 text-xs font-semibold text-sky-300 hover:border-sky-400 flex items-center gap-1.5 cursor-pointer"
            >
              <Camera className="w-3.5 h-3.5" /> Tải ảnh PNG
            </button>
          </div>

          <div className="h-72 w-full">
            {hourlyStats.length === 0 ? (
              <div className="h-full flex items-center justify-center text-xs text-slate-500">
                Chưa có đủ dữ liệu 24 giờ cho trạm này.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={hourlyStats}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,178,210,0.1)" />
                  <XAxis dataKey="hour" stroke="#94A3B8" fontSize={11} />
                  <YAxis stroke="#94A3B8" fontSize={11} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#0F151D',
                      border: '1px solid rgba(56,189,248,0.35)',
                      borderRadius: 12,
                      fontSize: 12,
                    }}
                  />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                  <Bar dataKey="avgTemp" name="Nhiệt độ TB (°C)" fill="#FB923C" radius={[6, 6, 0, 0]} />
                  <Bar dataKey="avgHum" name="Độ ẩm TB (%)" fill="#38BDF8" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>

        {/* Alert Breakdown Pie Chart */}
        <div ref={pieChartRef} className="xl:col-span-4 tg-card p-5 flex flex-col">
          <div className="flex items-center justify-between gap-2 mb-3">
            <div>
              <h4 className="text-base font-bold text-white">Phân loại Nguyên nhân Sự cố</h4>
              <p className="text-xs text-slate-400">Thống kê trên {alerts.length} cảnh báo gần nhất</p>
            </div>
            <button
              onClick={() => {
                downloadChartAsPng(pieChartRef.current, 'ThermoGuard_Alert_Breakdown.png');
                toast('Đang tải ảnh biểu đồ PNG!', 'success');
              }}
              className="p-2 rounded-xl bg-[#141C26] border border-slate-700 text-sky-300 hover:border-sky-400 cursor-pointer"
              title="Tải ảnh PNG"
            >
              <Camera className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="flex-1 min-h-[260px]">
            {alertPie.length === 0 ? (
              <div className="h-full flex items-center justify-center text-xs text-slate-500">
                Chưa có sự cố nào được ghi nhận.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={alertPie}
                    dataKey="value"
                    nameKey="name"
                    cx="50%"
                    cy="50%"
                    innerRadius={52}
                    outerRadius={86}
                    paddingAngle={3}
                  >
                    {alertPie.map((entry, idx) => (
                      <Cell key={entry.name} fill={PIE_COLORS[idx % PIE_COLORS.length]} />
                    ))}
                  </Pie>
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#0F151D',
                      border: '1px solid rgba(56,189,248,0.35)',
                      borderRadius: 12,
                      fontSize: 12,
                    }}
                  />
                  <Legend wrapperStyle={{ fontSize: 11 }} />
                </PieChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>
      </div>

      {/* Hourly Thermal Heatmap Strip */}
      {hourlyStats.length > 0 && (
        <div className="tg-card p-5">
          <h4 className="text-sm font-bold text-white mb-3">
            Bản đồ Nhiệt Theo Khung Giờ (Hourly Thermal Heatmap — {activeStation?.name})
          </h4>
          <div className="grid grid-cols-4 sm:grid-cols-6 md:grid-cols-12 gap-2">
            {hourlyStats.map((h) => {
              const hot = h.avgTemp >= 35;
              const warm = h.avgTemp >= 32;
              return (
                <div
                  key={h.hour}
                  className={`p-2.5 rounded-xl border text-center font-mono-num ${
                    hot
                      ? 'bg-rose-500/20 border-rose-500/45 text-rose-200'
                      : warm
                      ? 'bg-amber-500/15 border-amber-400/40 text-amber-200'
                      : 'bg-sky-500/12 border-sky-400/30 text-sky-200'
                  }`}
                >
                  <div className="text-[10px] opacity-80">{h.hour}</div>
                  <div className="text-sm font-extrabold mt-0.5">{h.avgTemp}°</div>
                  <div className="text-[10px] opacity-75">{h.avgHum}%</div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
