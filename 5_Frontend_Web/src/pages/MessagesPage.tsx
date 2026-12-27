import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Activity, Image as ImageIcon, MessageSquare, Send, Trash2, X } from 'lucide-react';
import { api } from '../lib/api';
import { useSession } from '../context/SessionContext';
import { isEsp32Station } from '../types/models';
import type { TeamMessageItem } from '../types/models';

const CATEGORIES = [
  { key: 'CHAT', label: 'Trao đổi', cls: 'bg-sky-500/15 text-sky-300 border-sky-400/30' },
  { key: 'INCIDENT', label: 'Báo sự cố', cls: 'bg-rose-500/15 text-rose-300 border-rose-500/35' },
  { key: 'MAINTENANCE', label: 'Bảo trì', cls: 'bg-amber-500/15 text-amber-300 border-amber-500/35' },
  { key: 'RESOLVED', label: 'Đã xử lý', cls: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35' },
];

export const MessagesPage: React.FC = () => {
  const { user, isAdmin, stations, toast } = useSession();
  const [channelId, setChannelId] = useState<number>(0); // 0 = Kênh chung, -1 = Tất cả, >0 = Trạm cụ thể
  const [category, setCategory] = useState('CHAT');
  const [messages, setMessages] = useState<TeamMessageItem[]>([]);
  const [text, setText] = useState('');
  const [attachTelemetry, setAttachTelemetry] = useState<string>('');
  const [attachImage, setAttachImage] = useState<string>('');
  const [sending, setSending] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);

  const loadMessages = useCallback(async () => {
    try {
      const qId = channelId === -1 ? null : channelId;
      const list = await api.getMessages(qId, 60);
      setMessages(list);
    } catch {
      // ignore
    }
  }, [channelId]);

  useEffect(() => {
    loadMessages();
    const t = setInterval(loadMessages, 3500);
    return () => clearInterval(t);
  }, [loadMessages]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length]);

  const handleAttachTelemetry = () => {
    const st = channelId > 0 ? stations.find((s) => s.id === channelId) : stations[0];
    if (!st) return;
    const esp = isEsp32Station(st);
    const snap = esp
      ? `${st.name}: Air ${st.air_temp?.toFixed(1) ?? '--'}°C · Hum ${st.air_hum?.toFixed(0) ?? '--'}% · Sương ${st.dew_point?.toFixed(1) ?? '--'}°C · LED ${st.relay_state ? 'ON' : 'OFF'}`
      : `${st.name}: Air ${st.air_temp?.toFixed(1) ?? '--'}°C · Hum ${st.air_hum?.toFixed(0) ?? '--'}% · Nước ${st.probe_temp?.toFixed(1) ?? '--'}°C · TDS ${st.tds ?? '--'}ppm · Relay ${st.relay_state ? 'ON' : 'OFF'}`;
    setAttachTelemetry(snap);
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        const img = new Image();
        img.onload = () => {
          const maxDim = 720;
          let { width, height } = img;
          if (width > maxDim || height > maxDim) {
            if (width >= height) {
              height = Math.round((height * maxDim) / width);
              width = maxDim;
            } else {
              width = Math.round((width * maxDim) / height);
              height = maxDim;
            }
          }
          const canvas = document.createElement('canvas');
          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext('2d');
          if (ctx) {
            ctx.drawImage(img, 0, 0, width, height);
            setAttachImage(canvas.toDataURL('image/jpeg', 0.6));
          } else {
            setAttachImage(reader.result as string);
          }
        };
        img.onerror = () => setAttachImage(reader.result as string);
        img.src = reader.result;
      }
    };
    reader.readAsDataURL(file);
  };

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!text.trim() && !attachImage) return;
    setSending(true);
    try {
      await api.sendMessage({
        content: text.trim() || '(Đính kèm ảnh hiện trường)',
        station_id: channelId > 0 ? channelId : undefined,
        category,
        attached_telemetry: attachTelemetry || undefined,
        image_url: attachImage || undefined,
      });
      setText('');
      setAttachTelemetry('');
      setAttachImage('');
      await loadMessages();
    } catch (err: any) {
      toast(err?.message || 'Gửi tin nhắn thất bại', 'error');
    } finally {
      setSending(false);
    }
  };

  const catBadge = (cat: string) =>
    CATEGORIES.find((c) => c.key === cat) || CATEGORIES[0];

  return (
    <div className="grid xl:grid-cols-12 gap-5 h-[calc(100vh-120px)] min-h-[560px]">
      {/* Channels Sidebar */}
      <div className="xl:col-span-3 tg-card p-4 flex flex-col">
        <h3 className="text-sm font-bold text-white flex items-center gap-2 mb-3">
          <MessageSquare className="w-4 h-4 text-sky-400" />
          Kênh Trao đổi Đồng bộ App
        </h3>
        <div className="space-y-1.5 overflow-y-auto flex-1">
          {[
            { id: 0, label: '🌐 Kênh Chung Toàn hệ thống' },
            { id: -1, label: '📋 Tất cả các kênh' },
            ...stations.map((s) => ({ id: s.id, label: `📡 ${s.name} (${s.device_code || 'Node'})` })),
          ].map((ch) => (
            <button
              key={ch.id}
              onClick={() => setChannelId(ch.id)}
              className={`w-full text-left px-3.5 py-2.5 rounded-xl text-xs font-semibold transition cursor-pointer ${
                channelId === ch.id
                  ? 'bg-sky-500/15 text-sky-300 border border-sky-400/30'
                  : 'text-slate-400 hover:bg-slate-800/60 hover:text-slate-100 border border-transparent'
              }`}
            >
              {ch.label}
            </button>
          ))}
        </div>
      </div>

      {/* Chat Panel */}
      <div className="xl:col-span-9 tg-card flex flex-col overflow-hidden">
        <div className="p-4 border-b border-slate-800 flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="font-bold text-white text-sm">
              {channelId === 0
                ? 'Kênh Chung Toàn Hệ Thống'
                : channelId === -1
                ? 'Tất cả Tin nhắn & Báo cáo Sự cố'
                : `Kênh riêng: ${stations.find((s) => s.id === channelId)?.name || `Trạm #${channelId}`}`}
            </div>
            <div className="text-[11px] text-slate-400">Tự động đồng bộ tin nhắn & ảnh hiện trường mỗi 3.5s với App Flutter</div>
          </div>
          <div className="flex gap-1.5">
            {CATEGORIES.map((c) => (
              <button
                key={c.key}
                type="button"
                onClick={() => setCategory(c.key)}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition cursor-pointer ${
                  category === c.key ? c.cls : 'bg-[#141C26] border-slate-800 text-slate-400'
                }`}
              >
                {c.label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-3.5">
          {messages.map((m) => {
            const mine = m.user_id === user?.id;
            const cb = catBadge(m.category);
            return (
              <div key={m.id} className={`flex flex-col ${mine ? 'items-end' : 'items-start'}`}>
                <div className="flex items-center gap-2 text-[11px] text-slate-400 mb-1 px-1">
                  <span className="font-semibold text-slate-200">{m.sender_name}</span>
                  <span className={`px-1.5 py-0.5 rounded text-[10px] border ${cb.cls}`}>{cb.label}</span>
                  {m.station_name && <span className="text-sky-400">· {m.station_name}</span>}
                </div>

                <div
                  className={`max-w-[78%] rounded-2xl px-4 py-3 text-sm relative group ${
                    mine
                      ? 'bg-sky-500/20 border border-sky-400/35 text-slate-100 rounded-br-sm'
                      : 'bg-[#141C26] border border-slate-700/60 text-slate-200 rounded-bl-sm'
                  }`}
                >
                  <p className="whitespace-pre-wrap leading-relaxed">{m.content}</p>
                  {m.attached_telemetry && (
                    <div className="mt-2 px-3 py-1.5 rounded-lg bg-[#0B111A] border border-sky-500/25 text-xs font-mono-num text-sky-300">
                      📊 {m.attached_telemetry}
                    </div>
                  )}
                  {m.image_url && (
                    <img
                      src={m.image_url}
                      alt="Ảnh hiện trường"
                      className="mt-2.5 max-h-60 rounded-xl border border-slate-700 object-contain"
                    />
                  )}
                  {(mine || isAdmin) && (
                    <button
                      onClick={async () => {
                        await api.deleteMessage(m.id);
                        loadMessages();
                      }}
                      title="Xóa tin nhắn"
                      className="absolute -top-2 -right-2 p-1 rounded-full bg-slate-900 border border-slate-700 text-slate-400 hover:text-rose-400 opacity-0 group-hover:opacity-100 transition cursor-pointer"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  )}
                </div>

                <div className="text-[10px] text-slate-500 mt-1 px-1 font-mono-num">{m.created_at}</div>
              </div>
            );
          })}
          {messages.length === 0 && (
            <div className="py-12 text-center text-xs text-slate-500">Chưa có tin nhắn nào trong kênh này.</div>
          )}
          <div ref={bottomRef} />
        </div>

        {/* Attachments Preview */}
        {(attachTelemetry || attachImage) && (
          <div className="px-4 py-2 bg-[#101824] border-t border-slate-800 flex flex-wrap items-center gap-2 text-xs">
            {attachTelemetry && (
              <span className="px-2.5 py-1 rounded-lg bg-sky-500/15 text-sky-300 flex items-center gap-1.5">
                📊 {attachTelemetry}
                <button onClick={() => setAttachTelemetry('')}><X className="w-3 h-3" /></button>
              </span>
            )}
            {attachImage && (
              <span className="px-2.5 py-1 rounded-lg bg-emerald-500/15 text-emerald-300 flex items-center gap-1.5">
                🖼️ Đã đính kèm 1 ảnh hiện trường
                <button onClick={() => setAttachImage('')}><X className="w-3 h-3" /></button>
              </span>
            )}
          </div>
        )}

        <form onSubmit={handleSend} className="p-3.5 border-t border-slate-800 flex items-center gap-2">
          <button
            type="button"
            onClick={handleAttachTelemetry}
            title="Đính kèm thông số cảm biến hiện tại"
            className="p-2.5 rounded-xl bg-[#141C26] border border-slate-700 text-sky-400 hover:border-sky-400 cursor-pointer"
          >
            <Activity className="w-4 h-4" />
          </button>

          <label
            title="Đính kèm ảnh hiện trường"
            className="p-2.5 rounded-xl bg-[#141C26] border border-slate-700 text-emerald-400 hover:border-emerald-400 cursor-pointer"
          >
            <ImageIcon className="w-4 h-4" />
            <input type="file" accept="image/*" className="hidden" onChange={handleFileChange} />
          </label>

          <input
            className="tg-input flex-1 text-sm"
            placeholder="Nhập tin nhắn trao đổi hoặc báo cáo sự cố..."
            value={text}
            onChange={(e) => setText(e.target.value)}
            disabled={sending}
          />
          <button
            type="submit"
            disabled={sending || (!text.trim() && !attachImage)}
            className="px-4 py-2.5 rounded-xl bg-sky-500 text-[#04131D] font-bold text-sm flex items-center gap-1.5 hover:bg-sky-400 disabled:opacity-50 cursor-pointer"
          >
            <Send className="w-4 h-4" /> Gửi
          </button>
        </form>
      </div>
    </div>
  );
};
