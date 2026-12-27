import React, { useEffect, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Bot,
  CheckCircle2,
  Cpu,
  Mic,
  MicOff,
  RefreshCw,
  RotateCcw,
  Send,
  Sparkles,
  Square,
  Volume2,
  VolumeX,
  Zap,
} from 'lucide-react';
import { RichMarkdown } from '../../components/RichMarkdown';
import { useSession } from '../../context/SessionContext';
import { api } from '../../lib/api';
import { useVietnameseVoice } from '../../lib/vietnameseVoice';
import { isEsp32Station } from '../../types/models';
import type { AiChatMessage, AiDiagnosis, AiRecommendation, Station } from '../../types/models';

interface Props {
  station: Station;
}

export const AiTab: React.FC<Props> = ({ station }) => {
  const { refreshStations, toast } = useSession();
  const voice = useVietnameseVoice();
  const stId = station.station_id ?? station.id;
  const devId = station.device_id ?? station.id;
  const isEsp = isEsp32Station(station);

  const initialPrompts = isEsp
    ? [
        'Phân tích nhiệt độ, độ ẩm và điểm sương hiện tại?',
        'Dự báo xu hướng nhiệt ẩm 1 giờ tới của trạm?',
        'So sánh Trạm 2 (ESP32) với Trạm 1 (Pico 2 W)',
        'Bật đèn cảnh báo Trạm 2 giúp tôi',
      ]
    : [
        'Phân tích độ sạch nước TDS và nhiệt độ nước DS18B20?',
        'Có nguy cơ đọng sương hay quá nhiệt trong 1 giờ tới không?',
        'So sánh trực tiếp Trạm 1 và Trạm 2',
        'Bật hệ thống phun sương làm mát giúp tôi',
      ];

  const [diag, setDiag] = useState<AiDiagnosis | null>(null);
  const [sensorDiag, setSensorDiag] = useState<any>(null);
  const [loadingDiag, setLoadingDiag] = useState(false);

  const [messages, setMessages] = useState<AiChatMessage[]>([
    {
      role: 'assistant',
      content: `Xin chào! Mình là **Trợ lý Kỹ thuật AI ThermoGuard** đang giám sát trực tiếp **${station.name}** (\`${station.device_code || 'Node'}\`).\n\nBạn có thể bấm biểu tượng **Loa Tiếng Việt** để nghe báo cáo chẩn đoán, hỏi phân tích chuyên sâu hoặc ra lệnh điều khiển thiết bị ngay tại đây.`,
      time: new Date().toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' }),
      suggestions: initialPrompts.slice(0, 3),
    },
  ]);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [listening, setListening] = useState(false);
  const chatEndRef = useRef<HTMLDivElement>(null);
  const recRef = useRef<any>(null);

  const loadDiagnosis = async () => {
    setLoadingDiag(true);
    try {
      const [d, sd] = await Promise.all([
        api.diagnoseStation(stId),
        api.getSensorDiagnostics(stId).catch(() => null),
      ]);
      setDiag(d);
      setSensorDiag(sd);
    } catch {
      // ignore
    } finally {
      setLoadingDiag(false);
    }
  };

  useEffect(() => {
    void loadDiagnosis();
  }, [stId]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  const executeRecommendationAction = async (rec: AiRecommendation) => {
    const key = rec.action_key || rec.actionKey;
    if (!key) return;
    try {
      if (key === 'RELAY_ON') {
        await api.setRelayMode(devId, 'ON');
        toast(`Đã thực thi khuyến nghị AI: BẬT rơ-le ${station.name}`, 'success');
      } else if (key === 'RELAY_AUTO') {
        await api.setRelayMode(devId, 'AUTO');
        toast(`Đã chuyển ${station.name} sang chế độ AUTO`, 'success');
      } else if (key === 'FAN_ON') {
        await api.updateActuator({ station_id: stId, actuator_id: 'fan', state: true, mode: 'MANUAL', level: 1 });
        toast(`Đã bật Quạt thông gió đối lưu tại ${station.name}`, 'success');
      } else if (key === 'PUMP_ON') {
        await api.updateActuator({ station_id: stId, actuator_id: 'pump', state: true, mode: 'MANUAL', level: 1 });
        toast(`Đã bật Máy bơm lọc nước tại ${station.name}`, 'success');
      }
      await refreshStations(true);
      await loadDiagnosis();
    } catch (e: any) {
      toast(e?.message || 'Không thực thi được khuyến nghị', 'error');
    }
  };

  const speakDiagnosisReport = () => {
    if (!diag) return;
    const id = `diag-voice-${stId}`;
    if ((voice.isSpeaking || voice.isLoading) && voice.activeId === id) {
      voice.stop();
      return;
    }
    const text =
      diag.spoken_summary ||
      `Chẩn đoán sức khỏe ${station.name}: Điểm sức khỏe đạt ${Math.round(diag.health_score)} trên 100, trạng thái ${diag.health_status}. ${diag.forecast_1h}`;
    void voice.speak(text, { id });
  };

  const sendMessage = async (text: string) => {
    const clean = text.trim();
    if (!clean || sending) return;
    voice.stop();

    const nowStr = new Date().toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' });
    const userMsg: AiChatMessage = { role: 'user', content: clean, time: nowStr };
    setMessages((prev) => [...prev, userMsg]);
    setInput('');
    setSending(true);

    try {
      const history = messages.slice(-6).map((m) => ({ role: m.role, content: m.content }));
      const res = await api.askAiChat(stId, clean, history);
      const replyText = res.reply || 'Không có phản hồi từ AI.';
      const spokenText = res.spoken_reply || replyText;
      const msgVoiceId = `aitab-reply-${Date.now()}`;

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
        toast(`AI Co-Pilot đã thực thi: ${res.action.message || res.action.type}`, 'success');
        void refreshStations(true);
      }

      if (voice.autoSpeak) {
        void voice.speak(spokenText, { id: msgVoiceId });
      }
    } catch (e: any) {
      setMessages((prev) => [
        ...prev,
        {
          role: 'assistant',
          content: `Lỗi gọi AI: ${e?.message || 'Không thể kết nối máy chủ.'}`,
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
      toast('Trình duyệt chưa hỗ trợ thu âm trực tiếp, bạn hãy nhập câu hỏi vào ô chat nhé.', 'info');
      return;
    }
    try {
      const rec = new SpeechRec();
      rec.lang = 'vi-VN';
      rec.interimResults = true;
      rec.onstart = () => setListening(true);
      rec.onresult = (ev: any) => {
        let txt = '';
        for (let i = ev.resultIndex; i < ev.results.length; i++) {
          txt += ev.results[i][0].transcript;
        }
        setInput(txt);
        if (ev.results[ev.results.length - 1].isFinal && txt.trim()) {
          void sendMessage(txt);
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

  const scoreColor =
    (diag?.health_score ?? 100) >= 80
      ? 'text-emerald-400'
      : (diag?.health_score ?? 100) >= 55
      ? 'text-amber-400'
      : 'text-rose-400';

  const isDiagSpeaking = (voice.isSpeaking || voice.isLoading) && voice.activeId === `diag-voice-${stId}`;

  return (
    <div className="grid xl:grid-cols-12 gap-5">
      {/* Left: AI Diagnosis & Sensor Health */}
      <div className="xl:col-span-5 space-y-5">
        <div className="tg-card p-5">
          <div className="flex items-center justify-between gap-2 mb-4">
            <h4 className="text-base font-bold text-white flex items-center gap-2">
              <Activity className="w-5 h-5 text-teal-400" />
              AI Chẩn đoán Sức khỏe Trạm
            </h4>
            <div className="flex items-center gap-1.5">
              {diag && (
                <button
                  type="button"
                  onClick={speakDiagnosisReport}
                  className={`px-2.5 py-1.5 rounded-lg border text-xs font-bold flex items-center gap-1.5 transition cursor-pointer ${
                    isDiagSpeaking
                      ? 'bg-rose-500/20 border-rose-400/45 text-rose-200'
                      : 'bg-sky-500/15 border-sky-400/35 text-sky-300 hover:bg-sky-500/25'
                  }`}
                >
                  {isDiagSpeaking ? <Square className="w-3 h-3 fill-current" /> : <Volume2 className="w-3.5 h-3.5" />}
                  {isDiagSpeaking ? 'Dừng đọc' : 'Đọc chẩn đoán'}
                </button>
              )}
              <button
                onClick={loadDiagnosis}
                title="Phân tích lại"
                className="p-1.5 rounded-lg bg-[#141C26] text-slate-300 hover:text-sky-300 cursor-pointer"
              >
                <RefreshCw className={`w-4 h-4 ${loadingDiag ? 'animate-spin' : ''}`} />
              </button>
            </div>
          </div>

          {diag ? (
            <div className="space-y-4">
              <div className="flex items-center gap-4 p-4 rounded-2xl bg-[#141C26] border border-slate-800">
                <div className={`text-4xl font-extrabold font-mono-num ${scoreColor}`}>
                  {Math.round(diag.health_score)}
                </div>
                <div className="min-w-0">
                  <div className="text-sm font-bold text-white flex items-center gap-2 flex-wrap">
                    <span>{diag.health_status}</span>
                    {diag.board && (
                      <span className="text-[11px] px-2 py-0.5 rounded bg-slate-800 text-sky-300 font-mono-num">
                        {diag.board}
                      </span>
                    )}
                  </div>
                  <div className="text-xs text-slate-400 mt-0.5">
                    Xu hướng nhiệt: {diag.temp_trend} · Wi-Fi: {diag.wifi_quality} ({diag.rssi} dBm)
                  </div>
                  <div className="text-xs text-teal-300 mt-0.5">
                    Nguy cơ đọng sương: {diag.condensation_risk} (Biên: +{diag.dew_margin.toFixed(1)}°C)
                  </div>
                </div>
              </div>

              {diag.forecast_1h && (
                <div className="p-3.5 rounded-xl bg-sky-500/8 border border-sky-400/25 text-xs text-sky-200 leading-relaxed">
                  <strong>Dự báo hồi quy 1 giờ tới:</strong> {diag.forecast_1h}
                </div>
              )}

              {diag.recommendations.length > 0 && (
                <div className="space-y-2">
                  <div className="text-xs font-semibold uppercase text-slate-400">Khuyến nghị kỹ thuật thông minh</div>
                  {diag.recommendations.map((rec, i) => {
                    const actKey = rec.action_key || rec.actionKey;
                    const actionable =
                      actKey === 'RELAY_ON' || actKey === 'RELAY_AUTO' || actKey === 'FAN_ON' || actKey === 'PUMP_ON';
                    return (
                      <div
                        key={i}
                        className={`p-3 rounded-xl border text-xs ${
                          rec.type === 'danger'
                            ? 'bg-rose-500/10 border-rose-500/30 text-rose-200'
                            : rec.type === 'warning'
                            ? 'bg-amber-500/10 border-amber-500/30 text-amber-200'
                            : 'bg-emerald-500/8 border-emerald-500/25 text-emerald-200'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="font-bold flex items-center gap-1.5">
                            {rec.type === 'danger' || rec.type === 'warning' ? (
                              <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                            ) : (
                              <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                            )}
                            <span>{rec.title}</span>
                          </div>
                          {actionable && (
                            <button
                              type="button"
                              onClick={() => void executeRecommendationAction(rec)}
                              className="px-2.5 py-1 rounded-lg bg-sky-500 text-[#04131D] font-bold text-[11px] flex items-center gap-1 hover:bg-sky-400 shrink-0 cursor-pointer"
                            >
                              <Zap className="w-3 h-3" /> Thực thi ngay
                            </button>
                          )}
                        </div>
                        <p className="mt-1 opacity-90 leading-relaxed">{rec.description}</p>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          ) : (
            <div className="py-8 text-center text-xs text-slate-500">Đang phân tích dữ liệu trạm...</div>
          )}
        </div>

        {/* Sensor Fault Detection */}
        {sensorDiag && (
          <div className="tg-card p-5">
            <h4 className="text-sm font-bold text-white flex items-center gap-2 mb-2">
              <Cpu className="w-4 h-4 text-sky-400" />
              Kiểm định Tín hiệu Cảm biến Phần cứng
            </h4>
            <div className="flex items-center justify-between text-xs mb-2">
              <span className="text-slate-400">
                Trạng thái: <strong className="text-emerald-300">{sensorDiag.status}</strong>
              </span>
              <span className="font-mono-num text-sky-300">
                Độ tin cậy: {sensorDiag.score}% ({sensorDiag.total_samples} mẫu)
              </span>
            </div>
            <p className="text-xs text-slate-300 leading-relaxed">{sensorDiag.message}</p>
          </div>
        )}
      </div>

      {/* Right: Trained Conversational AI Co-Pilot + Vietnamese Voice TTS */}
      <div className="xl:col-span-7 tg-card flex flex-col h-[650px]">
        <div className="p-4 border-b border-slate-800 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-sky-400 to-violet-500 flex items-center justify-center text-[#04131D]">
              <Bot className="w-5 h-5" />
            </div>
            <div>
              <div className="text-sm font-bold text-white flex items-center gap-1.5">
                Trợ lý AI Co-Pilot ThermoGuard
                <Sparkles className="w-3.5 h-3.5 text-amber-300" />
              </div>
              <div className="text-[11px] text-slate-400">
                Hội thoại đa lượt · Đọc Tiếng Việt tự nhiên · Điều khiển Tool Calling MQTT
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => voice.setAutoSpeak(!voice.autoSpeak)}
              className={`px-2.5 py-1.5 rounded-lg border text-xs font-semibold flex items-center gap-1.5 cursor-pointer ${
                voice.autoSpeak
                  ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                  : 'bg-[#141C26] border-slate-700 text-slate-400'
              }`}
            >
              {voice.autoSpeak ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
              {voice.autoSpeak ? 'Tự đọc TV' : 'Tắt tự đọc'}
            </button>

            <button
              type="button"
              onClick={() => {
                voice.stop();
                setMessages([
                  {
                    role: 'assistant',
                    content: `Đã làm mới hội thoại cho **${station.name}**. Bạn cần mình phân tích hay điều khiển thiết bị nào?`,
                    time: new Date().toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' }),
                    suggestions: initialPrompts,
                  },
                ]);
              }}
              title="Làm mới hội thoại"
              className="p-1.5 rounded-lg bg-[#141C26] border border-slate-700 text-slate-300 hover:text-white cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          {messages.map((m, idx) => {
            const msgVoiceId = `aitab-item-${stId}-${idx}`;
            const isPlaying = (voice.isSpeaking || voice.isLoading) && voice.activeId === msgVoiceId;
            return (
              <div key={idx} className={`flex flex-col ${m.role === 'user' ? 'items-end' : 'items-start'}`}>
                <div
                  className={`max-w-[88%] rounded-2xl px-4 py-3 text-sm leading-relaxed ${
                    m.role === 'user'
                      ? 'bg-sky-500 text-[#04131D] font-semibold rounded-br-sm'
                      : 'bg-[#141C26] border border-slate-700/60 text-slate-200 rounded-bl-sm'
                  }`}
                >
                  {m.role === 'user' ? m.content : <RichMarkdown content={m.content} />}

                  {m.action?.executed && (
                    <div className="mt-2.5 px-3 py-1.5 rounded-lg bg-emerald-500/15 border border-emerald-500/35 text-emerald-300 text-xs flex items-center gap-1.5">
                      <Zap className="w-3.5 h-3.5 shrink-0" />
                      <span>Tool Calling đã thực thi: {m.action.message || m.action.type}</span>
                    </div>
                  )}
                </div>

                <div className="flex items-center gap-2 text-[10px] text-slate-500 mt-1 px-1">
                  <span>
                    {m.time} {m.model ? `· ${m.model}` : ''}
                  </span>
                  {m.role === 'assistant' && (
                    <button
                      type="button"
                      onClick={() =>
                        isPlaying
                          ? voice.stop()
                          : void voice.speak(m.spoken || m.content, { id: msgVoiceId })
                      }
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[10px] font-semibold transition cursor-pointer ${
                        isPlaying
                          ? 'bg-rose-500/20 border-rose-400/40 text-rose-300'
                          : 'bg-slate-800/80 border-slate-700 text-sky-300 hover:border-sky-400/50'
                      }`}
                    >
                      {isPlaying ? (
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
                  <div className="flex flex-wrap gap-1.5 mt-2 max-w-[92%]">
                    {m.suggestions.map((sg) => (
                      <button
                        key={sg}
                        onClick={() => void sendMessage(sg)}
                        className="text-xs px-3 py-1 rounded-full bg-sky-500/10 border border-sky-400/30 text-sky-300 hover:bg-sky-500/20 cursor-pointer"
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
            <div className="text-xs text-sky-400 animate-pulse">
              Trợ lý AI đang phân tích số liệu thực tế & soạn câu trả lời...
            </div>
          )}
          <div ref={chatEndRef} />
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void sendMessage(input);
          }}
          className="p-3.5 border-t border-slate-800 flex items-center gap-2"
        >
          <button
            type="button"
            onClick={toggleMicInput}
            title="Hỏi bằng giọng nói Tiếng Việt"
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
            placeholder={
              listening
                ? 'Đang nghe giọng nói Tiếng Việt...'
                : 'Hỏi chẩn đoán, so sánh 2 trạm hoặc ra lệnh điều khiển thiết bị...'
            }
            value={input}
            onChange={(e) => setInput(e.target.value)}
            disabled={sending}
          />
          <button
            type="submit"
            disabled={sending || !input.trim()}
            className="px-4 py-2.5 rounded-xl bg-sky-500 text-[#04131D] font-bold text-sm flex items-center gap-1.5 hover:bg-sky-400 disabled:opacity-50 cursor-pointer"
          >
            <Send className="w-4 h-4" /> Gửi
          </button>
        </form>
      </div>
    </div>
  );
};
