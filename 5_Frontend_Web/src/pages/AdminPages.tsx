import React, { useCallback, useEffect, useState } from 'react';
import {
  Bell,
  CheckCircle2,
  Cpu,
  KeyRound,
  Mail,
  Pencil,
  Plus,
  RefreshCw,
  Save,
  Server,
  Smartphone,
  Sparkles,
  Trash2,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { api, DEFAULT_CLOUD_SERVER } from '../lib/api';
import { useSession } from '../context/SessionContext';
import type { AppUser, PushStatusInfo, Station } from '../types/models';

export const DevicesPage: React.FC = () => {
  const { stations, refreshStations, toast } = useSession();
  const [devices, setDevices] = useState<Station[]>([]);
  const [showAdd, setShowAdd] = useState(false);
  const [createdKeyInfo, setCreatedKeyInfo] = useState<{ code: string; apiKey: string } | null>(null);
  const [editing, setEditing] = useState<Station | null>(null);
  const [editForm, setEditForm] = useState({
    name: '',
    station_id: '',
    location: '',
    relay_label: '',
  });
  const [form, setForm] = useState({
    device_code: '',
    name: '',
    station_id: '',
    location: 'Phòng Lab IoT',
    relay_label: 'Rơ-le 5V / Thiết bị',
    api_key: '',
  });

  const load = useCallback(async () => {
    try {
      const list = await api.getDevices();
      setDevices(list);
    } catch (e: any) {
      toast(e?.message || 'Không tải được thiết bị', 'error');
    }
  }, [toast]);

  useEffect(() => {
    load();
  }, [load]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res: any = await api.createDevice({
        device_code: form.device_code.trim(),
        name: form.name.trim(),
        station_id: form.station_id ? Number(form.station_id) : undefined,
        location: form.location,
        relay_label: form.relay_label,
        ...(form.api_key.trim() ? { api_key: form.api_key.trim() } : {}),
      });
      const newKey = res.api_key || res.device?.api_key || '';
      const newCode = res.device?.device_code || form.device_code.trim().toUpperCase();
      if (newKey) {
        setCreatedKeyInfo({ code: newCode, apiKey: newKey });
      }
      toast(`Đã thêm thiết bị ${newCode}! Copy API Key bên dưới để nạp vào config.py.`, 'success');
      setShowAdd(false);
      setForm({
        device_code: '',
        name: '',
        station_id: '',
        location: 'Phòng Lab IoT',
        relay_label: 'Rơ-le 5V / Thiết bị',
        api_key: '',
      });
      load();
      refreshStations(true);
    } catch (err: any) {
      toast(err?.message || 'Không tạo được thiết bị', 'error');
    }
  };

  const openEditDevice = (d: Station) => {
    setEditing(d);
    setEditForm({
      name: d.name || '',
      station_id: d.station_id ? String(d.station_id) : '',
      location: d.location || '',
      relay_label: d.relay_label || 'Rơ-le 5V',
    });
  };

  const handleUpdateDevice = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing) return;
    try {
      await api.updateDevice(editing.id, {
        name: editForm.name.trim(),
        station_id: editForm.station_id ? Number(editForm.station_id) : null,
        location: editForm.location.trim(),
        relay_label: editForm.relay_label.trim(),
      });
      toast(`Đã cập nhật & gắn trạm cho mạch ${editing.device_code}!`, 'success');
      setEditing(null);
      load();
      refreshStations(false);
    } catch (err: any) {
      toast(err?.message || 'Lỗi cập nhật thiết bị', 'error');
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between">
        <div>
          <h3 className="text-base font-bold text-white flex items-center gap-2">
            <Cpu className="w-5 h-5 text-sky-400" />
            Quản lý Thiết bị Phần cứng IoT ({devices.length})
          </h3>
          <p className="text-xs text-slate-400">Danh sách mạch Raspberry Pi Pico 2 W & ESP32 kết nối Cloud</p>
        </div>
        <button
          onClick={() => setShowAdd(!showAdd)}
          className="px-4 py-2 rounded-xl bg-sky-500 text-[#04131D] text-xs font-bold flex items-center gap-1.5 hover:bg-sky-400 cursor-pointer"
        >
          <Plus className="w-4 h-4" /> Thêm thiết bị
        </button>
      </div>

      {createdKeyInfo && (
        <div className="tg-card p-4 border-emerald-500/45 bg-emerald-950/35 flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="text-xs font-extrabold text-emerald-300 flex items-center gap-1.5">
              <KeyRound className="w-4 h-4" />
              Đã sinh API Key mới cho mạch {createdKeyInfo.code} — Dán vào file config.py của mạch:
            </div>
            <div className="mt-1.5 font-mono-num text-xs text-white break-all bg-[#0B1119] px-3 py-2 rounded-lg border border-emerald-500/30">
              DEVICE_CODE = "{createdKeyInfo.code}" &nbsp;|&nbsp; API_KEY = "{createdKeyInfo.apiKey}"
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                navigator.clipboard?.writeText(createdKeyInfo.apiKey);
                toast('Đã copy API Key vào clipboard!', 'success');
              }}
              className="px-3.5 py-2 rounded-xl bg-emerald-500 text-[#04131D] text-xs font-bold hover:bg-emerald-400 cursor-pointer"
            >
              Copy API Key
            </button>
            <button
              type="button"
              onClick={() => setCreatedKeyInfo(null)}
              className="p-2 rounded-lg text-slate-400 hover:text-white cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {showAdd && (
        <form onSubmit={handleCreate} className="tg-card p-5 grid sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
          <div>
            <label className="text-xs text-slate-400 block mb-1">Mã thiết bị *</label>
            <input
              className="tg-input w-full font-mono-num"
              placeholder="PICO-2 / ESP32-2"
              value={form.device_code}
              onChange={(e) => setForm({ ...form, device_code: e.target.value })}
              required
            />
          </div>
          <div>
            <label className="text-xs text-slate-400 block mb-1">Tên thiết bị *</label>
            <input
              className="tg-input w-full"
              placeholder="Pico 2 W Nhà Kính"
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              required
            />
          </div>
          <div>
            <label className="text-xs text-slate-400 block mb-1">Gắn vào Trạm</label>
            <select
              className="tg-input w-full"
              value={form.station_id}
              onChange={(e) => setForm({ ...form, station_id: e.target.value })}
            >
              <option value="">-- Chưa gắn trạm --</option>
              {stations.map((s) => (
                <option key={s.id} value={s.station_id ?? s.id}>
                  {s.name} (#{s.station_id ?? s.id})
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="text-xs text-slate-400 block mb-1">API Key tùy chọn (để trống tự sinh)</label>
            <input
              className="tg-input w-full font-mono-num"
              value={form.api_key}
              onChange={(e) => setForm({ ...form, api_key: e.target.value })}
            />
          </div>
          <div>
            <label className="text-xs text-slate-400 block mb-1">Vị trí</label>
            <input
              className="tg-input w-full"
              value={form.location}
              onChange={(e) => setForm({ ...form, location: e.target.value })}
            />
          </div>
          <div className="flex items-end">
            <button
              type="submit"
              className="w-full py-2.5 rounded-xl bg-emerald-500 text-[#04131D] font-bold text-xs cursor-pointer"
            >
              Lưu thiết bị
            </button>
          </div>
        </form>
      )}

      <div className="grid md:grid-cols-2 gap-4">
        {devices.map((d) => (
          <div key={d.id} className="tg-card p-5 space-y-3">
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="font-extrabold text-white">{d.name}</span>
                  <span className="px-2 py-0.5 rounded bg-slate-800 text-sky-300 font-mono-num text-xs">
                    {d.device_code}
                  </span>
                </div>
                <div className="text-xs text-slate-400 mt-1">
                  Trạm gắn:{' '}
                  <strong className="text-slate-200">
                    {d.station_name || (d.station_id ? `Trạm #${d.station_id}` : 'Chưa gán')}
                  </strong>{' '}
                  · FW: <span className="font-mono-num">{d.firmware || 'N/A'}</span>
                </div>
              </div>
              <div className="flex items-center gap-1">
                <button
                  onClick={() => openEditDevice(d)}
                  title="Chỉnh sửa & gắn trạm"
                  className="p-2 rounded-lg text-slate-300 hover:text-amber-300 hover:bg-amber-500/10 cursor-pointer"
                >
                  <Pencil className="w-4 h-4" />
                </button>
                <button
                  onClick={async () => {
                    if (!confirm(`Xóa thiết bị ${d.device_code}?`)) return;
                    await api.deleteDevice(d.id);
                    toast('Đã xóa thiết bị.', 'info');
                    load();
                    refreshStations(true);
                  }}
                  className="p-2 rounded-lg text-slate-400 hover:text-rose-400 hover:bg-rose-500/10 cursor-pointer"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="text-xs font-mono-num text-slate-400 flex flex-wrap gap-4 pt-2 border-t border-slate-800">
              <span>
                Status:{' '}
                <strong className={d.online ? 'text-emerald-400' : 'text-slate-500'}>
                  {d.online ? 'ONLINE' : 'OFFLINE'}
                </strong>
              </span>
              <span>
                Air: <strong className="text-sky-300">{d.air_temp ?? '--'}°C</strong>
              </span>
              <span>
                Hum: <strong className="text-violet-300">{d.air_hum ?? '--'}%</strong>
              </span>
              {d.tds != null && (
                <span>
                  TDS: <strong className="text-cyan-300">{d.tds} ppm</strong>
                </span>
              )}
              <span>Seen: {d.last_seen || '--'}</span>
            </div>
          </div>
        ))}
      </div>

      {/* Edit / Assign Station Modal */}
      {editing && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="tg-card w-full max-w-md p-6 relative border-amber-400/35">
            <button
              onClick={() => setEditing(null)}
              className="absolute top-4 right-4 text-slate-400 hover:text-white cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
            <h3 className="text-lg font-bold text-white mb-1">Cấu hình Thiết bị {editing.device_code}</h3>
            <p className="text-xs text-slate-400 mb-4">Đổi tên hiển thị hoặc gán vi điều khiển vào trạm giám sát</p>
            <form onSubmit={handleUpdateDevice} className="space-y-3.5">
              <div>
                <label className="text-xs text-slate-400 block mb-1">Tên thiết bị *</label>
                <input
                  className="tg-input w-full"
                  value={editForm.name}
                  onChange={(e) => setEditForm({ ...editForm, name: e.target.value })}
                  required
                />
              </div>
              <div>
                <label className="text-xs text-slate-400 block mb-1">Gắn vào Trạm giám sát</label>
                <select
                  className="tg-input w-full"
                  value={editForm.station_id}
                  onChange={(e) => setEditForm({ ...editForm, station_id: e.target.value })}
                >
                  <option value="">-- Gỡ khỏi trạm --</option>
                  {stations.map((s) => {
                    const sid = s.station_id ?? s.id;
                    return (
                      <option key={sid} value={sid}>
                        {s.name} (#{sid})
                      </option>
                    );
                  })}
                </select>
              </div>
              <div>
                <label className="text-xs text-slate-400 block mb-1">Vị trí lắp đặt</label>
                <input
                  className="tg-input w-full"
                  value={editForm.location}
                  onChange={(e) => setEditForm({ ...editForm, location: e.target.value })}
                />
              </div>
              <div>
                <label className="text-xs text-slate-400 block mb-1">Nhãn Rơ-le chấp hành</label>
                <input
                  className="tg-input w-full"
                  value={editForm.relay_label}
                  onChange={(e) => setEditForm({ ...editForm, relay_label: e.target.value })}
                />
              </div>
              <button
                type="submit"
                className="w-full py-2.5 rounded-xl bg-amber-400 text-[#04131D] font-bold text-sm hover:bg-amber-300 cursor-pointer"
              >
                Lưu cấu hình thiết bị
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export const StaffPage: React.FC = () => {
  const { stations, toast } = useSession();
  const [users, setUsers] = useState<AppUser[]>([]);
  const [showAdd, setShowAdd] = useState(false);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [role, setRole] = useState<'viewer' | 'admin'>('viewer');
  const [selectedStations, setSelectedStations] = useState<number[]>([]);

  const load = useCallback(async () => {
    try {
      const list = await api.getUsers();
      setUsers(list);
    } catch (e: any) {
      toast(e?.message || 'Không tải được nhân sự', 'error');
    }
  }, [toast]);

  useEffect(() => {
    load();
  }, [load]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api.createUser({
        username: username.trim(),
        password,
        full_name: fullName.trim(),
        role,
        station_ids: selectedStations,
      });
      toast('Đã tạo tài khoản nhân viên thành công!', 'success');
      setShowAdd(false);
      setUsername('');
      setPassword('');
      setFullName('');
      setSelectedStations([]);
      load();
    } catch (err: any) {
      toast(err?.message || 'Lỗi tạo nhân viên', 'error');
    }
  };

  const toggleStation = async (u: AppUser, stId: number) => {
    const exists = (u.station_ids || []).includes(stId);
    const next = exists ? u.station_ids.filter((id) => id !== stId) : [...(u.station_ids || []), stId];
    try {
      await api.updateUserStations(u.id, next);
      toast(`Đã cập nhật quyền trạm cho ${u.full_name}`, 'success');
      load();
    } catch (e: any) {
      toast(e?.message || 'Lỗi phân quyền', 'error');
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between">
        <div>
          <h3 className="text-base font-bold text-white flex items-center gap-2">
            <Users className="w-5 h-5 text-sky-400" />
            Quản lý Nhân sự & Phân quyền Trạm ({users.length})
          </h3>
          <p className="text-xs text-slate-400">Bấm vào từng thẻ trạm để cấp hoặc gỡ quyền giám sát tức thì</p>
        </div>
        <button
          onClick={() => setShowAdd(!showAdd)}
          className="px-4 py-2 rounded-xl bg-sky-500 text-[#04131D] text-xs font-bold flex items-center gap-1.5 hover:bg-sky-400 cursor-pointer"
        >
          <UserPlus className="w-4 h-4" /> Thêm nhân viên
        </button>
      </div>

      {showAdd && (
        <form onSubmit={handleCreate} className="tg-card p-5 space-y-3.5">
          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <input
              className="tg-input text-sm"
              placeholder="Username *"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              required
            />
            <input
              type="password"
              className="tg-input text-sm"
              placeholder="Mật khẩu *"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
            />
            <input
              className="tg-input text-sm"
              placeholder="Họ và tên *"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              required
            />
            <select className="tg-input text-sm" value={role} onChange={(e) => setRole(e.target.value as any)}>
              <option value="viewer">Nhân viên / Viewer</option>
              <option value="admin">Quản trị viên / Admin</option>
            </select>
          </div>
          <div className="flex flex-wrap gap-2 items-center text-xs">
            <span className="text-slate-400">Gán trạm:</span>
            {stations.map((s) => {
              const on = selectedStations.includes(s.id);
              return (
                <button
                  type="button"
                  key={s.id}
                  onClick={() =>
                    setSelectedStations((prev) => (on ? prev.filter((x) => x !== s.id) : [...prev, s.id]))
                  }
                  className={`px-3 py-1 rounded-full border cursor-pointer ${
                    on
                      ? 'bg-sky-500 text-[#04131D] border-sky-400 font-bold'
                      : 'bg-[#141C26] border-slate-700 text-slate-300'
                  }`}
                >
                  {s.name}
                </button>
              );
            })}
          </div>
          <button
            type="submit"
            className="px-5 py-2 rounded-xl bg-emerald-500 text-[#04131D] font-bold text-xs cursor-pointer"
          >
            Tạo tài khoản
          </button>
        </form>
      )}

      <div className="space-y-3">
        {users.map((u) => (
          <div key={u.id} className="tg-card p-4 flex flex-wrap items-center justify-between gap-4">
            <div>
              <div className="flex items-center gap-2">
                <span className="font-bold text-white">{u.full_name || u.username}</span>
                <span className="text-xs font-mono-num text-slate-400">@{u.username}</span>
                <span
                  className={`text-[10px] font-bold uppercase px-2 py-0.5 rounded-full ${
                    u.role === 'admin' ? 'bg-violet-500/20 text-violet-300' : 'bg-sky-500/15 text-sky-300'
                  }`}
                >
                  {u.role}
                </span>
              </div>
              <div className="text-xs text-slate-400 mt-1">{u.email || 'Chưa cập nhật email'}</div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {stations.map((s) => {
                const assigned = u.role === 'admin' || (u.station_ids || []).includes(s.id);
                return (
                  <button
                    key={s.id}
                    disabled={u.role === 'admin'}
                    onClick={() => toggleStation(u, s.id)}
                    className={`px-2.5 py-1 rounded-lg text-xs font-semibold border transition cursor-pointer ${
                      assigned
                        ? 'bg-emerald-500/15 border-emerald-500/35 text-emerald-300'
                        : 'bg-[#141C26] border-slate-800 text-slate-500 hover:text-slate-300'
                    }`}
                  >
                    {s.name}
                  </button>
                );
              })}
              {u.role !== 'admin' && (
                <button
                  onClick={async () => {
                    if (!confirm(`Xóa tài khoản ${u.username}?`)) return;
                    await api.deleteUser(u.id);
                    toast('Đã xóa tài khoản.', 'info');
                    load();
                  }}
                  className="p-2 rounded-lg text-slate-400 hover:text-rose-400 hover:bg-rose-500/10 cursor-pointer"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};

export const SettingsPage: React.FC = () => {
  const { user, isAdmin, serverUrl, setServerUrl, updateUserLocal, webNotifyEnabled, enableWebNotifications, toast } =
    useSession();
  const [fullName, setFullName] = useState(user?.full_name || '');
  const [email, setEmail] = useState(user?.email || '');
  const [urlInput, setUrlInput] = useState(serverUrl);
  const [geminiKey, setGeminiKey] = useState(api.geminiKey);
  const [oldPw, setOldPw] = useState('');
  const [newPw, setNewPw] = useState('');

  // Firebase Push FCM state
  const [pushStatus, setPushStatus] = useState<PushStatusInfo | null>(null);
  const [loadingPush, setLoadingPush] = useState(false);
  const [showFcmConfig, setShowFcmConfig] = useState(false);
  const [saJson, setSaJson] = useState('');

  const loadPushStatus = useCallback(async (verify = false) => {
    setLoadingPush(true);
    try {
      const st = await api.getPushStatus(verify);
      setPushStatus(st);
    } catch {
      // ignore
    } finally {
      setLoadingPush(false);
    }
  }, []);

  useEffect(() => {
    loadPushStatus(false);
  }, [loadPushStatus]);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await api.updateProfile({ full_name: fullName.trim(), email: email.trim() });
      if (res.user) updateUserLocal(res.user);
      toast('Đã cập nhật hồ sơ & Email nhận cảnh báo!', 'success');
    } catch (err: any) {
      toast(err?.message || 'Lỗi lưu hồ sơ', 'error');
    }
  };

  const handleTestEmail = async () => {
    if (!email.trim()) {
      toast('Vui lòng nhập Email trước.', 'error');
      return;
    }
    try {
      await api.testAlertEmail(email.trim());
      toast(`Đã gửi email cảnh báo thử nghiệm tới ${email.trim()}!`, 'success');
    } catch (err: any) {
      toast(err?.message || 'Gửi email thất bại', 'error');
    }
  };

  const handleTestPush = async (delay: number) => {
    try {
      const res = await api.testPush(delay);
      if (res.ok) {
        toast(
          delay > 0
            ? `Đã hẹn gửi Push FCM sau ${delay} giây — bạn có thể khóa màn hình điện thoại ngay để kiểm tra!`
            : `Đã bắn Push FCM tới ${res.sent ?? res.total ?? 1} điện thoại!`,
          'success'
        );
      } else {
        toast(res.message || 'Chưa gửi được Push FCM', 'error');
      }
    } catch (err: any) {
      toast(err?.message || 'Lỗi gửi Push FCM', 'error');
    }
  };

  const handleConfigurePush = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!saJson.trim()) return;
    try {
      const res = await api.configurePush(saJson);
      toast(res.message || 'Đã lưu khóa Firebase Service Account lên MySQL Cloud!', 'success');
      setSaJson('');
      setShowFcmConfig(false);
      loadPushStatus(true);
    } catch (err: any) {
      toast(err?.message || 'JSON Service Account không hợp lệ', 'error');
    }
  };

  const handleChangePw = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api.changePassword(oldPw, newPw);
      setOldPw('');
      setNewPw('');
      toast('Đổi mật khẩu thành công!', 'success');
    } catch (err: any) {
      toast(err?.message || 'Mật khẩu cũ không đúng', 'error');
    }
  };

  return (
    <div className="grid lg:grid-cols-2 gap-5">
      <form onSubmit={handleSaveProfile} className="tg-card p-5 space-y-4">
        <h3 className="text-base font-bold text-white flex items-center gap-2">
          <Mail className="w-5 h-5 text-sky-400" />
          Hồ sơ cá nhân & Email Nhận Cảnh báo Gmail
        </h3>
        <div>
          <label className="text-xs text-slate-400 block mb-1">Họ và tên hiển thị</label>
          <input className="tg-input w-full" value={fullName} onChange={(e) => setFullName(e.target.value)} />
        </div>
        <div>
          <label className="text-xs text-slate-400 block mb-1">Email nhận cảnh báo vượt ngưỡng</label>
          <input type="email" className="tg-input w-full" value={email} onChange={(e) => setEmail(e.target.value)} />
        </div>
        <div className="flex flex-wrap gap-2.5">
          <button
            type="submit"
            className="px-4 py-2.5 rounded-xl bg-sky-500 text-[#04131D] font-bold text-xs flex items-center gap-1.5 cursor-pointer"
          >
            <Save className="w-4 h-4" /> Lưu hồ sơ
          </button>
          <button
            type="button"
            onClick={handleTestEmail}
            className="px-4 py-2.5 rounded-xl bg-emerald-500/15 border border-emerald-500/35 text-emerald-300 font-bold text-xs cursor-pointer"
          >
            Gửi Email test cảnh báo
          </button>
        </div>
      </form>

      {/* Firebase Push Notification (FCM HTTP v1) & Web Desktop Notification */}
      <div className="tg-card p-5 space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="text-base font-bold text-white flex items-center gap-2">
            <Bell className="w-5 h-5 text-amber-400" />
            Thông báo Đẩy Firebase FCM & Trình duyệt Web
          </h3>
          <button
            type="button"
            onClick={() => loadPushStatus(true)}
            title="Kiểm tra xác thực OAuth 2.0 Firebase"
            className="p-1.5 rounded-lg bg-[#141C26] text-slate-300 hover:text-sky-300 cursor-pointer"
          >
            <RefreshCw className={`w-4 h-4 ${loadingPush ? 'animate-spin' : ''}`} />
          </button>
        </div>

        <div className="p-3.5 rounded-xl bg-[#141C26] border border-slate-800 text-xs space-y-1.5">
          <div className="flex justify-between">
            <span className="text-slate-400">Trạng thái FCM Cloud:</span>
            <span className={`font-bold ${pushStatus?.configured ? 'text-emerald-300' : 'text-amber-300'}`}>
              {pushStatus?.configured
                ? `ĐÃ KÍCH HOẠT (${pushStatus.project_id || 'Firebase'})`
                : 'Chưa cấu hình Service Account'}
            </span>
          </div>
          <div className="flex justify-between">
            <span className="text-slate-400">Điện thoại đã đăng ký nổ chuông khi tắt App:</span>
            <span className="font-mono-num font-bold text-sky-300 flex items-center gap-1">
              <Smartphone className="w-3.5 h-3.5" /> {pushStatus?.devices ?? 0} thiết bị
            </span>
          </div>
          {pushStatus?.oauth_verified != null && (
            <div className="flex justify-between">
              <span className="text-slate-400">Kiểm định Google OAuth 2.0:</span>
              <span className="text-emerald-300 font-bold flex items-center gap-1">
                <CheckCircle2 className="w-3.5 h-3.5" /> {pushStatus.oauth_verified ? 'Hợp lệ' : 'Lỗi khóa'}
              </span>
            </div>
          )}
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => handleTestPush(0)}
            className="px-3.5 py-2 rounded-xl bg-amber-400 text-[#04131D] font-bold text-xs hover:bg-amber-300 cursor-pointer"
          >
            🔔 Bắn thử Push ngay
          </button>
          <button
            type="button"
            onClick={() => handleTestPush(15)}
            className="px-3.5 py-2 rounded-xl bg-sky-500/15 border border-sky-400/35 text-sky-300 font-bold text-xs hover:bg-sky-500/25 cursor-pointer"
          >
            ⏱️ Bắn sau 15s (test tắt App)
          </button>
          <button
            type="button"
            onClick={enableWebNotifications}
            className={`px-3.5 py-2 rounded-xl border font-bold text-xs cursor-pointer ${
              webNotifyEnabled
                ? 'bg-emerald-500/15 border-emerald-500/35 text-emerald-300'
                : 'bg-[#141C26] border-slate-700 text-slate-300 hover:text-white'
            }`}
          >
            {webNotifyEnabled ? '✅ Đã bật chuông Web' : '🌐 Bật thông báo Web'}
          </button>
        </div>

        {isAdmin && (
          <div className="pt-2 border-t border-slate-800">
            <button
              type="button"
              onClick={() => setShowFcmConfig(!showFcmConfig)}
              className="text-xs text-sky-400 hover:text-sky-300 cursor-pointer"
            >
              {showFcmConfig ? 'Ẩn cập nhật Firebase Service Account' : 'Cập nhật Firebase Service Account JSON (Admin)'}
            </button>
            {showFcmConfig && (
              <form onSubmit={handleConfigurePush} className="mt-2 space-y-2">
                <textarea
                  rows={3}
                  className="tg-input w-full text-xs font-mono-num"
                  placeholder='Dán nội dung {"type":"service_account", ...} từ Firebase Console'
                  value={saJson}
                  onChange={(e) => setSaJson(e.target.value)}
                  required
                />
                <button
                  type="submit"
                  className="px-4 py-1.5 rounded-xl bg-emerald-500 text-[#04131D] font-bold text-xs cursor-pointer"
                >
                  Lưu khóa lên MySQL Cloud
                </button>
              </form>
            )}
          </div>
        )}
      </div>

      <div className="tg-card p-5 space-y-4">
        <h3 className="text-base font-bold text-white flex items-center gap-2">
          <Server className="w-5 h-5 text-teal-400" />
          Kết nối Server & Gemini API Key
        </h3>
        <div>
          <label className="text-xs text-slate-400 block mb-1">Địa chỉ Backend C# API</label>
          <div className="flex gap-2">
            <input
              className="tg-input flex-1 font-mono-num text-xs"
              value={urlInput}
              onChange={(e) => setUrlInput(e.target.value)}
            />
            <button
              type="button"
              onClick={() => setServerUrl(urlInput)}
              className="px-3.5 rounded-xl bg-teal-400 text-[#04131D] font-bold text-xs cursor-pointer"
            >
              Áp dụng
            </button>
          </div>
          <div className="flex gap-2 mt-2">
            <button
              type="button"
              onClick={() => {
                setUrlInput(DEFAULT_CLOUD_SERVER);
                setServerUrl(DEFAULT_CLOUD_SERVER);
              }}
              className="text-[11px] px-2.5 py-1 rounded-lg bg-slate-800 text-sky-300 cursor-pointer"
            >
              Render Cloud
            </button>
            <button
              type="button"
              onClick={() => {
                setUrlInput('http://localhost:5000');
                setServerUrl('http://localhost:5000');
              }}
              className="text-[11px] px-2.5 py-1 rounded-lg bg-slate-800 text-slate-300 cursor-pointer"
            >
              Localhost:5000
            </button>
          </div>
        </div>

        <div className="pt-3 border-t border-slate-800">
          <label className="text-xs text-slate-400 flex items-center gap-1.5 mb-1">
            <Sparkles className="w-3.5 h-3.5 text-amber-300" /> Google Gemini API Key (Chatbox AI)
          </label>
          <div className="flex gap-2">
            <input
              type="password"
              className="tg-input flex-1 font-mono-num text-xs"
              value={geminiKey}
              onChange={(e) => setGeminiKey(e.target.value)}
            />
            <button
              type="button"
              onClick={() => {
                api.setGeminiKey(geminiKey);
                toast('Đã lưu Gemini API Key!', 'success');
              }}
              className="px-3.5 rounded-xl bg-sky-500/20 border border-sky-400/40 text-sky-300 font-bold text-xs cursor-pointer"
            >
              Lưu Key
            </button>
          </div>
        </div>
      </div>

      <form onSubmit={handleChangePw} className="tg-card p-5 space-y-4">
        <h3 className="text-base font-bold text-white flex items-center gap-2">
          <KeyRound className="w-5 h-5 text-violet-400" />
          Đổi Mật khẩu Tài khoản
        </h3>
        <div className="grid sm:grid-cols-2 gap-3">
          <input
            type="password"
            className="tg-input text-sm"
            placeholder="Mật khẩu hiện tại"
            value={oldPw}
            onChange={(e) => setOldPw(e.target.value)}
            required
          />
          <input
            type="password"
            className="tg-input text-sm"
            placeholder="Mật khẩu mới"
            value={newPw}
            onChange={(e) => setNewPw(e.target.value)}
            required
          />
        </div>
        <button
          type="submit"
          className="px-5 py-2.5 rounded-xl bg-violet-500 text-white font-bold text-xs hover:bg-violet-400 cursor-pointer"
        >
          Cập nhật mật khẩu
        </button>
      </form>
    </div>
  );
};
