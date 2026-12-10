import React, { useCallback, useEffect, useState } from 'react';
import {
  Bell,
  Clock,
  Droplets,
  Fan,
  Lightbulb,
  Monitor,
  Play,
  Plus,
  Power,
  Send,
  Trash2,
  Waves,
  Zap,
} from 'lucide-react';
import { api } from '../../lib/api';
import { useSession } from '../../context/SessionContext';
import { formatActionText, formatConditionText } from '../../types/models';
import type { AutomationRule, RelaySchedule, Station, StationActuator } from '../../types/models';

interface Props {
  station: Station;
}

const CONDITION_OPTIONS = [
  { value: 'TEMP_GT', label: 'Nhiệt độ không khí ≥ (°C)', defaultVal: 35 },
  { value: 'TEMP_LT', label: 'Nhiệt độ không khí ≤ (°C)', defaultVal: 22 },
  { value: 'HUM_GT', label: 'Độ ẩm không khí ≥ (%)', defaultVal: 75 },
  { value: 'HUM_LT', label: 'Độ ẩm không khí ≤ (%)', defaultVal: 45 },
  { value: 'PROBE_GT', label: 'Nhiệt độ nước DS18 ≥ (°C)', defaultVal: 36 },
  { value: 'PROBE_LT', label: 'Nhiệt độ nước DS18 ≤ (°C)', defaultVal: 20 },
  { value: 'TDS_GT', label: 'Nước TDS ≥ (ppm)', defaultVal: 300 },
  { value: 'LIGHT_GT', label: 'Trời tối (Độ tối ≥ %)', defaultVal: 60 },
  { value: 'LIGHT_LT', label: 'Trời sáng (Độ tối ≤ %)', defaultVal: 30 },
  { value: 'DEW_MARGIN_LT', label: 'Biên sương ≤ (°C)', defaultVal: 3 },
];

const TARGET_OPTIONS = [
  { id: 'misting', name: 'Phun sương / Rơ-le 5V' },
  { id: 'fan', name: 'Quạt thông gió' },
  { id: 'light', name: 'Đèn sưởi & Quang hợp' },
  { id: 'pump', name: 'Máy bơm / Xả lọc nước' },
  { id: 'siren', name: 'Còi hú cảnh báo' },
  { id: 'none', name: 'Chỉ gửi cảnh báo' },
];

export const ControlTab: React.FC<Props> = ({ station }) => {
  const { refreshStations, toast } = useSession();
  const stId = station.station_id ?? station.id;
  const devId = station.device_id ?? station.id;

  const [oledText, setOledText] = useState(station.oled_msg || '');
  const [actuators, setActuators] = useState<StationActuator[]>([]);
  const [rules, setRules] = useState<AutomationRule[]>([]);
  const [schedules, setSchedules] = useState<RelaySchedule[]>([]);
  const [busy, setBusy] = useState(false);

  // Countdown form
  const [cdMinutes, setCdMinutes] = useState(15);
  const [cdMode, setCdMode] = useState<'OFF' | 'ON' | 'AUTO'>('OFF');

  // New IFTTT rule form
  const [showRuleForm, setShowRuleForm] = useState(false);
  const [rName, setRName] = useState('');
  const [rCond, setRCond] = useState('TEMP_GT');
  const [rThreshold, setRThreshold] = useState('35');
  const [rTarget, setRTarget] = useState('misting');
  const [rAction, setRAction] = useState('ACTUATOR_ON');
  const [rDuration, setRDuration] = useState('0');
  const [rNotify, setRNotify] = useState(true);
  const [rRunOnce, setRRunOnce] = useState(false);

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
    const t = setInterval(loadAll, 5000);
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

  const handleOled = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api.setOledMessage(devId, oledText.trim());
      toast('Đã gửi thông điệp hiển thị lên màn hình OLED Pico!', 'success');
      refreshStations(true);
    } catch (err: any) {
      toast(err?.message || 'Không gửi được OLED', 'error');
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
      toast(`Chuyển ${act.name} sang ${mode}`, 'info');
      await loadAll();
    } catch (e: any) {
      toast(e?.message || 'Lỗi đổi chế độ', 'error');
    }
  };

  const handleCreateSchedule = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api.createSchedule(stId, cdMinutes, cdMode);
      toast(`Đã hẹn giờ sau ${cdMinutes} phút -> ${cdMode}`, 'success');
      await loadAll();
    } catch (err: any) {
      toast(err?.message || 'Lỗi tạo hẹn giờ', 'error');
    }
  };

  const handleSaveRule = async (e: React.FormEvent) => {
    e.preventDefault();
    const tObj = TARGET_OPTIONS.find((x) => x.id === rTarget);
    try {
      await api.saveAutomation({
        id: `rule_${Date.now()}`,
        station_id: stId,
        name: rName.trim() || `Tự động ${tObj?.name || ''}`,
        icon: 'bolt',
        is_enabled: true,
        condition_type: rCond,
        threshold_value: parseFloat(rThreshold) || 35,
        action_type: rAction,
        target_id: rTarget,
        target_name: tObj?.name || rTarget,
        target_level: 1,
        duration_seconds: parseInt(rDuration, 10) || 0,
        notify_alert: rNotify,
        run_once: rRunOnce,
      });
      toast('Đã lưu kịch bản tự động hóa IFTTT (đồng bộ trực tiếp với App)!', 'success');
      setShowRuleForm(false);
      setRName('');
      await loadAll();
    } catch (err: any) {
      toast(err?.message || 'Không lưu được kịch bản', 'error');
    }
  };

  const actIcon = (type: string) => {
    switch (type.toUpperCase()) {
      case 'MISTING': return Droplets;
      case 'FAN': return Fan;
      case 'LIGHT': return Lightbulb;
      case 'PUMP': return Waves;
      case 'SIREN': return Bell;
      default: return Power;
    }
  };

  return (
    <div className="space-y-6">
      {/* Row 1: Relay 5V + OLED Message */}
      <div className="grid lg:grid-cols-2 gap-5">
        <div className="tg-card p-5">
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
          </div>

          <div className="grid grid-cols-3 gap-3">
            {([
              { mode: 'AUTO', label: 'TỰ ĐỘNG', desc: 'Theo ngưỡng bảo vệ', activeCls: 'bg-sky-500 text-[#04131D] border-sky-400' },
              { mode: 'ON', label: 'BẬT (ON)', desc: 'Bật cưỡng bức', activeCls: 'bg-emerald-500 text-[#04131D] border-emerald-400' },
              { mode: 'OFF', label: 'TẮT (OFF)', desc: 'Ngắt cưỡng bức', activeCls: 'bg-rose-500 text-white border-rose-400' },
            ] as const).map((b) => (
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

        <div className="tg-card p-5">
          <h4 className="text-base font-bold text-white flex items-center gap-2 mb-1">
            <Monitor className="w-5 h-5 text-teal-400" />
            Gửi Thông điệp lên Màn hình OLED 128x64
          </h4>
          <p className="text-xs text-slate-400 mb-4">
            Chữ không dấu (tối đa 21 ký tự) sẽ hiển thị trực tiếp ở dòng chân trang trên mạch Pico 2 W.
          </p>
          <form onSubmit={handleOled} className="flex flex-wrap items-center gap-2">
            <input
              className="tg-input flex-1 min-w-[160px] font-mono-num"
              maxLength={21}
              placeholder="VD: KIEM TRA NUOC..."
              value={oledText}
              onChange={(e) => setOledText(e.target.value)}
            />
            <button
              type="submit"
              className="px-4 py-2.5 rounded-xl bg-teal-400 text-[#04131D] font-bold text-sm flex items-center gap-1.5 hover:bg-teal-300 cursor-pointer shrink-0"
            >
              <Send className="w-4 h-4" /> Gửi
            </button>
            <button
              type="button"
              onClick={async () => {
                setOledText('');
                await api.setOledMessage(devId, '');
                toast('Đã xóa tin nhắn OLED về mặc định.', 'info');
              }}
              className="px-3 py-2.5 rounded-xl bg-[#141C26] border border-slate-700 text-xs text-slate-300 hover:text-white cursor-pointer shrink-0"
            >
              Xóa
            </button>
          </form>
        </div>
      </div>

      {/* Row 2: 5 External Actuators */}
      <div className="tg-card p-5">
        <h4 className="text-base font-bold text-white mb-1">Hệ thống 5 Thiết bị Chấp hành Ngoại vi</h4>
        <p className="text-xs text-slate-400 mb-4">
          Đồng bộ hai chiều với App Flutter và bộ máy tự động hóa 4 bước trên Backend Cloud.
        </p>

        <div className="grid sm:grid-cols-2 xl:grid-cols-3 gap-4">
          {actuators.map((act) => {
            const Icon = actIcon(act.type);
            return (
              <div
                key={act.id}
                className={`p-4 rounded-2xl border transition ${
                  act.state
                    ? 'bg-emerald-500/8 border-emerald-500/35'
                    : 'bg-[#141C26] border-slate-800'
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <div
                      className={`w-10 h-10 rounded-xl flex items-center justify-center ${
                        act.state ? 'bg-emerald-500/20 text-emerald-300' : 'bg-slate-800 text-slate-400'
                      }`}
                    >
                      <Icon className="w-5 h-5" />
                    </div>
                    <div>
                      <div className="text-sm font-bold text-white">{act.name}</div>
                      <div className="text-[11px] text-slate-400">{act.mode} · Cấp {act.level}</div>
                    </div>
                  </div>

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

                <p className="text-xs text-slate-400 mt-3 line-clamp-2">{act.description}</p>

                <div className="mt-3 pt-3 border-t border-slate-800/80 flex items-center justify-between gap-2">
                  <div className="flex gap-1">
                    {(['AUTO', 'MANUAL'] as const).map((m) => (
                      <button
                        key={m}
                        onClick={() => handleActuatorMode(act, m)}
                        className={`px-2 py-1 rounded-md text-[10px] font-bold cursor-pointer ${
                          act.mode === m ? 'bg-sky-500/20 text-sky-300' : 'text-slate-500 hover:text-slate-300'
                        }`}
                      >
                        {m}
                      </button>
                    ))}
                  </div>
                  <button
                    onClick={async () => {
                      await api.testActuator(stId, act.id, 5);
                      toast(`Đang chạy test ${act.name} trong 5 giây!`, 'info');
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
      </div>

      {/* Row 3: Smart Routines (IFTTT) + Countdown Timer */}
      <div className="grid xl:grid-cols-12 gap-5">
        <div className="xl:col-span-8 tg-card p-5">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
            <div>
              <h4 className="text-base font-bold text-white flex items-center gap-2">
                <Zap className="w-5 h-5 text-amber-400" />
                Kịch bản Tự động hóa (Smart Routines IFTTT)
              </h4>
              <p className="text-xs text-slate-400">
                Hỗ trợ bộ máy khép kín 4 bước, chống spam cảnh báo, hysteresis tự tắt & lọc nước TDS
              </p>
            </div>
            <button
              onClick={() => setShowRuleForm(!showRuleForm)}
              className="px-3.5 py-2 rounded-xl bg-sky-500 text-[#04131D] text-xs font-bold flex items-center gap-1.5 hover:bg-sky-400 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              {showRuleForm ? 'Đóng form' : 'Tạo kịch bản mới'}
            </button>
          </div>

          {showRuleForm && (
            <form onSubmit={handleSaveRule} className="p-4 mb-4 rounded-2xl bg-[#141C26] border border-sky-500/30 space-y-3">
              <div className="grid sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-xs text-slate-400 block mb-1">Tên kịch bản</label>
                  <input
                    className="tg-input w-full text-sm"
                    placeholder="VD: Nước bẩn TDS cao tự bơm lọc"
                    value={rName}
                    onChange={(e) => setRName(e.target.value)}
                  />
                </div>
                <div>
                  <label className="text-xs text-slate-400 block mb-1">Bước 1: NẾU Cảm biến đạt điều kiện</label>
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
                    {CONDITION_OPTIONS.map((o) => (
                      <option key={o.value} value={o.value}>{o.label}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="text-xs text-slate-400 block mb-1">Giá trị ngưỡng kích hoạt</label>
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
                  <label className="text-xs text-slate-400 block mb-1">Bước 2: THÌ tác động thiết bị</label>
                  <select className="tg-input w-full text-sm" value={rTarget} onChange={(e) => setRTarget(e.target.value)}>
                    {TARGET_OPTIONS.map((o) => (
                      <option key={o.id} value={o.id}>{o.name}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="text-xs text-slate-400 block mb-1">Hành động</label>
                  <select className="tg-input w-full text-sm" value={rAction} onChange={(e) => setRAction(e.target.value)}>
                    <option value="ACTUATOR_ON">Bật thiết bị</option>
                    <option value="ACTUATOR_OFF">Tắt thiết bị</option>
                  </select>
                </div>
                <div>
                  <label className="text-xs text-slate-400 block mb-1">Thời lượng chạy (0 = tự tắt khi ổn định)</label>
                  <input
                    type="number"
                    min={0}
                    className="tg-input w-full font-mono-num text-sm"
                    value={rDuration}
                    onChange={(e) => setRDuration(e.target.value)}
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-5 pt-1 text-xs text-slate-300">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input type="checkbox" checked={rNotify} onChange={(e) => setRNotify(e.target.checked)} />
                  Gửi thông báo cảnh báo & Push FCM
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input type="checkbox" checked={rRunOnce} onChange={(e) => setRRunOnce(e.target.checked)} />
                  Chỉ báo/chạy 1 lần (chống spam)
                </label>
              </div>

              <button
                type="submit"
                className="px-5 py-2 rounded-xl bg-emerald-500 text-[#04131D] font-bold text-xs hover:bg-emerald-400 cursor-pointer"
              >
                Lưu & Kích hoạt Kịch bản
              </button>
            </form>
          )}

          <div className="space-y-3">
            {rules.map((rule) => (
              <div
                key={rule.id}
                className={`p-4 rounded-xl border flex flex-wrap items-center justify-between gap-3 ${
                  rule.is_enabled ? 'bg-[#141C26] border-slate-700/70' : 'bg-[#0D131B] border-slate-800/70 opacity-65'
                }`}
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-bold text-sm text-white">{rule.name}</span>
                    {rule.is_active_incident && (
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-500/20 text-rose-300 border border-rose-500/35">
                        ĐANG KÍCH HOẠT
                      </span>
                    )}
                  </div>
                  <div className="text-xs text-sky-300 mt-1">
                    NẾU {formatConditionText(rule)} → {formatActionText(rule)}
                  </div>
                  <div className="text-[11px] text-slate-500 mt-0.5">
                    Đã kích hoạt: {rule.trigger_count ?? 0} lần {rule.last_triggered_at ? `· Gần nhất: ${rule.last_triggered_at}` : ''}
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    onClick={async () => {
                      await api.runAutomation(rule.id);
                      toast(`Đã chạy thử kịch bản "${rule.name}"`, 'success');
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
                      toast(`${!rule.is_enabled ? 'Đã bật' : 'Đã tạm tắt'} kịch bản`, 'info');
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
                      toast('Đã xóa kịch bản tự động', 'info');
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
                Chưa có kịch bản tự động nào cho trạm này.
              </div>
            )}
          </div>
        </div>

        {/* Countdown Scheduler */}
        <div className="xl:col-span-4 tg-card p-5">
          <h4 className="text-base font-bold text-white flex items-center gap-2 mb-1">
            <Clock className="w-5 h-5 text-violet-400" />
            Hẹn giờ Đếm ngược Rơ-le
          </h4>
          <p className="text-xs text-slate-400 mb-4">Tự động chuyển trạng thái Rơ-le sau số phút định sẵn.</p>

          <form onSubmit={handleCreateSchedule} className="space-y-3 mb-5">
            <div className="grid grid-cols-2 gap-2.5">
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
              <div>
                <label className="text-xs text-slate-400 block mb-1">Chuyển sang</label>
                <select className="tg-input w-full" value={cdMode} onChange={(e) => setCdMode(e.target.value as any)}>
                  <option value="OFF">TẮT (OFF)</option>
                  <option value="ON">BẬT (ON)</option>
                  <option value="AUTO">TỰ ĐỘNG</option>
                </select>
              </div>
            </div>
            <button
              type="submit"
              className="w-full py-2.5 rounded-xl bg-violet-500 text-white font-bold text-xs hover:bg-violet-400 cursor-pointer"
            >
              Đặt lịch đếm ngược
            </button>
          </form>

          <div className="space-y-2.5">
            {schedules.map((sc) => (
              <div key={sc.id} className="p-3 rounded-xl bg-[#141C26] border border-slate-800 flex items-center justify-between text-xs">
                <div>
                  <div className="font-bold text-white">Chuyển sang {sc.target_mode}</div>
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
