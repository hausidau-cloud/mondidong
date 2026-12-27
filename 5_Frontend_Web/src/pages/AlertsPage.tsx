import React, { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, Check, CheckCheck, RefreshCw, ShieldAlert, Square, Volume2 } from 'lucide-react';
import { api } from '../lib/api';
import { useVietnameseVoice } from '../lib/vietnameseVoice';
import { useSession } from '../context/SessionContext';
import type { AlertPage } from '../types/models';

export const AlertsPage: React.FC = () => {
  const { refreshStations, toast } = useSession();
  const voice = useVietnameseVoice();
  const [stateFilter, setStateFilter] = useState<'open' | 'resolved' | 'all'>('open');
  const [levelFilter, setLevelFilter] = useState<string>('');
  const [data, setData] = useState<AlertPage | null>(null);
  const [loading, setLoading] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.getAlerts({ state: stateFilter, level: levelFilter, limit: 50 });
      setData(res);
    } catch (e: any) {
      toast(e?.message || 'Không tải được cảnh báo', 'error');
    } finally {
      setLoading(false);
    }
  }, [stateFilter, levelFilter, toast]);

  useEffect(() => {
    load();
    const t = setInterval(load, 6000);
    return () => clearInterval(t);
  }, [load]);

  const handleAck = async (id: number) => {
    await api.ackAlert(id);
    toast('Đã xác nhận cảnh báo (đồng bộ App & Cloud)', 'success');
    load();
    refreshStations(true);
  };

  const handleResolve = async (id: number) => {
    await api.resolveAlert(id);
    toast('Đã đánh dấu xử lý xong sự cố!', 'success');
    load();
    refreshStations(true);
  };

  const handleAckAll = async () => {
    await api.ackAllAlerts();
    toast('Đã xác nhận toàn bộ cảnh báo đang mở!', 'success');
    load();
    refreshStations(true);
  };

  return (
    <div className="space-y-5">
      {/* Stats */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="tg-card p-4">
          <div className="text-xs text-slate-400">Đang mở</div>
          <div className="text-2xl font-extrabold font-mono-num text-amber-300 mt-1">{data?.counts?.open_total ?? 0}</div>
        </div>
        <div className="tg-card p-4">
          <div className="text-xs text-slate-400">Nguy hiểm (DANGER)</div>
          <div className="text-2xl font-extrabold font-mono-num text-rose-400 mt-1">{data?.counts?.open_danger ?? 0}</div>
        </div>
        <div className="tg-card p-4">
          <div className="text-xs text-slate-400">Chưa xác nhận</div>
          <div className="text-2xl font-extrabold font-mono-num text-sky-300 mt-1">{data?.counts?.unack ?? 0}</div>
        </div>
        <div className="tg-card p-4">
          <div className="text-xs text-slate-400">Trong 24 giờ qua</div>
          <div className="text-2xl font-extrabold font-mono-num text-white mt-1">{data?.counts?.last24h ?? 0}</div>
        </div>
      </div>

      {/* Filters */}
      <div className="tg-card p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          {([
            { k: 'open', l: 'Đang mở' },
            { k: 'resolved', l: 'Đã xử lý' },
            { k: 'all', l: 'Tất cả' },
          ] as const).map((item) => (
            <button
              key={item.k}
              onClick={() => setStateFilter(item.k)}
              className={`px-3.5 py-1.5 rounded-xl text-xs font-bold cursor-pointer ${
                stateFilter === item.k ? 'bg-sky-500 text-[#04131D]' : 'bg-[#141C26] text-slate-400 hover:text-white'
              }`}
            >
              {item.l}
            </button>
          ))}

          <select
            className="tg-input text-xs py-1.5"
            value={levelFilter}
            onChange={(e) => setLevelFilter(e.target.value)}
          >
            <option value="">Mọi mức độ</option>
            <option value="DANGER">Chỉ DANGER</option>
            <option value="WARNING">Chỉ WARNING</option>
          </select>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              if ((voice.isSpeaking || voice.isLoading) && voice.activeId === 'alerts-readout') {
                voice.stop();
                return;
              }
              const openRows = (data?.rows || []).filter((r) => !r.is_resolved);
              const text =
                openRows.length === 0
                  ? 'Trung tâm cảnh báo ThermoGuard xác nhận: Hiện không có cảnh báo sự cố nào đang mở. Tất cả các trạm đều hoạt động trong ngưỡng an toàn.'
                  : `Hiện có ${openRows.length} cảnh báo cần chú ý. ` +
                    openRows
                      .slice(0, 3)
                      .map((r) => `${r.device_name}: ${r.message}`)
                      .join('. ');
              void voice.speak(text, { id: 'alerts-readout' });
            }}
            className="px-3.5 py-2 rounded-xl bg-sky-500/15 border border-sky-400/35 text-sky-300 text-xs font-bold flex items-center gap-1.5 hover:bg-sky-500/25 cursor-pointer"
          >
            {(voice.isSpeaking || voice.isLoading) && voice.activeId === 'alerts-readout' ? (
              <>
                <Square className="w-3.5 h-3.5 fill-current" /> Dừng đọc
              </>
            ) : (
              <>
                <Volume2 className="w-4 h-4" /> Đọc cảnh báo TV
              </>
            )}
          </button>
          <button
            onClick={handleAckAll}
            className="px-3.5 py-2 rounded-xl bg-emerald-500/15 border border-emerald-500/35 text-emerald-300 text-xs font-bold flex items-center gap-1.5 hover:bg-emerald-500/25 cursor-pointer"
          >
            <CheckCheck className="w-4 h-4" /> Xác nhận tất cả
          </button>
          <button
            onClick={load}
            className="p-2 rounded-xl bg-[#141C26] text-slate-300 hover:text-sky-300 cursor-pointer"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {/* Alert Rows */}
      <div className="space-y-3">
        {(data?.rows || []).map((a) => {
          const isDanger = a.level?.toUpperCase() === 'DANGER';
          const resolved = a.is_resolved === true || a.is_resolved === 1;
          return (
            <div
              key={a.id}
              className={`tg-card p-4 flex flex-wrap items-center justify-between gap-4 border ${
                resolved
                  ? 'border-slate-800 opacity-75'
                  : isDanger
                  ? 'border-rose-500/40 bg-rose-950/15'
                  : 'border-amber-500/35 bg-amber-950/10'
              }`}
            >
              <div className="flex items-start gap-3.5 min-w-0 flex-1">
                <div
                  className={`p-2.5 rounded-xl shrink-0 ${
                    isDanger ? 'bg-rose-500/20 text-rose-400' : 'bg-amber-500/20 text-amber-300'
                  }`}
                >
                  {isDanger ? <ShieldAlert className="w-5 h-5" /> : <AlertTriangle className="w-5 h-5" />}
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-bold text-sm text-white">{a.device_name || `Thiết bị #${a.device_id}`}</span>
                    <span className="text-[11px] font-mono-num px-2 py-0.5 rounded bg-slate-800 text-sky-300">{a.device_code}</span>
                    <span
                      className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                        isDanger ? 'bg-rose-500/20 text-rose-300' : 'bg-amber-500/20 text-amber-300'
                      }`}
                    >
                      {a.level}
                    </span>
                    {resolved && (
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300">
                        ĐÃ XỬ LÝ
                      </span>
                    )}
                  </div>
                  <p className="text-sm text-slate-200 mt-1">{a.message}</p>
                  <div className="text-[11px] text-slate-400 mt-1 font-mono-num">
                    Thời gian: {a.created_at || '--'}
                    {a.acknowledged_at ? ` · Xác nhận bởi ${a.ack_name || 'Admin'} lúc ${a.acknowledged_at}` : ''}
                  </div>
                </div>
              </div>

              {!resolved && (
                <div className="flex items-center gap-2 shrink-0">
                  {!a.acknowledged_at && (
                    <button
                      onClick={() => handleAck(a.id)}
                      className="px-3 py-1.5 rounded-lg bg-sky-500/15 border border-sky-400/35 text-sky-300 text-xs font-bold flex items-center gap-1 hover:bg-sky-500/25 cursor-pointer"
                    >
                      <Check className="w-3.5 h-3.5" /> Xác nhận
                    </button>
                  )}
                  <button
                    onClick={() => handleResolve(a.id)}
                    className="px-3 py-1.5 rounded-lg bg-emerald-500 text-[#04131D] text-xs font-bold hover:bg-emerald-400 cursor-pointer"
                  >
                    Đã xử lý
                  </button>
                </div>
              )}
            </div>
          );
        })}

        {(!data || data.rows.length === 0) && (
          <div className="tg-card p-12 text-center text-sm text-slate-400">
            Không có cảnh báo nào trong danh mục này. Hệ thống đang hoạt động an toàn!
          </div>
        )}
      </div>
    </div>
  );
};
