import React, { useEffect, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Bot,
  CheckCircle2,
  Cpu,
  RefreshCw,
  Send,
  Sparkles,
  Zap,
} from 'lucide-react';
import { api } from '../../lib/api';
import { useSession } from '../../context/SessionContext';
import type { AiChatMessage, AiDiagnosis, Station } from '../../types/models';

interface Props {
  station: Station;
}

const SUGGESTED_QUESTIONS = [
  'Phân tích tình trạng nhiệt độ và độ ẩm hiện tại của trạm?',
  'Có nguy cơ đọng sương hay quá nhiệt trong 1 giờ tới không?',
  'Bật hệ thống phun sương để hạ nhiệt giúp tôi',
  'Chuyển rơ-le sang chế độ tự động (AUTO)',
];

export const AiTab: React.FC<Props> = ({ station }) => {
  const { refreshStations, toast } = useSession();
  const stId = station.station_id ?? station.id;

  const [diag, setDiag] = useState<AiDiagnosis | null>(null);
  const [sensorDiag, setSensorDiag] = useState<any>(null);
  const [loadingDiag, setLoadingDiag] = useState(false);

  const [messages, setMessages] = useState<AiChatMessage[]>([
    {
      role: 'assistant',
      content: `Xin chào! Tôi là Trợ lý Kỹ thuật AI ThermoGuard (Gemini 2.5 Flash) đang giám sát trực tiếp **${station.name}**. Bạn có thể hỏi phân tích sự cố hoặc yêu cầu tôi bật/tắt rơ-le ngay tại đây.`,
      time: new Date().toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' }),
      suggestions: SUGGESTED_QUESTIONS.slice(0, 3),
    },
  ]);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const chatEndRef = useRef<HTMLDivElement>(null);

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
    loadDiagnosis();
  }, [stId]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  const sendMessage = async (text: string) => {
    const clean = text.trim();
    if (!clean || sending) return;
    const nowStr = new Date().toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' });
    const userMsg: AiChatMessage = { role: 'user', content: clean, time: nowStr };
    setMessages((prev) => [...prev, userMsg]);
    setInput('');
    setSending(true);

    try {
      const history = messages.slice(-6).map((m) => ({ role: m.role, content: m.content }));
      const res = await api.askAiChat(stId, clean, history);
      setMessages((prev) => [
        ...prev,
        {
          role: 'assistant',
          content: res.reply || 'Không có phản hồi từ AI.',
          time: new Date().toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' }),
          suggestions: res.suggestions || [],
          action: res.action || null,
          model: res.model,
        },
      ]);
      if (res.action?.executed) {
        toast(`AI Agent đã thực thi: ${res.action.message || res.action.type}`, 'success');
        refreshStations(true);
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

  const scoreColor =
    (diag?.health_score ?? 100) >= 80
      ? 'text-emerald-400'
      : (diag?.health_score ?? 100) >= 55
      ? 'text-amber-400'
      : 'text-rose-400';

  return (
    <div className="grid xl:grid-cols-12 gap-5">
      {/* Left: AI Diagnosis & Sensor Health */}
      <div className="xl:col-span-5 space-y-5">
        <div className="tg-card p-5">
          <div className="flex items-center justify-between mb-4">
            <h4 className="text-base font-bold text-white flex items-center gap-2">
              <Activity className="w-5 h-5 text-teal-400" />
              AI Chẩn đoán Sức khỏe Trạm
            </h4>
            <button
              onClick={loadDiagnosis}
              className="p-1.5 rounded-lg bg-[#141C26] text-slate-300 hover:text-sky-300 cursor-pointer"
            >
              <RefreshCw className={`w-4 h-4 ${loadingDiag ? 'animate-spin' : ''}`} />
            </button>
          </div>

          {diag ? (
            <div className="space-y-4">
              <div className="flex items-center gap-4 p-4 rounded-2xl bg-[#141C26] border border-slate-800">
                <div className={`text-4xl font-extrabold font-mono-num ${scoreColor}`}>
                  {Math.round(diag.health_score)}
                </div>
                <div>
                  <div className="text-sm font-bold text-white">{diag.health_status}</div>
                  <div className="text-xs text-slate-400 mt-0.5">
                    Xu hướng nhiệt: {diag.temp_trend} · Wi-Fi: {diag.wifi_quality} ({diag.rssi} dBm)
                  </div>
                  <div className="text-xs text-teal-300 mt-0.5">
                    Nguy cơ đọng sương: {diag.condensation_risk} (Biên: {diag.dew_margin.toFixed(1)}°C)
                  </div>
                </div>
              </div>

              {diag.forecast_1h && (
                <div className="p-3.5 rounded-xl bg-sky-500/8 border border-sky-400/25 text-xs text-sky-200 leading-relaxed">
                  <strong>Dự báo 1 giờ tới:</strong> {diag.forecast_1h}
                </div>
              )}

              {diag.recommendations.length > 0 && (
                <div className="space-y-2">
                  <div className="text-xs font-semibold uppercase text-slate-400">Khuyến nghị kỹ thuật</div>
                  {diag.recommendations.map((rec, i) => (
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
                      <div className="font-bold flex items-center gap-1.5">
                        {rec.type === 'danger' || rec.type === 'warning' ? (
                          <AlertTriangle className="w-3.5 h-3.5" />
                        ) : (
                          <CheckCircle2 className="w-3.5 h-3.5" />
                        )}
                        {rec.title}
                      </div>
                      <p className="mt-1 opacity-90 leading-relaxed">{rec.description}</p>
                    </div>
                  ))}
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
              Phát hiện Lỗi Cảm biến (Sensor Fault Detection)
            </h4>
            <div className="flex items-center justify-between text-xs mb-2">
              <span className="text-slate-400">Trạng thái: <strong className="text-emerald-300">{sensorDiag.status}</strong></span>
              <span className="font-mono-num text-sky-300">Độ tin cậy: {sensorDiag.score}% ({sensorDiag.total_samples} mẫu)</span>
            </div>
            <p className="text-xs text-slate-300 leading-relaxed">{sensorDiag.message}</p>
          </div>
        )}
      </div>

      {/* Right: Gemini 2.5 Flash Chatbox with Tool Calling */}
      <div className="xl:col-span-7 tg-card flex flex-col h-[640px]">
        <div className="p-4 border-b border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-sky-400 to-violet-500 flex items-center justify-center text-[#04131D]">
              <Bot className="w-5 h-5" />
            </div>
            <div>
              <div className="text-sm font-bold text-white flex items-center gap-1.5">
                Trợ lý AI ThermoGuard
                <Sparkles className="w-3.5 h-3.5 text-amber-300" />
              </div>
              <div className="text-[11px] text-slate-400">Gemini 2.5 Flash · Đọc dữ liệu thực tế & Điều khiển Tool Calling</div>
            </div>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          {messages.map((m, idx) => (
            <div key={idx} className={`flex flex-col ${m.role === 'user' ? 'items-end' : 'items-start'}`}>
              <div
                className={`max-w-[85%] rounded-2xl px-4 py-3 text-sm leading-relaxed whitespace-pre-wrap ${
                  m.role === 'user'
                    ? 'bg-sky-500 text-[#04131D] font-medium rounded-br-sm'
                    : 'bg-[#141C26] border border-slate-700/60 text-slate-200 rounded-bl-sm'
                }`}
              >
                {m.content}
                {m.action?.executed && (
                  <div className="mt-2.5 px-3 py-1.5 rounded-lg bg-emerald-500/15 border border-emerald-500/35 text-emerald-300 text-xs flex items-center gap-1.5">
                    <Zap className="w-3.5 h-3.5 shrink-0" />
                    <span>Tool Calling đã thực thi: {m.action.message || m.action.type}</span>
                  </div>
                )}
              </div>
              <div className="text-[10px] text-slate-500 mt-1 px-1">
                {m.time} {m.model ? `· ${m.model}` : ''}
              </div>
              {m.suggestions && m.suggestions.length > 0 && idx === messages.length - 1 && (
                <div className="flex flex-wrap gap-1.5 mt-2 max-w-[90%]">
                  {m.suggestions.map((sg) => (
                    <button
                      key={sg}
                      onClick={() => sendMessage(sg)}
                      className="text-xs px-3 py-1 rounded-full bg-sky-500/10 border border-sky-400/30 text-sky-300 hover:bg-sky-500/20 cursor-pointer"
                    >
                      {sg}
                    </button>
                  ))}
                </div>
              )}
            </div>
          ))}
          {sending && (
            <div className="text-xs text-sky-400 animate-pulse">Trợ lý AI đang phân tích dữ liệu trạm...</div>
          )}
          <div ref={chatEndRef} />
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            sendMessage(input);
          }}
          className="p-3.5 border-t border-slate-800 flex gap-2"
        >
          <input
            className="tg-input flex-1 text-sm"
            placeholder="Hỏi chẩn đoán sự cố hoặc ra lệnh điều khiển thiết bị..."
            value={input}
            onChange={(e) => setInput(e.target.value)}
            disabled={sending}
          />
          <button
            type="submit"
            disabled={sending || !input.trim()}
            className="px-4 rounded-xl bg-sky-500 text-[#04131D] font-bold text-sm flex items-center gap-1.5 hover:bg-sky-400 disabled:opacity-50 cursor-pointer"
          >
            <Send className="w-4 h-4" /> Gửi
          </button>
        </form>
      </div>
    </div>
  );
};
