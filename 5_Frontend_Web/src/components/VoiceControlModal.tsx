import React, { useEffect, useRef, useState } from 'react';
import { Mic, MicOff, Send, Sparkles, X, CheckCircle2, AlertCircle } from 'lucide-react';
import { api } from '../lib/api';
import { useSession } from '../context/SessionContext';
import { isEsp32Station } from '../types/models';
import type { Station } from '../types/models';

interface Props {
  open: boolean;
  onClose: () => void;
  defaultStation?: Station | null;
}

const QUICK_COMMANDS = [
  'Bật hệ thống phun sương trạm 1',
  'Tắt hệ thống phun sương trạm 1',
  'Bật quạt thông gió trạm 1',
  'Tắt quạt thông gió trạm 1',
  'Bật máy bơm nước trạm 1',
  'Chuyển trạm 1 sang tự động',
  'Nhiệt độ trạm 1 bao nhiêu?',
  'Bật hệ thống phun sương trạm 2',
];

export const VoiceControlModal: React.FC<Props> = ({ open, onClose, defaultStation }) => {
  const { stations, refreshStations, toast } = useSession();
  const [listening, setListening] = useState(false);
  const [transcript, setTranscript] = useState('');
  const [inputText, setInputText] = useState('');
  const [result, setResult] = useState<{ ok: boolean; msg: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const recognitionRef = useRef<any>(null);

  useEffect(() => {
    if (!open && recognitionRef.current) {
      try { recognitionRef.current.stop(); } catch {}
      setListening(false);
    }
  }, [open]);

  if (!open) return null;

  const startVoice = () => {
    const SpeechRec = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRec) {
      setResult({ ok: false, msg: 'Trình duyệt hiện tại chưa hỗ trợ Web Speech API. Bạn hãy chọn lệnh nhanh hoặc nhập tay bên dưới.' });
      return;
    }
    try {
      const rec = new SpeechRec();
      rec.lang = 'vi-VN';
      rec.interimResults = true;
      rec.maxAlternatives = 1;
      rec.onstart = () => {
        setListening(true);
        setResult(null);
      };
      rec.onresult = (ev: any) => {
        let text = '';
        for (let i = ev.resultIndex; i < ev.results.length; i++) {
          text += ev.results[i][0].transcript;
        }
        setTranscript(text);
        setInputText(text);
        if (ev.results[ev.results.length - 1].isFinal) {
          executeCommand(text);
        }
      };
      rec.onerror = (ev: any) => {
        setListening(false);
        setResult({ ok: false, msg: `Lỗi thu âm (${ev.error}). Hãy cấp quyền micro hoặc nhập lệnh.` });
      };
      rec.onend = () => setListening(false);
      recognitionRef.current = rec;
      rec.start();
    } catch {
      setListening(false);
    }
  };

  const stopVoice = () => {
    try { recognitionRef.current?.stop(); } catch {}
    setListening(false);
  };

  const resolveStation = (cmdLower: string): Station | null => {
    if (cmdLower.includes('trạm 2') || cmdLower.includes('tram 2') || cmdLower.includes('esp')) {
      return (
        stations.find((s) => s.name.toLowerCase().includes('2') || (s.device_code || '').toUpperCase().includes('ESP')) ||
        stations[1] ||
        defaultStation ||
        stations[0] ||
        null
      );
    }
    if (cmdLower.includes('trạm 1') || cmdLower.includes('tram 1') || cmdLower.includes('pico')) {
      return (
        stations.find((s) => s.name.toLowerCase().includes('1') || (s.device_code || '').toUpperCase().includes('PICO')) ||
        stations[0] ||
        defaultStation ||
        null
      );
    }
    return defaultStation || stations[0] || null;
  };

  const executeCommand = async (rawCmd: string) => {
    const cmd = rawCmd.trim();
    if (!cmd) return;
    setBusy(true);
    setResult(null);
    const lower = cmd.toLowerCase();
    const target = resolveStation(lower);

    if (!target) {
      setResult({ ok: false, msg: 'Chưa tìm thấy trạm IoT nào để điều khiển.' });
      setBusy(false);
      return;
    }

    try {
      // Hỏi thông số cảm biến
      if (lower.includes('bao nhiêu') || lower.includes('nhiệt độ') || lower.includes('độ ẩm') || lower.includes('tds')) {
        const esp = isEsp32Station(target);
        const msg = esp
          ? `${target.name} (ESP32): Không khí ${target.air_temp ?? '--'}°C · Độ ẩm ${target.air_hum ?? '--'}% · Điểm sương ${target.dew_point ?? '--'}°C · Đèn LED: ${target.relay_state ? 'ĐANG BẬT' : 'ĐANG TẮT'} (${target.relay_mode}).`
          : `${target.name} (Pico 2 W): Không khí ${target.air_temp ?? '--'}°C · Độ ẩm ${target.air_hum ?? '--'}% · Nước ${target.probe_temp ?? '--'}°C · TDS ${target.tds ?? '--'} ppm · Rơ-le: ${target.relay_state ? 'ĐANG BẬT' : 'ĐANG TẮT'} (${target.relay_mode}).`;
        setResult({ ok: true, msg });
        setBusy(false);
        return;
      }

      const isAuto = lower.includes('tự động') || lower.includes('auto');
      const isOn = lower.includes('bật') || lower.includes('mở') || lower.includes('chạy');
      const isOff = lower.includes('tắt') || lower.includes('ngắt') || lower.includes('dừng');

      const stId = target.station_id ?? target.id;
      const devId = target.device_id ?? target.id;

      if (isAuto) {
        await api.setRelayMode(devId, 'AUTO');
        setResult({ ok: true, msg: `Đã chuyển ${target.name} sang chế độ TỰ ĐỘNG (AUTO) — đồng bộ lên App & Pico!` });
        toast(`Voice AI: ${target.name} -> AUTO`, 'success');
        await refreshStations(true);
        return;
      }

      // Xác định thiết bị chấp hành
      let actuatorId = 'misting';
      let actuatorLabel = 'Hệ thống Phun sương / Rơ-le 5V';
      if (lower.includes('quạt')) {
        actuatorId = 'fan';
        actuatorLabel = 'Quạt thông gió đối lưu';
      } else if (lower.includes('đèn') || lower.includes('sưởi')) {
        actuatorId = 'light';
        actuatorLabel = 'Đèn sưởi & Quang hợp';
      } else if (lower.includes('bơm') || lower.includes('tưới') || lower.includes('lọc')) {
        actuatorId = 'pump';
        actuatorLabel = 'Máy bơm nước';
      } else if (lower.includes('còi') || lower.includes('báo động')) {
        actuatorId = 'siren';
        actuatorLabel = 'Còi hú cảnh báo';
      }

      if (isOn || isOff) {
        const nextState = isOn && !isOff;
        if (actuatorId === 'misting' || lower.includes('rơ-le') || lower.includes('relay')) {
          await api.setRelayMode(devId, nextState ? 'ON' : 'OFF');
        } else {
          await api.updateActuator({
            station_id: stId,
            actuator_id: actuatorId,
            state: nextState,
            mode: 'MANUAL',
            level: 1,
          });
        }
        const msg = `Đã ${nextState ? 'BẬT' : 'TẮT'} ${actuatorLabel} tại ${target.name} (đồng bộ trực tiếp với App Flutter & phần cứng).`;
        setResult({ ok: true, msg });
        toast(msg, 'success');
        await refreshStations(true);
        return;
      }

      // Fallback chuyển sang AI Chat Gemini xử lý
      const aiRes = await api.askAiChat(stId, cmd);
      setResult({ ok: true, msg: aiRes.reply || 'Đã gửi lệnh cho Trợ lý AI.' });
      await refreshStations(true);
    } catch (e: any) {
      setResult({ ok: false, msg: e?.message || 'Thực thi lệnh thất bại.' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="tg-card w-full max-w-xl p-6 relative border-sky-500/30">
        <button
          onClick={onClose}
          className="absolute top-4 right-4 p-2 rounded-xl text-slate-400 hover:bg-slate-800 hover:text-white transition"
        >
          <X className="w-5 h-5" />
        </button>

        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-sky-500/15 border border-sky-400/30 flex items-center justify-center text-sky-400">
            <Sparkles className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-lg font-bold text-white">Điều khiển Giọng nói Tiếng Việt (Voice AI)</h3>
            <p className="text-xs text-slate-400">Nhận diện tự động Trạm 1 / Trạm 2 và đồng bộ tức thì với App Flutter</p>
          </div>
        </div>

        {/* Mic button */}
        <div className="my-6 flex flex-col items-center">
          <div className="relative">
            {listening && (
              <span className="absolute inset-0 rounded-full bg-sky-400/35 animate-pulse-ring" />
            )}
            <button
              type="button"
              onClick={listening ? stopVoice : startVoice}
              className={`relative w-20 h-20 rounded-full flex items-center justify-center shadow-xl transition cursor-pointer ${
                listening
                  ? 'bg-rose-500 text-white shadow-rose-500/35'
                  : 'bg-gradient-to-br from-sky-400 to-teal-400 text-[#04131D] shadow-sky-500/30 hover:scale-105'
              }`}
            >
              {listening ? <MicOff className="w-8 h-8" /> : <Mic className="w-8 h-8" />}
            </button>
          </div>
          <p className="mt-3 text-sm text-slate-300 font-medium">
            {listening ? 'Đang lắng nghe lệnh tiếng Việt...' : 'Nhấn vào micro để nói hoặc chọn lệnh nhanh bên dưới'}
          </p>
          {transcript && (
            <div className="mt-2 px-3.5 py-1.5 rounded-full bg-sky-500/10 border border-sky-400/30 text-sky-300 text-xs">
              “{transcript}”
            </div>
          )}
        </div>

        {/* Manual input */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            executeCommand(inputText);
          }}
          className="flex gap-2"
        >
          <input
            className="tg-input flex-1 text-sm"
            placeholder="Ví dụ: Bật hệ thống phun sương trạm 1..."
            value={inputText}
            onChange={(e) => setInputText(e.target.value)}
          />
          <button
            type="submit"
            disabled={busy || !inputText.trim()}
            className="px-4 rounded-xl bg-sky-500 text-[#04131D] font-bold text-sm flex items-center gap-1.5 hover:bg-sky-400 disabled:opacity-50 transition cursor-pointer"
          >
            <Send className="w-4 h-4" />
            Gửi
          </button>
        </form>

        {/* Result */}
        {result && (
          <div
            className={`mt-4 p-3.5 rounded-xl border text-sm flex items-start gap-2.5 ${
              result.ok
                ? 'bg-emerald-500/10 border-emerald-500/35 text-emerald-200'
                : 'bg-rose-500/10 border-rose-500/35 text-rose-200'
            }`}
          >
            {result.ok ? <CheckCircle2 className="w-5 h-5 shrink-0 text-emerald-400" /> : <AlertCircle className="w-5 h-5 shrink-0 text-rose-400" />}
            <span className="leading-relaxed">{result.msg}</span>
          </div>
        )}

        {/* Quick Chips */}
        <div className="mt-5">
          <div className="text-xs font-semibold uppercase tracking-wider text-slate-400 mb-2">Lệnh gợi ý nhanh</div>
          <div className="flex flex-wrap gap-2">
            {QUICK_COMMANDS.map((cmd) => (
              <button
                key={cmd}
                type="button"
                disabled={busy}
                onClick={() => {
                  setInputText(cmd);
                  executeCommand(cmd);
                }}
                className="text-xs px-3 py-1.5 rounded-full bg-[#141C26] border border-slate-700/60 text-slate-300 hover:border-sky-400/50 hover:text-sky-300 transition cursor-pointer"
              >
                {cmd}
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
