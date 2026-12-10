import React, { useState } from 'react';
import {
  Download,
  FileText,
  History,
  KeyRound,
  RefreshCw,
  Save,
  Shield,
  UploadCloud,
} from 'lucide-react';
import { api } from '../../lib/api';
import { useSession } from '../../context/SessionContext';
import type { Station } from '../../types/models';

export const ConfigTab: React.FC<{ station: Station }> = ({ station }) => {
  const { isAdmin, refreshStations, toast } = useSession();
  const devId = station.device_id ?? station.id;
  const stId = station.station_id ?? station.id;

  const [form, setForm] = useState({
    air_temp_max: station.air_temp_max ?? 40,
    air_hum_max: station.air_hum_max ?? 75,
    probe_temp_min: station.probe_temp_min ?? 0,
    probe_temp_max: station.probe_temp_max ?? 60,
    tds_max: station.tds_max ?? 300,
    dew_margin: station.dew_margin ?? 3,
    hysteresis: station.hysteresis ?? 1.5,
    offset_air: station.offset_air ?? 0,
    offset_probe: station.offset_probe ?? 0,
    send_interval: station.send_interval ?? 3,
    offline_after: station.offline_after ?? 60,
  });

  const [saving, setSaving] = useState(false);
  const [adminPass, setAdminPass] = useState('');
  const [revealedKey, setRevealedKey] = useState<string | null>(null);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await api.saveThresholds(devId, form);
      toast('Đã lưu ngưỡng bảo vệ thành công (đồng bộ xuống App & Pico)!', 'success');
      refreshStations(true);
    } catch (err: any) {
      toast(err?.message || 'Lỗi lưu cấu hình ngưỡng', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleRevealKey = async () => {
    if (!adminPass) {
      toast('Vui lòng nhập mật khẩu Admin để xem khóa bí mật.', 'error');
      return;
    }
    try {
      const k = await api.revealKey(devId, adminPass);
      setRevealedKey(k);
      toast('Đã giải mã API Key HMAC-SHA256.', 'success');
    } catch (e: any) {
      toast(e?.message || 'Sai mật khẩu Admin', 'error');
    }
  };

  const handleRotateKey = async () => {
    if (!adminPass) {
      toast('Vui lòng nhập mật khẩu Admin để cấp lại API Key mới.', 'error');
      return;
    }
    if (!confirm('Đổi API Key mới sẽ làm khóa cũ mất hiệu lực ngay lập tức. Bạn chắc chắn?')) return;
    try {
      const k = await api.rotateKey(devId, adminPass);
      setRevealedKey(k);
      toast('Đã cấp API Key mới! Hãy cập nhật config.py trên mạch.', 'info');
    } catch (e: any) {
      toast(e?.message || 'Lỗi đổi khóa', 'error');
    }
  };

  const handleOta = async () => {
    try {
      const res = await api.triggerOta(stId, station.device_code);
      toast(res.message || 'Đã gửi tín hiệu cập nhật OTA!', 'success');
    } catch (e: any) {
      toast(e?.message || 'Không gửi được lệnh OTA', 'error');
    }
  };

  const numField = (key: keyof typeof form, label: string, step = '0.5') => (
    <div>
      <label className="block text-xs text-slate-400 mb-1">{label}</label>
      <input
        type="number"
        step={step}
        className="tg-input w-full font-mono-num text-sm"
        value={form[key]}
        onChange={(e) => setForm((f) => ({ ...f, [key]: parseFloat(e.target.value) || 0 }))}
      />
    </div>
  );

  return (
    <div className="grid xl:grid-cols-12 gap-5">
      <form onSubmit={handleSave} className="xl:col-span-7 tg-card p-5 space-y-4">
        <h4 className="text-base font-bold text-white">Cài đặt Ngưỡng An toàn & Hiệu chuẩn Cảm biến</h4>
        <div className="grid sm:grid-cols-2 md:grid-cols-3 gap-3.5">
          {numField('air_temp_max', 'Nhiệt độ KK tối đa (°C)')}
          {numField('air_hum_max', 'Độ ẩm KK tối đa (%)')}
          {numField('tds_max', 'Ngưỡng nước TDS tối đa (ppm)', '10')}
          {numField('probe_temp_min', 'Nước DS18 tối thiểu (°C)')}
          {numField('probe_temp_max', 'Nước DS18 tối đa (°C)')}
          {numField('dew_margin', 'Biên đọng sương (°C)')}
          {numField('hysteresis', 'Độ trễ Hysteresis (°C)', '0.1')}
          {numField('offset_air', 'Bù sai số SHT30 (°C)', '0.1')}
          {numField('offset_probe', 'Bù sai số DS18 (°C)', '0.1')}
          {numField('send_interval', 'Chu kỳ gửi dữ liệu (giây)', '1')}
          {numField('offline_after', 'Báo Offline sau (giây)', '5')}
        </div>

        <button
          type="submit"
          disabled={saving}
          className="px-5 py-2.5 rounded-xl bg-sky-500 text-[#04131D] font-bold text-sm flex items-center gap-2 hover:bg-sky-400 cursor-pointer"
        >
          <Save className="w-4 h-4" />
          {saving ? 'Đang lưu...' : 'Lưu cấu hình ngưỡng'}
        </button>
      </form>

      <div className="xl:col-span-5 space-y-5">
        <div className="tg-card p-5 space-y-3.5">
          <h4 className="text-base font-bold text-white flex items-center gap-2">
            <Shield className="w-5 h-5 text-emerald-400" />
            Bảo mật HMAC-SHA256 & Mã mời Trạm
          </h4>
          <div className="p-3.5 rounded-xl bg-[#141C26] border border-slate-800 text-xs space-y-1.5">
            <div className="flex justify-between">
              <span className="text-slate-400">Mã thiết bị:</span>
              <span className="font-mono-num font-bold text-sky-300">{station.device_code || 'N/A'}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-400">Mã mời (Invite Code):</span>
              <span className="font-mono-num font-bold text-teal-300">{station.invite_code || `TG-S${station.id}-8842`}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-400">Xác thực gói tin:</span>
              <span className="font-mono-num text-emerald-300 uppercase">{station.ingest_auth || 'HMAC'} (v{station.key_version || 1})</span>
            </div>
          </div>

          {isAdmin && (
            <div className="space-y-2.5 pt-2 border-t border-slate-800">
              <label className="block text-xs text-slate-400">Mật khẩu Admin (để xem / đổi khóa bí mật)</label>
              <input
                type="password"
                className="tg-input w-full text-sm"
                placeholder="Nhập mật khẩu Admin..."
                value={adminPass}
                onChange={(e) => setAdminPass(e.target.value)}
              />
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={handleRevealKey}
                  className="flex-1 py-2 rounded-xl bg-[#141C26] border border-slate-700 text-xs font-semibold text-sky-300 hover:border-sky-400 flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <KeyRound className="w-3.5 h-3.5" /> Xem API Key
                </button>
                <button
                  type="button"
                  onClick={handleRotateKey}
                  className="flex-1 py-2 rounded-xl bg-rose-500/15 border border-rose-500/35 text-xs font-semibold text-rose-300 hover:bg-rose-500/25 flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5" /> Đổi Key mới
                </button>
              </div>
              {revealedKey && (
                <div className="p-3 rounded-xl bg-emerald-950/50 border border-emerald-500/35 font-mono-num text-xs text-emerald-300 break-all">
                  API_KEY = "{revealedKey}"
                </div>
              )}
            </div>
          )}
        </div>

        <div className="tg-card p-5">
          <h4 className="text-sm font-bold text-white flex items-center gap-2 mb-1">
            <UploadCloud className="w-4 h-4 text-sky-400" />
            Cập nhật Firmware Từ xa (OTA Wi-Fi)
          </h4>
          <p className="text-xs text-slate-400 mb-3">
            Gửi lệnh yêu cầu vi điều khiển tải bản firmware mới nhất từ Cloud ở nhịp đồng bộ tiếp theo.
          </p>
          <button
            type="button"
            onClick={handleOta}
            className="w-full py-2.5 rounded-xl bg-sky-500/15 border border-sky-400/35 text-sky-300 font-bold text-xs hover:bg-sky-500/25 cursor-pointer"
          >
            Kích hoạt cập nhật OTA ngay
          </button>
        </div>
      </div>
    </div>
  );
};

export const LogsReportsTab: React.FC<{ station: Station }> = ({ station }) => {
  const stId = station.station_id ?? station.id;
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');

  const fmtQuery = (dtLocal: string) => (dtLocal ? dtLocal.replace('T', ' ') : undefined);

  const openHtmlReport = () => {
    const url = api.reportHtmlUrl(stId, fmtQuery(fromDate), fmtQuery(toDate));
    window.open(url, '_blank', 'noopener,noreferrer');
  };

  const downloadCsv = () => {
    const url = api.reportCsvUrl(stId, fmtQuery(fromDate), fmtQuery(toDate));
    window.open(url, '_blank', 'noopener,noreferrer');
  };

  const logs = station.relay_logs || [];

  return (
    <div className="space-y-6">
      {/* Export Report Card */}
      <div className="tg-card p-5">
        <h4 className="text-base font-bold text-white flex items-center gap-2 mb-1">
          <FileText className="w-5 h-5 text-sky-400" />
          Xuất Biên bản Kiểm định Kỹ thuật Chuẩn A4 (Nghị định 30) & CSV Excel
        </h4>
        <p className="text-xs text-slate-400 mb-4">
          Chọn khoảng thời gian tùy ý (để trống để xuất toàn bộ dữ liệu). Biên bản A4 mở trực tiếp để in hoặc lưu PDF sắc nét.
        </p>

        <div className="flex flex-wrap items-end gap-3">
          <div>
            <label className="block text-xs text-slate-400 mb-1">Từ thời điểm</label>
            <input
              type="datetime-local"
              className="tg-input text-xs font-mono-num"
              value={fromDate}
              onChange={(e) => setFromDate(e.target.value)}
            />
          </div>
          <div>
            <label className="block text-xs text-slate-400 mb-1">Đến thời điểm</label>
            <input
              type="datetime-local"
              className="tg-input text-xs font-mono-num"
              value={toDate}
              onChange={(e) => setToDate(e.target.value)}
            />
          </div>
          <button
            onClick={openHtmlReport}
            className="px-4 py-2.5 rounded-xl bg-sky-500 text-[#04131D] font-bold text-xs flex items-center gap-1.5 hover:bg-sky-400 cursor-pointer"
          >
            <FileText className="w-4 h-4" /> Xem & In Biên bản A4 (PDF)
          </button>
          <button
            onClick={downloadCsv}
            className="px-4 py-2.5 rounded-xl bg-emerald-500/15 border border-emerald-500/35 text-emerald-300 font-bold text-xs flex items-center gap-1.5 hover:bg-emerald-500/25 cursor-pointer"
          >
            <Download className="w-4 h-4" /> Tải dữ liệu CSV (Excel)
          </button>
        </div>
      </div>

      {/* Relay History Logs */}
      <div className="tg-card p-5">
        <h4 className="text-base font-bold text-white flex items-center gap-2 mb-4">
          <History className="w-5 h-5 text-amber-400" />
          Nhật ký Đóng / Ngắt Rơ-le & Thiết bị Chấp hành ({logs.length})
        </h4>
        <div className="space-y-2.5">
          {logs.map((log, i) => {
            const isOn = log.action.includes('ON');
            return (
              <div
                key={i}
                className="p-3.5 rounded-xl bg-[#141C26] border border-slate-800/80 flex flex-wrap items-center justify-between gap-2 text-xs"
              >
                <div className="flex items-center gap-3">
                  <span
                    className={`px-2.5 py-1 rounded-lg font-mono-num font-bold ${
                      isOn ? 'bg-emerald-500/15 text-emerald-300' : 'bg-rose-500/15 text-rose-300'
                    }`}
                  >
                    {log.action}
                  </span>
                  <div>
                    <div className="text-slate-100 font-medium">{log.reason || 'Thao tác điều khiển'}</div>
                    <div className="text-slate-400 mt-0.5">
                      Nguồn: <span className="text-sky-300 font-semibold">{log.source}</span> · Thực hiện:{' '}
                      <span className="text-slate-300">{log.full_name || 'Hệ thống'}</span>
                    </div>
                  </div>
                </div>
                <div className="font-mono-num text-slate-400">{log.created_at || '--'}</div>
              </div>
            );
          })}
          {logs.length === 0 && (
            <div className="py-8 text-center text-xs text-slate-500">Chưa có lịch sử đóng/ngắt nào cho trạm này.</div>
          )}
        </div>
      </div>
    </div>
  );
};
