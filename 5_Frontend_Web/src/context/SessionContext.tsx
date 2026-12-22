import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { api } from '../lib/api';
import { triggerDangerVoiceAlert } from '../lib/alertsAudio';
import type { AppUser, Station } from '../types/models';

export interface ToastMsg {
  id: number;
  type: 'success' | 'error' | 'info';
  text: string;
}

interface SessionContextType {
  user: AppUser | null;
  ready: boolean;
  isAdmin: boolean;
  serverUrl: string;
  stations: Station[];
  stationsLoading: boolean;
  lastSyncedAt: string;
  openAlertsCount: number;
  webNotifyEnabled: boolean;
  voiceAlertEnabled: boolean;
  theme: 'dark' | 'light';
  enableWebNotifications: () => Promise<void>;
  toggleVoiceAlert: () => void;
  toggleTheme: () => void;
  refreshStations: (silent?: boolean) => Promise<void>;
  login: (serverUrl: string, username: string, password: string) => Promise<void>;
  register: (params: {
    serverUrl: string;
    username: string;
    password: string;
    fullName: string;
    email?: string;
    phone?: string;
    otp: string;
  }) => Promise<void>;
  logout: () => void;
  setServerUrl: (url: string) => void;
  updateUserLocal: (u: AppUser) => void;
  toast: (text: string, type?: 'success' | 'error' | 'info') => void;
  toasts: ToastMsg[];
}

const SessionContext = createContext<SessionContextType | null>(null);

export const SessionProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<AppUser | null>(api.user);
  const [ready, setReady] = useState(false);
  const [serverUrl, setServerUrlState] = useState(api.baseUrl);
  const [stations, setStations] = useState<Station[]>([]);
  const [stationsLoading, setStationsLoading] = useState(false);
  const [lastSyncedAt, setLastSyncedAt] = useState('');
  const [openAlertsCount, setOpenAlertsCount] = useState(0);
  const [toasts, setToasts] = useState<ToastMsg[]>([]);
  const [webNotifyEnabled, setWebNotifyEnabled] = useState<boolean>(
    () => typeof window !== 'undefined' && 'Notification' in window && Notification.permission === 'granted'
  );
  const [voiceAlertEnabled, setVoiceAlertEnabled] = useState<boolean>(
    () => localStorage.getItem('tg_web_voice_alert') !== '0'
  );
  const [theme, setTheme] = useState<'dark' | 'light'>(() =>
    localStorage.getItem('tg_web_theme') === 'light' ? 'light' : 'dark'
  );
  const prevAlertsRef = useRef<number | null>(null);

  useEffect(() => {
    document.documentElement.classList.toggle('light-mode', theme === 'light');
    localStorage.setItem('tg_web_theme', theme);
  }, [theme]);

  const toast = useCallback((text: string, type: 'success' | 'error' | 'info' = 'info') => {
    const id = Date.now() + Math.floor(Math.random() * 1000);
    setToasts((prev) => [...prev.slice(-3), { id, type, text }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3600);
  }, []);

  useEffect(() => {
    api.onAuthExpired = () => {
      setUser(null);
      toast('Phiên đăng nhập đã hết hạn, vui lòng đăng nhập lại.', 'error');
    };
    (async () => {
      try {
        const u = await api.me();
        setUser(u);
      } finally {
        setReady(true);
      }
    })();
  }, [toast]);

  const refreshStations = useCallback(async (silent = false) => {
    if (!api.token) return;
    if (!silent) setStationsLoading(true);
    try {
      const list = await api.getStations();
      setStations(list);
      const now = new Date();
      setLastSyncedAt(now.toLocaleTimeString('vi-VN', { hour12: false }));
      const alertSum = list.reduce((acc, s) => acc + (s.open_alerts || 0), 0);
      if (prevAlertsRef.current !== null && alertSum > prevAlertsRef.current) {
        const dangerSt = list.find((s) => (s.open_alerts || 0) > 0);
        const msg = dangerSt
          ? `${dangerSt.name}: Phát hiện cảnh báo mới (${dangerSt.air_temp ?? '--'}°C · TDS ${dangerSt.tds ?? '--'} ppm)`
          : `Hệ thống vừa ghi nhận ${alertSum} cảnh báo đang mở!`;
        toast(`⚠️ ${msg}`, 'error');
        if (voiceAlertEnabled) {
          const spoken = dangerSt
            ? `Cảnh báo từ hệ thống ThermoGuard. ${dangerSt.name} đang vượt ngưỡng an toàn. Nhiệt độ ${dangerSt.air_temp?.toFixed(1) ?? ''} độ C.`
            : `Cảnh báo mới từ hệ thống ThermoGuard. Hiện có ${alertSum} sự cố cần kiểm tra.`;
          triggerDangerVoiceAlert(spoken);
        }
        if (typeof window !== 'undefined' && 'Notification' in window && Notification.permission === 'granted') {
          try {
            new Notification('⚠️ Cảnh báo ThermoGuard IoT', { body: msg });
          } catch {
            // ignore notification error
          }
        }
      }
      prevAlertsRef.current = alertSum;
      setOpenAlertsCount(alertSum);
    } catch {
      // Keep last known stations if transient network error
    } finally {
      if (!silent) setStationsLoading(false);
    }
  }, []);

  // Tự động đồng bộ realtime với Backend & App Flutter mỗi 3 giây
  useEffect(() => {
    if (!user) {
      setStations([]);
      return;
    }
    refreshStations(false);
    const timer = setInterval(() => {
      refreshStations(true);
    }, 3000);
    return () => clearInterval(timer);
  }, [user, refreshStations]);

  const login = async (url: string, username: string, password: string) => {
    const u = await api.login(url, username, password);
    setServerUrlState(api.baseUrl);
    setUser(u);
    toast(`Xin chào ${u.full_name || u.username}! Đã đồng bộ dữ liệu đám mây.`, 'success');
  };

  const register = async (params: {
    serverUrl: string;
    username: string;
    password: string;
    fullName: string;
    email?: string;
    phone?: string;
    otp: string;
  }) => {
    const u = await api.register(params);
    setServerUrlState(api.baseUrl);
    setUser(u);
    toast(`Đăng ký thành công! Chào mừng ${u.full_name}.`, 'success');
  };

  const logout = () => {
    api.clearSession();
    setUser(null);
    setStations([]);
    toast('Đã đăng xuất khỏi ThermoGuard.', 'info');
  };

  const setServerUrl = (url: string) => {
    api.setServerUrl(url);
    setServerUrlState(api.baseUrl);
    toast(`Đã đổi máy chủ sang ${api.baseUrl}`, 'info');
  };

  const updateUserLocal = (u: AppUser) => {
    api.saveSession(api.token, u);
    setUser(u);
  };

  const enableWebNotifications = async () => {
    if (typeof window === 'undefined' || !('Notification' in window)) {
      toast('Trình duyệt hiện tại không hỗ trợ Web Notification.', 'error');
      return;
    }
    const perm = await Notification.requestPermission();
    const ok = perm === 'granted';
    setWebNotifyEnabled(ok);
    if (ok) {
      toast('Đã bật thông báo đẩy trên trình duyệt Web!', 'success');
      try {
        new Notification('🔔 ThermoGuard Web', { body: 'Trình duyệt sẽ tự báo động khi có trạm vượt ngưỡng!' });
      } catch {}
    } else {
      toast('Bạn đã từ chối quyền thông báo của trình duyệt.', 'info');
    }
  };

  const toggleVoiceAlert = () => {
    setVoiceAlertEnabled((prev) => {
      const next = !prev;
      localStorage.setItem('tg_web_voice_alert', next ? '1' : '0');
      toast(next ? 'Đã bật Còi & Giọng nói cảnh báo tiếng Việt!' : 'Đã tắt âm thanh cảnh báo trên Web.', 'info');
      return next;
    });
  };

  const toggleTheme = () => {
    setTheme((prev) => {
      const next = prev === 'dark' ? 'light' : 'dark';
      toast(next === 'light' ? 'Đã chuyển sang Giao diện Sáng (Light Mode)' : 'Đã chuyển sang Giao diện Tối (Dark Mode)', 'info');
      return next;
    });
  };

  return (
    <SessionContext.Provider
      value={{
        user,
        ready,
        isAdmin: user?.role === 'admin',
        serverUrl,
        stations,
        stationsLoading,
        lastSyncedAt,
        openAlertsCount,
        webNotifyEnabled,
        voiceAlertEnabled,
        theme,
        enableWebNotifications,
        toggleVoiceAlert,
        toggleTheme,
        refreshStations,
        login,
        register,
        logout,
        setServerUrl,
        updateUserLocal,
        toast,
        toasts,
      }}
    >
      {children}
    </SessionContext.Provider>
  );
};

export function useSession() {
  const ctx = useContext(SessionContext);
  if (!ctx) throw new Error('useSession must be used inside SessionProvider');
  return ctx;
}
