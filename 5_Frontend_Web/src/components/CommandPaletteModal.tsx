import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  BarChart3,
  Bot,
  Cpu,
  LayoutDashboard,
  MapPin,
  MessageSquare,
  Mic,
  Monitor,
  Moon,
  Power,
  Radio,
  Search,
  Settings,
  Sun,
  TrendingUp,
  Users,
  Volume2,
  X,
} from 'lucide-react';
import { useSession } from '../context/SessionContext';
import { api } from '../lib/api';
import { triggerDangerVoiceAlert } from '../lib/alertsAudio';
import type { NavKey } from './Layout';
import type { Station } from '../types/models';

interface Props {
  open: boolean;
  onClose: () => void;
  onNavigate: (nav: NavKey) => void;
  onSelectStation: (s: Station) => void;
  onOpenVoice: () => void;
  onOpenAiDrawer: () => void;
  onOpenWallboard: () => void;
}

interface CommandItem {
  id: string;
  group: string;
  label: string;
  hint?: string;
  icon: React.ComponentType<any>;
  run: () => void | Promise<void>;
}

export const CommandPaletteModal: React.FC<Props> = ({
  open,
  onClose,
  onNavigate,
  onSelectStation,
  onOpenVoice,
  onOpenAiDrawer,
  onOpenWallboard,
}) => {
  const { stations, isAdmin, theme, toggleTheme, refreshStations, toast } = useSession();
  const [query, setQuery] = useState('');
  const [activeIdx, setActiveIdx] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) {
      setQuery('');
      setActiveIdx(0);
      setTimeout(() => inputRef.current?.focus(), 30);
    }
  }, [open]);

  const commands = useMemo<CommandItem[]>(() => {
    const items: CommandItem[] = [
      { id: 'nav-hub', group: 'Điều hướng nhanh', label: 'Mở Tổng quan Hub', hint: 'Hub', icon: LayoutDashboard, run: () => onNavigate('hub') },
      { id: 'nav-wall', group: 'Điều hướng nhanh', label: 'Mở Chế độ Phòng điều hành (TV Wallboard Fullscreen)', hint: 'TV Mode', icon: Monitor, run: onOpenWallboard },
      { id: 'nav-analytics', group: 'Điều hướng nhanh', label: 'Mở Thống kê & Phân tích Hiệu suất (Analytics)', hint: 'kWh / Heatmap', icon: TrendingUp, run: () => onNavigate('analytics') },
      { id: 'nav-sys', group: 'Điều hướng nhanh', label: 'Mở Giám sát Live Telemetry, HMAC & Sơ đồ Mạng', hint: 'Console', icon: Activity, run: () => onNavigate('system') },
      { id: 'nav-map', group: 'Điều hướng nhanh', label: 'Mở Bản đồ GIS, Heatmap & Lộ trình GPS', hint: 'GPS', icon: MapPin, run: () => onNavigate('map') },
      { id: 'nav-compare', group: 'Điều hướng nhanh', label: 'Mở So sánh Đối chiếu Đa trạm', hint: 'VS', icon: BarChart3, run: () => onNavigate('compare') },
      { id: 'nav-alerts', group: 'Điều hướng nhanh', label: 'Mở Trung tâm Cảnh báo Sự cố', hint: 'Alerts', icon: AlertTriangle, run: () => onNavigate('alerts') },
      { id: 'nav-msg', group: 'Điều hướng nhanh', label: 'Mở Kênh Trao đổi Nội bộ & Hiện trường', hint: 'Chat', icon: MessageSquare, run: () => onNavigate('messages') },
      { id: 'nav-settings', group: 'Điều hướng nhanh', label: 'Mở Cài đặt Hệ thống, Gmail & Firebase FCM', hint: 'Settings', icon: Settings, run: () => onNavigate('settings') },
    ];

    if (isAdmin) {
      items.push(
        { id: 'nav-dev', group: 'Quản trị Admin', label: 'Quản lý Thiết bị Phần cứng (Pico 2 W / ESP32)', icon: Cpu, run: () => onNavigate('devices') },
        { id: 'nav-staff', group: 'Quản trị Admin', label: 'Quản lý Nhân sự & Phân quyền Trạm', icon: Users, run: () => onNavigate('staff') }
      );
    }

    stations.forEach((s) => {
      items.push({
        id: `st-${s.id}`,
        group: 'Trạm IoT trực tuyến',
        label: `Mở chi tiết ${s.name} (${s.device_code || 'Node'})`,
        hint: `${s.air_temp?.toFixed(1) ?? '--'}°C · ${s.online ? 'ONLINE' : 'OFFLINE'}`,
        icon: Radio,
        run: () => onSelectStation(s),
      });
      const devId = s.device_id ?? s.id;
      items.push({
        id: `cmd-on-${s.id}`,
        group: 'Lệnh Điều khiển Nhanh',
        label: `Bật Rơ-le / Phun sương ${s.name} (ON)`,
        hint: 'MQTT',
        icon: Power,
        run: async () => {
          await api.setRelayMode(devId, 'ON');
          toast(`Đã gửi lệnh BẬT (ON) tới ${s.name}`, 'success');
          refreshStations(true);
        },
      });
      items.push({
        id: `cmd-off-${s.id}`,
        group: 'Lệnh Điều khiển Nhanh',
        label: `Tắt Rơ-le / Phun sương ${s.name} (OFF)`,
        hint: 'MQTT',
        icon: Power,
        run: async () => {
          await api.setRelayMode(devId, 'OFF');
          toast(`Đã gửi lệnh TẮT (OFF) tới ${s.name}`, 'info');
          refreshStations(true);
        },
      });
      items.push({
        id: `cmd-auto-${s.id}`,
        group: 'Lệnh Điều khiển Nhanh',
        label: `Chuyển ${s.name} sang Tự động bảo vệ (AUTO)`,
        hint: 'AUTO',
        icon: Power,
        run: async () => {
          await api.setRelayMode(devId, 'AUTO');
          toast(`Đã chuyển ${s.name} sang chế độ TỰ ĐỘNG`, 'success');
          refreshStations(true);
        },
      });
    });

    items.push(
      {
        id: 'act-ai-copilot',
        group: 'AI & Giọng đọc Tiếng Việt',
        label: 'Mở Trợ lý AI Co-Pilot & Hỏi đáp Đa trạm (Alt+A)',
        hint: 'AI',
        icon: Bot,
        run: onOpenAiDrawer,
      },
      {
        id: 'act-ai-briefing',
        group: 'AI & Giọng đọc Tiếng Việt',
        label: 'Phát Bản tin Tổng hợp Toàn hệ thống bằng Giọng đọc Tiếng Việt',
        hint: 'TTS',
        icon: Volume2,
        run: async () => {
          const brief = await api.getAiBriefing();
          triggerDangerVoiceAlert(brief.spoken_text);
          toast('Đang phát bản tin AI tổng hợp bằng Tiếng Việt!', 'success');
        },
      },
      {
        id: 'act-voice',
        group: 'AI & Giọng đọc Tiếng Việt',
        label: 'Mở Điều khiển Giọng nói Tiếng Việt (Voice AI)',
        icon: Mic,
        run: onOpenVoice,
      },
      {
        id: 'act-theme',
        group: 'Tiện ích Hệ thống',
        label: theme === 'dark' ? 'Chuyển sang Giao diện Sáng (Light Mode máy chiếu)' : 'Chuyển sang Giao diện Tối (Industrial Dark Mode)',
        icon: theme === 'dark' ? Sun : Moon,
        run: toggleTheme,
      },
      {
        id: 'act-tts-test',
        group: 'Tiện ích Hệ thống',
        label: 'Thử nghiệm Còi & Giọng nói Tiếng Việt Cảnh báo',
        icon: Volume2,
        run: () => {
          triggerDangerVoiceAlert('Cảnh báo thử nghiệm từ hệ thống ThermoGuard. Tất cả trạm giám sát đang kết nối ổn định.');
          toast('Đang phát còi và đọc giọng nói cảnh báo tiếng Việt!', 'info');
        },
      }
    );

    return items;
  }, [stations, isAdmin, theme, onNavigate, onSelectStation, onOpenVoice, onOpenAiDrawer, onOpenWallboard, toggleTheme, refreshStations, toast]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return commands.slice(0, 14);
    return commands.filter(
      (c) =>
        c.label.toLowerCase().includes(q) ||
        c.group.toLowerCase().includes(q) ||
        (c.hint || '').toLowerCase().includes(q)
    );
  }, [commands, query]);

  useEffect(() => {
    setActiveIdx(0);
  }, [query]);

  if (!open) return null;

  const execItem = async (item: CommandItem) => {
    onClose();
    await item.run();
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-start justify-center pt-[10vh] p-4"
      onClick={onClose}
    >
      <div
        className="tg-card w-full max-w-xl overflow-hidden border-sky-400/35 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="p-3.5 border-b border-slate-800 flex items-center gap-3">
          <Search className="w-5 h-5 text-sky-400 shrink-0" />
          <input
            ref={inputRef}
            className="flex-1 bg-transparent text-sm text-white outline-none placeholder:text-slate-500"
            placeholder="Tìm trạm, mở trang, hoặc gõ lệnh (VD: bật phun sương, bản đồ, light mode)..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'ArrowDown') {
                e.preventDefault();
                setActiveIdx((i) => Math.min(filtered.length - 1, i + 1));
              } else if (e.key === 'ArrowUp') {
                e.preventDefault();
                setActiveIdx((i) => Math.max(0, i - 1));
              } else if (e.key === 'Enter' && filtered[activeIdx]) {
                e.preventDefault();
                execItem(filtered[activeIdx]);
              } else if (e.key === 'Escape') {
                onClose();
              }
            }}
          />
          <button onClick={onClose} className="p-1 text-slate-400 hover:text-white cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="max-h-[400px] overflow-y-auto p-2 space-y-1">
          {filtered.map((item, idx) => {
            const Icon = item.icon;
            const active = idx === activeIdx;
            return (
              <button
                key={item.id}
                onMouseEnter={() => setActiveIdx(idx)}
                onClick={() => execItem(item)}
                className={`w-full px-3 py-2.5 rounded-xl flex items-center justify-between gap-3 text-left transition cursor-pointer ${
                  active ? 'bg-sky-500/20 text-white border border-sky-400/35' : 'text-slate-300 hover:bg-slate-800/60 border border-transparent'
                }`}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-sky-300' : 'text-slate-400'}`} />
                  <div className="min-w-0">
                    <div className="text-sm font-semibold truncate">{item.label}</div>
                    <div className="text-[11px] text-slate-400">{item.group}</div>
                  </div>
                </div>
                {item.hint && (
                  <span className="text-[11px] font-mono-num px-2 py-0.5 rounded-md bg-slate-800 text-sky-300 shrink-0">
                    {item.hint}
                  </span>
                )}
              </button>
            );
          })}
          {filtered.length === 0 && (
            <div className="py-10 text-center text-xs text-slate-500">Không tìm thấy lệnh hoặc trang phù hợp.</div>
          )}
        </div>

        <div className="px-4 py-2 border-t border-slate-800 flex items-center justify-between text-[11px] text-slate-400">
          <span>↑↓ để chọn · Enter để thực thi · Esc để đóng</span>
          <span className="font-mono-num text-sky-400">ThermoGuard Command Palette</span>
        </div>
      </div>
    </div>
  );
};
