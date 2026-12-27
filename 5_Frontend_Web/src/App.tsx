import React, { Suspense, lazy, useEffect, useState } from 'react';
import { SessionProvider, useSession } from './context/SessionContext';
import { Layout, type NavKey } from './components/Layout';
import { VoiceControlModal } from './components/VoiceControlModal';
import { AiAssistantDrawer } from './components/AiAssistantDrawer';
import { CommandPaletteModal } from './components/CommandPaletteModal';
import { LoginPage } from './pages/LoginPage';
import { HubPage } from './pages/HubPage';
import type { Station } from './types/models';

// Lazy-loaded heavy pages for fast initial load (Code-Splitting)
const StationDetailPage = lazy(() => import('./pages/StationDetailPage').then((m) => ({ default: m.StationDetailPage })));
const AnalyticsPage = lazy(() => import('./pages/AnalyticsPage').then((m) => ({ default: m.AnalyticsPage })));
const SystemConsolePage = lazy(() => import('./pages/SystemConsolePage').then((m) => ({ default: m.SystemConsolePage })));
const WallboardPage = lazy(() => import('./pages/WallboardPage').then((m) => ({ default: m.WallboardPage })));
const MapPage = lazy(() => import('./pages/MapPage').then((m) => ({ default: m.MapPage })));
const ComparePage = lazy(() => import('./pages/ComparePage').then((m) => ({ default: m.ComparePage })));
const AlertsPage = lazy(() => import('./pages/AlertsPage').then((m) => ({ default: m.AlertsPage })));
const MessagesPage = lazy(() => import('./pages/MessagesPage').then((m) => ({ default: m.MessagesPage })));
const DevicesPage = lazy(() => import('./pages/AdminPages').then((m) => ({ default: m.DevicesPage })));
const StaffPage = lazy(() => import('./pages/AdminPages').then((m) => ({ default: m.StaffPage })));
const SettingsPage = lazy(() => import('./pages/AdminPages').then((m) => ({ default: m.SettingsPage })));

const PageFallback = (
  <div className="tg-card p-12 flex items-center justify-center text-sky-400 text-sm font-semibold">
    Đang tải phân hệ...
  </div>
);

const Shell: React.FC = () => {
  const { user, ready } = useSession();
  const [nav, setNav] = useState<NavKey>('hub');
  const [activeStationId, setActiveStationId] = useState<number | null>(null);
  const [voiceOpen, setVoiceOpen] = useState(false);
  const [voiceStation, setVoiceStation] = useState<Station | null>(null);
  const [aiDrawerOpen, setAiDrawerOpen] = useState(false);
  const [cmdOpen, setCmdOpen] = useState(false);
  const [wallboardOpen, setWallboardOpen] = useState(false);

  // Global Ctrl+K / Cmd+K Command Palette & Alt+A AI Co-Pilot Shortcut
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCmdOpen((v) => !v);
      } else if (e.altKey && e.key.toLowerCase() === 'a') {
        e.preventDefault();
        setAiDrawerOpen((v) => !v);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  if (!ready) {
    return (
      <div className="min-h-screen bg-[#080C11] flex items-center justify-center text-sky-400 text-sm font-semibold">
        Đang khởi động ThermoGuard Web & đồng bộ Cloud...
      </div>
    );
  }

  if (!user) {
    return <LoginPage />;
  }

  const openStation = (s: Station) => {
    setActiveStationId(s.id);
    setNav('station');
  };

  const titleMap: Record<NavKey, string> = {
    hub: 'Tổng quan Trạm Giám sát (Hub)',
    station: 'Chi tiết Trạm Giám sát IoT',
    analytics: 'Thống kê Hiệu suất, Điện năng & Báo cáo Tổng hợp',
    map: 'Bản đồ GIS, Heatmap & Lộ trình GPS',
    compare: 'So sánh Đối chiếu Đa Trạm',
    alerts: 'Trung tâm Cảnh báo Sự cố',
    system: 'Live Telemetry, Bảo mật HMAC & Sơ đồ Mạng IoT',
    messages: 'Trao đổi Nội bộ & Hiện trường',
    devices: 'Quản lý Thiết bị Phần cứng',
    staff: 'Quản lý Nhân sự & Phân quyền',
    settings: 'Cài đặt Hệ thống & Hồ sơ',
  };

  return (
    <>
      <Layout
        activeNav={nav}
        onNavigate={(next) => {
          setNav(next);
          if (next !== 'station') setActiveStationId(null);
        }}
        onOpenVoice={() => {
          setVoiceStation(null);
          setVoiceOpen(true);
        }}
        onOpenAiDrawer={() => setAiDrawerOpen(true)}
        onOpenCommand={() => setCmdOpen(true)}
        onOpenWallboard={() => setWallboardOpen(true)}
        pageTitle={titleMap[nav]}
      >
        <Suspense fallback={PageFallback}>
          {nav === 'hub' && <HubPage onSelectStation={openStation} onOpenAiDrawer={() => setAiDrawerOpen(true)} />}
          {nav === 'station' && activeStationId != null && (
            <StationDetailPage
              stationId={activeStationId}
              onBack={() => setNav('hub')}
              onOpenVoice={(st) => {
                setVoiceStation(st);
                setVoiceOpen(true);
              }}
            />
          )}
          {nav === 'analytics' && <AnalyticsPage />}
          {nav === 'map' && <MapPage onSelectStation={openStation} />}
          {nav === 'compare' && <ComparePage />}
          {nav === 'alerts' && <AlertsPage />}
          {nav === 'system' && <SystemConsolePage />}
          {nav === 'messages' && <MessagesPage />}
          {nav === 'devices' && <DevicesPage />}
          {nav === 'staff' && <StaffPage />}
          {nav === 'settings' && <SettingsPage />}
        </Suspense>
      </Layout>

      <VoiceControlModal
        open={voiceOpen}
        onClose={() => setVoiceOpen(false)}
        defaultStation={voiceStation}
      />

      <AiAssistantDrawer
        open={aiDrawerOpen}
        onClose={() => setAiDrawerOpen(false)}
      />

      <CommandPaletteModal
        open={cmdOpen}
        onClose={() => setCmdOpen(false)}
        onNavigate={(next) => {
          setNav(next);
          if (next !== 'station') setActiveStationId(null);
        }}
        onSelectStation={openStation}
        onOpenVoice={() => {
          setVoiceStation(null);
          setVoiceOpen(true);
        }}
        onOpenAiDrawer={() => setAiDrawerOpen(true)}
        onOpenWallboard={() => setWallboardOpen(true)}
      />

      {wallboardOpen && (
        <Suspense fallback={null}>
          <WallboardPage open={wallboardOpen} onClose={() => setWallboardOpen(false)} />
        </Suspense>
      )}
    </>
  );
};

export const App: React.FC = () => (
  <SessionProvider>
    <Shell />
  </SessionProvider>
);

export default App;
