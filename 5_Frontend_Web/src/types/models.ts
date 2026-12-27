export interface AppUser {
  id: number;
  username: string;
  full_name: string;
  phone?: string | null;
  email?: string | null;
  role: 'admin' | 'viewer' | string;
  station_ids: number[];
}

export interface RelayLog {
  action: string;
  source: string;
  reason: string;
  full_name?: string | null;
  created_at?: string | null;
}

export interface Stats24h {
  p_min?: number | null;
  p_max?: number | null;
  p_avg?: number | null;
  a_min?: number | null;
  a_max?: number | null;
  h_avg?: number | null;
  n: number;
  relay_on: number;
}

export interface Station {
  id: number;
  device_code: string;
  name: string;
  profile: string;
  location?: string | null;
  description?: string | null;
  relay_label: string;
  relay_mode: 'AUTO' | 'ON' | 'OFF' | string;
  relay_state: number;
  status: 'OK' | 'WARNING' | 'DANGER' | 'OFFLINE' | string;
  online: boolean;
  air_temp?: number | null;
  air_hum?: number | null;
  dew_point?: number | null;
  probe_temp?: number | null;
  pico_temp?: number | null;
  light_pct: number;
  light_raw: number;
  air_temp_max: number;
  air_hum_max: number;
  probe_temp_min: number;
  probe_temp_max: number;
  tds_max?: number | null;
  dew_margin: number;
  hysteresis: number;
  offset_air: number;
  offset_probe: number;
  offline_after: number;
  open_alerts: number;
  send_interval: number;
  rssi?: number | null;
  last_seen?: string | null;
  firmware?: string | null;
  oled_msg?: string | null;
  api_key?: string | null;
  ip_lock?: string | null;
  allowed_ip?: string | null;
  last_ip?: string | null;
  ingest_auth?: string | null;
  invite_code?: string | null;
  qr_data?: string | null;
  key_version?: number;
  spark?: (number | null)[];
  relay_logs?: RelayLog[];
  stats24h?: Stats24h | null;
  viewers?: AppUser[];
  viewer_ids?: number[];
  station_id?: number | null;
  station_name?: string | null;
  device_id?: number | null;
  device_name?: string | null;
  aqi?: number | null;
  gas_ppm?: number | null;
  soil_hum?: number | null;
  water_level?: number | null;
  tds?: number | null;
  water_quality?: string | null;
  gps_sats?: number | null;
  gps_alt?: number | null;
  gps_speed?: number | null;
}

export interface SeriesPoint {
  t: string;
  label: string;
  air_temp: number | null;
  air_hum: number | null;
  dew_point: number | null;
  probe_temp: number | null;
  pico_temp: number | null;
  light: number | null;
  tds: number | null;
  relay: number;
}

export interface ReadingRow {
  id: number;
  recorded_at?: string;
  air_temp?: number | null;
  air_hum?: number | null;
  dew_point?: number | null;
  probe_temp?: number | null;
  pico_temp?: number | null;
  light_pct?: number;
  tds?: number | null;
  relay_state?: number;
  status?: string;
  rssi?: number | null;
}

export interface AlertItem {
  id: number;
  device_id: number;
  station_id?: number;
  level: string;
  type: string;
  message: string;
  device_name: string;
  device_code: string;
  profile: string;
  is_resolved: boolean | number;
  created_at?: string;
  resolved_at?: string | null;
  acknowledged_at?: string | null;
  ack_name?: string | null;
}

export interface AlertPage {
  rows: AlertItem[];
  total: number;
  page: number;
  pages: number;
  counts: {
    open_total: number;
    open_danger: number;
    unack: number;
    last24h: number;
  };
}

export interface StationActuator {
  id: string;
  name: string;
  type: string;
  state: boolean;
  mode: string;
  level: number;
  icon: string;
  description: string;
  updated_at: string;
}

export interface AutomationRule {
  id: string;
  station_id: number;
  name: string;
  icon: string;
  is_enabled: boolean;
  condition_type: string;
  threshold_value: number;
  action_type: string;
  target_id: string;
  target_name: string;
  target_level: number;
  duration_seconds: number;
  notify_alert: boolean;
  run_once: boolean;
  is_active_incident?: boolean;
  active_state_text?: string | null;
  last_triggered_at?: string | null;
  trigger_count?: number;
  created_at?: string;
}

export interface RelaySchedule {
  id: number;
  station_id: number;
  device_id: number;
  type: string;
  target_mode: string;
  duration_minutes: number;
  time_of_day?: string;
  seconds_remaining: number;
  executed: boolean;
  created_at: string;
}

export interface AiRecommendation {
  type: 'success' | 'info' | 'warning' | 'danger' | string;
  title: string;
  description: string;
  action_key?: string | null;
  actionKey?: string | null;
}

export interface AiDiagnosis {
  station_id: number;
  station_name: string;
  location: string;
  board?: string;
  is_online: boolean;
  health_score: number;
  health_status: string;
  current_temp: number;
  current_hum: number;
  probe_temp?: number | null;
  tds?: number | null;
  dew_point: number;
  dew_margin: number;
  condensation_risk: string;
  wifi_quality: string;
  rssi: number;
  temp_trend: string;
  anomalies_count: number;
  anomalies: string[];
  forecast_1h: string;
  spoken_summary?: string;
  recommendations: AiRecommendation[];
  analyzed_at: string;
}

export interface AiBriefing {
  ok: boolean;
  generated_at: string;
  online_stations: number;
  total_stations: number;
  open_alerts: number;
  markdown: string;
  spoken_text: string;
}

export interface SystemAiOverview {
  total_stations: number;
  online_stations: number;
  offline_stations: number;
  active_alerts: number;
  system_health_score: number;
  status_grade: string;
  last_audit_at: string;
}

export interface AiActionItem {
  type: string;
  mode?: string;
  temp_max?: number;
  hum_max?: number;
  executed: boolean;
  message: string;
}

export interface AiChatMessage {
  role: 'user' | 'assistant';
  content: string;
  spoken?: string;
  time: string;
  suggestions?: string[];
  action?: AiActionItem | null;
  model?: string;
}

export interface TeamMessageItem {
  id: number;
  user_id: number;
  sender_name: string;
  sender_role: string;
  station_id?: number | null;
  station_name?: string | null;
  category: 'CHAT' | 'INCIDENT' | 'MAINTENANCE' | 'RESOLVED' | string;
  content: string;
  attached_telemetry?: string | null;
  image_url?: string | null;
  created_at: string;
}

export interface WeatherInfo {
  is_live: boolean;
  source: string;
  location_name: string;
  lat: number;
  lon: number;
  observation_time?: string;
  current: {
    temp: number;
    feels_like: number;
    humidity: number;
    dew_point: number;
    cloud_cover: number;
    pressure_hpa: number;
    wind_kmh: number;
    uv_index: number;
    precipitation_mm: number;
    is_day: boolean;
    condition: string;
    icon: string;
  };
  comparison?: {
    indoor_temp?: number | null;
    indoor_hum?: number | null;
    delta_temp?: number | null;
    delta_hum?: number | null;
    advice?: string;
  };
  hourly: {
    time: string;
    temp: number;
    rain_prob: number;
    condition: string;
    icon: string;
    is_day: boolean;
  }[];
  forecast: {
    date: string;
    min_temp: number;
    max_temp: number;
    rain_prob: number;
    uv_max: number;
    condition: string;
    icon: string;
  }[];
}

export interface GpsRoutePoint {
  lat: number;
  lon: number;
  recorded_at?: string;
  temp?: number | null;
  tds?: number | null;
  speed?: number | null;
}

export interface PushStatusInfo {
  ok: boolean;
  configured: boolean;
  project_id?: string | null;
  oauth_verified?: boolean | null;
  devices: number;
}

export interface StationQrInfo {
  ok: boolean;
  station_id: number;
  station_name: string;
  invite_code: string;
  qr_data: string;
}

export function formatReadingStatus(raw?: string | null): { label: string; cls: string } {
  const s = (raw || 'OK').toUpperCase();
  if (s === 'DANGER' || s.includes('DANGER') || s.includes('OVER')) {
    return { label: 'NGUY HIỂM', cls: 'bg-rose-500/15 text-rose-300 border-rose-500/35' };
  }
  if (s === 'WARNING' || s.includes('WARN')) {
    return { label: 'CẢNH BÁO', cls: 'bg-amber-500/15 text-amber-300 border-amber-500/35' };
  }
  if (s === 'OFFLINE') {
    return { label: 'MẤT KẾT NỐI', cls: 'bg-slate-700/50 text-slate-300 border-slate-600/50' };
  }
  if (s.endsWith('_ON')) {
    return { label: 'ĐANG XỬ LÝ', cls: 'bg-sky-500/15 text-sky-300 border-sky-400/35' };
  }
  return { label: 'ỔN ĐỊNH', cls: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35' };
}

export function isEsp32Station(s: Station): boolean {
  const code = (s.device_code || '').toUpperCase();
  const fw = (s.firmware || '').toLowerCase();
  const name = (s.name || '').toUpperCase();
  const devName = (s.device_name || '').toUpperCase();
  return (
    code.includes('ESP') ||
    fw.includes('esp') ||
    name.includes('ESP') ||
    name.replace(/\s+/g, '') === 'TRAM2' ||
    devName.includes('ESP')
  );
}

export function parseCoordinates(loc?: string | null): { lat: number; lon: number; address: string; hasCoords: boolean } {
  const raw = loc || '';
  const match = raw.match(/\(([-+]?[0-9]*\.?[0-9]+)\s*,\s*([-+]?[0-9]*\.?[0-9]+)\)/);
  if (match) {
    const lat = parseFloat(match[1]);
    const lon = parseFloat(match[2]);
    const address = raw.replace(match[0], '').trim() || `Tọa độ (${lat.toFixed(4)}, ${lon.toFixed(4)})`;
    if (!Number.isNaN(lat) && !Number.isNaN(lon) && (Math.abs(lat) > 0.01 || Math.abs(lon) > 0.01)) {
      return { lat, lon, address, hasCoords: true };
    }
  }
  return { lat: 10.822, lon: 106.6257, address: raw || 'TP. Hồ Chí Minh', hasCoords: false };
}

export function formatConditionText(rule: AutomationRule): string {
  const val = Number.isInteger(rule.threshold_value)
    ? String(rule.threshold_value)
    : Number(rule.threshold_value).toFixed(1);
  switch (rule.condition_type) {
    case 'TEMP_GT': return `Nhiệt độ ≥ ${val}°C`;
    case 'TEMP_LT': return `Nhiệt độ ≤ ${val}°C`;
    case 'PROBE_GT': return `Nhiệt độ nước ≥ ${val}°C`;
    case 'PROBE_LT': return `Nhiệt độ nước ≤ ${val}°C`;
    case 'HUM_GT': return `Độ ẩm ≥ ${val}%`;
    case 'HUM_LT': return `Độ ẩm ≤ ${val}%`;
    case 'LIGHT_GT': return `Trời tối (Độ tối ≥ ${val}%)`;
    case 'LIGHT_LT': return `Trời sáng (Độ tối ≤ ${val}%)`;
    case 'DEW_MARGIN_LT': return `Biên sương ≤ ${val}°C`;
    case 'TDS_GT': return `Nước TDS ≥ ${val} ppm`;
    default: return `${rule.condition_type} ${val}`;
  }
}

export function formatActionText(rule: AutomationRule): string {
  const alertPart = rule.notify_alert ? '🔔 Báo cảnh báo' : '';
  if (rule.target_id === 'none') {
    return rule.notify_alert ? '🔔 Chỉ gửi cảnh báo' : 'Không thực thi';
  }
  let devPart = '';
  if (rule.target_id === 'relay') {
    devPart = rule.action_type === 'RELAY_ON' || rule.action_type === 'ACTUATOR_ON' ? 'Bật Rơ-le' : 'Tắt Rơ-le';
  } else {
    const dur =
      rule.duration_seconds > 0
        ? rule.duration_seconds >= 60 && rule.duration_seconds % 60 === 0
          ? ` (${rule.duration_seconds / 60} phút)`
          : ` (${rule.duration_seconds}s)`
        : ' (tới khi ổn định)';
    const act = rule.action_type === 'ACTUATOR_ON' ? 'Bật' : 'Tắt';
    devPart = `${act} ${rule.target_name}${dur}`;
  }
  const base = alertPart ? `${alertPart} + ${devPart}` : devPart;
  return rule.run_once ? `${base} · 1 lần` : base;
}
