import React, { useMemo, useState } from 'react';
import { BarChart3 } from 'lucide-react';
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { useSession } from '../context/SessionContext';

export const ComparePage: React.FC = () => {
  const { stations } = useSession();
  const [id1, setId1] = useState<number>(() => stations[0]?.id || 0);
  const [id2, setId2] = useState<number>(() => stations[1]?.id || stations[0]?.id || 0);

  const s1 = stations.find((s) => s.id === id1) || stations[0];
  const s2 = stations.find((s) => s.id === id2) || stations[1] || stations[0];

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
          <p className="text-xs text-slate-400 mt-0.5">Đặt song song 2 trạm bất kỳ để đánh giá chênh lệch vi khí hậu</p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <select className="tg-input text-xs font-semibold" value={s1?.id} onChange={(e) => setId1(Number(e.target.value))}>
            {stations.map((s) => (
              <option key={s.id} value={s.id}>Trạm A: {s.name} ({s.device_code || s.id})</option>
            ))}
          </select>
          <span className="text-xs font-bold text-slate-500">VS</span>
          <select className="tg-input text-xs font-semibold" value={s2?.id} onChange={(e) => setId2(Number(e.target.value))}>
            {stations.map((s) => (
              <option key={s.id} value={s.id}>Trạm B: {s.name} ({s.device_code || s.id})</option>
            ))}
          </select>
        </div>
      </div>

      {s1 && s2 && (
        <>
          <div className="tg-card p-5">
            <h4 className="text-sm font-bold text-white mb-4">Biểu đồ So sánh Trực quan</h4>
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
                  <td className="py-3">{s1.online ? 'ONLINE' : 'OFFLINE'} ({s1.status})</td>
                  <td className="py-3">{s2.online ? 'ONLINE' : 'OFFLINE'} ({s2.status})</td>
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
