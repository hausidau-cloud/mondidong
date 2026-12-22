import React, { useEffect, useState } from 'react';
import { SessionProvider, useSession } from './context/SessionContext';
import { Layout, type NavKey } from './components/Layout';
import { VoiceControlModal } from './components/VoiceControlModal';
import { CommandPaletteModal } from './components/CommandPaletteModal';
import { LoginPage } from './pages/LoginPage';
import { HubPage } from './pages/HubPage';
import { StationDetailPage } from './pages/StationDetailPage';
import { AnalyticsPage } from './pages/AnalyticsPage';
import { SystemConsolePage } from './pages/SystemConsolePage';
import { WallboardPage } from './pages/WallboardPage';
import { MapPage } from './pages/MapPage';
import { ComparePage } from './pages/ComparePage';
import { AlertsPage } from './pages/AlertsPage';
import { MessagesPage } from './pages/MessagesPage';
import { DevicesPage, SettingsPage, StaffPage } from './pages/AdminPages';
import type { Station } from './types/models';

const Shell: React.FC = () => {
  const { user, ready } = useSession();
  const [nav, setNav] = useState<NavKey>('hub');
  const [activeStationId, setActiveStationId] = useState<number | null>(null);
  const [voiceOpen, setVoiceOpen] = useState(false);
  const [voiceStation, setVoiceStation] = useState<Station | null>(null);
  const [cmdOpen, setCmdOpen] = useState(false);
  const [wallboardOpen, setWallboardOpen] = useState(false);

  // Global Ctrl+K / Cmd+K Command Palette Shortcut
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCmdOpen((v) => !v);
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
        onOpenCommand={() => setCmdOpen(true)}
        onOpenWallboard={() => setWallboardOpen(true)}
        pageTitle={titleMap[nav]}
      >
        {nav === 'hub' && <HubPage onSelectStation={openStation} />}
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
      </Layout>

      <VoiceControlModal
        open={voiceOpen}
        onClose={() => setVoiceOpen(false)}
        defaultStation={voiceStation}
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
        onOpenWallboard={() => setWallboardOpen(true)}
      />

      <WallboardPage open={wallboardOpen} onClose={() => setWallboardOpen(false)} />
    </>
  );
};

export const App: React.FC = () => (
  <SessionProvider>
    <Shell />
  </SessionProvider>
);

export default App;
