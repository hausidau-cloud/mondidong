import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { api } from '../lib/api';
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
