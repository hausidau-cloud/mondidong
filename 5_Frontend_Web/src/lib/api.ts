import type {
  AiBriefing,
  AiDiagnosis,
  AlertPage,
  AppUser,
  AutomationRule,
  GpsRoutePoint,
  PushStatusInfo,
  ReadingRow,
  RelaySchedule,
  SeriesPoint,
  Station,
  StationActuator,
  StationQrInfo,
  SystemAiOverview,
  TeamMessageItem,
  WeatherInfo,
} from '../types/models';
import { parseCoordinates } from '../types/models';

const STORAGE_URL = 'tg_web_server_url';
const STORAGE_TOKEN = 'tg_web_token';
const STORAGE_USER = 'tg_web_user';
const STORAGE_GEMINI = 'tg_web_gemini_key';

export const DEFAULT_CLOUD_SERVER = 'https://mondidong.onrender.com';

export class ApiError extends Error {
  status?: number;
  constructor(message: string, status?: number) {
    super(message);
    this.status = status;
  }
}

export function normalizeServerUrl(url: string): string {
  let u = (url || '').trim();
  if (!u) return getDefaultServerUrl();
  if (!u.startsWith('http://') && !u.startsWith('https://')) {
    u = 'https://' + u;
  }
  while (u.endsWith('/')) u = u.slice(0, -1);
  if (u.endsWith('/api')) u = u.slice(0, -4);
  return u;
}

export function getDefaultServerUrl(): string {
  // Nếu web được serve trực tiếp từ chính Backend C# trên Render/Localhost thì tự dùng origin đó
  if (typeof window !== 'undefined') {
    const origin = window.location.origin;
    if (origin.includes('onrender.com') || origin.includes(':5000')) {
      return origin;
    }
  }
  return DEFAULT_CLOUD_SERVER;
}

class ThermoGuardApi {
  baseUrl: string;
  token: string | null;
  user: AppUser | null;
  geminiKey: string;
  onAuthExpired?: () => void;

  constructor() {
    this.baseUrl = localStorage.getItem(STORAGE_URL) || getDefaultServerUrl();
    this.token = localStorage.getItem(STORAGE_TOKEN);
    const savedUser = localStorage.getItem(STORAGE_USER);
    this.user = savedUser ? JSON.parse(savedUser) : null;
    this.geminiKey = localStorage.getItem(STORAGE_GEMINI) || '';
  }

  setServerUrl(url: string) {
    this.baseUrl = normalizeServerUrl(url);
    localStorage.setItem(STORAGE_URL, this.baseUrl);
  }

  setGeminiKey(key: string) {
    const clean = key.trim();
    this.geminiKey = clean;
    if (clean) localStorage.setItem(STORAGE_GEMINI, clean);
    else localStorage.removeItem(STORAGE_GEMINI);
  }

  saveSession(token: string | null, user: AppUser | null) {
    this.token = token;
    this.user = user;
    if (token) localStorage.setItem(STORAGE_TOKEN, token);
    else localStorage.removeItem(STORAGE_TOKEN);
    if (user) localStorage.setItem(STORAGE_USER, JSON.stringify(user));
    else localStorage.removeItem(STORAGE_USER);
  }

  clearSession() {
    this.saveSession(null, null);
  }

  private headers(): Record<string, string> {
    const h: Record<string, string> = {
      'Content-Type': 'application/json',
      Accept: 'application/json',
    };
    if (this.token) {
      h['Authorization'] = `Bearer ${this.token}`;
    }
    return h;
  }

  private async request<T = any>(path: string, init: RequestInit = {}): Promise<T> {
    const cleanPath = path.replace(/^\/+/, '').replace('.php', '');
    const url = `${this.baseUrl}/api/${cleanPath}`;
    let res: Response;
    try {
      res = await fetch(url, {
        ...init,
        headers: {
          ...this.headers(),
          ...(init.headers as Record<string, string> | undefined),
        },
      });
    } catch {
      throw new ApiError(`Không kết nối được tới máy chủ (${this.baseUrl}). Kiểm tra mạng hoặc địa chỉ server.`);
    }

    let data: any;
    try {
      data = await res.json();
    } catch {
      throw new ApiError(`Máy chủ trả về dữ liệu không hợp lệ (HTTP ${res.status}).`, res.status);
    }

    if (res.status === 401 && this.token) {
      this.clearSession();
      this.onAuthExpired?.();
    }
    if (data?.ok === false) {
      throw new ApiError(data?.error || 'Lỗi không xác định', res.status);
    }
    if (!res.ok && data?.ok !== true) {
      throw new ApiError(data?.error || data?.title || `HTTP ${res.status}`, res.status);
    }
    return data as T;
  }

  get<T = any>(path: string) {
    return this.request<T>(path, { method: 'GET' });
  }
  post<T = any>(path: string, body: unknown) {
    return this.request<T>(path, { method: 'POST', body: JSON.stringify(body) });
  }
  put<T = any>(path: string, body: unknown) {
    return this.request<T>(path, { method: 'PUT', body: JSON.stringify(body) });
  }
  delete<T = any>(path: string) {
    return this.request<T>(path, { method: 'DELETE' });
  }

  // ---------------- AUTH ----------------
  async login(serverUrl: string, username: string, password: string): Promise<AppUser> {
    this.setServerUrl(serverUrl);
    const j = await this.post<{ ok: boolean; token: string; user: AppUser }>('auth/login', {
      username,
      password,
    });
    this.saveSession(j.token, j.user);
    return j.user;
  }

  async me(): Promise<AppUser | null> {
    if (!this.token) return null;
    try {
      const j = await this.get<{ ok: boolean; user: AppUser }>('auth/me');
      if (j.user) {
        this.saveSession(this.token, j.user);
        return j.user;
      }
      return this.user;
    } catch (e: any) {
      if (e?.status === 401) {
        this.clearSession();
        return null;
      }
      return this.user;
    }
  }

  async sendOtp(serverUrl: string, target: string, purpose: 'register' | 'forgot_password' = 'register') {
    this.setServerUrl(serverUrl);
    const t = target.trim();
    return this.post('auth/send-otp', {
      target: t,
      email: t.includes('@') ? t : '',
      phone: !t.includes('@') ? t : '',
      purpose,
    });
  }

  async register(params: {
    serverUrl: string;
    username: string;
    password: string;
    fullName: string;
    email?: string;
    phone?: string;
    otp: string;
  }): Promise<AppUser> {
    this.setServerUrl(params.serverUrl);
    const j = await this.post<{ ok: boolean; token: string; user: AppUser }>('auth/register', {
      username: params.username,
      password: params.password,
      full_name: params.fullName,
      email: params.email || '',
      phone: params.phone || '',
      otp: params.otp,
    });
    this.saveSession(j.token, j.user);
    return j.user;
  }

  async changePassword(oldPw: string, newPw: string) {
    return this.put('auth/password', { old: oldPw, new: newPw });
  }

  async forgotPassword(params: {
    serverUrl: string;
    target: string;
    otp: string;
    newPassword: string;
  }) {
    this.setServerUrl(params.serverUrl);
    const t = params.target.trim();
    return this.post<{ ok: boolean; message?: string; username?: string }>('auth/forgot-password', {
      target: t,
      email: t.includes('@') ? t : undefined,
      phone: !t.includes('@') ? t : undefined,
      otp: params.otp.trim(),
      new_password: params.newPassword,
    });
  }

  // ---------------- STATIONS & TELEMETRY ----------------
  async getStations(): Promise<Station[]> {
    const j = await this.get<any>('stations');
    return (j.stations ?? j.devices ?? []) as Station[];
  }

  async getStation(id: number): Promise<Station> {
    const j = await this.get<any>(`stations?id=${id}`);
    return (j.station ?? j.device) as Station;
  }

  async createStation(payload: { name: string; location: string; relay_label: string; description: string }) {
    return this.post('stations', payload);
  }

  async updateStation(id: number, payload: Record<string, any>) {
    return this.put(`stations/${id}`, payload);
  }

  async deleteStation(id: number) {
    return this.delete(`stations/${id}`);
  }

  async joinStation(code: string) {
    return this.post('stations/join', { code: code.trim() });
  }

  async getGpsHistory(stationId: number): Promise<GpsRoutePoint[]> {
    const j = await this.get<any>(`stations/${stationId}/gps-history`);
    const pts = Array.isArray(j.points) ? j.points : [];
    return pts
      .map((p: any) => ({
        lat: Number(p.lat ?? p.latitude ?? 0),
        lon: Number(p.lon ?? p.lng ?? p.longitude ?? 0),
        recorded_at: p.recorded_at ?? p.time ?? p.created_at ?? '',
        temp: p.air_temp ?? p.temp ?? null,
        tds: p.tds ?? null,
        speed: p.speed ?? p.gps_speed ?? null,
      }))
      .filter((p: GpsRoutePoint) => Math.abs(p.lat) > 0.01 || Math.abs(p.lon) > 0.01);
  }

  async getStationQr(stationId: number): Promise<StationQrInfo> {
    return this.get<StationQrInfo>(`stations/${stationId}/qr`);
  }

  async getStationViewers(stationId: number): Promise<AppUser[]> {
    const j = await this.get<any>(`stations/${stationId}/viewers`);
    return (j.viewers || []) as AppUser[];
  }

  async removeStationViewer(deviceId: number, userId: number) {
    return this.delete(`stations/${deviceId}/viewers/${userId}`);
  }

  async getSeries(deviceId: number, range: '1h' | '6h' | '24h' | '7d' = '6h'): Promise<SeriesPoint[]> {
    const j = await this.get<any>(`readings?device_id=${deviceId}&range=${range}`);
    const raw = j.series;
    const fmtLabel = (s: string) => {
      if (!s) return '';
      const clean = s.replace('T', ' ');
      return range === '7d' ? clean.slice(5, 16) : clean.slice(11, 16);
    };

    if (Array.isArray(raw)) {
      return raw.map((item: any) => {
        const t = String(item.t ?? item.recorded_at ?? '');
        const at = item.air_t ?? item.air_temp ?? null;
        const ah = item.air_h ?? item.air_hum ?? null;
        let dp = item.dew_point ?? item.dew ?? null;
        if (dp === null && at !== null && ah !== null && ah > 0) {
          const b = 17.62, c = 243.12;
          const g = Math.log(ah / 100) + (b * at) / (c + at);
          dp = Number(((c * g) / (b - g)).toFixed(1));
        }
        return {
          t,
          label: fmtLabel(t),
          air_temp: at !== null ? Number(at) : null,
          air_hum: ah !== null ? Number(ah) : null,
          dew_point: dp !== null ? Number(dp) : null,
          probe_temp: item.probe ?? item.probe_temp ?? null,
          pico_temp: item.pico_t ?? item.pico_temp ?? null,
          light: item.light ?? item.light_pct ?? null,
          tds: item.tds ?? null,
          relay: Number(item.relay ?? item.relay_state ?? 0),
        };
      });
    }

    if (raw && typeof raw === 'object' && Array.isArray(raw.t)) {
      const len = raw.t.length;
      const out: SeriesPoint[] = [];
      for (let i = 0; i < len; i++) {
        const t = String(raw.t[i] ?? '');
        out.push({
          t,
          label: fmtLabel(t),
          air_temp: raw.air_temp?.[i] ?? null,
          air_hum: raw.air_hum?.[i] ?? null,
          dew_point: raw.dew_point?.[i] ?? null,
          probe_temp: raw.probe_temp?.[i] ?? null,
          pico_temp: raw.pico_temp?.[i] ?? null,
          light: (raw.light?.[i] ?? raw.light_pct?.[i]) ?? null,
          tds: raw.tds?.[i] ?? null,
          relay: Number(raw.relay?.[i] ?? 0),
        });
      }
      return out;
    }

    return [];
  }

  async getReadingsTable(deviceId: number, page = 1): Promise<{ rows: ReadingRow[]; total: number; page: number; pages: number }> {
    const j = await this.get<any>(`readings?device_id=${deviceId}&mode=table&page=${page}`);
    return {
      rows: j.rows || [],
      total: Number(j.total || 0),
      page: Number(j.page || 1),
      pages: Number(j.pages || 1),
    };
  }

  // ---------------- CONTROL, ACTUATORS, AUTOMATION & SCHEDULES ----------------
  async setRelayMode(deviceId: number, mode: 'AUTO' | 'ON' | 'OFF') {
    return this.post<{ ok: boolean; note?: string }>('control?action=relay', { device_id: deviceId, mode });
  }

  async setOledMessage(deviceId: number, msg: string) {
    return this.post<{ ok: boolean; msg?: string }>('control?action=oled', { device_id: deviceId, msg });
  }

  async saveThresholds(deviceId: number, values: Record<string, any>) {
    return this.post('control?action=thresholds', { device_id: deviceId, ...values });
  }

  async revealKey(deviceId: number, password: string) {
    const j = await this.post<{ ok: boolean; api_key: string }>('control?action=reveal_key', {
      device_id: deviceId,
      password,
    });
    return j.api_key;
  }

  async rotateKey(deviceId: number, password: string) {
    const j = await this.post<{ ok: boolean; api_key: string }>('control?action=rotate_key', {
      device_id: deviceId,
      password,
    });
    return j.api_key;
  }

  async triggerOta(stationId: number, deviceCode?: string) {
    return this.post<{ ok: boolean; message?: string }>('ota/trigger', {
      station_id: stationId,
      ...(deviceCode ? { device_code: deviceCode } : {}),
    });
  }

  async getActuators(stationId: number): Promise<StationActuator[]> {
    const j = await this.get<any>(`control/actuators/${stationId}`);
    return (j.actuators || []) as StationActuator[];
  }

  async updateActuator(params: {
    station_id: number;
    actuator_id: string;
    state?: boolean;
    mode?: string;
    level?: number;
  }) {
    return this.post<{ ok: boolean; actuator?: StationActuator }>('control/actuator', params);
  }

  async saveActuatorConfig(params: {
    station_id: number;
    id?: string;
    name: string;
    type: string;
    mode: 'AUTO' | 'MANUAL';
    description: string;
  }) {
    return this.post<{ ok: boolean; actuator?: StationActuator; message?: string }>('control/actuator/save', params);
  }

  async deleteActuator(stationId: number, actuatorId: string) {
    return this.delete<{ ok: boolean; message?: string }>(`control/actuator/${stationId}/${encodeURIComponent(actuatorId)}`);
  }

  async testActuator(stationId: number, actuatorId: string, durationSeconds = 5) {
    return this.post('control/actuator/test', {
      station_id: stationId,
      actuator_id: actuatorId,
      duration_seconds: durationSeconds,
    });
  }

  async getAutomations(stationId: number): Promise<AutomationRule[]> {
    const j = await this.get<any>(`control/automations/${stationId}`);
    return (j.automations || []) as AutomationRule[];
  }

  async saveAutomation(rule: Partial<AutomationRule>) {
    return this.post('control/automation', rule);
  }

  async toggleAutomation(ruleId: string, enabled: boolean) {
    return this.post('control/automation/toggle', { rule_id: ruleId, enabled });
  }

  async deleteAutomation(ruleId: string) {
    return this.delete(`control/automation/${ruleId}`);
  }

  async runAutomation(ruleId: string) {
    return this.post('control/automation/run', { rule_id: ruleId });
  }

  async getSchedules(stationId: number): Promise<RelaySchedule[]> {
    const j = await this.get<any>(`control/schedule/${stationId}`);
    return (j.schedules || []) as RelaySchedule[];
  }

  async createSchedule(stationId: number, minutes: number, targetMode: 'ON' | 'OFF' | 'AUTO') {
    return this.post('control/schedule', {
      station_id: stationId,
      minutes,
      target_mode: targetMode,
      type: 'COUNTDOWN',
    });
  }

  async cancelSchedule(scheduleId: number) {
    return this.delete(`control/schedule/${scheduleId}`);
  }

  // ---------------- ALERTS ----------------
  async getAlerts(params: { state?: string; deviceId?: number; level?: string; page?: number; limit?: number } = {}): Promise<AlertPage> {
    const q = new URLSearchParams();
    q.set('state', params.state || 'open');
    q.set('limit', String(params.limit || 40));
    q.set('page', String(params.page || 1));
    if (params.deviceId) q.set('device_id', String(params.deviceId));
    if (params.level) q.set('level', params.level);
    return this.get<AlertPage>(`alerts?${q.toString()}`);
  }

  async ackAlert(id: number) {
    return this.post('alerts?action=ack', { id });
  }

  async resolveAlert(id: number) {
    return this.post('alerts?action=resolve', { id });
  }

  async ackAllAlerts() {
    return this.post('alerts?action=ack_all', {});
  }

  // ---------------- AI & WEATHER ----------------
  async getSystemAiOverview(): Promise<SystemAiOverview> {
    return this.get<SystemAiOverview>('ai/system-overview');
  }

  async getAiBriefing(): Promise<AiBriefing> {
    return this.get<AiBriefing>('ai/briefing');
  }

  async diagnoseStation(stationId: number): Promise<AiDiagnosis> {
    return this.get<AiDiagnosis>(`ai/diagnose/${stationId}`);
  }

  async getSensorDiagnostics(stationId: number) {
    return this.get<any>(`ai/sensor-diagnostics/${stationId}`);
  }

  async askAiChat(stationId: number, message: string, history?: { role: string; content: string }[]) {
    return this.post<any>('ai/chat', {
      station_id: stationId,
      message,
      history,
      ...(this.geminiKey ? { gemini_key: this.geminiKey } : {}),
    });
  }

  async getWeather(station: Station): Promise<WeatherInfo | null> {
    const stId = station.station_id ?? station.id;
    try {
      const j = await this.get<any>(`weather?station_id=${stId}`);
      if (j?.ok && j?.is_live) {
        return j as WeatherInfo;
      }
    } catch {
      // Fallback directly to Open-Meteo just like Flutter App
    }

    try {
      const { lat, lon, address } = parseCoordinates(station.location);
      const url =
        `https://api.open-meteo.com/v1/forecast?latitude=${lat.toFixed(4)}&longitude=${lon.toFixed(4)}` +
        `&current=temperature_2m,relative_humidity_2m,apparent_temperature,is_day,precipitation,weather_code,cloud_cover,surface_pressure,wind_speed_10m,dew_point_2m,uv_index` +
        `&hourly=temperature_2m,precipitation_probability,weather_code,is_day` +
        `&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,uv_index_max` +
        `&timezone=Asia%2FHo_Chi_Minh&forecast_days=4`;
      const r = await fetch(url);
      if (!r.ok) return null;
      const d = await r.json();
      const cur = d.current || {};
      const outTemp = Number(cur.temperature_2m ?? 31);
      const outHum = Number(cur.relative_humidity_2m ?? 65);
      const inTemp = station.air_temp ?? station.probe_temp ?? null;
      const dTemp = inTemp !== null ? Number((inTemp - outTemp).toFixed(1)) : null;

      return {
        is_live: true,
        source: 'Open-Meteo High-Res API',
        location_name: address || 'TP. Hồ Chí Minh',
        lat,
        lon,
        observation_time: String(cur.time || '').slice(11, 16),
        current: {
          temp: outTemp,
          feels_like: Number(cur.apparent_temperature ?? outTemp + 1.5),
          humidity: outHum,
          dew_point: Number(cur.dew_point_2m ?? 23),
          cloud_cover: Number(cur.cloud_cover ?? 30),
          pressure_hpa: Number(cur.surface_pressure ?? 1009),
          wind_kmh: Number(cur.wind_speed_10m ?? 10),
          uv_index: Number(cur.uv_index ?? 5),
          precipitation_mm: Number(cur.precipitation ?? 0),
          is_day: Number(cur.is_day ?? 1) === 1,
          condition: Number(cur.weather_code) >= 51 ? 'Có mưa rào' : Number(cur.weather_code) <= 1 ? 'Nắng đẹp' : 'Có mây rải rác',
          icon: 'partly_cloudy',
        },
        comparison: {
          indoor_temp: inTemp,
          indoor_hum: station.air_hum ?? null,
          delta_temp: dTemp,
          delta_hum: station.air_hum != null ? Number((station.air_hum - outHum).toFixed(1)) : null,
          advice:
            dTemp !== null && dTemp >= 2.5
              ? `Trong trạm nóng hơn ngoài trời +${dTemp}°C — khuyến nghị bật quạt đối lưu / phun sương.`
              : `Vi khí hậu trong trạm cân bằng tốt với ngoài trời.`,
        },
        hourly: (d.hourly?.time || []).slice(0, 12).map((t: string, idx: number) => ({
          time: idx === 0 ? 'Bây giờ' : t.slice(11, 16),
          temp: Number(d.hourly.temperature_2m?.[idx] ?? outTemp),
          rain_prob: Number(d.hourly.precipitation_probability?.[idx] ?? 0),
          condition: 'Dự báo',
          icon: 'partly_cloudy',
          is_day: Number(d.hourly.is_day?.[idx] ?? 1) === 1,
        })),
        forecast: (d.daily?.time || []).slice(0, 4).map((dt: string, idx: number) => ({
          date: dt,
          min_temp: Number(d.daily.temperature_2m_min?.[idx] ?? 25),
          max_temp: Number(d.daily.temperature_2m_max?.[idx] ?? 34),
          rain_prob: Number(d.daily.precipitation_probability_max?.[idx] ?? 20),
          uv_max: Number(d.daily.uv_index_max?.[idx] ?? 6),
          condition: 'Dự báo ngày',
          icon: 'partly_cloudy',
        })),
      };
    } catch {
      return null;
    }
  }

  // ---------------- MESSAGES ----------------
  async getMessages(stationId?: number | null, limit = 60): Promise<TeamMessageItem[]> {
    const q = new URLSearchParams({ limit: String(limit) });
    if (stationId !== undefined && stationId !== null) {
      q.set('station_id', String(stationId));
    }
    const j = await this.get<any>(`messages?${q.toString()}`);
    return (j.messages || []) as TeamMessageItem[];
  }

  async sendMessage(params: {
    content: string;
    station_id?: number;
    category?: string;
    attached_telemetry?: string;
    image_url?: string;
  }) {
    return this.post<{ ok: boolean; data: TeamMessageItem }>('messages', params);
  }

  async deleteMessage(id: number) {
    return this.delete(`messages/${id}`);
  }

  // ---------------- REPORTS & COMPARE ----------------
  reportCsvUrl(stationId: number, from?: string, to?: string) {
    const q = new URLSearchParams();
    if (from) q.set('from', from);
    if (to) q.set('to', to);
    const qs = q.toString();
    return `${this.baseUrl}/api/reports/station/${stationId}/csv${qs ? '?' + qs : ''}`;
  }

  reportHtmlUrl(stationId: number, from?: string, to?: string) {
    const q = new URLSearchParams();
    if (from) q.set('from', from);
    if (to) q.set('to', to);
    const qs = q.toString();
    return `${this.baseUrl}/api/reports/station/${stationId}/html${qs ? '?' + qs : ''}`;
  }

  async compareStations(s1: number, s2: number) {
    return this.get<any>(`reports/compare?s1=${s1}&s2=${s2}`);
  }

  // ---------------- DEVICES & STAFF (ADMIN) ----------------
  async getDevices(): Promise<Station[]> {
    const j = await this.get<any>('devices');
    return (j.devices || []) as Station[];
  }

  async createDevice(payload: Record<string, any>) {
    return this.post('devices', payload);
  }

  async updateDevice(id: number, payload: Record<string, any>) {
    return this.put(`devices/${id}`, payload);
  }

  async deleteDevice(id: number) {
    return this.delete(`devices/${id}`);
  }

  async getUsers(): Promise<AppUser[]> {
    const j = await this.get<any>('users');
    return (j.users || []) as AppUser[];
  }

  async createUser(payload: { username: string; password: string; full_name: string; role: string; station_ids: number[] }) {
    return this.post('users', payload);
  }

  async updateUserStations(userId: number, stationIds: number[]) {
    return this.put(`users/${userId}/stations`, { station_ids: stationIds });
  }

  async deleteUser(userId: number) {
    return this.delete(`users/${userId}`);
  }

  async updateProfile(payload: { email?: string; full_name?: string }) {
    const j = await this.put<{ ok: boolean; user?: AppUser }>('users/profile', payload);
    if (j.user) {
      this.saveSession(this.token, j.user);
    }
    return j;
  }

  async testAlertEmail(email: string) {
    return this.post('users/test-alert-email', { email });
  }

  // ---------------- FIREBASE PUSH FCM ----------------
  async getPushStatus(verify = false): Promise<PushStatusInfo> {
    return this.get<PushStatusInfo>(`push/status${verify ? '?verify=true' : ''}`);
  }

  async testPush(delay = 0) {
    return this.post<{
      ok: boolean;
      configured: boolean;
      sent?: number;
      total?: number;
      scheduled_in?: number;
      message?: string;
    }>(`push/test${delay > 0 ? `?delay=${delay}` : ''}`, {});
  }

  async configurePush(serviceAccountJson: string) {
    return this.post<{ ok: boolean; project_id?: string; message?: string }>('push/configure', {
      service_account_json: serviceAccountJson.trim(),
    });
  }
}

export const api = new ThermoGuardApi();
