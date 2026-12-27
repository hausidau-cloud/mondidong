import React, { useEffect, useRef, useState } from 'react';
import {
  Bot,
  Mic,
  MicOff,
  Radio,
  RotateCcw,
  Send,
  Sparkles,
  Square,
  Volume2,
  VolumeX,
  X,
  Zap,
} from 'lucide-react';
import { api } from '../lib/api';
import { useSession } from '../context/SessionContext';
import { useVietnameseVoice } from '../lib/vietnameseVoice';
import type { AiChatMessage } from '../types/models';
import { RichMarkdown } from './RichMarkdown';

interface Props {
  open: boolean;
  onClose: () => void;
}

const DEFAULT_PROMPTS = [
  'So sánh trực tiếp Trạm 1 và Trạm 2 ngay lúc này',
  'Phân tích độ sạch nước TDS và nhiệt độ nước DS18B20',
  'Dự báo xu hướng nhiệt ẩm 1 giờ tới của hệ thống',
  'Giới thiệu kiến trúc 4 tầng đồ án ThermoGuard',
];

export const AiAssistantDrawer: React.FC<Props> = ({ open, onClose }) => {
  const { stations, refreshStations, toast } = useSession();
  const voice = useVietnameseVoice();

  const [selectedStationId, setSelectedStationId] = useState<number>(0);
  const [messages, setMessages] = useState<AiChatMessage[]>([
    {
      role: 'assistant',
      content:
        'Xin chào! Mình là **Trợ lý AI Co-Pilot ThermoGuard** kết nối trực tiếp với toàn bộ hệ thống IoT (`Trạm 1 - Pico 2 W` & `Trạm 2 - ESP32`).\n\nBạn có thể bấm **Phát Bản tin Tiếng Việt**, hỏi đáp chuyên sâu để chuẩn bị bảo vệ đồ án hoặc ra lệnh điều khiển phần cứng ngay tại đây.',
      time: new Date().toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' }),
      suggestions: DEFAULT_PROMPTS,
    },
  ]);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [listening, setListening] = useState(false);
  const [loadingBrief, setLoadingBrief] = useState(false);

  const chatEndRef = useRef<HTMLDivElement>(null);
  const recRef = useRef<any>(null);

  useEffect(() => {
    if (stations.length > 0 && selectedStationId === 0) {
      setSelectedStationId(stations[0].station_id ?? stations[0].id);
    }
  }, [stations, selectedStationId]);

  useEffect(() => {
    if (open) {
      setTimeout(() => chatEndRef.current?.scrollIntoView({ behavior: 'smooth' }), 60);
    } else {
      try {
        recRef.current?.stop();
      } catch {}
      setListening(false);
    }
  }, [open, messages.length]);

  if (!open) return null;

  const activeStId = selectedStationId || stations[0]?.station_id || stations[0]?.id || 1;

  const playSystemBriefing = async () => {
    if (voice.isSpeaking && voice.activeId === 'drawer-briefing') {
      voice.stop();
      return;
    }
    setLoadingBrief(true);
    try {
      const brief = await api.getAiBriefing();
      const nowStr = new Date().toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' });
      setMessages((prev) => [
        ...prev,
        {
          role: 'assistant',
          content: brief.markdown,
          spoken: brief.spoken_text,
          time: nowStr,
          model: 'Bản tin Phát thanh AI Tiếng Việt',
          suggestions: [
            'So sánh trực tiếp Trạm 1 và Trạm 2',
            'Kiểm tra biên an toàn chống đọng sương',
            'Giải thích bảo mật chữ ký HMAC-SHA256 & MQTT',
          ],
        },
      ]);
      void voice.speak(brief.spoken_text, { id: 'drawer-briefing' });
    } catch (e: any) {
      toast(e?.message || 'Không tải được bản tin tổng hợp AI', 'error');
    } finally {
      setLoadingBrief(false);
    }
  };

  const sendMessage = async (rawText: string) => {
    const clean = rawText.trim();
    if (!clean || sending) return;
    voice.stop();

    const nowStr = new Date().toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' });
    const userMsg: AiChatMessage = { role: 'user', content: clean, time: nowStr };
    setMessages((prev) => [...prev, userMsg]);
    setInput('');
    setSending(true);

    try {
      const history = messages.slice(-6).map((m) => ({ role: m.role, content: m.content }));
      const res = await api.askAiChat(activeStId, clean, history);
      const msgId = `ai-drawer-msg-${Date.now()}`;
      const replyText = res.reply || 'Đã xử lý yêu cầu.';
      const spokenText = res.spoken_reply || replyText;

      setMessages((prev) => [
        ...prev,
        {
          role: 'assistant',
          content: replyText,
          spoken: spokenText,
          time: new Date().toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' }),
          suggestions: res.suggestions || [],
          action: res.action || null,
          model: res.model,
        },
      ]);

      if (res.action?.executed) {
        toast(`AI Co-Pilot: ${res.action.message}`, 'success');
        void refreshStations(true);
      }

      if (voice.autoSpeak) {
        void voice.speak(spokenText, { id: msgId });
      }
    } catch (e: any) {
      setMessages((prev) => [
        ...prev,
        {
          role: 'assistant',
          content: `Không kết nối được Trợ lý AI: ${e?.message || 'Vui lòng kiểm tra mạng.'}`,
          time: new Date().toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' }),
        },
      ]);
    } finally {
      setSending(false);
    }
  };

  const toggleMicInput = () => {
    if (listening) {
      try {
        recRef.current?.stop();
      } catch {}
      setListening(false);
      return;
    }
    voice.stop();
    const SpeechRec = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRec) {
      toast('Trình duyệt chưa hỗ trợ thu âm trực tiếp. Bạn hãy nhập câu hỏi bằng bàn phím nhé.', 'info');
      return;
    }
    try {
      const rec = new SpeechRec();
      rec.lang = 'vi-VN';
      rec.interimResults = true;
      rec.onstart = () => setListening(true);
      rec.onresult = (ev: any) => {
        let text = '';
        for (let i = ev.resultIndex; i < ev.results.length; i++) {
          text += ev.results[i][0].transcript;
        }
        setInput(text);
        if (ev.results[ev.results.length - 1].isFinal && text.trim()) {
          void sendMessage(text);
        }
      };
      rec.onerror = () => setListening(false);
      rec.onend = () => setListening(false);
      recRef.current = rec;
      rec.start();
    } catch {
      setListening(false);
    }
  };

  const resetChat = () => {
    voice.stop();
    setMessages([
      {
        role: 'assistant',
        content:
          'Đã làm mới cuộc trò chuyện! Bạn muốn mình phân tích dữ liệu cảm biến trực tiếp, đọc bản tin Tiếng Việt hay điều khiển trạm nào?',
        time: new Date().toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' }),
        suggestions: DEFAULT_PROMPTS,
      },
    ]);
  };

  const isBriefPlaying = (voice.isSpeaking || voice.isLoading) && voice.activeId === 'drawer-briefing';

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/60 backdrop-blur-xs" onClick={onClose}>
      <div
        className="w-full max-w-lg bg-[#0B1119] border-l border-sky-400/25 h-full flex flex-col shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="p-4 border-b border-slate-800 bg-[#0E1622] flex items-center justify-between gap-2">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-sky-400 to-indigo-500 flex items-center justify-center text-[#04131D] shrink-0 shadow-lg shadow-sky-500/20">
              <Bot className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="text-sm font-extrabold text-white flex items-center gap-1.5">
                Trợ lý AI Co-Pilot & Giọng đọc Tiếng Việt
                <Sparkles className="w-3.5 h-3.5 text-amber-300 shrink-0" />
              </div>
              <div className="text-[11px] text-slate-400 truncate">
                Nhớ ngữ cảnh đa lượt · Hiểu cả 2 trạm · Điều khiển MQTT tức thì
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              onClick={resetChat}
              title="Làm mới hội thoại"
              className="p-2 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
            </button>
            <button
              onClick={onClose}
              className="p-2 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Sub-toolbar: Station Context + Voice Briefing + Auto TTS */}
        <div className="px-4 py-2.5 border-b border-slate-800/80 bg-[#0D141E] flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2">
            <span className="text-slate-400">Ngữ cảnh:</span>
            <select
              className="tg-input py-1 px-2.5 text-xs font-semibold"
              value={activeStId}
              onChange={(e) => setSelectedStationId(Number(e.target.value))}
            >
              {stations.map((s) => {
                const sid = s.station_id ?? s.id;
                return (
                  <option key={sid} value={sid}>
                    {s.name} ({s.device_code || 'Node'})
                  </option>
                );
              })}
            </select>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={playSystemBriefing}
              disabled={loadingBrief}
              className={`px-2.5 py-1.5 rounded-lg border font-bold flex items-center gap-1.5 transition cursor-pointer ${
                isBriefPlaying
                  ? 'bg-rose-500/20 border-rose-400/45 text-rose-200'
                  : 'bg-sky-500/15 border-sky-400/40 text-sky-300 hover:bg-sky-500/25'
              }`}
            >
              {isBriefPlaying ? <Square className="w-3 h-3 fill-current" /> : <Radio className="w-3.5 h-3.5" />}
              {isBriefPlaying ? 'Dừng bản tin' : loadingBrief ? 'Đang soạn...' : 'Phát Bản tin AI'}
            </button>

            <button
              type="button"
              onClick={() => voice.setAutoSpeak(!voice.autoSpeak)}
              title={voice.autoSpeak ? 'Tự động đọc câu trả lời bằng Tiếng Việt' : 'Đang tắt tự động đọc'}
              className={`p-1.5 rounded-lg border cursor-pointer ${
                voice.autoSpeak
                  ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                  : 'bg-[#141C26] border-slate-700 text-slate-400'
              }`}
            >
              {voice.autoSpeak ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
            </button>
          </div>
        </div>

        {/* Messages Stream */}
        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          {messages.map((m, idx) => {
            const msgVoiceId = `drawer-item-${idx}`;
            const isThisPlaying = (voice.isSpeaking || voice.isLoading) && voice.activeId === msgVoiceId;
            return (
              <div key={idx} className={`flex flex-col ${m.role === 'user' ? 'items-end' : 'items-start'}`}>
                <div
                  className={`max-w-[90%] rounded-2xl px-4 py-3 text-sm leading-relaxed ${
                    m.role === 'user'
                      ? 'bg-sky-500 text-[#04131D] font-semibold rounded-br-sm'
                      : 'bg-[#141C26] border border-slate-700/70 text-slate-200 rounded-bl-sm'
                  }`}
                >
                  {m.role === 'user' ? m.content : <RichMarkdown content={m.content} />}

                  {m.action?.executed && (
                    <div className="mt-2.5 px-3 py-1.5 rounded-lg bg-emerald-500/15 border border-emerald-500/35 text-emerald-300 text-xs flex items-center gap-1.5">
                      <Zap className="w-3.5 h-3.5 shrink-0" />
                      <span>Đã thực thi: {m.action.message || m.action.type}</span>
                    </div>
                  )}
                </div>

                <div className="flex items-center gap-2 text-[11px] text-slate-500 mt-1 px-1">
                  <span>
                    {m.time} {m.model ? `· ${m.model}` : ''}
                  </span>
                  {m.role === 'assistant' && (
                    <button
                      type="button"
                      onClick={() =>
                        isThisPlaying
                          ? voice.stop()
                          : void voice.speak(m.spoken || m.content, { id: msgVoiceId })
                      }
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[10px] font-semibold transition cursor-pointer ${
                        isThisPlaying
                          ? 'bg-rose-500/20 border-rose-400/40 text-rose-300'
                          : 'bg-slate-800/80 border-slate-700 text-sky-300 hover:border-sky-400/50'
                      }`}
                    >
                      {isThisPlaying ? (
                        <>
                          <Square className="w-2.5 h-2.5 fill-current" /> Dừng đọc
                        </>
                      ) : (
                        <>
                          <Volume2 className="w-3 h-3" /> Đọc Tiếng Việt
                        </>
                      )}
                    </button>
                  )}
                </div>

                {m.suggestions && m.suggestions.length > 0 && idx === messages.length - 1 && (
                  <div className="flex flex-wrap gap-1.5 mt-2.5 max-w-[95%]">
                    {m.suggestions.map((sg) => (
                      <button
                        key={sg}
                        onClick={() => void sendMessage(sg)}
                        className="text-xs px-3 py-1.5 rounded-full bg-sky-500/10 border border-sky-400/30 text-sky-300 hover:bg-sky-500/20 text-left transition cursor-pointer"
                      >
                        {sg}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            );
          })}

          {sending && (
            <div className="text-xs text-sky-400 animate-pulse flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-sky-400 animate-ping" />
              Trợ lý AI đang tổng hợp số liệu cảm biến trực tiếp...
            </div>
          )}
          <div ref={chatEndRef} />
        </div>

        {/* Input Box with Vietnamese Mic + Send */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void sendMessage(input);
          }}
          className="p-3.5 border-t border-slate-800 bg-[#0E1622] flex items-center gap-2"
        >
          <button
            type="button"
            onClick={toggleMicInput}
            title="Nói trực tiếp bằng Tiếng Việt"
            className={`p-2.5 rounded-xl border transition cursor-pointer shrink-0 ${
              listening
                ? 'bg-rose-500 border-rose-400 text-white animate-pulse'
                : 'bg-[#141C26] border-slate-700 text-sky-300 hover:border-sky-400'
            }`}
          >
            {listening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
          </button>

          <input
            className="tg-input flex-1 text-sm"
            placeholder={listening ? 'Đang nghe câu hỏi Tiếng Việt...' : 'Hỏi bất kỳ về 2 trạm hoặc ra lệnh điều khiển...'}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            disabled={sending}
          />

          <button
            type="submit"
            disabled={sending || !input.trim()}
            className="px-4 py-2.5 rounded-xl bg-sky-500 text-[#04131D] font-bold text-sm flex items-center gap-1.5 hover:bg-sky-400 disabled:opacity-50 cursor-pointer shrink-0"
          >
            <Send className="w-4 h-4" />
            Gửi
          </button>
        </form>
      </div>
    </div>
  );
};
