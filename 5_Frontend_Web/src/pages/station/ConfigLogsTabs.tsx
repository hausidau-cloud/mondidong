import React, { useCallback, useEffect, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Clock,
  Database,
  Download,
  FileText,
  History,
  KeyRound,
  RefreshCw,
  Save,
  Shield,
  Trash2,
  UploadCloud,
  Users,
} from 'lucide-react';
import { api } from '../../lib/api';
import { useSession } from '../../context/SessionContext';
import { formatReadingStatus, isEsp32Station } from '../../types/models';
import type { AppUser, ReadingRow, Station } from '../../types/models';

export const ConfigTab: React.FC<{ station: Station }> = ({ station }) => {
  const { isAdmin, refreshStations, toast } = useSession();
  const hasDevice = Boolean(station.device_id);
  const devId = station.device_id ?? 0;
  const stId = station.station_id ?? station.id;
  const esp = isEsp32Station(station);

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

  const [metaForm, setMetaForm] = useState({
    name: station.name || '',
    location: station.location || '',
    relay_label: station.relay_label || '',
    description: station.description || '',
  });

  const [viewers, setViewers] = useState<AppUser[]>([]);
  const [saving, setSaving] = useState(false);
  const [savingMeta, setSavingMeta] = useState(false);
  const [adminPass, setAdminPass] = useState('');
  const [revealedKey, setRevealedKey] = useState<string | null>(null);

  const loadViewers = useCallback(() => {
    api
      .getStationViewers(stId)
      .then(setViewers)
      .catch(() => {});
  }, [stId]);

  useEffect(() => {
    loadViewers();
  }, [loadViewers]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!hasDevice) {
      toast('Trạm này chưa gắn thiết bị phần cứng (Pico 2 W / ESP32) nên chưa lưu được ngưỡng cảm biến.', 'error');
      return;
    }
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

  const handleSaveMeta = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingMeta(true);
    try {
      await api.updateStation(stId, metaForm);
      toast('Đã cập nhật thông tin định danh & tọa độ trạm!', 'success');
      refreshStations(false);
    } catch (err: any) {
      toast(err?.message || 'Lỗi cập nhật thông tin trạm', 'error');
    } finally {
      setSavingMeta(false);
    }
  };

  const handleRevealKey = async () => {
    if (!hasDevice) {
      toast('Trạm này chưa gắn thiết bị phần cứng nên chưa có API Key.', 'error');
      return;
    }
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
    if (!hasDevice) {
      toast('Trạm này chưa gắn thiết bị phần cứng nên chưa thể đổi API Key.', 'error');
      return;
    }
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
      <div className="xl:col-span-7 space-y-5">
        <form onSubmit={handleSave} className="tg-card p-5 space-y-4">
          <h4 className="text-base font-bold text-white">
            Cài đặt Ngưỡng An toàn & Hiệu chuẩn Cảm biến ({esp ? 'ESP32 · DHT11' : 'Pico 2 W · Đa cảm biến'})
          </h4>
          <div className="grid sm:grid-cols-2 md:grid-cols-3 gap-3.5">
            {numField('air_temp_max', 'Nhiệt độ KK tối đa (°C)')}
            {numField('air_hum_max', 'Độ ẩm KK tối đa (%)')}
            {!esp && numField('tds_max', 'Ngưỡng nước TDS tối đa (ppm)', '10')}
            {!esp && numField('probe_temp_min', 'Nước DS18 tối thiểu (°C)')}
            {!esp && numField('probe_temp_max', 'Nước DS18 tối đa (°C)')}
            {numField('dew_margin', 'Biên đọng sương (°C)')}
            {numField('hysteresis', 'Độ trễ Hysteresis (°C)', '0.1')}
            {numField('offset_air', esp ? 'Bù sai số DHT11 (°C)' : 'Bù sai số SHT30 (°C)', '0.1')}
            {!esp && numField('offset_probe', 'Bù sai số DS18 (°C)', '0.1')}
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

        {isAdmin && (
          <form onSubmit={handleSaveMeta} className="tg-card p-5 space-y-3.5">
            <h4 className="text-base font-bold text-white">Thông tin Định danh & Vị trí GPS Trạm</h4>
            <div className="grid sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-slate-400 mb-1">Tên trạm</label>
                <input
                  className="tg-input w-full text-sm"
                  value={metaForm.name}
                  onChange={(e) => setMetaForm({ ...metaForm, name: e.target.value })}
                  required
                />
              </div>
              <div>
                <label className="block text-xs text-slate-400 mb-1">Nhãn thiết bị Rơ-le</label>
                <input
                  className="tg-input w-full text-sm"
                  value={metaForm.relay_label}
                  onChange={(e) => setMetaForm({ ...metaForm, relay_label: e.target.value })}
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs text-slate-400 mb-1">Địa chỉ & Tọa độ GPS (lat, lon)</label>
                <input
                  className="tg-input w-full text-sm"
                  value={metaForm.location}
                  onChange={(e) => setMetaForm({ ...metaForm, location: e.target.value })}
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs text-slate-400 mb-1">Mô tả trạm</label>
                <input
                  className="tg-input w-full text-sm"
                  value={metaForm.description}
                  onChange={(e) => setMetaForm({ ...metaForm, description: e.target.value })}
                />
              </div>
            </div>
            <button
              type="submit"
              disabled={savingMeta}
              className="px-4 py-2 rounded-xl bg-teal-400 text-[#04131D] font-bold text-xs flex items-center gap-1.5 hover:bg-teal-300 cursor-pointer"
            >
              <Save className="w-3.5 h-3.5" />
              {savingMeta ? 'Đang cập nhật...' : 'Cập nhật thông tin trạm'}
            </button>
          </form>
        )}
      </div>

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
              <span className="font-mono-num text-emerald-300 uppercase">
                {station.ingest_auth || 'HMAC'} (v{station.key_version || 1})
              </span>
            </div>
            {station.last_ip && (
              <div className="flex justify-between">
                <span className="text-slate-400">IP gửi tin gần nhất:</span>
                <span className="font-mono-num text-slate-200">{station.last_ip}</span>
              </div>
            )}
          </div>

          {isAdmin && (
            <div className="space-y-2.5 pt-2 border-t border-slate-800">
              {!hasDevice ? (
                <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-400/35 text-xs text-amber-200 leading-relaxed">
                  <strong>Trạm chưa gắn mạch phần cứng:</strong> Bản thân Trạm chỉ có <strong>Mã mời ({station.invite_code || `TG-S${station.id}-8842`})</strong> để khách quét QR. Để có <strong>API Key</strong> nạp vào mạch, hãy vào mục <strong>Thiết bị Phần cứng → + Thêm thiết bị</strong> rồi gắn vào trạm này.
                </div>
              ) : (
                <>
                  <label className="block text-xs text-slate-400">Mật khẩu Admin (để xem / đổi khóa bí mật)</label>
                  <input
                    type="password"
                    autoComplete="new-password"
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
                    <div className="p-3 rounded-xl bg-emerald-950/50 border border-emerald-500/35 font-mono-num text-xs text-emerald-300 break-all flex items-center justify-between gap-2">
                      <span>API_KEY = "{revealedKey}"</span>
                      <button
                        type="button"
                        onClick={() => {
                          navigator.clipboard?.writeText(revealedKey);
                          toast('Đã copy API Key vào clipboard!', 'success');
                        }}
                        className="px-2.5 py-1 rounded-lg bg-emerald-500 text-[#04131D] font-bold text-[11px] shrink-0 cursor-pointer"
                      >
                        Copy
                      </button>
                    </div>
                  )}
                </>
              )}
            </div>
          )}
        </div>

        {/* Station Viewers Card */}
        <div className="tg-card p-5 space-y-3">
          <h4 className="text-sm font-bold text-white flex items-center gap-2">
            <Users className="w-4 h-4 text-sky-400" />
            Nhân sự đang Giám sát Trạm ({viewers.length})
          </h4>
          <div className="space-y-2">
            {viewers.map((v) => (
              <div
                key={v.id}
                className="p-2.5 rounded-xl bg-[#141C26] border border-slate-800 flex items-center justify-between text-xs"
              >
                <div>
                  <span className="font-bold text-white">{v.full_name || v.username}</span>{' '}
                  <span className="text-slate-400 font-mono-num">@{v.username}</span>
                </div>
                {isAdmin && v.role !== 'admin' && (
                  <button
                    type="button"
                    onClick={async () => {
                      await api.removeStationViewer(stId, v.id);
                      toast(`Đã gỡ quyền giám sát của ${v.full_name || v.username}`, 'info');
                      loadViewers();
                    }}
                    className="p-1 text-slate-400 hover:text-rose-400 cursor-pointer"
                    title="Gỡ khỏi trạm"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            ))}
            {viewers.length === 0 && (
              <div className="text-xs text-slate-500">Chỉ Quản trị viên đang giám sát trạm này.</div>
            )}
          </div>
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
  const devId = station.device_id ?? station.id;
  const esp = isEsp32Station(station);

  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [activePreset, setActivePreset] = useState<string>('all');

  // Paginated readings history
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [totalRows, setTotalRows] = useState(0);
  const [rows, setRows] = useState<ReadingRow[]>([]);
  const [loadingRows, setLoadingRows] = useState(false);

  const loadTable = useCallback(
    async (targetPage: number) => {
      setLoadingRows(true);
      try {
        const res = await api.getReadingsTable(devId, targetPage);
        setRows(res.rows);
        setPage(res.page);
        setTotalPages(Math.max(1, res.pages));
        setTotalRows(res.total);
      } catch {
        // ignore
      } finally {
        setLoadingRows(false);
      }
    },
    [devId]
  );

  useEffect(() => {
    loadTable(1);
  }, [loadTable]);

  const toLocalInputString = (d: Date) => {
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(
      d.getMinutes()
    )}`;
  };

  const applyTimePreset = (hours: number | null, key: string) => {
    setActivePreset(key);
    if (hours === null) {
      setFromDate('');
      setToDate('');
      return;
    }
    const now = new Date();
    const start = new Date(now.getTime() - hours * 3600 * 1000);
    setFromDate(toLocalInputString(start));
    setToDate(toLocalInputString(now));
  };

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
      {/* Export Report Card with Quick Time Range Chips */}
      <div className="tg-card p-5 space-y-4">
        <div>
          <h4 className="text-base font-bold text-white flex items-center gap-2 mb-1">
            <FileText className="w-5 h-5 text-sky-400" />
            Xuất Biên bản Kiểm định Kỹ thuật Chuẩn A4 & Dữ liệu CSV Excel
          </h4>
          <p className="text-xs text-slate-400">
            Chọn nhanh mốc thời gian hoặc chọn chính xác Từ ngày-giờ đến ngày-giờ để lọc dữ liệu xuất báo cáo.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs text-slate-400 flex items-center gap-1">
            <Clock className="w-3.5 h-3.5 text-sky-400" /> Chọn nhanh:
          </span>
          {[
            { k: 'all', l: 'Toàn bộ lịch sử', h: null },
            { k: '1h', l: '1 giờ qua', h: 1 },
            { k: '6h', l: '6 giờ qua', h: 6 },
            { k: '24h', l: '24 giờ qua', h: 24 },
            { k: '7d', l: '7 ngày qua', h: 24 * 7 },
          ].map((p) => (
            <button
              key={p.k}
              type="button"
              onClick={() => applyTimePreset(p.h, p.k)}
              className={`px-3 py-1 rounded-full text-xs font-semibold border transition cursor-pointer ${
                activePreset === p.k
                  ? 'bg-sky-500 text-[#04131D] border-sky-400 font-bold'
                  : 'bg-[#141C26] border-slate-700/70 text-slate-300 hover:border-sky-400/50'
              }`}
            >
              {p.l}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-end gap-3">
          <div>
            <label className="block text-xs text-slate-400 mb-1">Từ thời điểm</label>
            <input
              type="datetime-local"
              className="tg-input text-xs font-mono-num"
              value={fromDate}
              onChange={(e) => {
                setFromDate(e.target.value);
                setActivePreset('custom');
              }}
            />
          </div>
          <div>
            <label className="block text-xs text-slate-400 mb-1">Đến thời điểm</label>
            <input
              type="datetime-local"
              className="tg-input text-xs font-mono-num"
              value={toDate}
              onChange={(e) => {
                setToDate(e.target.value);
                setActivePreset('custom');
              }}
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

      {/* Paginated Sensor Readings History Table */}
      <div className="tg-card p-5">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <div>
            <h4 className="text-base font-bold text-white flex items-center gap-2">
              <Database className="w-5 h-5 text-teal-400" />
              Nhật ký Chuỗi Dữ liệu Cảm biến ({totalRows} bản ghi)
            </h4>
            <p className="text-xs text-slate-400">Toàn bộ lịch sử gói tin đã ký số HMAC-SHA256 lưu trên MySQL Cloud</p>
          </div>

          <div className="flex items-center gap-2 text-xs">
            <button
              type="button"
              disabled={page <= 1 || loadingRows}
              onClick={() => loadTable(page - 1)}
              className="p-2 rounded-lg bg-[#141C26] border border-slate-700 text-slate-300 disabled:opacity-40 hover:border-sky-400 cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <span className="font-mono-num text-slate-300 px-2">
              Trang <strong>{page}</strong> / {totalPages}
            </span>
            <button
              type="button"
              disabled={page >= totalPages || loadingRows}
              onClick={() => loadTable(page + 1)}
              className="p-2 rounded-lg bg-[#141C26] border border-slate-700 text-slate-300 disabled:opacity-40 hover:border-sky-400 cursor-pointer"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-800 text-slate-400 uppercase">
                <th className="py-2.5 pr-4">Thời gian ghi nhận</th>
                <th className="py-2.5 px-3">KK (°C)</th>
                <th className="py-2.5 px-3">Độ ẩm (%)</th>
                <th className="py-2.5 px-3">Sương (°C)</th>
                {!esp && <th className="py-2.5 px-3">Nước (°C)</th>}
                {!esp && <th className="py-2.5 px-3">TDS (ppm)</th>}
                {!esp && <th className="py-2.5 px-3">Độ tối</th>}
                <th className="py-2.5 px-3">Rơ-le</th>
                <th className="py-2.5 pl-3">Trạng thái</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70 font-mono-num">
              {rows.map((r) => {
                const st = formatReadingStatus(r.status);
                return (
                  <tr key={r.id} className="hover:bg-slate-800/35">
                    <td className="py-2.5 pr-4 text-slate-300">{r.recorded_at || '--'}</td>
                    <td className="py-2.5 px-3 text-sky-300">{r.air_temp != null ? r.air_temp.toFixed(1) : '--'}</td>
                    <td className="py-2.5 px-3 text-violet-300">{r.air_hum != null ? r.air_hum.toFixed(1) : '--'}</td>
                    <td className="py-2.5 px-3 text-teal-300">{r.dew_point != null ? r.dew_point.toFixed(1) : '--'}</td>
                    {!esp && (
                      <td className="py-2.5 px-3 text-orange-300">
                        {r.probe_temp != null ? r.probe_temp.toFixed(1) : '--'}
                      </td>
                    )}
                    {!esp && <td className="py-2.5 px-3 text-cyan-300">{r.tds != null ? r.tds : '--'}</td>}
                    {!esp && <td className="py-2.5 px-3 text-amber-300">{r.light_pct ?? 0}%</td>}
                    <td className="py-2.5 px-3">
                      <span
                        className={`px-2 py-0.5 rounded-md font-sans text-[11px] font-semibold ${
                          r.relay_state ? 'bg-emerald-500/15 text-emerald-300' : 'bg-slate-800 text-slate-400'
                        }`}
                      >
                        {r.relay_state ? 'BẬT' : 'TẮT'}
                      </span>
                    </td>
                    <td className="py-2.5 pl-3 font-sans">
                      <span className={`px-2 py-0.5 rounded-full border text-[10px] font-bold ${st.cls}`}>
                        {st.label}
                      </span>
                    </td>
                  </tr>
                );
              })}
              {rows.length === 0 && (
                <tr>
                  <td colSpan={9} className="py-8 text-center text-slate-500 font-sans">
                    {loadingRows ? 'Đang tải dữ liệu...' : 'Chưa có bản ghi cảm biến nào.'}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Relay History Logs */}
      <div className="tg-card p-5">
        <h4 className="text-base font-bold text-white flex items-center gap-2 mb-4">
          <History className="w-5 h-5 text-amber-400" />
          Nhật ký Kiểm toán Đóng / Ngắt Rơ-le & Thiết bị ({logs.length})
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
