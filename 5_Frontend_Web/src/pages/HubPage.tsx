import React, { useEffect, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  Bot,
  CloudSun,
  Droplets,
  Flame,
  KeyRound,
  MapPin,
  Moon,
  Pencil,
  Plus,
  Power,
  QrCode,
  Radio,
  Sparkles,
  Square,
  Sun,
  Thermometer,
  Trash2,
  Volume2,
  Waves,
  Wifi,
  WifiOff,
  Wind,
  X,
} from 'lucide-react';
import { Line, LineChart, ResponsiveContainer } from 'recharts';
import { useSession } from '../context/SessionContext';
import { api } from '../lib/api';
import { useVietnameseVoice } from '../lib/vietnameseVoice';
import { isEsp32Station, parseCoordinates } from '../types/models';
import type { AiBriefing, Station, SystemAiOverview, WeatherInfo } from '../types/models';
import { QrStationModal } from '../components/QrStationModal';
import { RichMarkdown } from '../components/RichMarkdown';

interface HubPageProps {
  onSelectStation: (station: Station) => void;
  onOpenAiDrawer?: () => void;
}

export const HubPage: React.FC<HubPageProps> = ({ onSelectStation, onOpenAiDrawer }) => {
  const { stations, isAdmin, refreshStations, toast } = useSession();
  const voice = useVietnameseVoice();
  const [aiOverview, setAiOverview] = useState<SystemAiOverview | null>(null);
  const [briefing, setBriefing] = useState<AiBriefing | null>(null);
  const [loadingBrief, setLoadingBrief] = useState(false);
  const [weather, setWeather] = useState<WeatherInfo | null>(null);
  const [showCreate, setShowCreate] = useState(false);
  const [showJoin, setShowJoin] = useState(false);
  const [qrStation, setQrStation] = useState<Station | null>(null);
  const [editStation, setEditStation] = useState<Station | null>(null);

  const [newName, setNewName] = useState('');
  const [newLoc, setNewLoc] = useState('');
  const [newRelay, setNewRelay] = useState('Hệ thống Phun sương / Rơ-le 5V');
  const [newDesc, setNewDesc] = useState('');

  const [editName, setEditName] = useState('');
  const [editLoc, setEditLoc] = useState('');
  const [editRelay, setEditRelay] = useState('');
  const [editDesc, setEditDesc] = useState('');

  const [joinCode, setJoinCode] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api.getSystemAiOverview().then(setAiOverview).catch(() => {});
  }, [stations.length]);

  const primaryStId = stations[0]?.id;
  useEffect(() => {
    if (!stations[0]) return;
    let active = true;
    api.getWeather(stations[0]).then((w) => {
      if (active && w) setWeather(w);
    });
    return () => {
      active = false;
    };
  }, [primaryStId]);

  const onlineCount = stations.filter((s) => s.online).length;
  const openAlerts = stations.reduce((acc, s) => acc + (s.open_alerts || 0), 0);

  const handleQuickRelay = async (e: React.MouseEvent, s: Station, mode: 'AUTO' | 'ON' | 'OFF') => {
    e.stopPropagation();
    try {
      await api.setRelayMode(s.device_id ?? s.id, mode);
      toast(`Đã gửi lệnh Rơ-le ${mode} xuống ${s.name}`, 'success');
      refreshStations(true);
    } catch (err: any) {
      toast(err?.message || 'Lỗi điều khiển rơ-le', 'error');
    }
  };

  const openEditModal = (e: React.MouseEvent, s: Station) => {
    e.stopPropagation();
    setEditStation(s);
    setEditName(s.name || '');
    setEditLoc(s.location || '');
    setEditRelay(s.relay_label || 'Rơ-le 5V');
    setEditDesc(s.description || '');
  };

  const handleUpdateStation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editStation || !editName.trim()) return;
    setBusy(true);
    try {
      const stId = editStation.station_id ?? editStation.id;
      await api.updateStation(stId, {
        name: editName.trim(),
        location: editLoc.trim(),
        relay_label: editRelay.trim(),
        description: editDesc.trim(),
      });
      toast(`Đã cập nhật thông tin trạm "${editName.trim()}"!`, 'success');
      setEditStation(null);
      refreshStations(false);
    } catch (err: any) {
      toast(err?.message || 'Lỗi cập nhật trạm', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteStation = async (e: React.MouseEvent, s: Station) => {
    e.stopPropagation();
    const stId = s.station_id ?? s.id;
    if (!confirm(`Bạn chắc chắn muốn xóa trạm "${s.name}" khỏi hệ thống?`)) return;
    try {
      await api.deleteStation(stId);
      toast(`Đã xóa trạm "${s.name}".`, 'info');
      refreshStations(false);
    } catch (err: any) {
      toast(err?.message || 'Không xóa được trạm', 'error');
    }
  };

  const handleCreateStation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) return;
    setBusy(true);
    try {
      await api.createStation({
        name: newName.trim(),
        location: newLoc.trim() || 'Phòng Lab IoT (10.8220, 106.6257)',
        relay_label: newRelay.trim() || 'Rơ-le 5V',
        description: newDesc.trim() || 'Trạm giám sát môi trường IoT',
      });
      toast(`Đã tạo trạm "${newName.trim()}" thành công!`, 'success');
      setShowCreate(false);
      setNewName('');
      setNewLoc('');
      setNewDesc('');
      refreshStations(false);
    } catch (err: any) {
      toast(err?.message || 'Không tạo được trạm', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleJoinStation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!joinCode.trim()) return;
    setBusy(true);
    try {
      await api.joinStation(joinCode.trim());
      toast('Tham gia giám sát trạm thành công!', 'success');
      setShowJoin(false);
      setJoinCode('');
      refreshStations(false);
    } catch (err: any) {
      toast(err?.message || 'Mã mời không hợp lệ', 'error');
    } finally {
      setBusy(false);
    }
  };

  const statusBadge = (s: Station) => {
    if (!s.online || s.status === 'OFFLINE') {
      return { text: 'OFFLINE', cls: 'bg-slate-700/50 text-slate-300 border-slate-600/50' };
    }
    if (s.status === 'DANGER') {
      return { text: 'NGUY HIỂM', cls: 'bg-rose-500/15 text-rose-300 border-rose-500/40' };
    }
    if (s.status === 'WARNING') {
      return { text: 'CẢNH BÁO', cls: 'bg-amber-500/15 text-amber-300 border-amber-500/40' };
    }
    return { text: 'ỔN ĐỊNH', cls: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40' };
  };

  return (
    <div className="space-y-6">
      {/* Top KPI Stats */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="tg-card p-5">
          <div className="flex items-center justify-between text-slate-400 text-xs font-semibold uppercase">
            <span>Tổng trạm giám sát</span>
            <Radio className="w-4 h-4 text-sky-400" />
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-3xl font-extrabold font-mono-num text-white">{stations.length}</span>
            <span className="text-xs text-slate-400">trạm IoT</span>
          </div>
        </div>

        <div className="tg-card p-5">
          <div className="flex items-center justify-between text-slate-400 text-xs font-semibold uppercase">
            <span>Đang trực tuyến</span>
            <Wifi className="w-4 h-4 text-emerald-400" />
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-3xl font-extrabold font-mono-num text-emerald-400">{onlineCount}</span>
            <span className="text-xs text-slate-400">/ {stations.length} online</span>
          </div>
        </div>

        <div className="tg-card p-5">
          <div className="flex items-center justify-between text-slate-400 text-xs font-semibold uppercase">
            <span>Cảnh báo đang mở</span>
            <AlertTriangle className={`w-4 h-4 ${openAlerts > 0 ? 'text-rose-400' : 'text-slate-500'}`} />
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className={`text-3xl font-extrabold font-mono-num ${openAlerts > 0 ? 'text-rose-400' : 'text-white'}`}>
              {openAlerts}
            </span>
            <span className="text-xs text-slate-400">sự cố</span>
          </div>
        </div>

        <div className="tg-card p-5">
          <div className="flex items-center justify-between text-slate-400 text-xs font-semibold uppercase">
            <span>AI Health Score</span>
            <Activity className="w-4 h-4 text-teal-400" />
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-3xl font-extrabold font-mono-num text-teal-400">
              {aiOverview ? Math.round(aiOverview.system_health_score) : '--'}
            </span>
            <span className="text-xs text-slate-400">/ 100 · {aiOverview?.status_grade || 'Live'}</span>
          </div>
        </div>
      </div>

      {/* Live GPS Weather Banner synced with HubScreen Flutter */}
      {weather && (
        <div className="tg-card p-5 bg-gradient-to-r from-[#0E1A2B] via-[#101926] to-[#0D1A21] border-sky-400/25">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3.5 min-w-0">
              <div
                className={`w-12 h-12 rounded-2xl border flex items-center justify-center shrink-0 ${
                  weather.current.is_day
                    ? 'bg-amber-400/15 border-amber-400/35 text-amber-300'
                    : 'bg-indigo-500/20 border-indigo-400/35 text-indigo-300'
                }`}
              >
                {weather.current.is_day ? <CloudSun className="w-7 h-7" /> : <Moon className="w-6 h-6" />}
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-sm font-extrabold text-white">{weather.location_name}</span>
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                    GPS LIVE · {weather.current.is_day ? 'BAN NGÀY' : 'BAN ĐÊM'}
                  </span>
                  <span className="text-[11px] text-slate-400 font-mono-num">
                    ({weather.lat.toFixed(4)}, {weather.lon.toFixed(4)})
                  </span>
                </div>
                <p className="text-xs text-slate-300 mt-1 truncate">
                  {weather.comparison?.advice || `${weather.current.condition} · Nguồn ${weather.source}`}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-5 text-xs">
              <div>
                <div className="text-slate-400">Ngoài trời</div>
                <div className="text-2xl font-extrabold font-mono-num text-amber-300">
                  {weather.current.temp.toFixed(1)}°C
                </div>
                <div className="text-[11px] text-slate-400">Cảm nhận {weather.current.feels_like.toFixed(1)}°C</div>
              </div>
              <div>
                <div className="text-slate-400">Ẩm / Sương</div>
                <div className="text-sm font-bold font-mono-num text-sky-300">{weather.current.humidity}%</div>
                <div className="text-[11px] text-teal-300 font-mono-num">Sương {weather.current.dew_point.toFixed(1)}°C</div>
              </div>
              <div>
                <div className="text-slate-400">Gió / Áp suất</div>
                <div className="text-sm font-bold font-mono-num text-slate-200 flex items-center gap-1">
                  <Wind className="w-3.5 h-3.5 text-sky-400" /> {weather.current.wind_kmh} km/h
                </div>
                <div className="text-[11px] text-slate-400 font-mono-num">
                  {Math.round(weather.current.pressure_hpa)} hPa · UV {weather.current.uv_index}
                </div>
              </div>
              {weather.forecast && weather.forecast.length > 0 && (
                <div className="hidden xl:flex items-center gap-2 pl-3 border-l border-slate-800">
                  {weather.forecast.slice(0, 4).map((d) => (
                    <div key={d.date} className="px-2.5 py-1.5 rounded-xl bg-[#0B111A]/85 border border-slate-800 text-center">
                      <div className="text-[10px] text-slate-400 font-mono-num">{d.date.slice(5)}</div>
                      <div className="text-xs font-bold font-mono-num text-white mt-0.5">
                        {Math.round(d.min_temp)}°–{Math.round(d.max_temp)}°
                      </div>
                      <div className="text-[10px] text-sky-400">💧{d.rain_prob}%</div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Action bar */}
      <div className="tg-card p-4 bg-gradient-to-r from-[#0E1726] via-[#101925] to-[#0D1821] border-indigo-400/25 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-start gap-3 min-w-0 flex-1">
          <div className="w-10 h-10 rounded-xl bg-indigo-500/20 border border-indigo-400/35 flex items-center justify-center text-sky-300 shrink-0">
            <Sparkles className="w-5 h-5" />
          </div>
          <div className="min-w-0 flex-1">
            <div className="text-xs font-extrabold uppercase tracking-wider text-sky-300 flex items-center gap-2">
              <span>Bản tin Điều hành AI & Giọng đọc Tiếng Việt</span>
              <span className="px-2 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-500/30 text-[10px] text-emerald-300">
                LIVE CO-PILOT
              </span>
            </div>
            {briefing ? (
              <RichMarkdown content={briefing.markdown} className="text-xs text-slate-200 mt-1.5 leading-relaxed" />
            ) : (
              <p className="text-xs text-slate-300 mt-1 leading-relaxed">
                Hệ thống AI đang theo dõi trực tiếp <strong>{onlineCount}/{stations.length} trạm</strong> (Pico 2 W & ESP32). Bấm{' '}
                <strong>Phát Bản tin Tiếng Việt</strong> để nghe đọc báo cáo tổng hợp trực tiếp hoặc mở <strong>AI Co-Pilot</strong> để hỏi đáp.
              </p>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            disabled={loadingBrief}
            onClick={async () => {
              if ((voice.isSpeaking || voice.isLoading) && voice.activeId === 'hub-briefing') {
                voice.stop();
                return;
              }
              setLoadingBrief(true);
              try {
                const b = await api.getAiBriefing();
                setBriefing(b);
                void voice.speak(b.spoken_text, { id: 'hub-briefing' });
              } catch (e: any) {
                toast(e?.message || 'Không tải được bản tin AI', 'error');
              } finally {
                setLoadingBrief(false);
              }
            }}
            className={`px-3.5 py-2 rounded-xl border text-xs font-bold flex items-center gap-1.5 transition cursor-pointer ${
              (voice.isSpeaking || voice.isLoading) && voice.activeId === 'hub-briefing'
                ? 'bg-rose-500/20 border-rose-400/45 text-rose-200'
                : 'bg-sky-500 text-[#04131D] border-sky-400 hover:bg-sky-400'
            }`}
          >
            {(voice.isSpeaking || voice.isLoading) && voice.activeId === 'hub-briefing' ? (
              <>
                <Square className="w-3.5 h-3.5 fill-current" /> Dừng đọc bản tin
              </>
            ) : (
              <>
                <Volume2 className="w-4 h-4" /> {loadingBrief ? 'Đang tổng hợp...' : 'Phát Bản tin Tiếng Việt'}
              </>
            )}
          </button>

          {onOpenAiDrawer && (
            <button
              type="button"
              onClick={onOpenAiDrawer}
              className="px-3.5 py-2 rounded-xl bg-[#141C26] border border-indigo-400/40 text-indigo-200 text-xs font-bold flex items-center gap-1.5 hover:bg-indigo-500/20 transition cursor-pointer"
            >
              <Bot className="w-4 h-4 text-sky-300" /> Hỏi AI Co-Pilot
            </button>
          )}
        </div>
      </div>

      {/* Action bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-base font-bold text-white">Danh sách Trạm Giám Sát Thời Gian Thực</h3>
          <p className="text-xs text-slate-400 mt-0.5">
            Nhấn vào từng trạm để xem biểu đồ chi tiết, điều khiển vòng lặp 4 bước Hysteresis, đèn tự động & AI Gemini
          </p>
        </div>
        <div className="flex items-center gap-2.5">
          <button
            onClick={() => setShowJoin(true)}
            className="px-3.5 py-2 rounded-xl bg-[#141C26] border border-slate-700/70 text-slate-200 text-xs font-semibold flex items-center gap-1.5 hover:border-sky-400/50 transition cursor-pointer"
          >
            <KeyRound className="w-3.5 h-3.5 text-sky-400" />
            Nhập mã mời trạm
          </button>
          {isAdmin && (
            <button
              onClick={() => setShowCreate(true)}
              className="px-4 py-2 rounded-xl bg-sky-500 text-[#04131D] text-xs font-bold flex items-center gap-1.5 hover:bg-sky-400 transition cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              Thêm trạm mới
            </button>
          )}
        </div>
      </div>

      {/* Stations Grid */}
      {stations.length === 0 ? (
        <div className="tg-card p-12 text-center">
          <WifiOff className="w-10 h-10 text-slate-500 mx-auto mb-3" />
          <div className="text-slate-200 font-semibold">Chưa có trạm nào trong hệ thống</div>
          <p className="text-xs text-slate-400 mt-1">
            Admin có thể tạo trạm mới hoặc người dùng nhập mã mời (ví dụ: TG-S1-8842).
          </p>
        </div>
      ) : (
        <div className="grid xl:grid-cols-2 gap-5">
          {stations.map((s) => {
            const badge = statusBadge(s);
            const esp = isEsp32Station(s);
            const geo = parseCoordinates(s.location);
            const sparkData = (s.spark || []).filter((v) => v !== null).map((v, i) => ({ i, v }));

            return (
              <div
                key={s.id}
                onClick={() => onSelectStation(s)}
                className="tg-card tg-card-hover p-5 cursor-pointer flex flex-col justify-between gap-4"
              >
                {/* Header */}
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2.5 flex-wrap">
                      <h4 className="text-lg font-extrabold text-white truncate">{s.name}</h4>
                      <span className="px-2 py-0.5 rounded-md bg-slate-800 text-sky-300 font-mono-num text-[11px] font-semibold">
                        {s.device_code || 'CHƯA GẮN MẠCH'}
                      </span>
                      <span className={`px-2.5 py-0.5 rounded-full border text-[11px] font-bold ${badge.cls}`}>
                        {badge.text}
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5 text-xs text-slate-400 mt-1.5 truncate">
                      <MapPin className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                      <span className="truncate">{geo.address}</span>
                    </div>
                  </div>
                  <div className="flex items-start gap-2 shrink-0">
                    <div className="text-right">
                      <div className="text-[11px] text-slate-400 font-mono-num">
                        {s.rssi != null ? `${s.rssi} dBm` : '-- dBm'}
                      </div>
                      <div className="text-[11px] text-slate-500 mt-0.5">{s.last_seen || 'Chưa gửi tin'}</div>
                    </div>
                    <button
                      type="button"
                      title="Hiển thị mã QR & Mã mời trạm"
                      onClick={(e) => {
                        e.stopPropagation();
                        setQrStation(s);
                      }}
                      className="p-1.5 rounded-lg bg-[#141C26] border border-slate-700/70 text-sky-300 hover:border-sky-400 cursor-pointer"
                    >
                      <QrCode className="w-4 h-4" />
                    </button>
                    {isAdmin && (
                      <>
                        <button
                          type="button"
                          title="Chỉnh sửa thông tin trạm"
                          onClick={(e) => openEditModal(e, s)}
                          className="p-1.5 rounded-lg bg-[#141C26] border border-slate-700/70 text-slate-300 hover:text-amber-300 hover:border-amber-400/50 cursor-pointer"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          title="Xóa trạm"
                          onClick={(e) => handleDeleteStation(e, s)}
                          className="p-1.5 rounded-lg bg-[#141C26] border border-slate-700/70 text-slate-400 hover:text-rose-400 hover:border-rose-500/50 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </>
                    )}
                  </div>
                </div>

                {/* Telemetry Metric Tiles */}
                <div className={`grid ${esp ? 'grid-cols-3' : 'grid-cols-2 sm:grid-cols-4'} gap-3`}>
                  <div className="p-3 rounded-xl bg-[#141C26] border border-sky-500/20">
                    <div className="flex items-center gap-1.5 text-[11px] text-sky-300 font-semibold">
                      <Thermometer className="w-3.5 h-3.5" />
                      Không khí
                    </div>
                    <div className="mt-1 text-2xl font-extrabold font-mono-num text-white">
                      {s.air_temp != null ? `${s.air_temp.toFixed(1)}°C` : '--'}
                    </div>
                  </div>

                  <div className="p-3 rounded-xl bg-[#141C26] border border-violet-500/20">
                    <div className="flex items-center gap-1.5 text-[11px] text-violet-300 font-semibold">
                      <Droplets className="w-3.5 h-3.5" />
                      Độ ẩm
                    </div>
                    <div className="mt-1 text-2xl font-extrabold font-mono-num text-white">
                      {s.air_hum != null ? `${s.air_hum.toFixed(1)}%` : '--'}
                    </div>
                  </div>

                  {!esp ? (
                    <>
                      <div className="p-3 rounded-xl bg-[#141C26] border border-orange-500/20">
                        <div className="flex items-center gap-1.5 text-[11px] text-orange-300 font-semibold">
                          <Flame className="w-3.5 h-3.5" />
                          Nước DS18
                        </div>
                        <div className="mt-1 text-2xl font-extrabold font-mono-num text-white">
                          {s.probe_temp != null ? `${s.probe_temp.toFixed(1)}°C` : '--'}
                        </div>
                      </div>

                      <div className="p-3 rounded-xl bg-[#141C26] border border-teal-500/20">
                        <div className="flex items-center gap-1.5 text-[11px] text-teal-300 font-semibold">
                          <Waves className="w-3.5 h-3.5" />
                          Nước TDS
                        </div>
                        <div className="mt-1 text-xl font-extrabold font-mono-num text-white">
                          {s.tds != null ? `${s.tds} ppm` : `${s.dew_point?.toFixed(1) ?? '--'}°C`}
                        </div>
                        {s.water_quality && (
                          <div className="text-[10px] text-teal-300 truncate">{s.water_quality}</div>
                        )}
                      </div>
                    </>
                  ) : (
                    <div className="p-3 rounded-xl bg-[#141C26] border border-teal-500/20">
                      <div className="flex items-center gap-1.5 text-[11px] text-teal-300 font-semibold">
                        <Waves className="w-3.5 h-3.5" />
                        Điểm sương
                      </div>
                      <div className="mt-1 text-2xl font-extrabold font-mono-num text-white">
                        {s.dew_point != null ? `${s.dew_point.toFixed(1)}°C` : '--'}
                      </div>
                    </div>
                  )}
                </div>

                {/* Sparkline + Quick Controls */}
                <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-slate-800/80">
                  <div className="flex items-center gap-3">
                    <div className="flex items-center gap-1.5 text-xs">
                      <Power className={`w-4 h-4 ${s.relay_state ? 'text-emerald-400' : 'text-slate-500'}`} />
                      <span className={s.relay_state ? 'text-emerald-300 font-semibold' : 'text-slate-400'}>
                        {s.relay_state ? 'ĐANG BẬT' : 'ĐANG TẮT'} ({s.relay_mode})
                      </span>
                    </div>
                    {!esp && (
                      <div className="flex items-center gap-1 text-xs text-amber-300">
                        <Sun className="w-3.5 h-3.5" />
                        <span>Độ tối: {s.light_pct}%</span>
                      </div>
                    )}
                  </div>

                  <div className="flex items-center gap-2">
                    {sparkData.length > 2 && (
                      <div className="w-24 h-8 hidden sm:block">
                        <ResponsiveContainer width="100%" height="100%">
                          <LineChart data={sparkData}>
                            <Line type="monotone" dataKey="v" stroke="#38BDF8" strokeWidth={2} dot={false} isAnimationActive={false} />
                          </LineChart>
                        </ResponsiveContainer>
                      </div>
                    )}

                    <div className="flex rounded-lg bg-[#141C26] border border-slate-700/60 p-0.5">
                      {(['AUTO', 'ON', 'OFF'] as const).map((m) => (
                        <button
                          key={m}
                          onClick={(e) => handleQuickRelay(e, s, m)}
                          className={`px-2 py-1 text-[11px] font-bold rounded-md transition cursor-pointer ${
                            s.relay_mode === m
                              ? m === 'ON'
                                ? 'bg-emerald-500 text-[#04131D]'
                                : m === 'OFF'
                                ? 'bg-rose-500 text-white'
                                : 'bg-sky-500 text-[#04131D]'
                              : 'text-slate-400 hover:text-white'
                          }`}
                        >
                          {m}
                        </button>
                      ))}
                    </div>

                    <span className="p-1.5 rounded-lg bg-sky-500/10 text-sky-400">
                      <ArrowRight className="w-4 h-4" />
                    </span>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Create Station Modal */}
      {showCreate && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="tg-card w-full max-w-md p-6 relative">
            <button onClick={() => setShowCreate(false)} className="absolute top-4 right-4 text-slate-400 hover:text-white cursor-pointer">
              <X className="w-5 h-5" />
            </button>
            <h3 className="text-lg font-bold text-white mb-4">Tạo Trạm Giám Sát Mới</h3>
            <form onSubmit={handleCreateStation} className="space-y-3.5">
              <div>
                <label className="text-xs text-slate-400 block mb-1">Tên trạm *</label>
                <input className="tg-input w-full" placeholder="VD: Trạm Nhà Kính 3" value={newName} onChange={(e) => setNewName(e.target.value)} required />
              </div>
              <div>
                <label className="text-xs text-slate-400 block mb-1">Vị trí / Tọa độ (lat, lon)</label>
                <input className="tg-input w-full" placeholder="Phòng Lab (10.8220, 106.6257)" value={newLoc} onChange={(e) => setNewLoc(e.target.value)} />
              </div>
              <div>
                <label className="text-xs text-slate-400 block mb-1">Tên thiết bị Rơ-le</label>
                <input className="tg-input w-full" value={newRelay} onChange={(e) => setNewRelay(e.target.value)} />
              </div>
              <div>
                <label className="text-xs text-slate-400 block mb-1">Mô tả</label>
                <textarea className="tg-input w-full" rows={2} value={newDesc} onChange={(e) => setNewDesc(e.target.value)} />
              </div>
              <button
                type="submit"
                disabled={busy}
                className="w-full py-2.5 rounded-xl bg-sky-500 text-[#04131D] font-bold text-sm hover:bg-sky-400 cursor-pointer"
              >
                {busy ? 'Đang lưu...' : 'Tạo trạm'}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Edit Station Modal */}
      {editStation && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="tg-card w-full max-w-md p-6 relative border-amber-400/35">
            <button onClick={() => setEditStation(null)} className="absolute top-4 right-4 text-slate-400 hover:text-white cursor-pointer">
              <X className="w-5 h-5" />
            </button>
            <h3 className="text-lg font-bold text-white mb-4">Chỉnh sửa Trạm #{editStation.station_id ?? editStation.id}</h3>
            <form onSubmit={handleUpdateStation} className="space-y-3.5">
              <div>
                <label className="text-xs text-slate-400 block mb-1">Tên trạm *</label>
                <input className="tg-input w-full" value={editName} onChange={(e) => setEditName(e.target.value)} required />
              </div>
              <div>
                <label className="text-xs text-slate-400 block mb-1">Vị trí & Tọa độ GPS</label>
                <input className="tg-input w-full" value={editLoc} onChange={(e) => setEditLoc(e.target.value)} />
              </div>
              <div>
                <label className="text-xs text-slate-400 block mb-1">Nhãn thiết bị Rơ-le</label>
                <input className="tg-input w-full" value={editRelay} onChange={(e) => setEditRelay(e.target.value)} />
              </div>
              <div>
                <label className="text-xs text-slate-400 block mb-1">Mô tả trạm</label>
                <textarea className="tg-input w-full" rows={2} value={editDesc} onChange={(e) => setEditDesc(e.target.value)} />
              </div>
              <button
                type="submit"
                disabled={busy}
                className="w-full py-2.5 rounded-xl bg-amber-400 text-[#04131D] font-bold text-sm hover:bg-amber-300 cursor-pointer"
              >
                {busy ? 'Đang cập nhật...' : 'Lưu thay đổi'}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Join Station Modal */}
      {showJoin && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="tg-card w-full max-w-sm p-6 relative">
            <button onClick={() => setShowJoin(false)} className="absolute top-4 right-4 text-slate-400 hover:text-white cursor-pointer">
              <X className="w-5 h-5" />
            </button>
            <h3 className="text-lg font-bold text-white mb-2">Tham gia Trạm bằng Mã mời</h3>
            <p className="text-xs text-slate-400 mb-4">Nhập mã mời được hiển thị trên App Flutter hoặc QR của Admin (VD: TG-S1-8842).</p>
            <form onSubmit={handleJoinStation} className="space-y-3.5">
              <input
                className="tg-input w-full font-mono-num uppercase"
                placeholder="TG-S1-8842"
                value={joinCode}
                onChange={(e) => setJoinCode(e.target.value)}
                required
              />
              <button
                type="submit"
                disabled={busy}
                className="w-full py-2.5 rounded-xl bg-sky-500 text-[#04131D] font-bold text-sm hover:bg-sky-400 cursor-pointer"
              >
                {busy ? 'Đang kết nối...' : 'Tham gia trạm'}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* QR Code Modal */}
      <QrStationModal station={qrStation} onClose={() => setQrStation(null)} />
    </div>
  );
};
