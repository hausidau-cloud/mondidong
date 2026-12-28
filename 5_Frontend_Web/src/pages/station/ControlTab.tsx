import React, { useCallback, useEffect, useState } from 'react';
import {
  Bell,
  Clock,
  Droplets,
  Fan,
  Lightbulb,
  Monitor,
  Pencil,
  Play,
  Plus,
  Power,
  Send,
  ShieldCheck,
  Sparkles,
  Sun,
  Trash2,
  Waves,
  X,
  Zap,
} from 'lucide-react';
import { api } from '../../lib/api';
import { useSession } from '../../context/SessionContext';
import { formatActionText, formatConditionText, isEsp32Station } from '../../types/models';
import type { AutomationRule, RelaySchedule, Station, StationActuator } from '../../types/models';

interface Props {
  station: Station;
}

const OLED_PRESETS = ['DANG BAO TRI', 'KHONG MO CUA TU', 'KIEM TRA BON NUOC', 'LIEN HE KY THUAT'];

const CONDITION_OPTIONS = [
  { value: 'TEMP_GT', label: 'Nhiệt độ không khí ≥ (°C)', defaultVal: 35, unit: '°C', picoOnly: false },
  { value: 'TEMP_LT', label: 'Nhiệt độ không khí ≤ (°C)', defaultVal: 22, unit: '°C', picoOnly: false },
  { value: 'HUM_GT', label: 'Độ ẩm không khí ≥ (%)', defaultVal: 75, unit: '%', picoOnly: false },
  { value: 'HUM_LT', label: 'Độ ẩm không khí ≤ (%)', defaultVal: 45, unit: '%', picoOnly: false },
  { value: 'PROBE_GT', label: 'Nhiệt độ nước DS18 ≥ (°C)', defaultVal: 36, unit: '°C', picoOnly: true },
  { value: 'PROBE_LT', label: 'Nhiệt độ nước DS18 ≤ (°C)', defaultVal: 20, unit: '°C', picoOnly: true },
  { value: 'TDS_GT', label: 'Độ sạch nước TDS ≥ (ppm)', defaultVal: 300, unit: 'ppm', picoOnly: true },
  { value: 'LIGHT_GT', label: 'Trời tối (Độ tối ≥ %)', defaultVal: 60, unit: '%', picoOnly: true },
  { value: 'LIGHT_LT', label: 'Trời sáng (Độ tối ≤ %)', defaultVal: 30, unit: '%', picoOnly: true },
  { value: 'DEW_MARGIN_LT', label: 'Biên đọng sương ≤ (°C)', defaultVal: 2.5, unit: '°C', picoOnly: false },
];

const PICO_TARGET_OPTIONS = [
  { id: 'misting', name: 'Hệ thống Phun sương / Rơ-le 5V' },
  { id: 'fan', name: 'Quạt thông gió đối lưu' },
  { id: 'pump', name: 'Máy bơm / Xả lọc nước' },
  { id: 'light', name: 'Đèn chiếu sáng & Quang hợp' },
  { id: 'siren', name: 'Còi hú cảnh báo' },
  { id: 'none', name: 'Chỉ gửi thông báo cảnh báo' },
];

const ESP_TARGET_OPTIONS = [
  { id: 'relay', name: 'Đèn LED cảnh báo GPIO 2' },
  { id: 'none', name: 'Chỉ gửi thông báo cảnh báo' },
];

const QUICK_RULE_TEMPLATES = [
  {
    label: '🌡️ Nóng ≥ 35°C → Báo + Phun sương',
    name: 'Nóng vượt mức tự phun sương làm mát',
    cond: 'TEMP_GT',
    val: 35,
    target: 'misting',
    picoOnly: false,
  },
  {
    label: '🧪 Nước TDS ≥ 300 ppm → Báo + Bơm lọc',
    name: 'Nước đục TDS cao tự bật bơm xả lọc',
    cond: 'TDS_GT',
    val: 300,
    target: 'pump',
    picoOnly: true,
  },
  {
    label: '💧 Độ ẩm ≥ 80% → Báo + Quạt thông gió',
    name: 'Độ ẩm cao tự bật quạt thông gió',
    cond: 'HUM_GT',
    val: 80,
    target: 'fan',
    picoOnly: false,
  },
  {
    label: '🌫️ Biên sương ≤ 2.5°C → Báo chống ngưng tụ',
    name: 'Chống đọng sương bo mạch',
    cond: 'DEW_MARGIN_LT',
    val: 2.5,
    target: 'fan',
    picoOnly: false,
  },
];

export const ControlTab: React.FC<Props> = ({ station }) => {
  const { refreshStations, toast } = useSession();
  const stId = station.station_id ?? station.id;
  const devId = station.device_id ?? station.id;
  const esp = isEsp32Station(station);

  const [oledText, setOledText] = useState(station.oled_msg || '');
  const [actuators, setActuators] = useState<StationActuator[]>([]);
  const [rules, setRules] = useState<AutomationRule[]>([]);
  const [schedules, setSchedules] = useState<RelaySchedule[]>([]);
  const [busy, setBusy] = useState(false);

  // Countdown & Daily Schedule form
  const [schedTab, setSchedTab] = useState<'COUNTDOWN' | 'DAILY'>('COUNTDOWN');
  const [cdMinutes, setCdMinutes] = useState(15);
  const [dailyTime, setDailyTime] = useState('07:00');
  const [cdMode, setCdMode] = useState<'OFF' | 'ON' | 'AUTO'>('OFF');

  // 3-Step Simplified Automation Form
  const [showRuleForm, setShowRuleForm] = useState(false);
  const [rName, setRName] = useState('');
  const [rCond, setRCond] = useState('TEMP_GT');
  const [rThreshold, setRThreshold] = useState('35');
  const [rTarget, setRTarget] = useState(() => (esp ? 'relay' : 'misting'));
  const [rAction, setRAction] = useState('ACTUATOR_ON');
  const [rDuration, setRDuration] = useState('0');
  const [rNotify, setRNotify] = useState(true);
  const [rRunOnce, setRRunOnce] = useState(false);

  // CRUD Cơ cấu Chấp hành (Thêm / Sửa / Xóa)
  const [showActForm, setShowActForm] = useState(false);
  const [editingActId, setEditingActId] = useState<string | null>(null);
  const [actName, setActName] = useState('');
  const [actType, setActType] = useState<'MISTING' | 'FAN' | 'LIGHT' | 'PUMP' | 'SIREN'>('MISTING');
  const [actMode, setActMode] = useState<'AUTO' | 'MANUAL'>('AUTO');
  const [actDesc, setActDesc] = useState('');

  const availableConditions = esp ? CONDITION_OPTIONS.filter((c) => !c.picoOnly) : CONDITION_OPTIONS;
  const availableTargets = esp
    ? ESP_TARGET_OPTIONS
    : [
        ...actuators.map((a) => ({ id: a.id, name: a.name })),
        ...PICO_TARGET_OPTIONS.filter((p) => !actuators.some((a) => a.id === p.id)),
      ];
  const availableTemplates = esp ? QUICK_RULE_TEMPLATES.filter((t) => !t.picoOnly) : QUICK_RULE_TEMPLATES;

  const loadAll = useCallback(async () => {
    try {
      const [acts, rls, schs] = await Promise.all([
        api.getActuators(stId),
        api.getAutomations(stId),
        api.getSchedules(stId),
      ]);
      setActuators(acts);
      setRules(rls);
      setSchedules(schs);
    } catch {
      // ignore
    }
  }, [stId]);

  useEffect(() => {
    loadAll();
    const t = setInterval(loadAll, 4000);
    return () => clearInterval(t);
  }, [loadAll]);

  const handleRelay = async (mode: 'AUTO' | 'ON' | 'OFF') => {
    setBusy(true);
    try {
      const res = await api.setRelayMode(devId, mode);
      toast(res.note || `Đã đổi Rơ-le sang ${mode}`, 'success');
      await Promise.all([refreshStations(true), loadAll()]);
    } catch (e: any) {
      toast(e?.message || 'Lỗi điều khiển rơ-le', 'error');
    } finally {
      setBusy(false);
    }
  };

  const sendOledMessage = async (msg: string) => {
    const clean = msg.trim().slice(0, 21);
    setOledText(clean);
    try {
      await api.setOledMessage(devId, clean);
      toast(clean ? `Đã hiển thị "${clean}" lên OLED!` : 'Đã trả màn hình OLED về mặc định.', 'success');
      refreshStations(true);
    } catch (err: any) {
      toast(err?.message || 'Không gửi được OLED', 'error');
    }
  };

  const handleOled = async (e: React.FormEvent) => {
    e.preventDefault();
    await sendOledMessage(oledText);
  };

  const openAddActuator = () => {
    setEditingActId(null);
    setActName('');
    setActType('MISTING');
    setActMode('AUTO');
    setActDesc('');
    setShowActForm(true);
  };

  const openEditActuator = (act: StationActuator) => {
    setEditingActId(act.id);
    setActName(act.name);
    const t = (act.type || 'MISTING').toUpperCase();
    setActType(t === 'FAN' || t === 'LIGHT' || t === 'PUMP' || t === 'SIREN' ? t : 'MISTING');
    setActMode(act.mode === 'MANUAL' ? 'MANUAL' : 'AUTO');
    setActDesc(act.description || '');
    setShowActForm(true);
  };

  const handleSaveActuatorConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!actName.trim()) {
      toast('Vui lòng nhập tên cơ cấu chấp hành', 'error');
      return;
    }
    try {
      const res = await api.saveActuatorConfig({
        station_id: stId,
        id: editingActId || undefined,
        name: actName.trim(),
        type: actType,
        mode: actMode,
        description: actDesc.trim(),
      });
      toast(res.message || 'Đã lưu thiết bị chấp hành!', 'success');
      setShowActForm(false);
      setEditingActId(null);
      await loadAll();
    } catch (err: any) {
      toast(err?.message || 'Không lưu được thiết bị chấp hành', 'error');
    }
  };

  const handleDeleteActuator = async (act: StationActuator) => {
    if (!confirm(`Xóa thiết bị "${act.name}" khỏi trạm này?`)) return;
    try {
      await api.deleteActuator(stId, act.id);
      toast(`Đã xóa "${act.name}"!`, 'info');
      await loadAll();
    } catch (err: any) {
      toast(err?.message || 'Không xóa được thiết bị', 'error');
    }
  };

  const handleActuatorToggle = async (act: StationActuator) => {
    try {
      await api.updateActuator({
        station_id: stId,
        actuator_id: act.id,
        state: !act.state,
        mode: 'MANUAL',
        level: act.level || 1,
      });
      toast(`Đã ${!act.state ? 'BẬT' : 'TẮT'} ${act.name} (đồng bộ App & Cloud)`, 'success');
      await Promise.all([loadAll(), refreshStations(true)]);
    } catch (e: any) {
      toast(e?.message || 'Lỗi điều khiển thiết bị', 'error');
    }
  };

  const handleActuatorMode = async (act: StationActuator, mode: 'AUTO' | 'MANUAL') => {
    try {
      await api.updateActuator({
        station_id: stId,
        actuator_id: act.id,
        mode,
      });
      toast(`Đã chuyển ${act.name} sang ${mode === 'AUTO' ? 'TỰ ĐỘNG' : 'CHỈNH TAY'}`, 'info');
      await loadAll();
    } catch (e: any) {
      toast(e?.message || 'Lỗi đổi chế độ', 'error');
    }
  };

  const handleActuatorLevel = async (act: StationActuator, level: number) => {
    try {
      await api.updateActuator({
        station_id: stId,
        actuator_id: act.id,
        state: level > 0,
        mode: 'MANUAL',
        level,
      });
      toast(`Đã đặt ${act.name} ở Cấp ${level}`, 'success');
      await loadAll();
    } catch (e: any) {
      toast(e?.message || 'Lỗi chỉnh công suất', 'error');
    }
  };

  const handleCreateSchedule = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      if (schedTab === 'COUNTDOWN') {
        await api.createSchedule(stId, cdMinutes, cdMode);
        toast(`Đã hẹn giờ sau ${cdMinutes} phút → ${cdMode}`, 'success');
      } else {
        const [hh, mm] = dailyTime.split(':').map((n) => parseInt(n, 10) || 0);
        const now = new Date();
        const target = new Date(now);
        target.setHours(hh, mm, 0, 0);
        if (target.getTime() <= now.getTime()) {
          target.setDate(target.getDate() + 1);
        }
        const diffMins = Math.max(1, Math.round((target.getTime() - now.getTime()) / 60000));
        await api.post('control/schedule', {
          station_id: stId,
          minutes: diffMins,
          target_mode: cdMode,
          type: 'DAILY',
          time_of_day: dailyTime,
        });
        toast(`Đã đặt lịch cố định ${dailyTime} hàng ngày → ${cdMode} (còn ${diffMins} phút)!`, 'success');
      }
      await loadAll();
    } catch (err: any) {
      toast(err?.message || 'Lỗi tạo hẹn giờ', 'error');
    }
  };

  const createRulePayload = async (params: {
    name: string;
    cond: string;
    threshold: number;
    target: string;
    action?: string;
    duration?: number;
    notify?: boolean;
    runOnce?: boolean;
  }) => {
    const effectiveTarget = esp && params.target !== 'none' ? 'relay' : params.target;
    const tObj = [...PICO_TARGET_OPTIONS, ...ESP_TARGET_OPTIONS].find((x) => x.id === effectiveTarget);
    try {
      await api.saveAutomation({
        id: `rule_${Date.now()}`,
        station_id: stId,
        name: params.name.trim() || `Tự động ${tObj?.name || ''}`,
        icon: 'bolt',
        is_enabled: true,
        condition_type: params.cond,
        threshold_value: params.threshold,
        action_type: effectiveTarget === 'relay' ? 'RELAY_ON' : params.action || 'ACTUATOR_ON',
        target_id: effectiveTarget,
        target_name: tObj?.name || effectiveTarget,
        target_level: 1,
        duration_seconds: params.duration ?? 0,
        notify_alert: params.notify ?? true,
        run_once: params.runOnce ?? false,
      });
      toast('Đã kích hoạt quy tắc tự động hóa khép kín (đồng bộ App & Cloud)!', 'success');
      setShowRuleForm(false);
      setRName('');
      await loadAll();
    } catch (err: any) {
      toast(err?.message || 'Không lưu được quy tắc', 'error');
    }
  };

  const handleSaveRule = async (e: React.FormEvent) => {
    e.preventDefault();
    await createRulePayload({
      name: rName,
      cond: rCond,
      threshold: parseFloat(rThreshold) || 35,
      target: rTarget,
      action: rAction,
      duration: parseInt(rDuration, 10) || 0,
      notify: rNotify,
      runOnce: rRunOnce,
    });
  };

  const actIcon = (type: string) => {
    switch (type.toUpperCase()) {
      case 'MISTING':
        return Droplets;
      case 'FAN':
        return Fan;
      case 'LIGHT':
        return Lightbulb;
      case 'PUMP':
        return Waves;
      case 'SIREN':
        return Bell;
      default:
        return Power;
    }
  };

  // Smart Auto-Dimming Lamp Calculation synced with Flutter control_tab.dart:
  // Trời tối (% độ tối MKE-S02 tăng) -> Đèn tăng sáng tuyến tính; Trời sáng (< 25%) -> Đèn tắt 0%.
  const lightActuator = actuators.find((a) => a.id === 'light' || a.type?.toUpperCase() === 'LIGHT');
  const darkPct = Math.max(0, Math.min(100, station.light_pct ?? 0));
  const autoLampBrightness =
    darkPct <= 25 ? 0 : Math.min(100, Math.round(((darkPct - 25) / 65) * 100));
  const effectiveLampPct =
    lightActuator?.mode === 'MANUAL'
      ? lightActuator.state
        ? Math.min(100, Math.round(((lightActuator.level || 1) / 3) * 100))
        : 0
      : autoLampBrightness;

  return (
    <div className="space-y-6">
      {/* Row 1: Relay 5V + Virtual SSD1306 128x64 OLED Screen */}
      <div className="grid lg:grid-cols-2 gap-5">
        <div className="tg-card p-5 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between mb-4">
              <div>
                <h4 className="text-base font-bold text-white flex items-center gap-2">
                  <Power className="w-5 h-5 text-sky-400" />
                  Điều khiển Rơ-le 5V ({station.relay_label})
                </h4>
                <p className="text-xs text-slate-400 mt-0.5">
                  Trạng thái thực tế:{' '}
                  <strong className={station.relay_state ? 'text-emerald-400' : 'text-slate-300'}>
                    {station.relay_state ? 'ĐANG BẬT (ON)' : 'ĐANG TẮT (OFF)'}
                  </strong>{' '}
                  · Chế độ: <strong className="text-sky-300">{station.relay_mode}</strong>
                </p>
              </div>
              <span className="px-2.5 py-1 rounded-full text-[10px] font-bold bg-emerald-500/10 text-emerald-300 border border-emerald-500/25">
                MQTT &lt; 0.2s
              </span>
            </div>

            <div className="grid grid-cols-3 gap-3">
              {(
                [
                  { mode: 'AUTO', label: 'TỰ ĐỘNG', desc: 'Theo ngưỡng bảo vệ', activeCls: 'bg-sky-500 text-[#04131D] border-sky-400' },
                  { mode: 'ON', label: 'BẬT (ON)', desc: 'Đóng mạch cưỡng bức', activeCls: 'bg-emerald-500 text-[#04131D] border-emerald-400' },
                  { mode: 'OFF', label: 'TẮT (OFF)', desc: 'Ngắt mạch cưỡng bức', activeCls: 'bg-rose-500 text-white border-rose-400' },
                ] as const
              ).map((b) => (
                <button
                  key={b.mode}
                  disabled={busy}
                  onClick={() => handleRelay(b.mode)}
                  className={`p-3.5 rounded-xl border text-center transition cursor-pointer ${
                    station.relay_mode === b.mode
                      ? `${b.activeCls} shadow-lg`
                      : 'bg-[#141C26] border-slate-700/60 text-slate-300 hover:border-slate-500'
                  }`}
                >
                  <div className="font-extrabold text-sm">{b.label}</div>
                  <div className={`text-[11px] mt-0.5 ${station.relay_mode === b.mode ? 'opacity-85' : 'text-slate-400'}`}>
                    {b.desc}
                  </div>
                </button>
              ))}
            </div>
          </div>

          {/* Smart Auto-Dimming Lamp Widget (MKE-S02 LDR) */}
          {!esp && (
            <div className="mt-5 p-4 rounded-2xl bg-gradient-to-r from-amber-500/10 via-[#141C26] to-[#141C26] border border-amber-400/30">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-xl bg-amber-400/20 text-amber-300 flex items-center justify-center">
                    <Sun className="w-5 h-5" />
                  </div>
                  <div>
                    <div className="text-sm font-bold text-white">Đèn Tự động theo Độ tối (MKE-S02)</div>
                    <div className="text-[11px] text-slate-400">
                      Trời tối % tăng → Đèn tăng sáng · Trời sáng % giảm → Đèn giảm/tắt
                    </div>
                  </div>
                </div>
                {lightActuator && (
                  <button
                    type="button"
                    onClick={() =>
                      handleActuatorMode(lightActuator, lightActuator.mode === 'AUTO' ? 'MANUAL' : 'AUTO')
                    }
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer ${
                      lightActuator.mode === 'AUTO'
                        ? 'bg-amber-400 text-[#04131D]'
                        : 'bg-slate-800 text-slate-300 hover:text-white'
                    }`}
                  >
                    {lightActuator.mode === 'AUTO' ? 'TỰ ĐỘNG THEO ÁNH SÁNG' : 'CHỈNH TAY'}
                  </button>
                )}
              </div>

              <div className="mt-3 space-y-1.5">
                <div className="flex justify-between text-xs font-mono-num">
                  <span className="text-slate-300">Độ tối cảm biến: <strong className="text-amber-300">{darkPct}%</strong></span>
                  <span className="text-slate-300">Độ sáng đèn: <strong className="text-amber-300">{effectiveLampPct}%</strong></span>
                </div>
                <div className="w-full h-2.5 rounded-full bg-slate-900 overflow-hidden border border-slate-800">
                  <div
                    className="h-full bg-gradient-to-r from-amber-500 to-yellow-300 transition-all duration-500"
                    style={{ width: `${effectiveLampPct}%` }}
                  />
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Virtual SSD1306 128x64 OLED Preview (Pico 2 W) OR ESP32 NodeMCU Hardware Panel */}
        {!esp ? (
          <div className="tg-card p-5">
            <div className="flex items-center justify-between mb-3">
              <div>
                <h4 className="text-base font-bold text-white flex items-center gap-2">
                  <Monitor className="w-5 h-5 text-teal-400" />
                  Màn hình OLED SSD1306 128×64 Trực tiếp
                </h4>
                <p className="text-xs text-slate-400">Mô phỏng đúng 5 dòng hiển thị tại mạch phần cứng Pico 2 W</p>
              </div>
              <span className="text-[11px] font-mono-num text-slate-400">{oledText.length}/21 ký tự</span>
            </div>

            {/* Retro Dual-Color Yellow/Cyan SSD1306 Screen */}
            <div className="mx-auto max-w-md p-3.5 rounded-2xl bg-[#03060A] border-2 border-slate-700/80 shadow-inner font-mono-num text-xs leading-relaxed">
              <div className="flex items-center justify-between text-amber-300 font-bold border-b border-amber-400/20 pb-1 mb-1.5">
                <span>{station.device_code || 'PICO 1'}</span>
                <span className="px-1.5 py-0.2 rounded bg-cyan-400 text-[#03060A] text-[10px]">
                  {station.online ? station.status : 'OFF'}
                </span>
              </div>
              <div className="text-cyan-300 space-y-0.5">
                <div>
                  Air:{station.air_temp != null ? station.air_temp.toFixed(1) : '--'}C{' '}
                  {station.air_hum != null ? station.air_hum.toFixed(1) : '--'}%
                </div>
                <div>
                  Nuoc:{station.probe_temp != null ? station.probe_temp.toFixed(1) : '--'}C TDS:{station.tds ?? 0}p
                </div>
                <div>
                  Toi:{station.light_pct ?? 0}% R:{station.relay_state ? 'BAT' : 'TAT'} [{station.relay_mode?.[0] || 'A'}]
                </div>
                <div className="text-emerald-300 truncate">
                  {station.oled_msg || oledText ? `> ${(oledText || station.oled_msg || '').toUpperCase()}` : `WiFi ${station.rssi ?? -70}dBm`}
                </div>
              </div>
            </div>

            <form onSubmit={handleOled} className="mt-3.5 flex flex-wrap items-center gap-2">
              <input
                className="tg-input flex-1 min-w-[160px] font-mono-num text-xs"
                maxLength={21}
                placeholder="Gửi dòng thông báo không dấu lên OLED..."
                value={oledText}
                onChange={(e) => setOledText(e.target.value)}
              />
              <button
                type="submit"
                className="px-4 py-2.5 rounded-xl bg-teal-400 text-[#04131D] font-bold text-xs flex items-center gap-1.5 hover:bg-teal-300 cursor-pointer shrink-0"
              >
                <Send className="w-3.5 h-3.5" /> Gửi OLED
              </button>
              <button
                type="button"
                onClick={() => sendOledMessage('')}
                className="px-3 py-2.5 rounded-xl bg-[#141C26] border border-slate-700 text-xs text-slate-300 hover:text-white cursor-pointer shrink-0"
              >
                Mặc định
              </button>
            </form>

            <div className="mt-2.5 flex flex-wrap gap-1.5">
              {OLED_PRESETS.map((msg) => (
                <button
                  key={msg}
                  type="button"
                  onClick={() => sendOledMessage(msg)}
                  className="px-2.5 py-1 rounded-full bg-[#141C26] border border-slate-700/70 text-[11px] font-mono-num text-slate-300 hover:border-teal-400/50 hover:text-teal-300 cursor-pointer"
                >
                  {msg}
                </button>
              ))}
            </div>
          </div>
        ) : (
          <div className="tg-card p-5 flex flex-col justify-between">
            <div>
              <h4 className="text-base font-bold text-white flex items-center gap-2">
                <Lightbulb className="w-5 h-5 text-amber-400" />
                Trạng thái Phần cứng ESP32 NodeMCU
              </h4>
              <p className="text-xs text-slate-400 mt-0.5">
                Mạch ESP32 kết nối cảm biến nhiệt ẩm số DHT11 (GPIO 4) và đèn LED cảnh báo (GPIO 2)
              </p>
            </div>
            <div className="my-4 grid grid-cols-2 gap-3 text-xs">
              <div className="p-3.5 rounded-xl bg-[#141C26] border border-slate-800">
                <div className="text-slate-400">Cảm biến DHT11 (GPIO 4)</div>
                <div className="text-base font-extrabold font-mono-num text-sky-300 mt-1">
                  {station.air_temp != null ? `${station.air_temp.toFixed(1)}°C` : '--'} ·{' '}
                  {station.air_hum != null ? `${station.air_hum.toFixed(0)}%` : '--'}
                </div>
              </div>
              <div className="p-3.5 rounded-xl bg-[#141C26] border border-slate-800">
                <div className="text-slate-400">Đèn LED Onboard (GPIO 2)</div>
                <div className={`text-base font-extrabold mt-1 ${station.relay_state ? 'text-amber-300' : 'text-slate-400'}`}>
                  {station.relay_state ? 'ĐANG SÁNG (ON)' : 'ĐANG TẮT (OFF)'}
                </div>
              </div>
            </div>
            <div className="p-3 rounded-xl bg-sky-500/8 border border-sky-400/25 text-xs text-slate-300">
              Lệnh Bật / Tắt / Tự động được đẩy trực tiếp qua <strong>MQTT Real-time (&lt; 0.2s)</strong> tới topic{' '}
              <code className="text-sky-300">thermoguard/devices/{(station.device_code || 'ESP32-1').replace(/\s+/g, '_')}/cmd</code>.
            </div>
          </div>
        )}
      </div>

      {/* Row 2: Customizable External Actuators (CRUD: Thêm / Sửa / Xóa + Tự động / Chỉnh tay) */}
      {!esp && (
      <div className="tg-card p-5">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <div>
            <h4 className="text-base font-bold text-white">
              Cơ cấu Chấp hành Ngoại vi ({actuators.filter((a) => a.state).length}/{actuators.length} đang bật)
            </h4>
            <p className="text-xs text-slate-400">
              Tùy biến Thêm / Sửa / Xóa thiết bị thực tế gắn trên mạch · Chuyển linh hoạt giữa Tự động (AUTO) và Chỉnh tay (MANUAL).
            </p>
          </div>
          <button
            type="button"
            onClick={openAddActuator}
            className="px-3.5 py-2 rounded-xl bg-sky-500 text-[#04131D] text-xs font-bold flex items-center gap-1.5 hover:bg-sky-400 transition cursor-pointer"
          >
            <Plus className="w-4 h-4" /> Thêm thiết bị chấp hành
          </button>
        </div>

        {/* Inline Add / Edit Actuator Form */}
        {showActForm && (
          <form
            onSubmit={handleSaveActuatorConfig}
            className="mb-4 p-4 rounded-2xl bg-[#0D141E] border border-sky-400/35 space-y-3"
          >
            <div className="flex items-center justify-between">
              <div className="text-sm font-bold text-sky-300">
                {editingActId ? 'Chỉnh sửa Cơ cấu Chấp hành' : 'Thêm Cơ cấu Chấp hành mới'}
              </div>
              <button
                type="button"
                onClick={() => setShowActForm(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <div>
                <label className="text-xs text-slate-400 block mb-1">Tên thiết bị *</label>
                <input
                  className="tg-input w-full text-sm"
                  placeholder="VD: Hệ thống Phun sương 5V"
                  value={actName}
                  onChange={(e) => setActName(e.target.value)}
                  required
                />
              </div>
              <div>
                <label className="text-xs text-slate-400 block mb-1">Loại cơ cấu</label>
                <select
                  className="tg-input w-full text-sm"
                  value={actType}
                  onChange={(e) => setActType(e.target.value as any)}
                >
                  <option value="MISTING">Phun sương / Rơ-le 5V</option>
                  <option value="FAN">Quạt thông gió đối lưu</option>
                  <option value="LIGHT">Đèn sưởi / chiếu sáng</option>
                  <option value="PUMP">Máy bơm nước / lọc</option>
                  <option value="SIREN">Còi hú / đèn báo động</option>
                </select>
              </div>
              <div>
                <label className="text-xs text-slate-400 block mb-1">Chế độ điều khiển</label>
                <select
                  className="tg-input w-full text-sm"
                  value={actMode}
                  onChange={(e) => setActMode(e.target.value as 'AUTO' | 'MANUAL')}
                >
                  <option value="AUTO">Tự động (AUTO)</option>
                  <option value="MANUAL">Chỉnh tay (MANUAL)</option>
                </select>
              </div>
              <div>
                <label className="text-xs text-slate-400 block mb-1">Mô tả ngắn</label>
                <input
                  className="tg-input w-full text-sm"
                  placeholder="VD: Nối chân GP13 Pico 2 W..."
                  value={actDesc}
                  onChange={(e) => setActDesc(e.target.value)}
                />
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowActForm(false)}
                className="px-3.5 py-2 rounded-xl bg-slate-800 text-slate-300 text-xs font-semibold hover:text-white cursor-pointer"
              >
                Hủy
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-xl bg-emerald-500 text-[#04131D] text-xs font-bold hover:bg-emerald-400 cursor-pointer"
              >
                {editingActId ? 'Lưu thay đổi' : 'Thêm thiết bị'}
              </button>
            </div>
          </form>
        )}

        {actuators.length === 0 ? (
          <div className="p-8 rounded-2xl border border-dashed border-slate-700 text-center text-xs text-slate-400">
            Chưa có cơ cấu chấp hành nào. Bấm <strong>+ Thêm thiết bị chấp hành</strong> ở trên để cấu hình thiết bị đầu tiên cho trạm.
          </div>
        ) : (
        <div className={`grid gap-4 ${actuators.length === 1 ? 'grid-cols-1 max-w-xl' : 'sm:grid-cols-2 xl:grid-cols-3'}`}>
          {actuators.map((act) => {
            const Icon = actIcon(act.type);
            return (
              <div
                key={act.id}
                className={`p-4 rounded-2xl border transition ${
                  act.state ? 'bg-emerald-500/8 border-emerald-500/35' : 'bg-[#141C26] border-slate-800'
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <div
                      className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                        act.state ? 'bg-emerald-500/20 text-emerald-300' : 'bg-slate-800 text-slate-400'
                      }`}
                    >
                      <Icon className="w-5 h-5" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-sm font-bold text-white truncate">{act.name}</div>
                      <div className="text-[11px] text-slate-400">
                        {act.mode === 'AUTO' ? 'Tự động (AUTO)' : 'Chỉnh tay (MANUAL)'} · Cấp {act.level}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => openEditActuator(act)}
                      title="Sửa tên / loại / chế độ"
                      className="p-1.5 rounded-lg bg-slate-800/80 text-slate-300 hover:text-amber-300 hover:bg-amber-500/15 cursor-pointer"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteActuator(act)}
                      title="Xóa thiết bị này"
                      className="p-1.5 rounded-lg bg-slate-800/80 text-slate-300 hover:text-rose-400 hover:bg-rose-500/15 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                    <button
                      onClick={() => handleActuatorToggle(act)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                        act.state
                          ? 'bg-emerald-500 text-[#04131D] hover:bg-emerald-400'
                          : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                      }`}
                    >
                      {act.state ? 'ĐANG BẬT' : 'ĐANG TẮT'}
                    </button>
                  </div>
                </div>

                <p className="text-xs text-slate-400 mt-2.5 line-clamp-2">{act.description}</p>

                <div className="mt-3 pt-3 border-t border-slate-800/80 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1">
                    {(['AUTO', 'MANUAL'] as const).map((m) => (
                      <button
                        key={m}
                        onClick={() => handleActuatorMode(act, m)}
                        className={`px-2.5 py-1 rounded-md text-[10px] font-bold cursor-pointer ${
                          act.mode === m ? 'bg-sky-500/20 text-sky-300 border border-sky-400/35' : 'text-slate-500 hover:text-slate-300'
                        }`}
                      >
                        {m === 'AUTO' ? 'TỰ ĐỘNG' : 'CHỈNH TAY'}
                      </button>
                    ))}
                    <span className="text-slate-700 mx-0.5">|</span>
                    {[1, 2, 3].map((lv) => (
                      <button
                        key={lv}
                        onClick={() => handleActuatorLevel(act, lv)}
                        className={`w-6 h-6 rounded-md text-[10px] font-mono-num font-bold cursor-pointer ${
                          act.state && act.level === lv
                            ? 'bg-emerald-500/25 text-emerald-300 border border-emerald-500/40'
                            : 'bg-slate-900 text-slate-400 hover:text-white'
                        }`}
                      >
                        {lv}
                      </button>
                    ))}
                  </div>

                  <button
                    onClick={async () => {
                      await api.testActuator(stId, act.id, 5);
                      toast(`Đang kích hoạt thử ${act.name} trong 5 giây!`, 'info');
                      loadAll();
                    }}
                    className="text-[11px] text-sky-400 hover:text-sky-300 font-semibold cursor-pointer"
                  >
                    ⚡ Test 5s
                  </button>
                </div>
              </div>
            );
          })}
        </div>
        )}
      </div>
      )}

      {/* Row 3: 3-Step Simplified Automation + 4-Step Closed-Loop Hysteresis + Countdown */}
      <div className="grid xl:grid-cols-12 gap-5">
        <div className="xl:col-span-8 tg-card p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h4 className="text-base font-bold text-white flex items-center gap-2">
                <Zap className="w-5 h-5 text-amber-400" />
                Tự động Cảnh báo & Điều khiển Khép kín 4 Bước (Hysteresis)
              </h4>
              <p className="text-xs text-slate-400 mt-0.5">
                Chạm ngưỡng báo đúng 1 lần + bật thiết bị → Khóa chống spam → Hạ qua biên trễ tự tắt & báo ổn định
              </p>
            </div>
            <button
              onClick={() => setShowRuleForm(!showRuleForm)}
              className="px-3.5 py-2 rounded-xl bg-sky-500 text-[#04131D] text-xs font-bold flex items-center gap-1.5 hover:bg-sky-400 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              {showRuleForm ? 'Đóng cài đặt' : 'Thêm quy tắc 3 bước'}
            </button>
          </div>

          {/* Quick 1-Click Preset Templates */}
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[11px] text-slate-400 flex items-center gap-1">
              <Sparkles className="w-3.5 h-3.5 text-amber-300" /> Mẫu 1 chạm:
            </span>
            {availableTemplates.map((tpl) => (
              <button
                key={tpl.label}
                type="button"
                onClick={() =>
                  createRulePayload({
                    name: tpl.name,
                    cond: tpl.cond,
                    threshold: tpl.val,
                    target: esp ? 'relay' : tpl.target,
                    notify: true,
                    runOnce: false,
                  })
                }
                className="px-2.5 py-1 rounded-full bg-[#141C26] border border-slate-700/70 text-[11px] text-slate-200 hover:border-sky-400/50 hover:text-sky-300 transition cursor-pointer"
              >
                {esp ? tpl.label.replace('Phun sương', 'Đèn LED').replace('Quạt thông gió', 'Đèn LED') : tpl.label}
              </button>
            ))}
          </div>

          {showRuleForm && (
            <form onSubmit={handleSaveRule} className="p-4 rounded-2xl bg-[#141C26] border border-sky-500/35 space-y-3.5">
              <div className="grid sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-semibold text-sky-300 block mb-1">
                    Bước 1: Khi chỉ số cảm biến đạt mức
                  </label>
                  <select
                    className="tg-input w-full text-sm"
                    value={rCond}
                    onChange={(e) => {
                      const val = e.target.value;
                      setRCond(val);
                      const found = CONDITION_OPTIONS.find((o) => o.value === val);
                      if (found) setRThreshold(String(found.defaultVal));
                    }}
                  >
                    {availableConditions.map((o) => (
                      <option key={o.value} value={o.value}>
                        {o.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="text-xs font-semibold text-sky-300 block mb-1">Ngưỡng kích hoạt</label>
                  <input
                    type="number"
                    step="0.5"
                    className="tg-input w-full font-mono-num text-sm"
                    value={rThreshold}
                    onChange={(e) => setRThreshold(e.target.value)}
                    required
                  />
                </div>

                <div>
                  <label className="text-xs font-semibold text-emerald-300 block mb-1">
                    Bước 2: Tự động xử lý trên thiết bị
                  </label>
                  <select className="tg-input w-full text-sm" value={rTarget} onChange={(e) => setRTarget(e.target.value)}>
                    {availableTargets.map((o) => (
                      <option key={o.id} value={o.id}>
                        {o.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="text-xs font-semibold text-emerald-300 block mb-1">
                    Chế độ chạy (0 = tự tắt khi hạ qua biên Hysteresis)
                  </label>
                  <div className="flex gap-2">
                    <select className="tg-input text-sm" value={rAction} onChange={(e) => setRAction(e.target.value)}>
                      <option value="ACTUATOR_ON">Bật</option>
                      <option value="ACTUATOR_OFF">Tắt</option>
                    </select>
                    <input
                      type="number"
                      min={0}
                      className="tg-input flex-1 font-mono-num text-sm"
                      placeholder="0s"
                      value={rDuration}
                      onChange={(e) => setRDuration(e.target.value)}
                    />
                  </div>
                </div>
              </div>

              <div>
                <label className="text-xs text-slate-400 block mb-1">Tên ghi nhớ (tùy chọn)</label>
                <input
                  className="tg-input w-full text-sm"
                  placeholder="Để trống hệ thống tự đặt tên theo thiết bị..."
                  value={rName}
                  onChange={(e) => setRName(e.target.value)}
                />
              </div>

              <div className="p-3 rounded-xl bg-[#0C121A] border border-slate-800 space-y-2 text-xs text-slate-300">
                <div className="font-semibold text-amber-300">Bước 3: Chế độ Thông báo & Lặp lại</div>
                <div className="flex flex-wrap items-center gap-5">
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input type="checkbox" checked={rNotify} onChange={(e) => setRNotify(e.target.checked)} />
                    Gửi chuông Push FCM (kể cả khi tắt App) & Gmail
                  </label>
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input type="checkbox" checked={rRunOnce} onChange={(e) => setRRunOnce(e.target.checked)} />
                    Báo & chạy đúng 1 lần rồi tự gạt tắt quy tắc
                  </label>
                </div>
              </div>

              <button
                type="submit"
                className="px-5 py-2.5 rounded-xl bg-emerald-500 text-[#04131D] font-bold text-xs hover:bg-emerald-400 cursor-pointer"
              >
                Lưu & Bật Canh gác Tự động
              </button>
            </form>
          )}

          {/* Rules List */}
          <div className="space-y-3">
            {rules.map((rule) => (
              <div
                key={rule.id}
                className={`p-4 rounded-xl border flex flex-wrap items-center justify-between gap-3 ${
                  rule.is_active_incident
                    ? 'bg-amber-950/20 border-amber-500/45'
                    : rule.is_enabled
                    ? 'bg-[#141C26] border-slate-700/70'
                    : 'bg-[#0D131B] border-slate-800/70 opacity-65'
                }`}
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-bold text-sm text-white">{rule.name}</span>
                    {rule.is_active_incident ? (
                      <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-amber-500/20 text-amber-300 border border-amber-400/40">
                        ⚡ ĐANG XỬ LÝ · ĐÃ KHÓA CHỐNG SPAM
                      </span>
                    ) : rule.is_enabled ? (
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-500/10 text-emerald-300 flex items-center gap-1">
                        <ShieldCheck className="w-3 h-3" /> Đang canh gác
                      </span>
                    ) : null}
                  </div>
                  <div className="text-xs text-sky-300 mt-1">
                    KHI {formatConditionText(rule)} → {formatActionText(rule)}
                  </div>
                  {rule.active_state_text && (
                    <div className="text-[11px] text-amber-300 mt-1">{rule.active_state_text}</div>
                  )}
                  <div className="text-[11px] text-slate-500 mt-0.5">
                    Đã kích hoạt: {rule.trigger_count ?? 0} lần{' '}
                    {rule.last_triggered_at ? `· Gần nhất: ${rule.last_triggered_at}` : ''}
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    onClick={async () => {
                      await api.runAutomation(rule.id);
                      toast(`Đã kích hoạt thử "${rule.name}"`, 'success');
                      loadAll();
                    }}
                    title="Chạy thử ngay"
                    className="p-2 rounded-lg bg-sky-500/15 text-sky-300 hover:bg-sky-500/25 cursor-pointer"
                  >
                    <Play className="w-3.5 h-3.5" />
                  </button>
                  <button
                    onClick={async () => {
                      await api.toggleAutomation(rule.id, !rule.is_enabled);
                      toast(`${!rule.is_enabled ? 'Đã bật' : 'Đã tạm tắt'} quy tắc`, 'info');
                      loadAll();
                    }}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${
                      rule.is_enabled ? 'bg-emerald-500/20 text-emerald-300' : 'bg-slate-800 text-slate-400'
                    }`}
                  >
                    {rule.is_enabled ? 'BẬT' : 'TẮT'}
                  </button>
                  <button
                    onClick={async () => {
                      await api.deleteAutomation(rule.id);
                      toast('Đã xóa quy tắc tự động', 'info');
                      loadAll();
                    }}
                    className="p-2 rounded-lg text-slate-400 hover:text-rose-400 hover:bg-rose-500/10 cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
            {rules.length === 0 && (
              <div className="py-8 text-center text-xs text-slate-500">
                Chưa có quy tắc tự động nào. Bạn có thể bấm một trong các <strong>Mẫu 1 chạm</strong> ở trên để tạo ngay!
              </div>
            )}
          </div>
        </div>

        {/* Countdown & Daily Scheduler */}
        <div className="xl:col-span-4 tg-card p-5">
          <h4 className="text-base font-bold text-white flex items-center gap-2 mb-1">
            <Clock className="w-5 h-5 text-violet-400" />
            Hẹn giờ Đếm ngược & Lịch Hàng ngày
          </h4>
          <p className="text-xs text-slate-400 mb-3">Tự động chuyển trạng thái Rơ-le theo số phút hoặc giờ cố định.</p>

          <div className="flex p-1 rounded-xl bg-[#141C26] border border-slate-800 mb-3 text-xs font-bold">
            <button
              type="button"
              onClick={() => setSchedTab('COUNTDOWN')}
              className={`flex-1 py-1.5 rounded-lg cursor-pointer ${
                schedTab === 'COUNTDOWN' ? 'bg-violet-500 text-white' : 'text-slate-400 hover:text-white'
              }`}
            >
              Đếm ngược
            </button>
            <button
              type="button"
              onClick={() => setSchedTab('DAILY')}
              className={`flex-1 py-1.5 rounded-lg cursor-pointer ${
                schedTab === 'DAILY' ? 'bg-violet-500 text-white' : 'text-slate-400 hover:text-white'
              }`}
            >
              Giờ cố định (Daily)
            </button>
          </div>

          <form onSubmit={handleCreateSchedule} className="space-y-3 mb-5">
            <div className="grid grid-cols-2 gap-2.5">
              {schedTab === 'COUNTDOWN' ? (
                <div>
                  <label className="text-xs text-slate-400 block mb-1">Số phút</label>
                  <input
                    type="number"
                    min={1}
                    max={720}
                    className="tg-input w-full font-mono-num"
                    value={cdMinutes}
                    onChange={(e) => setCdMinutes(Number(e.target.value))}
                  />
                </div>
              ) : (
                <div>
                  <label className="text-xs text-slate-400 block mb-1">Giờ kích hoạt</label>
                  <input
                    type="time"
                    className="tg-input w-full font-mono-num"
                    value={dailyTime}
                    onChange={(e) => setDailyTime(e.target.value)}
                    required
                  />
                </div>
              )}
              <div>
                <label className="text-xs text-slate-400 block mb-1">Chuyển sang</label>
                <select className="tg-input w-full" value={cdMode} onChange={(e) => setCdMode(e.target.value as any)}>
                  <option value="OFF">TẮT (OFF)</option>
                  <option value="ON">BẬT (ON)</option>
                  <option value="AUTO">TỰ ĐỘNG</option>
                </select>
              </div>
            </div>

            {schedTab === 'COUNTDOWN' ? (
              <div className="flex gap-1.5">
                {[5, 15, 30, 60].map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setCdMinutes(m)}
                    className={`flex-1 py-1 rounded-lg text-[11px] font-mono-num border cursor-pointer ${
                      cdMinutes === m
                        ? 'bg-violet-500/20 border-violet-400/50 text-violet-200 font-bold'
                        : 'bg-[#141C26] border-slate-800 text-slate-400'
                    }`}
                  >
                    {m}p
                  </button>
                ))}
              </div>
            ) : (
              <div className="flex gap-1.5">
                {['06:30', '07:00', '12:00', '17:30'].map((tm) => (
                  <button
                    key={tm}
                    type="button"
                    onClick={() => setDailyTime(tm)}
                    className={`flex-1 py-1 rounded-lg text-[11px] font-mono-num border cursor-pointer ${
                      dailyTime === tm
                        ? 'bg-violet-500/20 border-violet-400/50 text-violet-200 font-bold'
                        : 'bg-[#141C26] border-slate-800 text-slate-400'
                    }`}
                  >
                    {tm}
                  </button>
                ))}
              </div>
            )}

            <button
              type="submit"
              className="w-full py-2.5 rounded-xl bg-violet-500 text-white font-bold text-xs hover:bg-violet-400 cursor-pointer"
            >
              {schedTab === 'COUNTDOWN' ? 'Đặt lịch đếm ngược' : `Đặt lịch ${dailyTime} hàng ngày`}
            </button>
          </form>

          <div className="space-y-2.5">
            {schedules.map((sc) => (
              <div
                key={sc.id}
                className="p-3 rounded-xl bg-[#141C26] border border-slate-800 flex items-center justify-between text-xs"
              >
                <div>
                  <div className="font-bold text-white">
                    {sc.type === 'DAILY' && sc.time_of_day
                      ? `Hàng ngày ${sc.time_of_day} → ${sc.target_mode}`
                      : `Chuyển sang ${sc.target_mode}`}
                  </div>
                  <div className="text-slate-400 font-mono-num mt-0.5">
                    Còn lại: {Math.max(0, Math.ceil(sc.seconds_remaining / 60))} phút ({sc.seconds_remaining}s)
                  </div>
                </div>
                <button
                  onClick={async () => {
                    await api.cancelSchedule(sc.id);
                    toast('Đã hủy hẹn giờ', 'info');
                    loadAll();
                  }}
                  className="text-rose-400 hover:text-rose-300 font-semibold cursor-pointer"
                >
                  Hủy
                </button>
              </div>
            ))}
            {schedules.length === 0 && (
              <div className="text-xs text-slate-500 text-center py-4">Không có lịch hẹn giờ đang chạy.</div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
