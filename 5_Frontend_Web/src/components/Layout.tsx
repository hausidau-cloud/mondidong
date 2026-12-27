import React, { useState } from 'react';
import {
  Activity,
  AlertTriangle,
  BarChart3,
  Bot,
  Cpu,
  LayoutDashboard,
  LogOut,
  MapPin,
  Menu,
  MessageSquare,
  Mic,
  Monitor,
  Moon,
  RefreshCw,
  Search,
  Settings,
  Square,
  Sun,
  Thermometer,
  TrendingUp,
  Users,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { useSession } from '../context/SessionContext';
import { useVietnameseVoice } from '../lib/vietnameseVoice';

export type NavKey =
  | 'hub'
  | 'station'
  | 'analytics'
  | 'map'
  | 'compare'
  | 'alerts'
  | 'system'
  | 'messages'
  | 'devices'
  | 'staff'
  | 'settings';

interface LayoutProps {
  activeNav: NavKey;
  onNavigate: (nav: NavKey) => void;
  onOpenVoice: () => void;
  onOpenAiDrawer: () => void;
  onOpenCommand: () => void;
  onOpenWallboard: () => void;
  pageTitle: string;
  children: React.ReactNode;
}

export const Layout: React.FC<LayoutProps> = ({
  activeNav,
  onNavigate,
  onOpenVoice,
  onOpenAiDrawer,
  onOpenCommand,
  onOpenWallboard,
  pageTitle,
  children,
}) => {
  const {
    user,
    isAdmin,
    logout,
    lastSyncedAt,
    openAlertsCount,
    refreshStations,
    stationsLoading,
    voiceAlertEnabled,
    toggleVoiceAlert,
    theme,
    toggleTheme,
    toasts,
  } = useSession();
  const voice = useVietnameseVoice();
  const [mobileOpen, setMobileOpen] = useState(false);

  const navItems: { key: NavKey; label: string; icon: React.ComponentType<any>; badge?: number; adminOnly?: boolean }[] = [
    { key: 'hub', label: 'Tổng quan Hub', icon: LayoutDashboard },
    { key: 'analytics', label: 'Thống kê & Điện năng', icon: TrendingUp },
    { key: 'map', label: 'Bản đồ GIS & GPS', icon: MapPin },
    { key: 'compare', label: 'So sánh Đa trạm', icon: BarChart3 },
    { key: 'alerts', label: 'Cảnh báo Sự cố', icon: AlertTriangle, badge: openAlertsCount },
    { key: 'system', label: 'Live HMAC & Sơ đồ', icon: Activity },
    { key: 'messages', label: 'Trao đổi Nội bộ', icon: MessageSquare },
    { key: 'devices', label: 'Thiết bị Phần cứng', icon: Cpu, adminOnly: true },
    { key: 'staff', label: 'Nhân sự & Phân quyền', icon: Users, adminOnly: true },
    { key: 'settings', label: 'Cài đặt & Hồ sơ', icon: Settings },
  ];

  const visibleNav = navItems.filter((i) => !i.adminOnly || isAdmin);

  const SidebarContent = (
    <div className="flex flex-col h-full">
      <div className="p-5 flex items-center gap-3 border-b border-slate-800/80">
        <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-sky-400 to-teal-400 flex items-center justify-center shadow-lg shadow-sky-500/20">
          <Thermometer className="w-6 h-6 text-[#04131D]" strokeWidth={2.4} />
        </div>
        <div className="min-w-0">
          <div className="font-extrabold text-white tracking-tight leading-tight">ThermoGuard</div>
          <div className="text-[11px] text-sky-400 font-medium truncate">Web & App Realtime Sync</div>
        </div>
      </div>

      <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
        {visibleNav.map((item) => {
          const Icon = item.icon;
          const active = activeNav === item.key || (activeNav === 'station' && item.key === 'hub');
          return (
            <button
              key={item.key}
              onClick={() => {
                onNavigate(item.key);
                setMobileOpen(false);
              }}
              className={`w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl text-sm font-medium transition cursor-pointer ${
                active
                  ? 'bg-sky-500/15 text-sky-300 border border-sky-400/25 shadow-sm'
                  : 'text-slate-400 hover:text-slate-100 hover:bg-slate-800/60 border border-transparent'
              }`}
            >
              <span className="flex items-center gap-3">
                <Icon className="w-4 h-4 shrink-0" />
                <span>{item.label}</span>
              </span>
              {item.badge && item.badge > 0 ? (
                <span className="px-2 py-0.5 text-[11px] font-bold rounded-full bg-rose-500 text-white">
                  {item.badge}
                </span>
              ) : null}
            </button>
          );
        })}
      </nav>

      {/* Bottom Actions: TV Wallboard + Voice AI + User */}
      <div className="p-3 border-t border-slate-800/80 space-y-2.5">
        <button
          onClick={() => {
            onOpenWallboard();
            setMobileOpen(false);
          }}
          className="w-full py-2 px-3 rounded-xl bg-[#141C26] border border-slate-700/70 text-slate-200 text-xs font-semibold flex items-center justify-center gap-2 hover:border-sky-400/50 hover:text-sky-300 transition cursor-pointer"
        >
          <Monitor className="w-4 h-4 text-teal-400" />
          Chế độ TV Phòng điều hành
        </button>

        <button
          onClick={() => {
            onOpenAiDrawer();
            setMobileOpen(false);
          }}
          className="w-full py-2.5 px-3.5 rounded-xl bg-gradient-to-r from-indigo-500/20 to-sky-500/20 border border-indigo-400/35 text-indigo-200 text-xs font-semibold flex items-center justify-center gap-2 hover:from-indigo-500/30 hover:to-sky-500/30 transition cursor-pointer"
        >
          <Bot className="w-4 h-4 text-sky-300" />
          Trợ lý AI Co-Pilot
        </button>

        <button
          onClick={() => {
            onOpenVoice();
            setMobileOpen(false);
          }}
          className="w-full py-2.5 px-3.5 rounded-xl bg-gradient-to-r from-sky-500/20 to-teal-500/20 border border-sky-400/35 text-sky-200 text-xs font-semibold flex items-center justify-center gap-2 hover:from-sky-500/30 hover:to-teal-500/30 transition cursor-pointer"
        >
          <Mic className="w-4 h-4 text-sky-300" />
          Voice AI Tiếng Việt
        </button>

        <div className="p-3 rounded-xl bg-[#141C26] border border-slate-800/80 flex items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="text-xs font-semibold text-white truncate">{user?.full_name || user?.username}</div>
            <div className="text-[11px] text-slate-400 uppercase tracking-wider">{user?.role}</div>
          </div>
          <button
            onClick={logout}
            title="Đăng xuất"
            className="p-2 rounded-lg text-slate-400 hover:text-rose-400 hover:bg-rose-500/10 transition cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-[#080C11] text-[#E7EEF6]">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex w-64 shrink-0 flex-col bg-[#0C121A] border-r border-slate-800/80 sticky top-0 h-screen">
        {SidebarContent}
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="fixed inset-0 bg-black/70" onClick={() => setMobileOpen(false)} />
          <div className="relative w-68 max-w-[82vw] bg-[#0C121A] border-r border-slate-800 h-full z-10">
            <button
              onClick={() => setMobileOpen(false)}
              className="absolute top-4 right-3 p-1.5 rounded-lg text-slate-400 hover:text-white"
            >
              <X className="w-5 h-5" />
            </button>
            {SidebarContent}
          </div>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-30 h-16 px-4 lg:px-7 bg-[#080C11]/85 backdrop-blur-md border-b border-slate-800/80 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <button
              onClick={() => setMobileOpen(true)}
              className="lg:hidden p-2 rounded-xl bg-[#141C26] text-slate-300 hover:text-white"
            >
              <Menu className="w-5 h-5" />
            </button>
            <h2 className="text-base lg:text-lg font-bold text-white truncate">{pageTitle}</h2>
          </div>

          <div className="flex items-center gap-2">
            {/* Command Palette Shortcut Button */}
            <button
              onClick={onOpenCommand}
              title="Tìm nhanh & Ra lệnh (Ctrl+K / Cmd+K)"
              className="hidden md:flex items-center gap-2 px-3 py-1.5 rounded-xl bg-[#141C26] border border-slate-700/70 text-slate-400 hover:text-sky-300 hover:border-sky-400/50 text-xs transition cursor-pointer"
            >
              <Search className="w-3.5 h-3.5" />
              <span>Tìm nhanh...</span>
              <kbd className="px-1.5 py-0.5 rounded bg-slate-800 text-[10px] font-mono-num text-slate-300">⌘K</kbd>
            </button>

            <div className="hidden xl:flex items-center gap-2 px-3 py-1.5 rounded-full bg-emerald-500/10 border border-emerald-500/25 text-emerald-300 text-xs font-medium">
              <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
              <span>Đồng bộ App · {lastSyncedAt || 'Live'}</span>
            </div>

            <button
              onClick={onOpenWallboard}
              title="Mở Chế độ TV Phòng điều hành toàn màn hình"
              className="p-2 rounded-xl bg-[#141C26] border border-slate-700/60 text-teal-300 hover:border-teal-400/50 transition cursor-pointer"
            >
              <Monitor className="w-4 h-4" />
            </button>

            <button
              onClick={toggleVoiceAlert}
              title={voiceAlertEnabled ? 'Đang bật còi & giọng nói cảnh báo' : 'Đang tắt âm thanh cảnh báo'}
              className={`p-2 rounded-xl border transition cursor-pointer ${
                voiceAlertEnabled
                  ? 'bg-emerald-500/10 border-emerald-500/35 text-emerald-300'
                  : 'bg-[#141C26] border-slate-700/60 text-slate-400'
              }`}
            >
              {voiceAlertEnabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
            </button>

            <button
              onClick={toggleTheme}
              title={theme === 'dark' ? 'Chuyển sang Giao diện Sáng (Light Mode)' : 'Chuyển sang Giao diện Tối (Dark Mode)'}
              className="p-2 rounded-xl bg-[#141C26] border border-slate-700/60 text-amber-300 hover:border-amber-400/50 transition cursor-pointer"
            >
              {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>

            {(voice.isSpeaking || voice.isLoading) && (
              <button
                onClick={() => voice.stop()}
                title="Bấm để dừng giọng đọc Tiếng Việt"
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-rose-500/15 border border-rose-400/40 text-rose-200 text-xs font-bold hover:bg-rose-500/25 transition cursor-pointer"
              >
                <Square className="w-3 h-3 fill-current animate-pulse" />
                <span className="hidden sm:inline">{voice.isLoading ? 'Đang tải giọng TV...' : 'Đang đọc TV · Dừng'}</span>
              </button>
            )}

            <button
              onClick={onOpenAiDrawer}
              title="Mở Trợ lý AI Co-Pilot & Giọng đọc Tiếng Việt (Alt+A)"
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-indigo-500/15 border border-indigo-400/35 text-indigo-200 hover:bg-indigo-500/25 text-xs font-bold transition cursor-pointer"
            >
              <Bot className="w-4 h-4 text-sky-300" />
              <span className="hidden sm:inline">AI Co-Pilot</span>
            </button>

            <button
              onClick={onOpenVoice}
              title="Điều khiển Giọng nói AI"
              className="p-2 rounded-xl bg-sky-500/15 border border-sky-400/30 text-sky-300 hover:bg-sky-500/25 transition cursor-pointer"
            >
              <Mic className="w-4 h-4" />
            </button>

            <button
              onClick={() => refreshStations(false)}
              title="Làm mới dữ liệu ngay"
              className="p-2 rounded-xl bg-[#141C26] border border-slate-700/60 text-slate-300 hover:text-sky-300 hover:border-sky-400/40 transition cursor-pointer"
            >
              <RefreshCw className={`w-4 h-4 ${stationsLoading ? 'animate-spin text-sky-400' : ''}`} />
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 lg:p-7 max-w-[1440px] w-full mx-auto">{children}</main>
      </div>

      {/* Global Toast Container */}
      <div className="fixed bottom-4 right-4 z-50 space-y-2 max-w-sm w-full pointer-events-none">
        {toasts.map((t) => (
          <div
            key={t.id}
            className={`pointer-events-auto px-4 py-3 rounded-xl border text-sm font-medium shadow-xl backdrop-blur-md ${
              t.type === 'success'
                ? 'bg-emerald-950/90 border-emerald-500/40 text-emerald-200'
                : t.type === 'error'
                ? 'bg-rose-950/90 border-rose-500/40 text-rose-200'
                : 'bg-slate-900/95 border-sky-500/40 text-sky-200'
            }`}
          >
            {t.text}
          </div>
        ))}
      </div>
    </div>
  );
};
