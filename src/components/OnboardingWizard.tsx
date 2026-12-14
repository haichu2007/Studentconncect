import { useState, type FormEvent } from 'react';
import { ShieldCheck } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { apiRequest } from '../lib/api.ts';
import {
  CONNECTION_GOAL_LABELS,
  type InterestItem,
  type UserBundle,
} from '../types/app.ts';
import { LocationInstitutionPicker } from './LocationInstitutionPicker.tsx';
import { FadeIn, MOTION_EASE } from './MotionPrimitives.tsx';

interface OnboardingWizardProps {
  currentUser: UserBundle;
  interestsCatalog: InterestItem[];
  onCompleted: (bundle: UserBundle) => void;
}

export function OnboardingWizard({
  currentUser,
  interestsCatalog,
  onCompleted,
}: OnboardingWizardProps) {
  const initialBirthYear =
    currentUser.ageVerification?.birthYear ??
    (currentUser.user.birthDate ? Number(currentUser.user.birthDate.slice(0, 4)) : 2005);

  const [displayName, setDisplayName] = useState(currentUser.user.fullName ?? '');
  const [birthYear, setBirthYear] = useState(
    Number.isFinite(initialBirthYear) && initialBirthYear > 1950 ? initialBirthYear : 2005,
  );
  const [gender, setGender] = useState('Nam');
  const [provinceId, setProvinceId] = useState<number | null>(
    currentUser.profile?.provinceId ?? currentUser.user.provinceId ?? null,
  );
  const [city, setCity] = useState(currentUser.profile?.city ?? '');
  const [institutionTypeId, setInstitutionTypeId] = useState<number | null>(
    currentUser.profile?.institutionTypeId ?? null,
  );
  const [institutionId, setInstitutionId] = useState<number | null>(
    currentUser.profile?.institutionId ?? currentUser.user.institutionId ?? null,
  );
  const [university, setUniversity] = useState(currentUser.profile?.university ?? '');
  const [major, setMajor] = useState('Công nghệ thông tin');
  const [bio, setBio] = useState('');
  const [connectionGoal, setConnectionGoal] = useState('friendship');
  const [seekingGenders, setSeekingGenders] = useState<string[]>(['all']);
  const [selectedInterests, setSelectedInterests] = useState<string[]>(['coffee', 'study-group']);
  const [dataConsent, setDataConsent] = useState(true);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const computedAge = 2026 - birthYear;
  const isMinor = computedAge >= 16 && computedAge < 18;
  const isTooYoung = computedAge < 16;

  function toggleInterest(slug: string) {
    setSelectedInterests((prev) =>
      prev.includes(slug) ? prev.filter((s) => s !== slug) : [...prev, slug].slice(0, 6),
    );
  }

  function toggleSeekingGender(g: string) {
    if (g === 'all') {
      setSeekingGenders(['all']);
      return;
    }
    setSeekingGenders((prev) => {
      const cleaned = prev.filter((x) => x !== 'all');
      const next = cleaned.includes(g) ? cleaned.filter((x) => x !== g) : [...cleaned, g];
      return next.length === 0 ? ['all'] : next;
    });
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (isTooYoung) {
      setError('StudentConnect chỉ hỗ trợ người dùng từ 16 tuổi trở lên.');
      return;
    }
    if (!provinceId) {
      setError('Vui lòng chọn Tỉnh/Thành phố học tập của bạn.');
      return;
    }
    if (!dataConsent) {
      setError('Vui lòng đồng ý với chính sách bảo vệ dữ liệu cá nhân để tiếp tục.');
      return;
    }
    setLoading(true);
    try {
      const updated = await apiRequest<UserBundle>('/api/onboarding', {
        method: 'POST',
        body: JSON.stringify({
          displayName,
          birthYear,
          gender,
          provinceId,
          institutionId,
          university: university || 'Chưa chọn trường',
          major,
          city,
          bio,
          connectionGoal: isMinor && connectionGoal === 'dating' ? 'study_buddy' : connectionGoal,
          seekingGenders,
          seekingGoals: isMinor ? ['study_buddy', 'friendship'] : [connectionGoal, 'friendship'],
          interestSlugs: selectedInterests,
          dataConsent,
        }),
      });
      onCompleted(updated);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể lưu hồ sơ.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen bg-slate-50 py-10 px-4">
      <FadeIn className="max-w-2xl mx-auto bg-white rounded-3xl border border-slate-200 shadow-sm p-6 sm:p-10">
        <div className="mb-6">
          <p className="text-xs font-semibold text-rose-600 mb-1">Thiết lập hồ sơ ban đầu</p>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-slate-900">
            Hoàn tất hồ sơ StudentConnect của bạn
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Thông tin giúp hệ thống gợi ý kết nối phù hợp theo địa phương, trường học và kích hoạt
            lớp bảo vệ độ tuổi tương ứng.
          </p>
        </div>

        {error && (
          <div className="mb-5 p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-sm">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-5">
          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="ob-name" className="block text-xs font-semibold text-slate-700 mb-1.5">
                Tên hiển thị
              </label>
              <input
                id="ob-name"
                type="text"
                required
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="Ví dụ: Nguyễn Minh Anh"
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm"
              />
            </div>

            <div>
              <label htmlFor="ob-year" className="block text-xs font-semibold text-slate-700 mb-1.5">
                Năm sinh (Xác minh nhóm tuổi: {computedAge} tuổi)
              </label>
              <input
                id="ob-year"
                type="number"
                min={1995}
                max={2012}
                required
                value={birthYear}
                onChange={(e) => setBirthYear(Number(e.target.value))}
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm font-mono-tabular"
              />
            </div>
          </div>

          <AnimatePresence>
            {isMinor && (
              <motion.div
                initial={{ opacity: 0, y: -6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.22, ease: MOTION_EASE }}
                className="p-4 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs flex items-start gap-2.5"
              >
                <ShieldCheck className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
                <div>
                  <p className="font-semibold">Chế độ An toàn 16–17 tuổi được kích hoạt tự động</p>
                  <p className="mt-0.5 text-emerald-800">
                    Hệ thống chỉ hiển thị kết nối học tập/kết bạn cùng độ tuổi 16–17 và chặn hoàn toàn
                    tìm kiếm hoặc nhắn tin từ người trưởng thành 18+.
                  </p>
                </div>
              </motion.div>
            )}
          </AnimatePresence>

          {/* Cascading Province -> Type -> Institution Picker */}
          <div className="relative z-20 p-4 sm:p-5 rounded-2xl bg-slate-50/80 border border-slate-200">
            <LocationInstitutionPicker
              provinceId={provinceId}
              institutionTypeId={institutionTypeId}
              institutionId={institutionId}
              institutionName={university}
              onChange={(next) => {
                setProvinceId(next.provinceId);
                setCity(next.provinceName);
                setInstitutionTypeId(next.institutionTypeId);
                setInstitutionId(next.institutionId);
                setUniversity(next.institutionName);
              }}
              requiredProvince
              requiredInstitution={false}
              isAuthenticated
              showTypeFilter
              provinceLabel="Tỉnh / Thành phố học tập"
              schoolLabel="Trường Đại học / Học viện / Cao đẳng / THPT"
              testIdPrefix="onboarding-loc"
            />
          </div>

          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="ob-gender" className="block text-xs font-semibold text-slate-700 mb-1.5">
                Bản dạng giới
              </label>
              <select
                id="ob-gender"
                value={gender}
                onChange={(e) => setGender(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm bg-white"
              >
                <option value="Nam">Nam</option>
                <option value="Nữ">Nữ</option>
                <option value="Phi nhị nguyên">Phi nhị nguyên</option>
                <option value="Khác">Khác</option>
              </select>
            </div>

            <div>
              <label htmlFor="ob-major" className="block text-xs font-semibold text-slate-700 mb-1.5">
                Ngành học / Khối lớp
              </label>
              <input
                id="ob-major"
                type="text"
                required
                value={major}
                onChange={(e) => setMajor(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm"
              />
            </div>
          </div>

          <div>
            <span className="block text-xs font-semibold text-slate-700 mb-2">Mục tiêu kết nối chính</span>
            <div className="flex flex-wrap gap-2">
              {Object.entries(CONNECTION_GOAL_LABELS).map(([key, label]) => {
                if (isMinor && key === 'dating') return null;
                const active = connectionGoal === key;
                return (
                  <motion.button
                    whileTap={{ scale: 0.96 }}
                    key={key}
                    type="button"
                    onClick={() => setConnectionGoal(key)}
                    className={`min-h-[40px] px-3.5 py-2 rounded-xl text-xs font-semibold border transition-colors cursor-pointer whitespace-nowrap ${
                      active
                        ? 'bg-rose-600 border-rose-600 text-white'
                        : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    {label}
                  </motion.button>
                );
              })}
            </div>
          </div>

          <div>
            <span className="block text-xs font-semibold text-slate-700 mb-2">
              Đối tượng muốn tìm kiếm (riêng tư, có thể sửa bất kỳ lúc nào)
            </span>
            <div className="flex flex-wrap gap-2">
              {['all', 'Nam', 'Nữ', 'Phi nhị nguyên'].map((opt) => {
                const active = seekingGenders.includes(opt);
                return (
                  <motion.button
                    whileTap={{ scale: 0.96 }}
                    key={opt}
                    type="button"
                    onClick={() => toggleSeekingGender(opt)}
                    className={`min-h-[40px] px-3.5 py-2 rounded-xl text-xs font-semibold border transition-colors cursor-pointer whitespace-nowrap ${
                      active
                        ? 'bg-slate-900 border-slate-900 text-white'
                        : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    {opt === 'all' ? 'Tất cả giới tính' : opt}
                  </motion.button>
                );
              })}
            </div>
          </div>

          <div>
            <span className="block text-xs font-semibold text-slate-700 mb-2">
              Chọn sở thích nổi bật ({selectedInterests.length}/6)
            </span>
            <div className="flex flex-wrap gap-2">
              {interestsCatalog.map((item) => {
                const active = selectedInterests.includes(item.slug);
                return (
                  <motion.button
                    whileTap={{ scale: 0.94 }}
                    key={item.id}
                    type="button"
                    onClick={() => toggleInterest(item.slug)}
                    className={`min-h-[38px] px-3 py-1.5 rounded-xl text-xs font-medium border transition-colors cursor-pointer whitespace-nowrap ${
                      active
                        ? 'bg-blue-600 border-blue-600 text-white'
                        : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    {item.label}
                  </motion.button>
                );
              })}
            </div>
          </div>

          <div>
            <label htmlFor="ob-bio" className="block text-xs font-semibold text-slate-700 mb-1.5">
              Giới thiệu ngắn về bạn
            </label>
            <textarea
              id="ob-bio"
              rows={3}
              value={bio}
              onChange={(e) => setBio(e.target.value)}
              placeholder="Ví dụ: Mình thích học nhóm ở quán cà phê yên tĩnh, nghe nhạc Indie và tìm bạn đồng hành chạy bộ."
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm"
            />
          </div>

          <label className="flex items-start gap-2.5 text-xs text-slate-600 cursor-pointer">
            <input
              type="checkbox"
              checked={dataConsent}
              onChange={(e) => setDataConsent(e.target.checked)}
              className="mt-0.5 rounded border-slate-300"
            />
            <span>
              Tôi đồng ý cho phép StudentConnect xử lý dữ liệu hồ sơ để gợi ý kết nối phù hợp. Tôi
              có thể chỉnh sửa quyền riêng tư, xuất hoặc xóa dữ liệu bất kỳ lúc nào.
            </span>
          </label>

          <motion.button
            whileTap={{ scale: 0.985 }}
            type="submit"
            disabled={loading || isTooYoung}
            className="w-full min-h-[48px] py-3 px-6 rounded-2xl bg-rose-600 hover:bg-rose-700 text-white text-sm font-semibold transition-colors cursor-pointer disabled:opacity-60"
          >
            {loading ? 'Đang khởi tạo...' : 'Hoàn tất & Bắt đầu khám phá'}
          </motion.button>
        </form>
      </FadeIn>
    </div>
  );
}
