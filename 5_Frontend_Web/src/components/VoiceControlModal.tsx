import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Mic,
  MicOff,
  Radio,
  Repeat,
  Send,
  Sparkles,
  Square,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { api } from '../lib/api';
import { useSession } from '../context/SessionContext';
import { useVietnameseVoice } from '../lib/vietnameseVoice';
import { isEsp32Station } from '../types/models';
import type { Station } from '../types/models';
import { RichMarkdown } from './RichMarkdown';

interface Props {
  open: boolean;
  onClose: () => void;
  defaultStation?: Station | null;
}

const GLOBAL_QUICK_COMMANDS = [
  'Đọc bản tin tổng hợp toàn hệ thống',
  'So sánh trực tiếp Trạm 1 và Trạm 2',
  'Bật hệ thống phun sương trạm 1',
  'Tắt hệ thống phun sương trạm 1',
  'Bật quạt thông gió trạm 1',
  'Bật đèn cảnh báo trạm 2',
  'Chuyển cả 2 trạm sang tự động',
  'Phân tích độ sạch nước TDS trạm 1',
];

const PICO_QUICK_COMMANDS = [
  'Nhiệt độ và độ sạch nước hiện tại bao nhiêu?',
  'Bật hệ thống phun sương',
  'Tắt hệ thống phun sương',
  'Bật quạt thông gió',
  'Bật máy bơm nước',
  'Chuyển sang tự động',
  'Dự báo xu hướng 1 giờ tới',
];

const ESP_QUICK_COMMANDS = [
  'Nhiệt độ và điểm sương hiện tại bao nhiêu?',
  'Bật đèn cảnh báo',
  'Tắt đèn cảnh báo',
  'Chuyển sang tự động',
  'Có nguy cơ đọng sương không?',
  'So sánh với Trạm 1 Pico 2 W',
];

export const VoiceControlModal: React.FC<Props> = ({ open, onClose, defaultStation }) => {
  const { stations, refreshStations, toast } = useSession();
  const voice = useVietnameseVoice();

  const [listening, setListening] = useState(false);
  const [handsFree, setHandsFree] = useState(false);
  const [transcript, setTranscript] = useState('');
  const [inputText, setInputText] = useState('');
  const [result, setResult] = useState<{ ok: boolean; msg: string; spoken: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const recognitionRef = useRef<any>(null);
  const handsFreeRef = useRef(false);

  useEffect(() => {
    handsFreeRef.current = handsFree;
  }, [handsFree]);

  useEffect(() => {
    if (!open) {
      if (recognitionRef.current) {
        try {
          recognitionRef.current.stop();
        } catch {}
      }
      setListening(false);
      voice.stop();
    }
  }, [open]);

  if (!open) return null;

  const startVoice = () => {
    voice.stop();
    const SpeechRec = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRec) {
      const warnMsg =
        'Trình duyệt hiện tại chưa bật nhận diện Micro trực tiếp. Bạn có thể bấm các lệnh gợi ý hoặc nhập câu hỏi bên dưới, hệ thống vẫn phản hồi bằng giọng đọc Tiếng Việt đầy đủ.';
      setResult({ ok: false, msg: warnMsg, spoken: warnMsg });
      return;
    }
    try {
      const rec = new SpeechRec();
      rec.lang = 'vi-VN';
      rec.interimResults = true;
      rec.maxAlternatives = 1;
      rec.onstart = () => {
        setListening(true);
      };
      rec.onresult = (ev: any) => {
        let text = '';
        for (let i = ev.resultIndex; i < ev.results.length; i++) {
          text += ev.results[i][0].transcript;
        }
        setTranscript(text);
        setInputText(text);
        if (ev.results[ev.results.length - 1].isFinal) {
          void executeCommand(text);
        }
      };
      rec.onerror = (ev: any) => {
        setListening(false);
        if (ev.error !== 'no-speech' && ev.error !== 'aborted') {
          setResult({
            ok: false,
            msg: `Không thu được âm thanh từ micro (${ev.error}). Hãy cấp quyền Micro cho trình duyệt hoặc chọn lệnh gợi ý.`,
            spoken: 'Chưa thu được âm thanh từ micro, bạn hãy kiểm tra quyền micro hoặc bấm lệnh gợi ý nhé.',
          });
        }
      };
      rec.onend = () => setListening(false);
      recognitionRef.current = rec;
      rec.start();
    } catch {
      setListening(false);
    }
  };

  const stopVoice = () => {
    try {
      recognitionRef.current?.stop();
    } catch {}
    setListening(false);
  };

  const replyAndSpeak = (ok: boolean, msg: string, spokenOverride?: string) => {
    const spoken = spokenOverride || msg;
    setResult({ ok, msg, spoken });
    if (voice.autoSpeak) {
      void voice.speak(spoken, {
        id: 'voice-modal-reply',
        onEnd: () => {
          if (handsFreeRef.current && open) {
            setTimeout(() => startVoice(), 350);
          }
        },
      });
    }
  };

  const resolveStations = (cmdLower: string): Station[] => {
    if (
      cmdLower.includes('cả 2 trạm') ||
      cmdLower.includes('cả hai trạm') ||
      cmdLower.includes('tất cả các trạm') ||
      cmdLower.includes('tất cả trạm') ||
      cmdLower.includes('toàn bộ trạm')
    ) {
      return stations;
    }
    if (cmdLower.includes('trạm 2') || cmdLower.includes('tram 2') || cmdLower.includes('trạm hai') || cmdLower.includes('esp')) {
      const st2 =
        stations.find((s) => s.name.toLowerCase().includes('2') || (s.device_code || '').toUpperCase().includes('ESP')) ||
        stations[1];
      return st2 ? [st2] : defaultStation ? [defaultStation] : stations.slice(0, 1);
    }
    if (cmdLower.includes('trạm 1') || cmdLower.includes('tram 1') || cmdLower.includes('trạm một') || cmdLower.includes('pico')) {
      const st1 =
        stations.find((s) => s.name.toLowerCase().includes('1') || (s.device_code || '').toUpperCase().includes('PICO')) ||
        stations[0];
      return st1 ? [st1] : defaultStation ? [defaultStation] : [];
    }
    if (defaultStation) return [defaultStation];
    return stations.slice(0, 1);
  };

  const executeCommand = async (rawCmd: string) => {
    const cmd = rawCmd.trim();
    if (!cmd || busy) return;
    stopVoice();
    voice.stop();
    setBusy(true);
    setResult(null);

    const lower = cmd.toLowerCase();

    try {
      // 1. Yêu cầu đọc bản tin tổng hợp toàn hệ thống
      if (
        lower.includes('bản tin') ||
        lower.includes('tổng hợp toàn hệ thống') ||
        lower.includes('báo cáo toàn hệ thống') ||
        lower.includes('tình trạng tất cả')
      ) {
        const brief = await api.getAiBriefing();
        replyAndSpeak(true, brief.markdown, brief.spoken_text);
        return;
      }

      const targets = resolveStations(lower);
      if (targets.length === 0) {
        replyAndSpeak(false, 'Hiện chưa tìm thấy trạm IoT nào để điều khiển.');
        return;
      }

      const target = targets[0];
      const stId = target.station_id ?? target.id;

      // 2. Các lệnh điều khiển đa trạm cùng lúc ("Chuyển cả 2 trạm sang tự động", "Bật tất cả trạm")
      const isAuto =
        (lower.includes('tự động') || lower.includes('auto')) &&
        (lower.includes('chuyển') || lower.includes('đặt') || lower.includes('chế độ') || lower.length < 30);
      const isOn =
        (lower.includes('bật') || lower.includes('mở') || lower.includes('kích hoạt')) &&
        !lower.includes('tại sao') &&
        !lower.includes('khi nào');
      const isOff =
        (lower.includes('tắt') || lower.includes('ngắt') || lower.includes('dừng')) &&
        !lower.includes('tại sao') &&
        !lower.includes('khi nào');

      if (targets.length > 1 && (isAuto || isOn || isOff)) {
        const mode: 'AUTO' | 'ON' | 'OFF' = isAuto ? 'AUTO' : isOn ? 'ON' : 'OFF';
        await Promise.all(targets.map((s) => api.setRelayMode(s.device_id ?? s.id, mode)));
        await refreshStations(true);
        const names = targets.map((s) => s.name).join(' và ');
        const msg =
          mode === 'AUTO'
            ? `Đã chuyển đồng thời **${names}** sang chế độ **Tự động bảo vệ (AUTO)** qua kênh MQTT.`
            : `Đã gửi lệnh **${mode === 'ON' ? 'BẬT' : 'TẮT'}** đồng thời tới **${names}** thành công.`;
        toast(`Voice AI: ${names} -> ${mode}`, 'success');
        replyAndSpeak(true, msg);
        return;
      }

      // 3. Chuyển toàn bộ câu hỏi tự nhiên, phân tích số liệu, so sánh trạm và điều khiển đơn trạm qua AI Co-Pilot đã huấn luyện!
      const aiRes = await api.askAiChat(stId, cmd);
      await refreshStations(true);
      if (aiRes.action?.executed) {
        toast(`Voice AI: ${aiRes.action.message}`, 'success');
      }
      replyAndSpeak(
        true,
        aiRes.reply || 'Đã xử lý yêu cầu qua Trợ lý AI ThermoGuard.',
        aiRes.spoken_reply || aiRes.reply
      );
    } catch (e: any) {
      replyAndSpeak(false, e?.message || 'Thực thi lệnh giọng nói thất bại, vui lòng thử lại.');
    } finally {
      setBusy(false);
    }
  };

  const quickList = defaultStation
    ? isEsp32Station(defaultStation)
      ? ESP_QUICK_COMMANDS
      : PICO_QUICK_COMMANDS
    : GLOBAL_QUICK_COMMANDS;

  const isModalSpeaking = (voice.isSpeaking || voice.isLoading) && voice.activeId === 'voice-modal-reply';

  return (
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="tg-card w-full max-w-2xl p-6 relative border-sky-500/35 max-h-[92vh] overflow-y-auto">
        <button
          onClick={onClose}
          className="absolute top-4 right-4 p-2 rounded-xl text-slate-400 hover:bg-slate-800 hover:text-white transition cursor-pointer"
        >
          <X className="w-5 h-5" />
        </button>

        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 pr-9">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-sky-400/20 to-teal-400/20 border border-sky-400/35 flex items-center justify-center text-sky-300">
              <Sparkles className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-lg font-extrabold text-white flex items-center gap-2">
                Trợ lý Đàm thoại Giọng nói Tiếng Việt
                {defaultStation && (
                  <span className="px-2 py-0.5 rounded-md bg-sky-500/15 border border-sky-400/30 text-sky-300 text-xs font-bold">
                    {defaultStation.name}
                  </span>
                )}
              </h3>
              <p className="text-xs text-slate-400">
                Nghe lệnh Tiếng Việt · Phản hồi giọng đọc Tiếng Việt tự nhiên · Điều khiển MQTT &lt; 0.2s
              </p>
            </div>
          </div>
        </div>

        {/* Voice Controls Bar */}
        <div className="mt-4 p-2.5 rounded-xl bg-[#0D141E] border border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => voice.setAutoSpeak(!voice.autoSpeak)}
              className={`px-3 py-1.5 rounded-lg border font-semibold flex items-center gap-1.5 transition cursor-pointer ${
                voice.autoSpeak
                  ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                  : 'bg-[#141C26] border-slate-700 text-slate-400'
              }`}
            >
              {voice.autoSpeak ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
              {voice.autoSpeak ? 'Giọng đọc TV: BẬT' : 'Giọng đọc TV: TẮT'}
            </button>

            <button
              type="button"
              onClick={() => setHandsFree((v) => !v)}
              title="Tự động mở lại Micro sau khi AI đọc câu trả lời xong"
              className={`px-3 py-1.5 rounded-lg border font-semibold flex items-center gap-1.5 transition cursor-pointer ${
                handsFree
                  ? 'bg-sky-500/15 border-sky-400/40 text-sky-300'
                  : 'bg-[#141C26] border-slate-700 text-slate-400'
              }`}
            >
              <Repeat className="w-3.5 h-3.5" />
              Đàm thoại liên tục: {handsFree ? 'BẬT' : 'TẮT'}
            </button>
          </div>

          <div className="flex items-center gap-1.5">
            <span className="text-slate-400">Tốc độ đọc:</span>
            {[0.95, 1.05, 1.18].map((r) => (
              <button
                key={r}
                type="button"
                onClick={() => voice.setRate(r)}
                className={`px-2 py-1 rounded-md font-mono-num font-bold cursor-pointer ${
                  Math.abs(voice.rate - r) < 0.03
                    ? 'bg-sky-500 text-[#04131D]'
                    : 'bg-[#141C26] text-slate-300 hover:text-white'
                }`}
              >
                {r === 0.95 ? '1.0x' : r === 1.05 ? '1.1x' : '1.2x'}
              </button>
            ))}
          </div>
        </div>

        {/* Center Mic & Speaking Status */}
        <div className="my-5 flex flex-col items-center">
          <div className="relative">
            {(listening || isModalSpeaking) && (
              <span
                className={`absolute inset-0 rounded-full animate-pulse-ring ${
                  listening ? 'bg-rose-400/40' : 'bg-emerald-400/35'
                }`}
              />
            )}
            <button
              type="button"
              onClick={listening ? stopVoice : startVoice}
              className={`relative w-20 h-20 rounded-full flex items-center justify-center shadow-xl transition cursor-pointer ${
                listening
                  ? 'bg-rose-500 text-white shadow-rose-500/40'
                  : isModalSpeaking
                  ? 'bg-gradient-to-br from-emerald-400 to-teal-400 text-[#04131D] shadow-emerald-500/30'
                  : 'bg-gradient-to-br from-sky-400 to-teal-400 text-[#04131D] shadow-sky-500/30 hover:scale-105'
              }`}
            >
              {listening ? (
                <MicOff className="w-8 h-8" />
              ) : isModalSpeaking ? (
                <Radio className="w-8 h-8 animate-pulse" />
              ) : (
                <Mic className="w-8 h-8" />
              )}
            </button>
          </div>

          <p className="mt-3 text-sm text-slate-200 font-semibold text-center">
            {listening
              ? 'Đang lắng nghe giọng nói Tiếng Việt của bạn...'
              : busy
              ? 'Trợ lý AI đang phân tích dữ liệu & thực thi...'
              : isModalSpeaking
              ? 'Trợ lý AI đang trả lời bằng giọng đọc Tiếng Việt...'
              : 'Nhấn vào Micro để nói bằng Tiếng Việt hoặc chọn câu lệnh bên dưới'}
          </p>

          {transcript && (
            <div className="mt-2 px-3.5 py-1.5 rounded-full bg-sky-500/10 border border-sky-400/30 text-sky-300 text-xs max-w-full truncate">
              “{transcript}”
            </div>
          )}
        </div>

        {/* Manual / Text Command Input */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void executeCommand(inputText);
          }}
          className="flex gap-2"
        >
          <input
            className="tg-input flex-1 text-sm"
            placeholder="Hỏi tự do hoặc ra lệnh (VD: So sánh 2 trạm, Bật phun sương trạm 1, Độ sạch nước TDS)..."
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

        {/* AI Response + Audio Replay Controls */}
        {result && (
          <div
            className={`mt-4 p-4 rounded-2xl border text-sm ${
              result.ok
                ? 'bg-emerald-500/10 border-emerald-500/35 text-slate-100'
                : 'bg-rose-500/10 border-rose-500/35 text-rose-200'
            }`}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-start gap-2.5 flex-1 min-w-0">
                {result.ok ? (
                  <CheckCircle2 className="w-5 h-5 shrink-0 text-emerald-400 mt-0.5" />
                ) : (
                  <AlertCircle className="w-5 h-5 shrink-0 text-rose-400 mt-0.5" />
                )}
                <RichMarkdown content={result.msg} className="text-sm leading-relaxed flex-1" />
              </div>

              <button
                type="button"
                onClick={() =>
                  isModalSpeaking
                    ? voice.stop()
                    : void voice.speak(result.spoken, { id: 'voice-modal-reply' })
                }
                className={`shrink-0 px-3 py-1.5 rounded-xl border text-xs font-bold flex items-center gap-1.5 cursor-pointer ${
                  isModalSpeaking
                    ? 'bg-rose-500/20 border-rose-400/45 text-rose-200'
                    : 'bg-sky-500/15 border-sky-400/40 text-sky-200 hover:bg-sky-500/25'
                }`}
              >
                {isModalSpeaking ? (
                  <>
                    <Square className="w-3.5 h-3.5 fill-current" /> Dừng đọc
                  </>
                ) : (
                  <>
                    <Volume2 className="w-3.5 h-3.5" /> Đọc lại
                  </>
                )}
              </button>
            </div>
          </div>
        )}

        {/* Quick Chips */}
        <div className="mt-5">
          <div className="text-xs font-semibold uppercase tracking-wider text-slate-400 mb-2">
            Câu lệnh & câu hỏi Tiếng Việt gợi ý (Bấm để thực thi & nghe đọc ngay)
          </div>
          <div className="flex flex-wrap gap-2">
            {quickList.map((cmd) => (
              <button
                key={cmd}
                type="button"
                disabled={busy}
                onClick={() => {
                  setInputText(cmd);
                  void executeCommand(cmd);
                }}
                className="text-xs px-3 py-1.5 rounded-full bg-[#141C26] border border-slate-700/70 text-slate-300 hover:border-sky-400/60 hover:text-sky-300 transition cursor-pointer"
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
