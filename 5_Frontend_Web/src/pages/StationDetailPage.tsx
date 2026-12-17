import React, { useEffect, useState } from 'react';
import {
  Activity,
  ArrowLeft,
  Bot,
  FileText,
  MapPin,
  Mic,
  QrCode,
  Settings,
  Sliders,
} from 'lucide-react';
import { QrStationModal } from '../components/QrStationModal';
import { api } from '../lib/api';
import { useSession } from '../context/SessionContext';
import { parseCoordinates } from '../types/models';
import type { Station } from '../types/models';
import { OverviewTab } from './station/OverviewTab';
import { ControlTab } from './station/ControlTab';
import { AiTab } from './station/AiTab';
import { ConfigTab, LogsReportsTab } from './station/ConfigLogsTabs';

interface Props {
  stationId: number;
  onBack: () => void;
  onOpenVoice: (station: Station) => void;
}

type TabKey = 'overview' | 'control' | 'ai' | 'config' | 'logs';

export const StationDetailPage: React.FC<Props> = ({ stationId, onBack, onOpenVoice }) => {
  const { stations } = useSession();
  const [detail, setDetail] = useState<Station | null>(
    () => stations.find((s) => s.id === stationId) || null
  );
  const [tab, setTab] = useState<TabKey>('overview');
  const [showQr, setShowQr] = useState(false);

  useEffect(() => {
    let active = true;
    const loadDetail = async () => {
      try {
        const s = await api.getStation(stationId);
        if (active) setDetail(s);
      } catch {
        const fallback = stations.find((x) => x.id === stationId);
        if (active && fallback) setDetail(fallback);
      }
    };
    loadDetail();
    const timer = setInterval(loadDetail, 3000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [stationId]);

  const station = detail || stations.find((s) => s.id === stationId);

  if (!station) {
    return (
      <div className="tg-card p-10 text-center">
        <p className="text-slate-400 text-sm">Đang tải dữ liệu chi tiết trạm #{stationId}...</p>
        <button onClick={onBack} className="mt-4 px-4 py-2 rounded-xl bg-sky-500 text-[#04131D] text-xs font-bold">
          Quay lại Hub
        </button>
      </div>
    );
  }

  const geo = parseCoordinates(station.location);

  const tabs: { key: TabKey; label: string; icon: React.ComponentType<any> }[] = [
    { key: 'overview', label: 'Tổng quan & Biểu đồ', icon: Activity },
    { key: 'control', label: 'Điều khiển & IFTTT', icon: Sliders },
    { key: 'ai', label: 'AI Chẩn đoán & Gemini', icon: Bot },
    { key: 'config', label: 'Ngưỡng & Bảo mật', icon: Settings },
    { key: 'logs', label: 'Nhật ký & Biên bản A4', icon: FileText },
  ];

  return (
    <div className="space-y-5">
      {/* Station Banner */}
      <div className="tg-card p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3.5 min-w-0">
          <button
            onClick={onBack}
            className="p-2.5 rounded-xl bg-[#141C26] border border-slate-700/70 text-slate-300 hover:text-white hover:border-sky-400/50 transition cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <div className="min-w-0">
            <div className="flex items-center gap-2.5 flex-wrap">
              <h3 className="text-xl font-extrabold text-white truncate">{station.name}</h3>
              <span className="px-2.5 py-0.5 rounded-md bg-slate-800 text-sky-300 font-mono-num text-xs font-bold">
                {station.device_code || 'NODE'}
              </span>
              <span
                className={`px-2.5 py-0.5 rounded-full text-xs font-bold border ${
                  station.online
                    ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40'
                    : 'bg-slate-700/50 text-slate-300 border-slate-600'
                }`}
              >
                {station.online ? station.status : 'OFFLINE'}
              </span>
            </div>
            <div className="flex items-center gap-2 text-xs text-slate-400 mt-1">
              <MapPin className="w-3.5 h-3.5 text-sky-400 shrink-0" />
              <span className="truncate">{geo.address}</span>
              <span className="text-slate-600">·</span>
              <span className="font-mono-num">{station.last_seen || 'Chưa cập nhật'}</span>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => setShowQr(true)}
            className="px-3.5 py-2 rounded-xl bg-[#141C26] border border-slate-700 text-sky-300 text-xs font-bold flex items-center gap-1.5 hover:border-sky-400 cursor-pointer"
          >
            <QrCode className="w-4 h-4" />
            Mã QR trạm
          </button>
          <button
            onClick={() => onOpenVoice(station)}
            className="px-4 py-2 rounded-xl bg-gradient-to-r from-sky-500/20 to-teal-500/20 border border-sky-400/40 text-sky-200 text-xs font-bold flex items-center gap-2 hover:from-sky-500/30 hover:to-teal-500/30 cursor-pointer"
          >
            <Mic className="w-4 h-4 text-sky-300" />
            Ra lệnh Giọng nói cho trạm này
          </button>
        </div>
      </div>

      {/* Tabs Navigation */}
      <div className="flex gap-2 overflow-x-auto pb-1">
        {tabs.map((t) => {
          const Icon = t.icon;
          const active = tab === t.key;
          return (
            <button
              key={t.key}
              onClick={() => setTab(t.key)}
              className={`px-4 py-2.5 rounded-xl text-xs font-bold flex items-center gap-2 whitespace-nowrap border transition cursor-pointer ${
                active
                  ? 'bg-sky-500 text-[#04131D] border-sky-400 shadow-lg shadow-sky-500/20'
                  : 'bg-[#0F151D] text-slate-400 border-slate-800 hover:text-white hover:border-slate-600'
              }`}
            >
              <Icon className="w-4 h-4" />
              {t.label}
            </button>
          );
        })}
      </div>

      {/* Tab Body */}
      {tab === 'overview' && <OverviewTab station={station} />}
      {tab === 'control' && <ControlTab station={station} />}
      {tab === 'ai' && <AiTab station={station} />}
      {tab === 'config' && <ConfigTab station={station} />}
      {tab === 'logs' && <LogsReportsTab station={station} />}

      <QrStationModal station={showQr ? station : null} onClose={() => setShowQr(false)} />
    </div>
  );
};
