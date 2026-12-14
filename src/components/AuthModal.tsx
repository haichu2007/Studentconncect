import { useEffect, useState, type FormEvent } from 'react';
import { Calendar, KeyRound, Mail, ShieldAlert, User, X } from 'lucide-react';
import { motion } from 'motion/react';
import { apiRequest, setMemorySessionToken } from '../lib/api.ts';
import { signInWithGoogle } from '../lib/firebase.ts';
import type { UserBundle } from '../types/app.ts';
import { LocationInstitutionPicker } from './LocationInstitutionPicker.tsx';
import { ModalTransition } from './MotionPrimitives.tsx';

interface AuthModalProps {
  open: boolean;
  initialTab?: 'login' | 'register' | 'forgot' | 'reset_token';
  resetToken?: string | null;
  onClose: () => void;
  onAuthenticated: (bundle: UserBundle) => void;
  onNavigateAdmin: () => void;
  onClearResetToken?: () => void;
}

export function AuthModal({
  open,
  initialTab = 'login',
  resetToken = null,
  onClose,
  onAuthenticated,
  onNavigateAdmin,
  onClearResetToken,
}: AuthModalProps) {
  const [tab, setTab] = useState<'login' | 'register' | 'forgot' | 'reset_token'>(initialTab);
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [birthDate, setBirthDate] = useState('');
  const [regProvinceId, setRegProvinceId] = useState<number | null>(null);
  const [regTypeId, setRegTypeId] = useState<number | null>(null);
  const [regInstitutionId, setRegInstitutionId] = useState<number | null>(null);
  const [regInstitutionName, setRegInstitutionName] = useState('');
  const [acceptedTerms, setAcceptedTerms] = useState(false);

  const [newPassword, setNewPassword] = useState('');
  const [newConfirmPassword, setNewConfirmPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setTab(initialTab);
      setError(null);
      setSuccessMsg(null);
    }
  }, [open, initialTab]);

  async function handleLoginSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSuccessMsg(null);
    setLoading(true);
    try {
      const data = await apiRequest<UserBundle & { token: string }>(
        '/api/auth/login',
        {
          method: 'POST',
          body: JSON.stringify({ email, password }),
        },
        false,
      );
      setMemorySessionToken(data.token);
      onAuthenticated(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Đăng nhập thất bại.');
    } finally {
      setLoading(false);
    }
  }

  async function handleRegisterSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSuccessMsg(null);

    if (password !== confirmPassword) {
      setError('Mật khẩu xác nhận không khớp.');
      return;
    }
    if (!birthDate) {
      setError('Vui lòng chọn ngày sinh của bạn.');
      return;
    }
    if (!acceptedTerms) {
      setError('Bạn cần đồng ý với điều khoản sử dụng để tạo tài khoản.');
      return;
    }

    setLoading(true);
    try {
      const data = await apiRequest<UserBundle & { token: string }>(
        '/api/auth/register',
        {
          method: 'POST',
          body: JSON.stringify({
            fullName,
            email,
            password,
            confirmPassword,
            birthDate,
            provinceId: regProvinceId,
            institutionId: regInstitutionId,
            acceptedTerms,
          }),
        },
        false,
      );
      setMemorySessionToken(data.token);
      onAuthenticated(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Đăng ký thất bại.');
    } finally {
      setLoading(false);
    }
  }

  async function handleGoogleLogin() {
    setError(null);
    setLoading(true);
    try {
      setMemorySessionToken(null);
      await signInWithGoogle();
      const bundle = await apiRequest<UserBundle>('/api/auth/me');
      onAuthenticated(bundle);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Đăng nhập Google thất bại.');
    } finally {
      setLoading(false);
    }
  }

  async function handleForgotRequest(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSuccessMsg(null);
    setLoading(true);
    try {
      const data = await apiRequest<{ ok: boolean; message: string }>(
        '/api/auth/forgot-password',
        { method: 'POST', body: JSON.stringify({ email }) },
        false,
      );
      setSuccessMsg(data.message);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể gửi yêu cầu khôi phục.');
    } finally {
      setLoading(false);
    }
  }

  async function handleResetWithToken(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSuccessMsg(null);
    if (!resetToken) {
      setError('Liên kết đặt lại mật khẩu không hợp lệ.');
      return;
    }
    if (newPassword !== newConfirmPassword) {
      setError('Mật khẩu xác nhận không khớp.');
      return;
    }
    setLoading(true);
    try {
      await apiRequest(
        '/api/auth/reset-password',
        {
          method: 'POST',
          body: JSON.stringify({
            token: resetToken,
            newPassword,
            confirmPassword: newConfirmPassword,
          }),
        },
        false,
      );
      onClearResetToken?.();
      setSuccessMsg('Đặt lại mật khẩu thành công! Bạn có thể đăng nhập bằng mật khẩu mới.');
      setTab('login');
      setNewPassword('');
      setNewConfirmPassword('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể đặt lại mật khẩu.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <ModalTransition
      open={open}
      onClose={onClose}
      ariaLabel={
        tab === 'register'
          ? 'Đăng ký StudentConnect'
          : tab === 'forgot'
            ? 'Quên mật khẩu'
            : tab === 'reset_token'
              ? 'Đặt lại mật khẩu mới'
              : 'Đăng nhập StudentConnect'
      }
      panelClassName="w-full max-w-md bg-white rounded-3xl border border-slate-200 shadow-xl p-6 sm:p-8 relative max-h-[92vh] overflow-y-auto"
    >
      <button
        type="button"
        onClick={onClose}
        aria-label="Đóng hộp thoại đăng nhập"
        className="absolute top-4 right-4 min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 hover:text-slate-900 cursor-pointer"
      >
        <X className="w-5 h-5" />
      </button>

      <h2 id="auth-modal-title" className="font-display text-2xl font-bold text-slate-900 mb-1">
        {tab === 'register'
          ? 'Đăng ký StudentConnect'
          : tab === 'forgot'
            ? 'Quên mật khẩu'
            : tab === 'reset_token'
              ? 'Đặt lại mật khẩu mới'
              : 'Chào mừng trở lại'}
      </h2>
      <p className="text-sm text-slate-600 mb-5">
        Đăng nhập nhanh bằng Email &amp; Mật khẩu hoặc Google Sign-In.
      </p>

      {/* Segmented Auth Mode Switch: ONLY Login & Register */}
      {tab !== 'reset_token' && (
        <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-xl mb-5">
          <button
            type="button"
            onClick={() => {
              setTab('login');
              setError(null);
              setSuccessMsg(null);
            }}
            className={`py-2 px-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
              tab === 'login' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Đăng nhập
          </button>
          <button
            type="button"
            onClick={() => {
              setTab('register');
              setError(null);
              setSuccessMsg(null);
            }}
            className={`py-2 px-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
              tab === 'register' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Đăng ký
          </button>
        </div>
      )}

      {error && (
        <div className="mb-4 p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-sm flex items-start gap-2">
          <ShieldAlert className="w-4 h-4 mt-0.5 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {successMsg && (
        <div className="mb-4 p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-sm">
          {successMsg}
        </div>
      )}

      {tab === 'login' && (
        <form onSubmit={handleLoginSubmit} className="space-y-4">
          <div>
            <label htmlFor="auth-login-email" className="block text-xs font-semibold text-slate-700 mb-1.5">
              Email
            </label>
            <div className="relative">
              <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-3.5" />
              <input
                id="auth-login-email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="ten@truong.edu.vn"
                className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-rose-500"
              />
            </div>
          </div>

          <div>
            <label htmlFor="auth-login-password" className="block text-xs font-semibold text-slate-700 mb-1.5">
              Mật khẩu
            </label>
            <div className="relative">
              <KeyRound className="w-4 h-4 text-slate-400 absolute left-3.5 top-3.5" />
              <input
                id="auth-login-password"
                type="password"
                required
                minLength={8}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-rose-500"
              />
            </div>
          </div>

          <div className="text-right">
            <button
              type="button"
              onClick={() => {
                setTab('forgot');
                setError(null);
                setSuccessMsg(null);
              }}
              className="text-xs font-medium text-rose-600 hover:underline cursor-pointer"
            >
              Quên mật khẩu?
            </button>
          </div>

          <motion.button
            whileTap={{ scale: 0.985 }}
            type="submit"
            disabled={loading}
            className="w-full min-h-[44px] py-2.5 px-4 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-sm font-semibold transition-colors cursor-pointer disabled:opacity-60"
          >
            {loading ? 'Đang xử lý...' : 'Đăng nhập bằng Email'}
          </motion.button>
        </form>
      )}

      {tab === 'register' && (
        <form onSubmit={handleRegisterSubmit} className="space-y-3.5">
          <div>
            <label htmlFor="reg-fullname" className="block text-xs font-semibold text-slate-700 mb-1">
              Họ và tên
            </label>
            <div className="relative">
              <User className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
              <input
                id="reg-fullname"
                type="text"
                required
                minLength={2}
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Nguyễn Minh Anh"
                className="w-full pl-10 pr-4 py-2 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-rose-500"
              />
            </div>
          </div>

          <div>
            <label htmlFor="reg-email" className="block text-xs font-semibold text-slate-700 mb-1">
              Email
            </label>
            <div className="relative">
              <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
              <input
                id="reg-email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="ten@gmail.com"
                className="w-full pl-10 pr-4 py-2 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-rose-500"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="reg-password" className="block text-xs font-semibold text-slate-700 mb-1">
                Mật khẩu (tối thiểu 8 ký tự)
              </label>
              <input
                id="reg-password"
                type="password"
                required
                minLength={8}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-rose-500"
              />
            </div>

            <div>
              <label htmlFor="reg-confirm" className="block text-xs font-semibold text-slate-700 mb-1">
                Xác nhận mật khẩu
              </label>
              <input
                id="reg-confirm"
                type="password"
                required
                minLength={8}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-rose-500"
              />
            </div>
          </div>

          <div>
            <label htmlFor="reg-dob" className="block text-xs font-semibold text-slate-700 mb-1">
              Ngày sinh (Từ 16 tuổi trở lên)
            </label>
            <div className="relative">
              <Calendar className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
              <input
                id="reg-dob"
                type="date"
                required
                max="2010-12-31"
                min="1960-01-01"
                value={birthDate}
                onChange={(e) => setBirthDate(e.target.value)}
                className="w-full pl-10 pr-4 py-2 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-rose-500"
              />
            </div>
          </div>

          <div className="relative z-20 p-3 rounded-2xl bg-slate-50 border border-slate-200/80">
            <LocationInstitutionPicker
              provinceId={regProvinceId}
              institutionTypeId={regTypeId}
              institutionId={regInstitutionId}
              institutionName={regInstitutionName}
              onChange={(next) => {
                setRegProvinceId(next.provinceId);
                setRegTypeId(next.institutionTypeId);
                setRegInstitutionId(next.institutionId);
                setRegInstitutionName(next.institutionName);
              }}
              clearableProvince
              compact
              showTypeFilter={false}
              allowSuggestSchool={false}
              provinceLabel="Địa phương học tập (Tùy chọn)"
              schoolLabel="Trường học (Tùy chọn)"
              testIdPrefix="reg-loc"
            />
          </div>

          <label className="flex items-start gap-2.5 text-xs text-slate-600 cursor-pointer pt-1">
            <input
              id="reg-terms"
              type="checkbox"
              checked={acceptedTerms}
              onChange={(e) => setAcceptedTerms(e.target.checked)}
              className="mt-0.5 rounded border-slate-300"
            />
            <span>
              Tôi đồng ý với Điều khoản sử dụng, Quy tắc cộng đồng và Chính sách bảo vệ dữ liệu
              cá nhân của StudentConnect.
            </span>
          </label>

          <motion.button
            whileTap={{ scale: 0.985 }}
            type="submit"
            disabled={loading}
            className="w-full min-h-[44px] py-2.5 px-4 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-sm font-semibold transition-colors cursor-pointer disabled:opacity-60"
          >
            {loading ? 'Đang tạo tài khoản...' : 'Tạo tài khoản'}
          </motion.button>
        </form>
      )}

      {tab === 'forgot' && (
        <form onSubmit={handleForgotRequest} className="space-y-4">
          <p className="text-xs text-slate-600 leading-relaxed">
            Nhập email đã đăng ký để tạo yêu cầu đặt lại mật khẩu qua liên kết bảo mật một lần
            (hiệu lực 15 phút). Hệ thống không sử dụng mã OTP.
          </p>
          <div>
            <label htmlFor="forgot-email" className="block text-xs font-semibold text-slate-700 mb-1.5">
              Email đã đăng ký
            </label>
            <input
              id="forgot-email"
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="ten@gmail.com"
              className="w-full px-4 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-rose-500"
            />
          </div>

          <motion.button
            whileTap={{ scale: 0.985 }}
            type="submit"
            disabled={loading}
            className="w-full min-h-[44px] py-2.5 px-4 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold cursor-pointer disabled:opacity-60"
          >
            {loading ? 'Đang gửi yêu cầu...' : 'Gửi liên kết đặt lại mật khẩu'}
          </motion.button>

          <button
            type="button"
            onClick={() => {
              setTab('login');
              setError(null);
            }}
            className="w-full text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
          >
            Quay lại đăng nhập
          </button>
        </form>
      )}

      {tab === 'reset_token' && (
        <form onSubmit={handleResetWithToken} className="space-y-4">
          <div>
            <label htmlFor="reset-newpass" className="block text-xs font-semibold text-slate-700 mb-1.5">
              Mật khẩu mới (tối thiểu 8 ký tự)
            </label>
            <input
              id="reset-newpass"
              type="password"
              required
              minLength={8}
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              className="w-full px-4 py-2.5 rounded-xl border border-slate-300 text-sm"
            />
          </div>
          <div>
            <label htmlFor="reset-confirmpass" className="block text-xs font-semibold text-slate-700 mb-1.5">
              Xác nhận mật khẩu mới
            </label>
            <input
              id="reset-confirmpass"
              type="password"
              required
              minLength={8}
              value={newConfirmPassword}
              onChange={(e) => setNewConfirmPassword(e.target.value)}
              className="w-full px-4 py-2.5 rounded-xl border border-slate-300 text-sm"
            />
          </div>
          <motion.button
            whileTap={{ scale: 0.985 }}
            type="submit"
            disabled={loading}
            className="w-full min-h-[44px] py-2.5 px-4 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-sm font-semibold cursor-pointer"
          >
            {loading ? 'Đang cập nhật...' : 'Cập nhật mật khẩu mới'}
          </motion.button>
        </form>
      )}

      {(tab === 'login' || tab === 'register') && (
        <>
          <div className="my-5 flex items-center gap-3">
            <div className="h-px flex-1 bg-slate-200" />
            <span className="text-xs text-slate-400">hoặc</span>
            <div className="h-px flex-1 bg-slate-200" />
          </div>

          <motion.button
            whileTap={{ scale: 0.985 }}
            type="button"
            disabled={loading}
            onClick={handleGoogleLogin}
            className="w-full min-h-[44px] py-2.5 px-4 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-sm font-semibold transition-colors cursor-pointer disabled:opacity-60"
          >
            Tiếp tục với Google Sign-In
          </motion.button>
        </>
      )}

      <div className="mt-5 pt-4 border-t border-slate-100 text-center">
        <button
          type="button"
          onClick={() => {
            onClose();
            onNavigateAdmin();
          }}
          className="text-xs font-medium text-slate-500 hover:text-slate-900 underline underline-offset-4 cursor-pointer"
        >
          Đăng nhập dành cho Quản trị viên
        </button>
      </div>
    </ModalTransition>
  );
}
