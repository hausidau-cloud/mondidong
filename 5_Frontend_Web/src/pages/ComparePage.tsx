import React, { useEffect, useMemo, useRef, useState } from 'react';
import { BarChart3, Camera, TrendingUp } from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useSession } from '../context/SessionContext';
import { api } from '../lib/api';
import { downloadChartAsPng } from '../lib/exportChart';
import type { SeriesPoint } from '../types/models';

export const ComparePage: React.FC = () => {
  const { stations, toast } = useSession();
  const [id1, setId1] = useState<number>(() => stations[0]?.id || 0);
  const [id2, setId2] = useState<number>(() => stations[1]?.id || stations[0]?.id || 0);
  const [range, setRange] = useState<'1h' | '6h' | '24h' | '7d'>('6h');
  const [metricKey, setMetricKey] = useState<'air_temp' | 'air_hum' | 'dew_point'>('air_temp');
  const [series1, setSeries1] = useState<SeriesPoint[]>([]);
  const [series2, setSeries2] = useState<SeriesPoint[]>([]);
  const [loadingOverlay, setLoadingOverlay] = useState(false);

  const overlayChartRef = useRef<HTMLDivElement>(null);
  const barChartRef = useRef<HTMLDivElement>(null);

  const s1 = stations.find((s) => s.id === id1) || stations[0];
  const s2 = stations.find((s) => s.id === id2) || stations[1] || stations[0];

  useEffect(() => {
    if (!s1 || !s2) return;
    let active = true;
    setLoadingOverlay(true);
    Promise.all([
      api.getSeries(s1.device_id ?? s1.id, range).catch(() => []),
      api.getSeries(s2.device_id ?? s2.id, range).catch(() => []),
    ]).then(([p1, p2]) => {
      if (!active) return;
      setSeries1(p1);
      setSeries2(p2);
      setLoadingOverlay(false);
    });
    return () => {
      active = false;
    };
  }, [s1?.id, s2?.id, range]);

  const overlayData = useMemo(() => {
    if (!s1 || !s2) return [];
    const maxLen = Math.max(series1.length, series2.length);
    const out: Record<string, any>[] = [];
    for (let i = 0; i < maxLen; i++) {
      const a = series1[i];
      const b = series2[i];
      out.push({
        label: a?.label || b?.label || `#${i + 1}`,
        s1Val: a ? a[metricKey] : null,
        s2Val: b ? b[metricKey] : null,
      });
    }
    return out;
  }, [series1, series2, metricKey, s1, s2]);

  const chartData = useMemo(() => {
    if (!s1 || !s2) return [];
    return [
      { metric: 'Nhiệt độ KK (°C)', [s1.name]: s1.air_temp ?? 0, [s2.name]: s2.air_temp ?? 0 },
      { metric: 'Độ ẩm (%)', [s1.name]: s1.air_hum ?? 0, [s2.name]: s2.air_hum ?? 0 },
      { metric: 'Điểm sương (°C)', [s1.name]: s1.dew_point ?? 0, [s2.name]: s2.dew_point ?? 0 },
      { metric: 'Nước DS18 (°C)', [s1.name]: s1.probe_temp ?? 0, [s2.name]: s2.probe_temp ?? 0 },
      { metric: 'Độ tối LDR (%)', [s1.name]: s1.light_pct ?? 0, [s2.name]: s2.light_pct ?? 0 },
    ];
  }, [s1, s2]);

  if (stations.length === 0) {
    return <div className="tg-card p-10 text-center text-sm text-slate-400">Chưa có trạm dữ liệu để so sánh.</div>;
  }

  const diff = (a?: number | null, b?: number | null, unit = '') => {
    if (a == null || b == null) return '--';
    const d = Number((a - b).toFixed(1));
    return `${d >= 0 ? '+' : ''}${d}${unit}`;
  };

  return (
    <div className="space-y-6">
      <div className="tg-card p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h3 className="text-base font-bold text-white flex items-center gap-2">
            <BarChart3 className="w-5 h-5 text-sky-400" />
            So sánh Đối chiếu Đa Trạm Thời Gian Thực
          </h3>
          <p className="text-xs text-slate-400 mt-0.5">
            Đặt song song 2 trạm bất kỳ — hỗ trợ biểu đồ đường chồng lớp chuỗi thời gian và đối chiếu tức thời
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <select className="tg-input text-xs font-semibold" value={s1?.id} onChange={(e) => setId1(Number(e.target.value))}>
            {stations.map((s) => (
              <option key={s.id} value={s.id}>
                Trạm A: {s.name} ({s.device_code || s.id})
              </option>
            ))}
          </select>
          <span className="text-xs font-bold text-slate-500">VS</span>
          <select className="tg-input text-xs font-semibold" value={s2?.id} onChange={(e) => setId2(Number(e.target.value))}>
            {stations.map((s) => (
              <option key={s.id} value={s.id}>
                Trạm B: {s.name} ({s.device_code || s.id})
              </option>
            ))}
          </select>
        </div>
      </div>

      {s1 && s2 && (
        <>
          {/* Overlay Time-Series Line Chart */}
          <div ref={overlayChartRef} className="tg-card p-5">
            <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
              <div>
                <h4 className="text-sm font-bold text-white flex items-center gap-2">
                  <TrendingUp className="w-4 h-4 text-teal-400" />
                  Biểu đồ Đường Chồng lớp Chuỗi Thời gian ({s1.name} vs {s2.name})
                </h4>
                <p className="text-xs text-slate-400">
                  {loadingOverlay ? 'Đang tải dữ liệu đối chiếu...' : `So sánh trực quan diễn biến biến thiên trong ${range}`}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="flex rounded-xl bg-[#141C26] border border-slate-700/60 p-1 text-xs">
                  {(
                    [
                      { k: 'air_temp', l: 'Nhiệt độ' },
                      { k: 'air_hum', l: 'Độ ẩm' },
                      { k: 'dew_point', l: 'Điểm sương' },
                    ] as const
                  ).map((m) => (
                    <button
                      key={m.k}
                      onClick={() => setMetricKey(m.k)}
                      className={`px-2.5 py-1 rounded-lg font-bold cursor-pointer ${
                        metricKey === m.k ? 'bg-teal-400 text-[#04131D]' : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      {m.l}
                    </button>
                  ))}
                </div>

                <div className="flex rounded-xl bg-[#141C26] border border-slate-700/60 p-1 text-xs">
                  {(['1h', '6h', '24h', '7d'] as const).map((r) => (
                    <button
                      key={r}
                      onClick={() => setRange(r)}
                      className={`px-2.5 py-1 rounded-lg font-bold cursor-pointer ${
                        range === r ? 'bg-sky-500 text-[#04131D]' : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      {r}
                    </button>
                  ))}
                </div>

                <button
                  onClick={() => {
                    downloadChartAsPng(overlayChartRef.current, `ThermoGuard_Compare_Overlay_${range}.png`);
                    toast('Đang tải ảnh biểu đồ chồng lớp PNG!', 'success');
                  }}
                  className="p-2 rounded-xl bg-[#141C26] border border-slate-700 text-sky-300 hover:border-sky-400 cursor-pointer"
                  title="Tải ảnh biểu đồ PNG"
                >
                  <Camera className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="h-72 w-full">
              {overlayData.length === 0 ? (
                <div className="h-full flex items-center justify-center text-xs text-slate-500">
                  Chưa có đủ điểm chuỗi thời gian trong khung {range}.
                </div>
              ) : (
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={overlayData}>
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,178,210,0.1)" />
                    <XAxis dataKey="label" stroke="#94A3B8" fontSize={11} minTickGap={24} />
                    <YAxis stroke="#94A3B8" fontSize={11} />
                    <Tooltip
                      contentStyle={{ backgroundColor: '#0F151D', border: '1px solid rgba(56,189,248,0.35)', borderRadius: 12 }}
                    />
                    <Legend />
                    <Line type="monotone" dataKey="s1Val" name={`${s1.name} (Trạm A)`} stroke="#38BDF8" strokeWidth={2.4} dot={false} />
                    <Line type="monotone" dataKey="s2Val" name={`${s2.name} (Trạm B)`} stroke="#FB923C" strokeWidth={2.4} dot={false} />
                  </LineChart>
                </ResponsiveContainer>
              )}
            </div>
          </div>

          {/* Instant Bar Chart */}
          <div ref={barChartRef} className="tg-card p-5">
            <div className="flex items-center justify-between mb-4">
              <h4 className="text-sm font-bold text-white">Biểu đồ Cột So sánh Giá trị Tức thời</h4>
              <button
                onClick={() => {
                  downloadChartAsPng(barChartRef.current, 'ThermoGuard_Compare_Bar.png');
                  toast('Đang tải ảnh biểu đồ cột PNG!', 'success');
                }}
                className="px-3 py-1.5 rounded-xl bg-[#141C26] border border-slate-700 text-xs font-semibold text-sky-300 hover:border-sky-400 flex items-center gap-1.5 cursor-pointer"
              >
                <Camera className="w-3.5 h-3.5" /> Tải ảnh PNG
              </button>
            </div>
            <div className="h-72 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={chartData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,178,210,0.1)" />
                  <XAxis dataKey="metric" stroke="#94A3B8" fontSize={12} />
                  <YAxis stroke="#94A3B8" fontSize={12} />
                  <Tooltip
                    contentStyle={{ backgroundColor: '#0F151D', border: '1px solid rgba(56,189,248,0.35)', borderRadius: 12 }}
                  />
                  <Legend />
                  <Bar dataKey={s1.name} fill="#38BDF8" radius={[6, 6, 0, 0]} />
                  <Bar dataKey={s2.name} fill="#FB923C" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="tg-card p-5 overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead>
                <tr className="border-b border-slate-800 text-xs uppercase text-slate-400">
                  <th className="py-3">Thông số đo</th>
                  <th className="py-3 text-sky-300">{s1.name}</th>
                  <th className="py-3 text-orange-300">{s2.name}</th>
                  <th className="py-3 text-teal-300">Chênh lệch (A - B)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70 font-mono-num">
                <tr>
                  <td className="py-3 font-sans text-slate-300">Trạng thái kết nối</td>
                  <td className="py-3">
                    {s1.online ? 'ONLINE' : 'OFFLINE'} ({s1.status})
                  </td>
                  <td className="py-3">
                    {s2.online ? 'ONLINE' : 'OFFLINE'} ({s2.status})
                  </td>
                  <td className="py-3 font-sans text-slate-400">--</td>
                </tr>
                <tr>
                  <td className="py-3 font-sans text-slate-300">Nhiệt độ không khí</td>
                  <td className="py-3 text-sky-300 font-bold">{s1.air_temp != null ? `${s1.air_temp.toFixed(1)}°C` : '--'}</td>
                  <td className="py-3 text-orange-300 font-bold">{s2.air_temp != null ? `${s2.air_temp.toFixed(1)}°C` : '--'}</td>
                  <td className="py-3 text-teal-300">{diff(s1.air_temp, s2.air_temp, '°C')}</td>
                </tr>
                <tr>
                  <td className="py-3 font-sans text-slate-300">Độ ẩm không khí</td>
                  <td className="py-3 text-sky-300 font-bold">{s1.air_hum != null ? `${s1.air_hum.toFixed(1)}%` : '--'}</td>
                  <td className="py-3 text-orange-300 font-bold">{s2.air_hum != null ? `${s2.air_hum.toFixed(1)}%` : '--'}</td>
                  <td className="py-3 text-teal-300">{diff(s1.air_hum, s2.air_hum, '%')}</td>
                </tr>
                <tr>
                  <td className="py-3 font-sans text-slate-300">Điểm đọng sương</td>
                  <td className="py-3">{s1.dew_point != null ? `${s1.dew_point.toFixed(1)}°C` : '--'}</td>
                  <td className="py-3">{s2.dew_point != null ? `${s2.dew_point.toFixed(1)}°C` : '--'}</td>
                  <td className="py-3 text-teal-300">{diff(s1.dew_point, s2.dew_point, '°C')}</td>
                </tr>
                <tr>
                  <td className="py-3 font-sans text-slate-300">Nhiệt độ que nước DS18B20</td>
                  <td className="py-3">{s1.probe_temp != null ? `${s1.probe_temp.toFixed(1)}°C` : '--'}</td>
                  <td className="py-3">{s2.probe_temp != null ? `${s2.probe_temp.toFixed(1)}°C` : '--'}</td>
                  <td className="py-3 text-teal-300">{diff(s1.probe_temp, s2.probe_temp, '°C')}</td>
                </tr>
                <tr>
                  <td className="py-3 font-sans text-slate-300">Chất lượng nước TDS</td>
                  <td className="py-3">{s1.tds != null ? `${s1.tds} ppm` : '--'}</td>
                  <td className="py-3">{s2.tds != null ? `${s2.tds} ppm` : '--'}</td>
                  <td className="py-3 text-teal-300">{diff(s1.tds, s2.tds, ' ppm')}</td>
                </tr>
                <tr>
                  <td className="py-3 font-sans text-slate-300">Độ tối MKE-S02</td>
                  <td className="py-3">{s1.light_pct ?? 0}%</td>
                  <td className="py-3">{s2.light_pct ?? 0}%</td>
                  <td className="py-3 text-teal-300">{diff(s1.light_pct, s2.light_pct, '%')}</td>
                </tr>
                <tr>
                  <td className="py-3 font-sans text-slate-300">Tín hiệu Wi-Fi (RSSI)</td>
                  <td className="py-3">{s1.rssi != null ? `${s1.rssi} dBm` : '--'}</td>
                  <td className="py-3">{s2.rssi != null ? `${s2.rssi} dBm` : '--'}</td>
                  <td className="py-3 text-teal-300">{diff(s1.rssi, s2.rssi, ' dBm')}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
};
