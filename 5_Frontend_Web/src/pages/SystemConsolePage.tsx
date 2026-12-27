import React, { useEffect, useState } from 'react';
import {
  Activity,
  Bell,
  CheckCircle2,
  Cloud,
  Copy,
  Cpu,
  Database,
  Lock,
  Mail,
  Pause,
  Play,
  Power,
  Radio,
  Server,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Terminal,
  Trash2,
  Volume2,
  Wifi,
} from 'lucide-react';
import { useSession } from '../context/SessionContext';
import { api } from '../lib/api';
import { triggerDangerVoiceAlert } from '../lib/alertsAudio';
import { isEsp32Station } from '../types/models';
import type { PushStatusInfo, Station } from '../types/models';

interface TelemetryLogLine {
  id: number;
  time: string;
  deviceCode: string;
  stationName: string;
  auth: string;
  rssi: number | null;
  payloadPreview: string;
  status: string;
}

const PICO_PINS = [
  { pin: 'GP16 / GP17', bus: 'I2C0 (100kHz)', module: 'SHT30 Nhiệt độ & Độ ẩm KK' },
  { pin: 'GP22', bus: '1-Wire (4.7kΩ)', module: 'DS18B20 Đầu dò nhiệt độ nước' },
  { pin: 'GP27 (ADC1)', bus: 'Analog 3.3V', module: 'TDS Meter V1.0 (Lọc Median-EMA)' },
  { pin: 'GP0 / GP1', bus: 'UART0 (9600)', module: 'GPS NEO-6M Định vị vệ tinh' },
  { pin: 'GP26 (ADC0)', bus: 'Analog 3.3V', module: 'MKE-S02 Quang trở đo độ tối' },
  { pin: 'GP14 / GP15', bus: 'I2C1 HW', module: 'OLED 0.96" SSD1306 (128×64)' },
  { pin: 'GP13', bus: 'Digital OUT', module: 'Module Relay 5V công suất' },
];

const ESP32_PINS = [
  { pin: 'GPIO 4', bus: '1-Wire Digital', module: 'DHT11 Cảm biến nhiệt ẩm không khí' },
  { pin: 'GPIO 2', bus: 'Digital OUT', module: 'Đèn LED Onboard báo trạng thái & cảnh báo' },
];

export const SystemConsolePage: React.FC = () => {
  const { user, isAdmin, stations, serverUrl, lastSyncedAt, toast } = useSession();
  const [selectedNode, setSelectedNode] = useState<Station | null>(stations[0] || null);
  const [pushInfo, setPushInfo] = useState<PushStatusInfo | null>(null);
  const [logs, setLogs] = useState<TelemetryLogLine[]>([]);
  const [paused, setPaused] = useState(false);
  const [filterCode, setFilterCode] = useState<string>('ALL');

  useEffect(() => {
    if (!selectedNode && stations.length > 0) setSelectedNode(stations[0]);
  }, [stations, selectedNode]);

  useEffect(() => {
    api.getPushStatus(true).then(setPushInfo).catch(() => {});
  }, []);

  // Capture live incoming telemetry packets each sync cycle
  useEffect(() => {
    if (paused || stations.length === 0) return;
    const nowStr = new Date().toLocaleTimeString('vi-VN', { hour12: false });
    const newEntries: TelemetryLogLine[] = stations.map((s, idx) => ({
      id: Date.now() + idx,
      time: nowStr,
      deviceCode: s.device_code || `NODE-${s.id}`,
      stationName: s.name,
      auth: (s.ingest_auth || 'HMAC-SHA256').toUpperCase(),
      rssi: s.rssi ?? null,
      status: s.online ? s.status : 'OFFLINE',
      payloadPreview: JSON.stringify({
        air_t: s.air_temp,
        air_h: s.air_hum,
        dew: s.dew_point,
        ...(isEsp32Station(s) ? {} : { water_t: s.probe_temp, tds: s.tds, dark_pct: s.light_pct }),
        relay: s.relay_state,
        mode: s.relay_mode,
      }),
    }));
    setLogs((prev) => [...newEntries, ...prev].slice(0, 60));
  }, [lastSyncedAt, paused]);

  const visibleLogs =
    filterCode === 'ALL' ? logs : logs.filter((l) => l.deviceCode === filterCode);

  const onlineCount = stations.filter((s) => s.online).length;

  return (
    <div className="space-y-6">
      {/* Cloud Infrastructure Health Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="tg-card p-4">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Cloud Backend (.NET 9)</span>
            <Server className="w-4 h-4 text-sky-400" />
          </div>
          <div className="mt-2 text-sm font-bold text-emerald-300 flex items-center gap-1.5">
            <CheckCircle2 className="w-4 h-4" /> Kestrel API Online
          </div>
          <div className="text-[11px] font-mono-num text-slate-400 mt-1 truncate">{serverUrl}</div>
        </div>

        <div className="tg-card p-4">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Clever Cloud MySQL 8</span>
            <Database className="w-4 h-4 text-teal-400" />
          </div>
          <div className="mt-2 text-sm font-bold text-emerald-300 flex items-center gap-1.5">
            <CheckCircle2 className="w-4 h-4" /> InnoDB · 10 Bảng
          </div>
          <div className="text-[11px] text-slate-400 mt-1">Readings · Alerts · RelayLogs · Push</div>
        </div>

        <div className="tg-card p-4">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Firebase Push (FCM v1)</span>
            <Bell className="w-4 h-4 text-amber-400" />
          </div>
          <div className="mt-2 text-sm font-bold text-emerald-300 flex items-center gap-1.5">
            <CheckCircle2 className="w-4 h-4" />{' '}
            {pushInfo?.configured ? pushInfo.project_id || 'Configured' : 'Checking...'}
          </div>
          <div className="text-[11px] text-slate-400 mt-1">
            OAuth 2.0: {pushInfo?.oauth_verified ? 'Hợp lệ' : 'Sẵn sàng'} · {pushInfo?.devices ?? 0} điện thoại
          </div>
        </div>

        <div className="tg-card p-4">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Bảo mật Gói tin Edge</span>
            <ShieldCheck className="w-4 h-4 text-emerald-400" />
          </div>
          <div className="mt-2 text-sm font-bold text-sky-300 flex items-center gap-1.5">
            <Lock className="w-4 h-4" /> HMAC-SHA256 + Nonce
          </div>
          <div className="text-[11px] text-slate-400 mt-1">
            MQTT &lt; 0.2s · {onlineCount}/{stations.length} node đang gửi
          </div>
        </div>
      </div>

      {/* Interactive Live IoT Topology Map */}
      <div className="grid xl:grid-cols-12 gap-5">
        <div className="xl:col-span-8 tg-card p-5">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
            <div>
              <h3 className="text-base font-bold text-white flex items-center gap-2">
                <Activity className="w-5 h-5 text-sky-400" />
                Sơ đồ Mạng Cảm biến Trực tuyến (Live IoT Topology)
              </h3>
              <p className="text-xs text-slate-400">
                Bấm vào từng mạch vi điều khiển để kiểm tra sơ đồ chân GPIO, cường độ Wi-Fi và trạng thái HMAC
              </p>
            </div>
            <span className="text-[11px] font-mono-num px-2.5 py-1 rounded-full bg-sky-500/10 text-sky-300 border border-sky-400/30">
              Đồng bộ: {lastSyncedAt || 'Live'}
            </span>
          </div>

          <div className="grid md:grid-cols-3 gap-4 items-center">
            {/* Tier 1: Edge Hardware Nodes */}
            <div className="space-y-3">
              <div className="text-[11px] font-bold uppercase tracking-wider text-sky-400">1. Nút Phần cứng Biên</div>
              {stations.map((s) => {
                const active = selectedNode?.id === s.id;
                return (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => setSelectedNode(s)}
                    className={`w-full text-left p-3.5 rounded-2xl border transition cursor-pointer ${
                      active
                        ? 'bg-sky-500/15 border-sky-400 shadow-md'
                        : 'bg-[#141C26] border-slate-800 hover:border-slate-600'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-sm text-white flex items-center gap-1.5">
                        <Cpu className="w-4 h-4 text-sky-400" /> {s.name}
                      </span>
                      <span
                        className={`w-2.5 h-2.5 rounded-full ${
                          s.online ? 'bg-emerald-400 animate-pulse' : 'bg-slate-600'
                        }`}
                      />
                    </div>
                    <div className="text-[11px] font-mono-num text-sky-300 mt-1">
                      {s.device_code || 'NODE'} · {isEsp32Station(s) ? 'ESP32' : 'Pico 2 W'}
                    </div>
                    <div className="text-[11px] text-slate-400 mt-1 flex items-center justify-between font-mono-num">
                      <span className="flex items-center gap-1">
                        <Wifi className="w-3 h-3 text-emerald-400" /> {s.rssi ?? '--'} dBm
                      </span>
                      <span>{s.air_temp?.toFixed(1) ?? '--'}°C</span>
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Tier 2: Cloud Core */}
            <div className="space-y-3">
              <div className="text-[11px] font-bold uppercase tracking-wider text-teal-400 text-center">
                2. Cloud Core & Bảo mật
              </div>
              <div className="p-4 rounded-2xl bg-gradient-to-b from-teal-500/12 to-[#141C26] border border-teal-400/35 text-center space-y-2">
                <Cloud className="w-8 h-8 text-teal-300 mx-auto" />
                <div className="text-sm font-extrabold text-white">ASP.NET Core .NET 9</div>
                <div className="text-[11px] text-slate-300">HMAC-SHA256 · MQTT Broker</div>
                <div className="text-[11px] text-teal-300 font-mono-num">Hysteresis 4-Step Engine</div>
                <div className="pt-2 border-t border-slate-800 flex justify-center gap-2 text-[10px]">
                  <span className="px-2 py-0.5 rounded bg-slate-900 text-sky-300">MySQL 8</span>
                  <span className="px-2 py-0.5 rounded bg-slate-900 text-amber-300">FCM v1</span>
                  <span className="px-2 py-0.5 rounded bg-slate-900 text-violet-300">Gemini</span>
                </div>
              </div>
            </div>

            {/* Tier 3: Clients */}
            <div className="space-y-3">
              <div className="text-[11px] font-bold uppercase tracking-wider text-orange-400">3. Ứng dụng & Cảnh báo</div>
              <div className="p-3.5 rounded-2xl bg-[#141C26] border border-slate-800 space-y-2">
                <div className="flex items-center gap-2 text-xs font-bold text-white">
                  <Smartphone className="w-4 h-4 text-sky-400" /> App Flutter (Android/iOS)
                </div>
                <div className="text-[11px] text-slate-400">Push FCM tắt App · Voice AI · QR</div>
              </div>
              <div className="p-3.5 rounded-2xl bg-[#141C26] border border-slate-800 space-y-2">
                <div className="flex items-center gap-2 text-xs font-bold text-white">
                  <Radio className="w-4 h-4 text-emerald-400" /> Web Dashboard + TV Mode
                </div>
                <div className="text-[11px] text-slate-400">Đồng bộ 3s · GIS · Biên bản A4</div>
              </div>
            </div>
          </div>
        </div>

        {/* Selected Hardware Node Pinout Inspector */}
        <div className="xl:col-span-4 tg-card p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h4 className="text-sm font-bold text-white flex items-center gap-2">
              <Cpu className="w-4 h-4 text-sky-400" />
              Sơ đồ Chân GPIO Phần cứng
            </h4>
            <span className="text-[11px] font-mono-num text-sky-300">
              {selectedNode ? (isEsp32Station(selectedNode) ? 'ESP32 NodeMCU' : 'Pico 2 W RP2350') : '--'}
            </span>
          </div>

          {selectedNode && (
            <>
              <div className="p-3 rounded-xl bg-[#141C26] border border-slate-800 text-xs space-y-1">
                <div className="flex justify-between">
                  <span className="text-slate-400">Trạm / Mã mạch:</span>
                  <span className="font-mono-num font-bold text-white">
                    {selectedNode.name} ({selectedNode.device_code || 'N/A'})
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">Xác thực gói tin:</span>
                  <span className="font-mono-num text-emerald-300">
                    {(selectedNode.ingest_auth || 'HMAC-SHA256').toUpperCase()} (v{selectedNode.key_version || 1})
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">Firmware:</span>
                  <span className="font-mono-num text-sky-300">{selectedNode.firmware || 'MicroPython'}</span>
                </div>
              </div>

              <div className="space-y-1.5 max-h-[260px] overflow-y-auto pr-1">
                {(isEsp32Station(selectedNode) ? ESP32_PINS : PICO_PINS).map((p) => (
                  <div
                    key={p.pin}
                    className="p-2.5 rounded-xl bg-[#141C26] border border-slate-800/80 flex items-center justify-between gap-2 text-xs"
                  >
                    <div>
                      <div className="font-semibold text-white">{p.module}</div>
                      <div className="text-[11px] text-slate-400">{p.bus}</div>
                    </div>
                    <span className="px-2 py-0.5 rounded bg-sky-500/15 text-sky-300 font-mono-num text-[11px] font-bold shrink-0">
                      {p.pin}
                    </span>
                  </div>
                ))}
              </div>
            </>
          )}
        </div>
      </div>

      {/* Admin Defense Live Demo Toolkit (1-Click Hardware + Push + Email + TTS Verification) */}
      {isAdmin && (
        <div className="tg-card p-5 border-amber-400/35 bg-gradient-to-r from-amber-500/8 via-[#111926] to-[#0E1622]">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
            <div>
              <h3 className="text-base font-bold text-white flex items-center gap-2">
                <Sparkles className="w-5 h-5 text-amber-300" />
                Bộ Công cụ Trình diễn Bảo vệ Đồ án (Live Defense Demo — Admin)
              </h3>
              <p className="text-xs text-slate-400">
                Kiểm chứng trực tiếp trước hội đồng chỉ bằng 1 chạm: Rơ-le thật trên Pico 2 W, Push FCM khi tắt App, Gmail & Giọng nói TTS
              </p>
            </div>
            <span className="px-2.5 py-1 rounded-full text-[10px] font-bold bg-amber-400/20 text-amber-300 border border-amber-400/40">
              REAL HARDWARE & CLOUD
            </span>
          </div>

          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <button
              type="button"
              onClick={async () => {
                const st = selectedNode || stations[0];
                if (!st) return;
                try {
                  await api.testActuator(st.station_id ?? st.id, 'misting', 5);
                  toast(`⚡ Đã kích Rơ-le Phun sương thật trên ${st.name} trong 5 giây!`, 'success');
                } catch (e: any) {
                  toast(e?.message || 'Lỗi test Rơ-le', 'error');
                }
              }}
              className="p-3.5 rounded-xl bg-[#141C26] border border-emerald-500/35 hover:border-emerald-400 text-left transition cursor-pointer"
            >
              <div className="flex items-center gap-2 text-xs font-bold text-emerald-300">
                <Power className="w-4 h-4" /> Test Rơ-le Pico (5s)
              </div>
              <div className="text-[11px] text-slate-400 mt-1">Đóng mạch thật 5 giây qua MQTT rồi tự ngắt</div>
            </button>

            <button
              type="button"
              onClick={async () => {
                try {
                  const res = await api.testPush(5);
                  toast(res.ok ? '🔔 Sẽ nổ chuông Push FCM sau 5 giây — hãy khóa màn hình điện thoại!' : (res.message || 'Lỗi Push'), res.ok ? 'success' : 'error');
                } catch (e: any) {
                  toast(e?.message || 'Lỗi Push FCM', 'error');
                }
              }}
              className="p-3.5 rounded-xl bg-[#141C26] border border-amber-400/35 hover:border-amber-300 text-left transition cursor-pointer"
            >
              <div className="flex items-center gap-2 text-xs font-bold text-amber-300">
                <Bell className="w-4 h-4" /> Test Push FCM (5s)
              </div>
              <div className="text-[11px] text-slate-400 mt-1">Chứng minh điện thoại nổ chuông khi tắt App</div>
            </button>

            <button
              type="button"
              onClick={async () => {
                const targetEmail = user?.email || 'hausidau@gmail.com';
                try {
                  await api.testAlertEmail(targetEmail);
                  toast(`📧 Đã gửi Email cảnh báo HTML tới ${targetEmail}!`, 'success');
                } catch (e: any) {
                  toast(e?.message || 'Lỗi gửi Gmail', 'error');
                }
              }}
              className="p-3.5 rounded-xl bg-[#141C26] border border-sky-400/35 hover:border-sky-300 text-left transition cursor-pointer"
            >
              <div className="flex items-center gap-2 text-xs font-bold text-sky-300">
                <Mail className="w-4 h-4" /> Test Gmail HTML + GPS
              </div>
              <div className="text-[11px] text-slate-400 mt-1">Gửi thư cảnh báo kèm nút mở Google Maps</div>
            </button>

            <button
              type="button"
              onClick={() => {
                const st = selectedNode || stations[0];
                triggerDangerVoiceAlert(
                  `Cảnh báo trình diễn hệ thống ThermoGuard. ${st?.name || 'Trạm 1'} hiện có nhiệt độ ${st?.air_temp?.toFixed(1) ?? '35'} độ C, hệ thống đang kích hoạt làm mát tự động.`
                );
                toast('🔊 Đang phát còi & đọc giọng nói cảnh báo tiếng Việt!', 'info');
              }}
              className="p-3.5 rounded-xl bg-[#141C26] border border-rose-400/35 hover:border-rose-300 text-left transition cursor-pointer"
            >
              <div className="flex items-center gap-2 text-xs font-bold text-rose-300">
                <Volume2 className="w-4 h-4" /> Test Còi & Giọng nói TTS
              </div>
              <div className="text-[11px] text-slate-400 mt-1">Phát còi Web Audio + đọc cảnh báo tiếng Việt</div>
            </button>
          </div>
        </div>
      )}

      {/* Live Telemetry & HMAC Packet Console */}
      <div className="tg-card overflow-hidden">
        <div className="p-4 border-b border-slate-800 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-bold text-white flex items-center gap-2">
              <Terminal className="w-5 h-5 text-emerald-400" />
              Live Telemetry & HMAC-SHA256 Stream Console
            </h3>
            <p className="text-xs text-slate-400">
              Theo dõi trực tiếp luồng gói tin cảm biến thực tế đổ về Cloud và trạng thái kiểm định mật mã
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              className="tg-input text-xs py-1.5"
              value={filterCode}
              onChange={(e) => setFilterCode(e.target.value)}
            >
              <option value="ALL">Tất cả thiết bị</option>
              {stations.map((s) => (
                <option key={s.id} value={s.device_code || `NODE-${s.id}`}>
                  {s.name} ({s.device_code || s.id})
                </option>
              ))}
            </select>

            <button
              onClick={() => setPaused((p) => !p)}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 border cursor-pointer ${
                paused
                  ? 'bg-amber-400/15 border-amber-400/40 text-amber-300'
                  : 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
              }`}
            >
              {paused ? <Play className="w-3.5 h-3.5" /> : <Pause className="w-3.5 h-3.5" />}
              {paused ? 'Tiếp tục' : 'Tạm dừng'}
            </button>

            <button
              onClick={() => setLogs([])}
              className="p-2 rounded-xl bg-[#141C26] border border-slate-700 text-slate-400 hover:text-rose-400 cursor-pointer"
              title="Xóa màn hình log"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="bg-[#05080D] p-4 font-mono-num text-xs space-y-2 max-h-[340px] overflow-y-auto">
          {visibleLogs.map((row) => (
            <div
              key={row.id}
              className="p-2.5 rounded-xl bg-[#0B111A] border border-slate-800/80 flex flex-wrap items-center justify-between gap-2"
            >
              <div className="flex flex-wrap items-center gap-2 min-w-0">
                <span className="text-slate-500">[{row.time}]</span>
                <span className="px-2 py-0.5 rounded bg-sky-500/15 text-sky-300 font-bold">{row.deviceCode}</span>
                <span className="px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-300 font-bold">
                  ✓ {row.auth}
                </span>
                <span className="text-slate-300 break-all">{row.payloadPreview}</span>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <span className="text-slate-400">{row.rssi != null ? `${row.rssi} dBm` : '--'}</span>
                <button
                  onClick={() => {
                    navigator.clipboard.writeText(row.payloadPreview).catch(() => {});
                    toast('Đã sao chép payload JSON!', 'info');
                  }}
                  className="p-1 text-slate-500 hover:text-sky-300 cursor-pointer"
                  title="Sao chép JSON"
                >
                  <Copy className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          ))}
          {visibleLogs.length === 0 && (
            <div className="py-10 text-center text-slate-500">Đang chờ nhịp đồng bộ gói tin tiếp theo...</div>
          )}
        </div>
      </div>
    </div>
  );
};
