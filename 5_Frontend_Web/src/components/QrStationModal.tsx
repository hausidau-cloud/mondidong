import React, { useEffect, useState } from 'react';
import { Check, Copy, QrCode, Smartphone, X } from 'lucide-react';
import { api } from '../lib/api';
import type { Station, StationQrInfo } from '../types/models';

interface Props {
  station: Station | null;
  onClose: () => void;
}

export const QrStationModal: React.FC<Props> = ({ station, onClose }) => {
  const [info, setInfo] = useState<StationQrInfo | null>(null);
  const [copied, setCopied] = useState<'code' | 'qr' | null>(null);
  const [imgError, setImgError] = useState(false);

  useEffect(() => {
    if (!station) {
      setInfo(null);
      setImgError(false);
      return;
    }
    const stId = station.station_id ?? station.id;
    const fallbackCode = station.invite_code || `TG-S${stId}-8842`;
    setInfo({
      ok: true,
      station_id: stId,
      station_name: station.name,
      invite_code: fallbackCode,
      qr_data: station.qr_data || `TG_JOIN:${stId}:${fallbackCode}`,
    });
    api
      .getStationQr(stId)
      .then((res) => {
        if (res?.ok) setInfo(res);
      })
      .catch(() => {});
  }, [station]);

  if (!station || !info) return null;

  const copyText = async (val: string, kind: 'code' | 'qr') => {
    try {
      await navigator.clipboard.writeText(val);
      setCopied(kind);
      setTimeout(() => setCopied(null), 1800);
    } catch {
      // ignore clipboard error
    }
  };

  const qrImgUrl = `https://api.qrserver.com/v1/create-qr-code/?size=220x220&margin=10&data=${encodeURIComponent(
    info.qr_data
  )}`;

  return (
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="tg-card w-full max-w-md p-6 relative border-sky-400/35">
        <button
          onClick={onClose}
          className="absolute top-4 right-4 p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
        >
          <X className="w-5 h-5" />
        </button>

        <div className="flex items-center gap-3 mb-4">
          <div className="w-10 h-10 rounded-xl bg-sky-500/15 border border-sky-400/30 flex items-center justify-center text-sky-300">
            <QrCode className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-lg font-bold text-white">Mã QR & Mã Mời Trạm</h3>
            <p className="text-xs text-slate-400">{info.station_name} · Quét từ App Flutter để tham gia nhanh</p>
          </div>
        </div>

        <div className="flex flex-col items-center p-5 rounded-2xl bg-[#0B111A] border border-slate-800">
          {!imgError ? (
            <div className="p-3 bg-white rounded-2xl shadow-lg">
              <img
                src={qrImgUrl}
                alt={`QR ${info.station_name}`}
                className="w-48 h-48 object-contain"
                onError={() => setImgError(true)}
              />
            </div>
          ) : (
            <div className="w-48 h-48 rounded-2xl bg-slate-900 border border-sky-500/30 flex flex-col items-center justify-center text-center p-4">
              <QrCode className="w-14 h-14 text-sky-400 mb-2" />
              <span className="text-xs font-mono-num text-sky-300 break-all">{info.qr_data}</span>
            </div>
          )}

          <div className="mt-4 flex items-center gap-2 text-xs text-slate-300">
            <Smartphone className="w-4 h-4 text-teal-400 shrink-0" />
            <span>Mở App ThermoGuard → Quét QR hoặc nhập mã bên dưới</span>
          </div>
        </div>

        <div className="mt-4 space-y-2.5">
          <div className="p-3 rounded-xl bg-[#141C26] border border-slate-800 flex items-center justify-between gap-2">
            <div>
              <div className="text-[11px] text-slate-400">Mã mời tham gia (Invite Code)</div>
              <div className="font-mono-num text-base font-extrabold text-sky-300 tracking-wider">
                {info.invite_code}
              </div>
            </div>
            <button
              type="button"
              onClick={() => copyText(info.invite_code, 'code')}
              className="px-3 py-1.5 rounded-lg bg-sky-500/15 border border-sky-400/35 text-sky-300 text-xs font-bold flex items-center gap-1.5 hover:bg-sky-500/25 cursor-pointer"
            >
              {copied === 'code' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              {copied === 'code' ? 'Đã chép' : 'Sao chép'}
            </button>
          </div>

          <div className="p-3 rounded-xl bg-[#141C26] border border-slate-800 flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="text-[11px] text-slate-400">Chuỗi dữ liệu QR gốc</div>
              <div className="font-mono-num text-xs text-slate-300 truncate">{info.qr_data}</div>
            </div>
            <button
              type="button"
              onClick={() => copyText(info.qr_data, 'qr')}
              className="px-2.5 py-1.5 rounded-lg bg-slate-800 text-slate-300 text-xs font-semibold hover:text-white cursor-pointer shrink-0"
            >
              {copied === 'qr' ? 'Đã chép' : 'Copy QR'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
