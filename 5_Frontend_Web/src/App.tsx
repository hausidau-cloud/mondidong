import React, { useState } from 'react';
import { SessionProvider, useSession } from './context/SessionContext';
import { Layout, type NavKey } from './components/Layout';
import { VoiceControlModal } from './components/VoiceControlModal';
import { LoginPage } from './pages/LoginPage';
import { HubPage } from './pages/HubPage';
import { StationDetailPage } from './pages/StationDetailPage';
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
    map: 'Bản đồ GIS & Lớp Nhiệt độ Heatmap',
    compare: 'So sánh Đối chiếu Đa Trạm',
    alerts: 'Trung tâm Cảnh báo Sự cố',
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
        {nav === 'map' && <MapPage onSelectStation={openStation} />}
        {nav === 'compare' && <ComparePage />}
        {nav === 'alerts' && <AlertsPage />}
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
    </>
  );
};

export const App: React.FC = () => (
  <SessionProvider>
    <Shell />
  </SessionProvider>
);

export default App;
