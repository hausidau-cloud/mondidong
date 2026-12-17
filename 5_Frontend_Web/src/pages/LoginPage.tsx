import React, { useState } from 'react';
import {
  Activity,
  Cpu,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  Mail,
  RotateCcw,
  Server,
  ShieldCheck,
  Thermometer,
  User,
  UserPlus,
} from 'lucide-react';
import { useSession } from '../context/SessionContext';
import { api, DEFAULT_CLOUD_SERVER } from '../lib/api';

export const LoginPage: React.FC = () => {
  const { login, register, serverUrl, toast } = useSession();
  const [mode, setMode] = useState<'login' | 'register' | 'forgot'>('login');
  const [url, setUrl] = useState(serverUrl || DEFAULT_CLOUD_SERVER);
  const [showServer, setShowServer] = useState(false);
  const [showPw, setShowPw] = useState(false);

  const [username, setUsername] = useState('admin');
  const [password, setPassword] = useState('password123');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [otp, setOtp] = useState('');
  const [otpSent, setOtpSent] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handleSendOtp = async (purpose: 'register' | 'forgot_password' = 'register') => {
    const target = purpose === 'forgot_password' ? (email.trim() || username.trim()) : email.trim();
    if (!target) {
      setError('Vui lòng nhập Email (hoặc tên đăng nhập) để nhận mã OTP.');
      return;
    }
    setError('');
    setLoading(true);
    try {
      const res: any = await api.sendOtp(url, target, purpose);
      setOtpSent(true);
      if (res?.otp_demo) {
        toast(`Mã OTP xác thực: ${res.otp_demo}`, 'info');
      } else {
        toast('Đã gửi mã OTP tới Gmail của bạn!', 'success');
      }
    } catch (e: any) {
      setError(e?.message || 'Không gửi được OTP');
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      if (mode === 'login') {
        await login(url, username.trim(), password);
      } else if (mode === 'register') {
        await register({
          serverUrl: url,
          username: username.trim(),
          password,
          fullName: fullName.trim() || username.trim(),
          email: email.trim(),
          otp: otp.trim(),
        });
      } else {
        const target = email.trim() || username.trim();
        const res = await api.forgotPassword({
          serverUrl: url,
          target,
          otp: otp.trim(),
          newPassword: password,
        });
        toast(res.message || 'Đặt lại mật khẩu thành công!', 'success');
        if (res.username) setUsername(res.username);
        setOtp('');
        setOtpSent(false);
        setMode('login');
      }
    } catch (err: any) {
      setError(err?.message || 'Thao tác thất bại');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center p-4 relative overflow-hidden bg-[#080C11]">
      {/* Ambient background glow */}
      <div className="pointer-events-none fixed inset-0 overflow-hidden">
        <div className="absolute -top-40 -left-32 w-[520px] h-[520px] rounded-full bg-sky-500/12 blur-[120px]" />
        <div className="absolute -bottom-40 -right-32 w-[520px] h-[520px] rounded-full bg-teal-400/10 blur-[120px]" />
      </div>

      <div className="w-full max-w-5xl grid lg:grid-cols-12 gap-6 relative z-10 items-stretch">
        {/* Left Hero Panel */}
        <div className="lg:col-span-7 tg-card p-8 lg:p-10 flex flex-col justify-between bg-gradient-to-br from-[#0F1724] via-[#0C131D] to-[#090E15]">
          <div>
            <div className="inline-flex items-center gap-2.5 px-3.5 py-1.5 rounded-full bg-sky-500/10 border border-sky-400/25 text-sky-300 text-xs font-semibold tracking-wide">
              <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
              ĐỒNG BỘ TRỰC TIẾP VỚI APP FLUTTER & CLOUD .NET 9
            </div>

            <div className="flex items-center gap-3.5 mt-6">
              <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-sky-400 to-teal-400 flex items-center justify-center shadow-lg shadow-sky-500/25">
                <Thermometer className="w-7 h-7 text-[#04131D]" strokeWidth={2.4} />
              </div>
              <div>
                <h1 className="text-3xl font-extrabold tracking-tight text-white">ThermoGuard Web</h1>
                <p className="text-sm text-slate-400">Hệ thống Giám sát & Điều khiển Môi trường IoT Đa nền tảng</p>
              </div>
            </div>

            <p className="mt-6 text-slate-300 leading-relaxed text-[15px]">
              Quản trị tập trung toàn bộ trạm cảm biến <strong className="text-sky-300">Raspberry Pi Pico 2 W</strong> và{' '}
              <strong className="text-teal-300">ESP32</strong> theo thời gian thực. Mọi thao tác bật/tắt rơ-le, thiết bị chấp hành,
              kịch bản IFTTT, cảnh báo và trao đổi sự cố đều đồng bộ hai chiều tức thời với ứng dụng di động Flutter.
            </p>

            <div className="grid sm:grid-cols-2 gap-3.5 mt-7">
              {[
                {
                  icon: Activity,
                  title: 'Telemetry Realtime 3s',
                  desc: 'SHT30, DS18B20, TDS nước, Quang trở LDR, GPS NEO-6M',
                  color: 'text-sky-400',
                },
                {
                  icon: Cpu,
                  title: 'Điều khiển & IFTTT',
                  desc: 'Rơ-le 5V, 5 thiết bị chấp hành, Voice AI & kịch bản tự động',
                  color: 'text-orange-400',
                },
                {
                  icon: ShieldCheck,
                  title: 'Bảo mật HMAC-SHA256',
                  desc: 'Xác thực chữ ký gói tin, phân quyền Admin/Viewer & OTA',
                  color: 'text-emerald-400',
                },
                {
                  icon: Server,
                  title: 'Gemini 2.5 Flash AI',
                  desc: 'Chẩn đoán Health Score, Bản đồ GIS & Biên bản chuẩn A4',
                  color: 'text-violet-400',
                },
              ].map((item) => (
                <div
                  key={item.title}
                  className="p-4 rounded-2xl bg-[#141C26]/70 border border-slate-700/40 flex items-start gap-3"
                >
                  <item.icon className={`w-5 h-5 mt-0.5 shrink-0 ${item.color}`} />
                  <div>
                    <div className="text-sm font-semibold text-slate-100">{item.title}</div>
                    <div className="text-xs text-slate-400 mt-0.5 leading-snug">{item.desc}</div>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="mt-8 pt-5 border-t border-slate-800/80 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400">
            <span>Backend Cloud: <code className="text-sky-300">{url}</code></span>
            <span>Swagger API: <a href={`${url}/swagger`} target="_blank" rel="noreferrer" className="text-teal-300 hover:underline">/swagger</a></span>
          </div>
        </div>

        {/* Right Auth Form */}
        <div className="lg:col-span-5 tg-card p-7 lg:p-8 flex flex-col justify-center">
          <div className="flex p-1 rounded-xl bg-[#141C26] border border-slate-700/40 mb-6">
            <button
              type="button"
              onClick={() => { setMode('login'); setError(''); setOtpSent(false); }}
              className={`flex-1 py-2 text-xs sm:text-sm font-semibold rounded-lg transition cursor-pointer ${
                mode === 'login' ? 'bg-sky-500 text-[#04131D] shadow' : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              Đăng nhập
            </button>
            <button
              type="button"
              onClick={() => { setMode('register'); setError(''); setOtpSent(false); }}
              className={`flex-1 py-2 text-xs sm:text-sm font-semibold rounded-lg transition cursor-pointer ${
                mode === 'register' ? 'bg-sky-500 text-[#04131D] shadow' : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              Đăng ký mới
            </button>
            <button
              type="button"
              onClick={() => { setMode('forgot'); setError(''); setOtpSent(false); setPassword(''); }}
              className={`flex-1 py-2 text-xs sm:text-sm font-semibold rounded-lg transition cursor-pointer ${
                mode === 'forgot' ? 'bg-amber-400 text-[#04131D] shadow' : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              Quên mật khẩu
            </button>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            {mode !== 'forgot' && (
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-1.5">
                  Tên đăng nhập
                </label>
                <div className="relative">
                  <User className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    className="tg-input w-full pl-10"
                    placeholder="admin hoặc tài khoản trên App..."
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    required
                  />
                </div>
              </div>
            )}

            {mode === 'forgot' && (
              <>
                <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-400/30 text-amber-200 text-xs flex items-center gap-2">
                  <RotateCcw className="w-4 h-4 shrink-0 text-amber-300" />
                  <span>Nhập Gmail đã liên kết với tài khoản để nhận mã OTP 6 số đặt lại mật khẩu.</span>
                </div>
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-1.5">
                    Email hoặc Tên tài khoản
                  </label>
                  <div className="flex gap-2">
                    <div className="relative flex-1">
                      <Mail className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
                      <input
                        className="tg-input w-full pl-10"
                        placeholder="email@gmail.com hoặc username"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        required
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() => handleSendOtp('forgot_password')}
                      disabled={loading}
                      className="px-3.5 rounded-xl bg-amber-400/20 border border-amber-400/45 text-amber-200 text-xs font-semibold hover:bg-amber-400/30 transition shrink-0 cursor-pointer"
                    >
                      {otpSent ? 'Gửi lại' : 'Gửi OTP'}
                    </button>
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-1.5">
                    Mã xác thực OTP
                  </label>
                  <div className="relative">
                    <KeyRound className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      className="tg-input w-full pl-10 font-mono-num tracking-widest"
                      placeholder="Nhập 6 số OTP trong Gmail"
                      value={otp}
                      onChange={(e) => setOtp(e.target.value)}
                      required
                    />
                  </div>
                </div>
              </>
            )}

            {mode === 'register' && (
              <>
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-1.5">
                    Họ và tên
                  </label>
                  <div className="relative">
                    <UserPlus className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      className="tg-input w-full pl-10"
                      placeholder="Nguyễn Văn A"
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      required
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-1.5">
                    Email nhận OTP & Cảnh báo
                  </label>
                  <div className="flex gap-2">
                    <div className="relative flex-1">
                      <Mail className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
                      <input
                        type="email"
                        className="tg-input w-full pl-10"
                        placeholder="email@gmail.com"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        required
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() => handleSendOtp('register')}
                      disabled={loading}
                      className="px-3.5 rounded-xl bg-sky-500/15 border border-sky-400/40 text-sky-300 text-xs font-semibold hover:bg-sky-500/25 transition shrink-0 cursor-pointer"
                    >
                      {otpSent ? 'Gửi lại' : 'Lấy OTP'}
                    </button>
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-1.5">
                    Mã xác thực OTP
                  </label>
                  <div className="relative">
                    <KeyRound className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      className="tg-input w-full pl-10 font-mono-num tracking-widest"
                      placeholder="Nhập 6 số OTP"
                      value={otp}
                      onChange={(e) => setOtp(e.target.value)}
                      required
                    />
                  </div>
                </div>
              </>
            )}

            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-1.5">
                {mode === 'forgot' ? 'Mật khẩu mới' : 'Mật khẩu'}
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type={showPw ? 'text' : 'password'}
                  className="tg-input w-full pl-10 pr-10"
                  placeholder="••••••••"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowPw((v) => !v)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-200 cursor-pointer"
                >
                  {showPw ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <div>
              <button
                type="button"
                onClick={() => setShowServer(!showServer)}
                className="text-xs text-sky-400 hover:text-sky-300 flex items-center gap-1.5"
              >
                <Server className="w-3.5 h-3.5" />
                {showServer ? 'Ẩn cấu hình máy chủ' : 'Đổi địa chỉ máy chủ API (Cloud / Localhost)'}
              </button>
              {showServer && (
                <div className="mt-2 space-y-2">
                  <input
                    className="tg-input w-full text-xs font-mono-num"
                    value={url}
                    onChange={(e) => setUrl(e.target.value)}
                  />
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => setUrl(DEFAULT_CLOUD_SERVER)}
                      className="text-[11px] px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-sky-300"
                    >
                      Cloud Render
                    </button>
                    <button
                      type="button"
                      onClick={() => setUrl('http://localhost:5000')}
                      className="text-[11px] px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300"
                    >
                      Localhost:5000
                    </button>
                  </div>
                </div>
              )}
            </div>

            {error && (
              <div className="p-3 rounded-xl bg-rose-500/12 border border-rose-500/35 text-rose-300 text-xs leading-relaxed">
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full py-3 rounded-xl bg-gradient-to-r from-sky-400 to-teal-400 text-[#04131D] font-bold text-sm shadow-lg shadow-sky-500/20 hover:brightness-110 disabled:opacity-50 transition cursor-pointer"
            >
              {loading
                ? 'Đang kết nối máy chủ...'
                : mode === 'login'
                ? 'Đăng nhập & Đồng bộ ngay'
                : mode === 'register'
                ? 'Hoàn tất đăng ký'
                : 'Xác nhận đặt lại mật khẩu'}
            </button>
          </form>

          <div className="mt-5 pt-4 border-t border-slate-800/80 text-xs text-slate-400 text-center">
            Tài khoản mặc định: <span className="text-slate-200 font-mono-num">admin / password123</span> hoặc tài khoản trên App Flutter của bạn.
          </div>
        </div>
      </div>
    </div>
  );
};
