import { useEffect, useState, type FormEvent } from 'react';
import { ArrowLeft, KeyRound, Lock, Mail, ShieldAlert, ShieldCheck, User } from 'lucide-react';
import { apiRequest, setMemorySessionToken } from '../lib/api.ts';
import type { UserBundle } from '../types/app.ts';

interface AdminLoginViewProps {
  onAuthenticated: (bundle: UserBundle) => void;
  onBackHome: () => void;
}

export function AdminLoginView({ onAuthenticated, onBackHome }: AdminLoginViewProps) {
  const [statusLoading, setStatusLoading] = useState(true);
  const [hasSuperAdmin, setHasSuperAdmin] = useState(true);
  const [envConfigured, setEnvConfigured] = useState(true);

  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await apiRequest<{ hasSuperAdmin: boolean; envConfigured: boolean }>(
          '/api/admin/auth/status',
          {},
          false,
        );
        if (!cancelled) {
          setHasSuperAdmin(res.hasSuperAdmin);
          setEnvConfigured(res.envConfigured);
        }
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Không thể kiểm tra trạng thái cổng quản trị.');
        }
      } finally {
        if (!cancelled) setStatusLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const showFirstRunSetup = !statusLoading && !hasSuperAdmin && !envConfigured;

  async function handleAdminLogin(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const data = await apiRequest<UserBundle & { token: string }>(
        '/api/admin/auth/login',
        {
          method: 'POST',
          body: JSON.stringify({ email, password }),
        },
        false,
      );
      setMemorySessionToken(data.token);
      onAuthenticated(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Đăng nhập quản trị thất bại.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleFirstRunBootstrap(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (password.length < 10) {
      setError('Mật khẩu Super Admin cần ít nhất 10 ký tự.');
      return;
    }
    if (password !== confirmPassword) {
      setError('Mật khẩu xác nhận không khớp.');
      return;
    }
    setSubmitting(true);
    try {
      const data = await apiRequest<UserBundle & { token: string }>(
        '/api/admin/auth/bootstrap',
        {
          method: 'POST',
          body: JSON.stringify({ fullName, email, password, confirmPassword }),
        },
        false,
      );
      setMemorySessionToken(data.token);
      onAuthenticated(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể khởi tạo tài khoản Super Admin.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col justify-center px-4 py-10">
      <div className="w-full max-w-md mx-auto space-y-6">
        <button
          type="button"
          onClick={onBackHome}
          className="inline-flex items-center gap-2 text-xs font-semibold text-slate-400 hover:text-white transition-colors cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Quay lại trang chủ StudentConnect</span>
        </button>

        <div className="bg-slate-900 border border-slate-800 rounded-3xl p-6 sm:p-8 shadow-2xl">
          <div className="flex items-center gap-3 mb-5">
            <div className="w-11 h-11 rounded-2xl bg-rose-600/15 border border-rose-500/30 flex items-center justify-center text-rose-400 shrink-0">
              <ShieldCheck className="w-6 h-6" />
            </div>
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-rose-400">
                Cổng Quản trị Hệ thống
              </p>
              <h1 className="font-display text-xl font-bold text-white">
                {showFirstRunSetup ? 'Khởi tạo Super Admin lần đầu' : 'Đăng nhập Quản trị viên'}
              </h1>
            </div>
          </div>

          {statusLoading ? (
            <div className="py-10 text-center text-sm text-slate-400">
              Đang kiểm tra trạng thái bảo mật hệ thống...
            </div>
          ) : (
            <>
              {showFirstRunSetup ? (
                <div className="mb-5 p-3.5 rounded-2xl bg-amber-500/10 border border-amber-500/30 text-amber-200 text-xs leading-relaxed">
                  Hệ thống chưa có tài khoản Super Admin. Biểu mẫu này chỉ khả dụng một lần duy nhất
                  để thiết lập quản trị viên cấp cao đầu tiên.
                </div>
              ) : (
                <p className="text-xs text-slate-400 mb-5 leading-relaxed">
                  Khu vực dành riêng cho Quản trị viên (Super Admin / Admin / Moderator). Mọi phiên
                  đăng nhập đều được ghi nhận Audit Log và bảo vệ chống dò mật khẩu.
                </p>
              )}

              {error && (
                <div className="mb-4 p-3 rounded-xl bg-rose-500/15 border border-rose-500/30 text-rose-200 text-xs flex items-start gap-2">
                  <ShieldAlert className="w-4 h-4 mt-0.5 shrink-0" />
                  <span>{error}</span>
                </div>
              )}

              {showFirstRunSetup ? (
                <form onSubmit={handleFirstRunBootstrap} className="space-y-4">
                  <div>
                    <label
                      htmlFor="admin-boot-name"
                      className="block text-xs font-semibold text-slate-300 mb-1.5"
                    >
                      Họ và tên Super Admin
                    </label>
                    <div className="relative">
                      <User className="w-4 h-4 text-slate-500 absolute left-3.5 top-3.5" />
                      <input
                        id="admin-boot-name"
                        type="text"
                        required
                        minLength={2}
                        value={fullName}
                        onChange={(e) => setFullName(e.target.value)}
                        placeholder="Ví dụ: Nguyễn Quản Trị"
                        className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-slate-950 border border-slate-700 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-rose-500"
                      />
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="admin-boot-email"
                      className="block text-xs font-semibold text-slate-300 mb-1.5"
                    >
                      Email quản trị
                    </label>
                    <div className="relative">
                      <Mail className="w-4 h-4 text-slate-500 absolute left-3.5 top-3.5" />
                      <input
                        id="admin-boot-email"
                        type="email"
                        required
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="admin@domain.vn"
                        className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-slate-950 border border-slate-700 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-rose-500"
                      />
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="admin-boot-pass"
                      className="block text-xs font-semibold text-slate-300 mb-1.5"
                    >
                      Mật khẩu (tối thiểu 10 ký tự)
                    </label>
                    <div className="relative">
                      <KeyRound className="w-4 h-4 text-slate-500 absolute left-3.5 top-3.5" />
                      <input
                        id="admin-boot-pass"
                        type="password"
                        required
                        minLength={10}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="••••••••••"
                        className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-slate-950 border border-slate-700 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-rose-500"
                      />
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="admin-boot-confirm"
                      className="block text-xs font-semibold text-slate-300 mb-1.5"
                    >
                      Xác nhận mật khẩu
                    </label>
                    <div className="relative">
                      <Lock className="w-4 h-4 text-slate-500 absolute left-3.5 top-3.5" />
                      <input
                        id="admin-boot-confirm"
                        type="password"
                        required
                        minLength={10}
                        value={confirmPassword}
                        onChange={(e) => setConfirmPassword(e.target.value)}
                        placeholder="••••••••••"
                        className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-slate-950 border border-slate-700 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-rose-500"
                      />
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={submitting}
                    className="w-full min-h-[44px] py-2.5 px-4 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-sm font-semibold transition-colors cursor-pointer disabled:opacity-60"
                  >
                    {submitting ? 'Đang khởi tạo...' : 'Khởi tạo Super Admin & Vào hệ thống'}
                  </button>
                </form>
              ) : (
                <form onSubmit={handleAdminLogin} className="space-y-4">
                  <div>
                    <label
                      htmlFor="admin-login-email"
                      className="block text-xs font-semibold text-slate-300 mb-1.5"
                    >
                      Email quản trị viên
                    </label>
                    <div className="relative">
                      <Mail className="w-4 h-4 text-slate-500 absolute left-3.5 top-3.5" />
                      <input
                        id="admin-login-email"
                        type="email"
                        required
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="admin@domain.vn"
                        className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-slate-950 border border-slate-700 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-rose-500"
                      />
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="admin-login-pass"
                      className="block text-xs font-semibold text-slate-300 mb-1.5"
                    >
                      Mật khẩu quản trị
                    </label>
                    <div className="relative">
                      <KeyRound className="w-4 h-4 text-slate-500 absolute left-3.5 top-3.5" />
                      <input
                        id="admin-login-pass"
                        type="password"
                        required
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="••••••••"
                        className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-slate-950 border border-slate-700 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-rose-500"
                      />
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={submitting}
                    className="w-full min-h-[44px] py-2.5 px-4 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-sm font-semibold transition-colors cursor-pointer disabled:opacity-60"
                  >
                    {submitting ? 'Đang xác thực...' : 'Đăng nhập Cổng Quản trị'}
                  </button>
                </form>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
