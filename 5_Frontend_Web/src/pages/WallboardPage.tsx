import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Droplets,
  Flame,
  Maximize2,
  Minimize2,
  Power,
  Radio,
  Square,
  Sun,
  Thermometer,
  Volume2,
  VolumeX,
  Waves,
  Wifi,
  X,
} from 'lucide-react';
import { useSession } from '../context/SessionContext';
import { api } from '../lib/api';
import { useVietnameseVoice } from '../lib/vietnameseVoice';
import { isEsp32Station, parseCoordinates } from '../types/models';

interface Props {
  open: boolean;
  onClose: () => void;
}

export const WallboardPage: React.FC<Props> = ({ open, onClose }) => {
  const { stations, lastSyncedAt, openAlertsCount, voiceAlertEnabled, toggleVoiceAlert } = useSession();
  const voice = useVietnameseVoice();
  const [clock, setClock] = useState(() => new Date());
  const [isFs, setIsFs] = useState(false);

  useEffect(() => {
    if (!open) return;
    const t = setInterval(() => setClock(new Date()), 1000);
    const onFsChange = () => setIsFs(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFsChange);
    return () => {
      clearInterval(t);
      document.removeEventListener('fullscreenchange', onFsChange);
    };
  }, [open]);

  if (!open) return null;

  const toggleFullscreen = async () => {
    try {
      if (!document.fullscreenElement) {
        await document.documentElement.requestFullscreen();
      } else {
        await document.exitFullscreen();
      }
    } catch {
      // ignore fullscreen error
    }
  };

  const onlineCount = stations.filter((s) => s.online).length;
  const hasDanger = stations.some((s) => s.status === 'DANGER' || (s.open_alerts || 0) > 0);

  return (
    <div className="fixed inset-0 z-50 bg-[#05080E] text-white flex flex-col overflow-y-auto">
      {/* Top Command Center Bar */}
      <div
        className={`px-6 py-4 border-b flex flex-wrap items-center justify-between gap-4 ${
          hasDanger ? 'bg-rose-950/50 border-rose-500/50' : 'bg-[#090F18] border-slate-800'
        }`}
      >
        <div className="flex items-center gap-4">
          <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-sky-400 to-teal-400 flex items-center justify-center text-[#04131D] font-black shadow-lg">
            <Radio className="w-6 h-6" />
          </div>
          <div>
            <div className="flex items-center gap-3">
              <h1 className="text-xl lg:text-2xl font-black tracking-tight text-white">
                THERMOGUARD OPERATIONS CENTER
              </h1>
              <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                LIVE · {lastSyncedAt || 'SYNC'}
              </span>
            </div>
            <p className="text-xs text-slate-400 mt-0.5">
              Trực tuyến: <strong className="text-emerald-300">{onlineCount}/{stations.length} trạm</strong> · Cảnh báo đang mở:{' '}
              <strong className={openAlertsCount > 0 ? 'text-rose-400' : 'text-slate-200'}>{openAlertsCount}</strong>
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <div className="text-right hidden sm:block pr-3 border-r border-slate-800">
            <div className="text-2xl font-black font-mono-num text-sky-300 leading-none">
              {clock.toLocaleTimeString('vi-VN', { hour12: false })}
            </div>
            <div className="text-xs text-slate-400 mt-1">
              {clock.toLocaleDateString('vi-VN', { weekday: 'long', day: '2-digit', month: '2-digit', year: 'numeric' })}
            </div>
          </div>

          <button
            onClick={toggleVoiceAlert}
            title="Bật/tắt âm thanh & giọng nói cảnh báo"
            className={`px-3 py-2 rounded-xl border text-xs font-bold flex items-center gap-1.5 cursor-pointer ${
              voiceAlertEnabled
                ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                : 'bg-slate-900 border-slate-700 text-slate-400'
            }`}
          >
            {voiceAlertEnabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
            {voiceAlertEnabled ? 'Âm báo: BẬT' : 'Âm báo: TẮT'}
          </button>

          <button
            onClick={async () => {
              if ((voice.isSpeaking || voice.isLoading) && voice.activeId === 'wallboard-brief') {
                voice.stop();
                return;
              }
              try {
                const brief = await api.getAiBriefing();
                void voice.speak(brief.spoken_text, { id: 'wallboard-brief' });
              } catch {
                const s0 = stations[0];
                void voice.speak(
                  s0
                    ? `Báo cáo phòng điều hành ThermoGuard. ${s0.name} hiện có nhiệt độ ${s0.air_temp?.toFixed(1) ?? ''} độ C, độ ẩm ${s0.air_hum?.toFixed(0) ?? ''} phần trăm.`
                    : 'Hệ thống phòng điều hành ThermoGuard đang hoạt động ổn định.',
                  { id: 'wallboard-brief' }
                );
              }
            }}
            className="px-3 py-2 rounded-xl bg-amber-400/15 border border-amber-400/40 text-amber-300 text-xs font-bold flex items-center gap-1.5 hover:bg-amber-400/25 cursor-pointer"
          >
            {(voice.isSpeaking || voice.isLoading) && voice.activeId === 'wallboard-brief' ? (
              <>
                <Square className="w-3.5 h-3.5 fill-current" /> Dừng đọc TTS
              </>
            ) : (
              <>
                <Volume2 className="w-4 h-4" /> Đọc Bản tin Tiếng Việt
              </>
            )}
          </button>

          <button
            onClick={toggleFullscreen}
            className="p-2.5 rounded-xl bg-slate-900 border border-slate-700 text-sky-300 hover:border-sky-400 cursor-pointer"
            title="Phóng to toàn màn hình"
          >
            {isFs ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
          </button>

          <button
            onClick={() => {
              if (document.fullscreenElement) {
                document.exitFullscreen().catch(() => {});
              }
              onClose();
            }}
            className="px-3.5 py-2 rounded-xl bg-rose-500/20 border border-rose-500/45 text-rose-200 text-xs font-bold flex items-center gap-1.5 hover:bg-rose-500/30 cursor-pointer"
          >
            <X className="w-4 h-4" /> Thoát TV Mode
          </button>
        </div>
      </div>

      {/* Main Wallboard Grid */}
      <div className="flex-1 p-6 grid lg:grid-cols-2 gap-6 items-stretch">
        {stations.map((s) => {
          const esp = isEsp32Station(s);
          const geo = parseCoordinates(s.location);
          const danger = s.status === 'DANGER' || (s.open_alerts || 0) > 0;
          const warn = s.status === 'WARNING';

          return (
            <div
              key={s.id}
              className={`rounded-3xl p-6 border-2 flex flex-col justify-between transition ${
                danger
                  ? 'bg-gradient-to-br from-rose-950/60 via-[#0E1520] to-[#090E16] border-rose-500 shadow-[0_0_40px_rgba(244,63,94,0.28)]'
                  : warn
                  ? 'bg-gradient-to-br from-amber-950/40 via-[#0E1520] to-[#090E16] border-amber-400/70'
                  : 'bg-gradient-to-br from-[#0F1926] via-[#0B121C] to-[#080D14] border-slate-800'
              }`}
            >
              {/* Station Header */}
              <div className="flex items-start justify-between gap-4">
                <div>
                  <div className="flex items-center gap-3 flex-wrap">
                    <h2 className="text-3xl font-black tracking-tight text-white">{s.name}</h2>
                    <span className="px-3 py-1 rounded-lg bg-slate-800 text-sky-300 font-mono-num text-sm font-bold">
                      {s.device_code || 'NODE'}
                    </span>
                    <span
                      className={`px-3 py-1 rounded-full text-xs font-black uppercase border ${
                        !s.online
                          ? 'bg-slate-800 text-slate-400 border-slate-700'
                          : danger
                          ? 'bg-rose-500 text-white border-rose-400 animate-pulse'
                          : warn
                          ? 'bg-amber-400 text-[#04131D] border-amber-300'
                          : 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                      }`}
                    >
                      {!s.online ? 'OFFLINE' : danger ? 'NGUY HIỂM' : warn ? 'CẢNH BÁO' : 'ỔN ĐỊNH'}
                    </span>
                  </div>
                  <div className="text-sm text-slate-400 mt-1.5">{geo.address}</div>
                </div>

                <div className="text-right font-mono-num">
                  <div className="text-sm text-emerald-300 flex items-center justify-end gap-1.5">
                    <Wifi className="w-4 h-4" /> {s.rssi != null ? `${s.rssi} dBm` : '--'}
                  </div>
                  <div className="text-xs text-slate-400 mt-1">{s.last_seen || '--'}</div>
                </div>
              </div>

              {/* Giant Sensor Readouts */}
              <div className={`grid ${esp ? 'grid-cols-3' : 'grid-cols-2 sm:grid-cols-3'} gap-4 my-6`}>
                <div className="p-5 rounded-2xl bg-[#0B121C]/90 border border-sky-500/30">
                  <div className="flex items-center gap-2 text-xs font-bold uppercase text-sky-300">
                    <Thermometer className="w-4 h-4" /> Nhiệt độ KK
                  </div>
                  <div className="mt-2 text-4xl xl:text-5xl font-black font-mono-num text-white">
                    {s.air_temp != null ? `${s.air_temp.toFixed(1)}°` : '--'}
                  </div>
                  <div className="text-xs text-slate-400 mt-1">Ngưỡng ≤ {s.air_temp_max}°C</div>
                </div>

                <div className="p-5 rounded-2xl bg-[#0B121C]/90 border border-violet-500/30">
                  <div className="flex items-center gap-2 text-xs font-bold uppercase text-violet-300">
                    <Droplets className="w-4 h-4" /> Độ ẩm KK
                  </div>
                  <div className="mt-2 text-4xl xl:text-5xl font-black font-mono-num text-white">
                    {s.air_hum != null ? `${s.air_hum.toFixed(1)}%` : '--'}
                  </div>
                  <div className="text-xs text-slate-400 mt-1">Ngưỡng ≤ {s.air_hum_max}%</div>
                </div>

                <div className="p-5 rounded-2xl bg-[#0B121C]/90 border border-teal-500/30">
                  <div className="flex items-center gap-2 text-xs font-bold uppercase text-teal-300">
                    <Waves className="w-4 h-4" /> Điểm sương
                  </div>
                  <div className="mt-2 text-4xl xl:text-5xl font-black font-mono-num text-white">
                    {s.dew_point != null ? `${s.dew_point.toFixed(1)}°` : '--'}
                  </div>
                  <div className="text-xs text-slate-400 mt-1">Chống ngưng tụ</div>
                </div>

                {!esp && (
                  <>
                    <div className="p-5 rounded-2xl bg-[#0B121C]/90 border border-orange-500/30">
                      <div className="flex items-center gap-2 text-xs font-bold uppercase text-orange-300">
                        <Flame className="w-4 h-4" /> Nước DS18B20
                      </div>
                      <div className="mt-2 text-4xl xl:text-5xl font-black font-mono-num text-white">
                        {s.probe_temp != null ? `${s.probe_temp.toFixed(1)}°` : '--'}
                      </div>
                      <div className="text-xs text-slate-400 mt-1">Đầu dò chống nước</div>
                    </div>

                    <div className="p-5 rounded-2xl bg-[#0B121C]/90 border border-cyan-500/30">
                      <div className="flex items-center gap-2 text-xs font-bold uppercase text-cyan-300">
                        <Waves className="w-4 h-4" /> Độ sạch TDS
                      </div>
                      <div className="mt-2 text-4xl xl:text-5xl font-black font-mono-num text-white">
                        {s.tds != null ? `${s.tds}` : '--'}
                        <span className="text-lg font-bold text-cyan-300 ml-1">ppm</span>
                      </div>
                      <div className="text-xs text-cyan-300 mt-1">{s.water_quality || `≤ ${s.tds_max ?? 300} ppm`}</div>
                    </div>

                    <div className="p-5 rounded-2xl bg-[#0B121C]/90 border border-amber-500/30">
                      <div className="flex items-center gap-2 text-xs font-bold uppercase text-amber-300">
                        <Sun className="w-4 h-4" /> Độ tối MKE-S02
                      </div>
                      <div className="mt-2 text-4xl xl:text-5xl font-black font-mono-num text-white">
                        {s.light_pct ?? 0}%
                      </div>
                      <div className="text-xs text-slate-400 mt-1">
                        {(s.light_pct ?? 0) >= 55 ? 'Trời tối · Đèn sáng' : 'Đủ sáng'}
                      </div>
                    </div>
                  </>
                )}
              </div>

              {/* Footer Status Strip */}
              <div className="pt-4 border-t border-slate-800 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 text-base font-bold">
                  <Power className={`w-5 h-5 ${s.relay_state ? 'text-emerald-400' : 'text-slate-500'}`} />
                  <span>{s.relay_label}:</span>
                  <span className={s.relay_state ? 'text-emerald-400' : 'text-slate-400'}>
                    {s.relay_state ? 'ĐANG BẬT' : 'ĐANG TẮT'} ({s.relay_mode})
                  </span>
                </div>
                {danger && (
                  <div className="flex items-center gap-1.5 text-sm font-bold text-rose-300">
                    <AlertTriangle className="w-4 h-4" /> {s.open_alerts || 1} cảnh báo cần chú ý!
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
