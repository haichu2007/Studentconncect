import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Award, CheckCircle2, ImagePlus, ShieldCheck, Trash2 } from 'lucide-react';
import { motion } from 'motion/react';
import { apiRequest } from '../lib/api.ts';
import {
  CONNECTION_GOAL_LABELS,
  type InterestItem,
  type UserBundle,
} from '../types/app.ts';
import { computeProfileCompletion } from '../utils/matchingRules.ts';
import { LocationInstitutionPicker } from './LocationInstitutionPicker.tsx';
import { AnimatedProgressBar, FadeIn, ScaleIn, ToastNotification } from './MotionPrimitives.tsx';
import { SafeImage } from './SafeImage.tsx';

interface ProfileViewProps {
  currentUser: UserBundle;
  interestsCatalog: InterestItem[];
  onUpdated: (bundle: UserBundle) => void;
}

export function ProfileView({ currentUser, interestsCatalog, onUpdated }: ProfileViewProps) {
  const p = currentUser.profile;
  const [displayName, setDisplayName] = useState(p?.displayName ?? '');
  const [provinceId, setProvinceId] = useState<number | null>(
    p?.provinceId ?? currentUser.user.provinceId ?? null,
  );
  const [city, setCity] = useState(p?.city ?? '');
  const [institutionTypeId, setInstitutionTypeId] = useState<number | null>(
    p?.institutionTypeId ?? null,
  );
  const [institutionId, setInstitutionId] = useState<number | null>(
    p?.institutionId ?? currentUser.user.institutionId ?? null,
  );
  const [university, setUniversity] = useState(p?.university ?? '');
  const [major, setMajor] = useState(p?.major ?? '');
  const [bio, setBio] = useState(p?.bio ?? '');
  const [connectionGoal, setConnectionGoal] = useState(p?.connectionGoal ?? 'friendship');
  const [heightCm, setHeightCm] = useState<string>(p?.heightCm ? String(p.heightCm) : '');
  const [relationshipStatus, setRelationshipStatus] = useState(p?.relationshipStatus ?? '');
  const [promptQ, setPromptQ] = useState(
    p?.promptsJson[0]?.question ?? 'Cuối tuần lý tưởng của mình là gì?',
  );
  const [promptA, setPromptA] = useState(p?.promptsJson[0]?.answer ?? '');
  const [selectedInterests, setSelectedInterests] = useState<string[]>(
    currentUser.interests.map((i) => i.slug),
  );
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Photo album add
  const [newPhotoUrl, setNewPhotoUrl] = useState('');
  const [photoVisibility, setPhotoVisibility] = useState<'public' | 'matches_only'>('public');

  // Personality quiz state
  const [quizEnergy, setQuizEnergy] = useState(currentUser.personality?.traitsJson.energy ?? 75);
  const [quizOpenness, setQuizOpenness] = useState(
    currentUser.personality?.traitsJson.openness ?? 82,
  );
  const [quizEmpathy, setQuizEmpathy] = useState(
    currentUser.personality?.traitsJson.empathy ?? 85,
  );
  const [quizComm, setQuizComm] = useState(
    currentUser.personality?.traitsJson.communicationStyle ?? 'Chân thành & dí dỏm',
  );

  // Student verification state (Student Card / Student Document for manual Admin review)
  const [verifMethod, setVerifMethod] = useState<'student_card' | 'student_document'>('student_card');
  const [verifProvinceId, setVerifProvinceId] = useState<number | null>(
    p?.provinceId ?? currentUser.user.provinceId ?? null,
  );
  const [verifTypeId, setVerifTypeId] = useState<number | null>(p?.institutionTypeId ?? null);
  const [verifInstitutionId, setVerifInstitutionId] = useState<number | null>(
    p?.institutionId ?? currentUser.user.institutionId ?? null,
  );
  const [verifUniversity, setVerifUniversity] = useState(p?.university ?? '');
  const [studentCode, setStudentCode] = useState('');
  const [documentUrl, setDocumentUrl] = useState('');
  const [submittingVerif, setSubmittingVerif] = useState(false);

  // Auto-dismiss toast notice after 3.5s
  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setNotice(null), 3500);
    return () => clearTimeout(t);
  }, [notice]);

  const completion = useMemo(
    () =>
      computeProfileCompletion({
        displayName,
        provinceId,
        city,
        institutionId,
        university,
        major,
        bio,
        photoCount: currentUser.photos.length,
        interestCount: selectedInterests.length,
        hasPersonality: Boolean(currentUser.personality),
        verifiedStudent: Boolean(p?.verifiedStudent),
        promptsCount: promptA.trim() ? 1 : p?.promptsJson.length ?? 0,
      }),
    [
      displayName,
      provinceId,
      city,
      institutionId,
      university,
      major,
      bio,
      currentUser.photos.length,
      selectedInterests.length,
      currentUser.personality,
      p?.verifiedStudent,
      promptA,
      p?.promptsJson.length,
    ],
  );

  async function refreshMe() {
    const fresh = await apiRequest<UserBundle>('/api/auth/me');
    onUpdated(fresh);
  }

  async function handleSaveProfile(e: FormEvent) {
    e.preventDefault();
    if (!provinceId) {
      setError('Vui lòng chọn Tỉnh/Thành phố học tập.');
      return;
    }
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      const updated = await apiRequest<UserBundle>('/api/profile', {
        method: 'PUT',
        body: JSON.stringify({
          displayName,
          provinceId,
          institutionId,
          university: university || 'Chưa chọn trường',
          major,
          city,
          bio,
          connectionGoal,
          heightCm: heightCm ? Number(heightCm) : null,
          relationshipStatus: relationshipStatus.trim() || null,
          promptsJson: promptA.trim() ? [{ question: promptQ, answer: promptA.trim() }] : [],
          interestSlugs: selectedInterests,
        }),
      });
      onUpdated(updated);
      setNotice('Đã cập nhật hồ sơ thành công.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể lưu hồ sơ.');
    } finally {
      setSaving(false);
    }
  }

  async function handleAddPhoto(e: FormEvent) {
    e.preventDefault();
    if (!newPhotoUrl.trim()) return;
    setError(null);
    try {
      await apiRequest('/api/profile/photos', {
        method: 'POST',
        body: JSON.stringify({ url: newPhotoUrl.trim(), visibility: photoVisibility }),
      });
      setNewPhotoUrl('');
      await refreshMe();
      setNotice('Đã thêm ảnh vào album.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể thêm ảnh.');
    }
  }

  async function handleDeletePhoto(photoId: number) {
    await apiRequest(`/api/profile/photos/${photoId}`, { method: 'DELETE' });
    await refreshMe();
  }

  async function handleSavePersonality() {
    const mbti = `${quizEnergy >= 60 ? 'E' : 'I'}${quizOpenness >= 60 ? 'N' : 'S'}${
      quizEmpathy >= 60 ? 'F' : 'T'
    }${quizEnergy >= 70 ? 'P' : 'J'}`;
    await apiRequest('/api/profile/personality', {
      method: 'PUT',
      body: JSON.stringify({
        mbtiType: mbti,
        traitsJson: {
          energy: quizEnergy,
          openness: quizOpenness,
          empathy: quizEmpathy,
          planning: 75,
          communicationStyle: quizComm,
        },
        summary: `Phong cách ${mbti} · ${quizComm}`,
      }),
    });
    await refreshMe();
    setNotice(`Đã cập nhật bài kiểm tra tính cách (${mbti}).`);
  }

  function handleDocumentFileSelect(files: FileList | null) {
    if (!files || !files[0]) return;
    const file = files[0];
    if (file.size > 1_200_000) {
      setError('Ảnh thẻ sinh viên / giấy tờ tối đa 1.2MB.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      setDocumentUrl(String(reader.result ?? ''));
      setError(null);
    };
    reader.readAsDataURL(file);
  }

  async function handleSubmitStudentCard(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);
    if (!verifUniversity.trim() || verifUniversity === 'Chưa chọn trường') {
      setError('Vui lòng chọn Tỉnh/Thành phố và Trường đang theo học.');
      return;
    }
    if (!documentUrl.trim()) {
      setError('Vui lòng tải lên ảnh thẻ sinh viên hoặc nhập liên kết giấy tờ xác minh.');
      return;
    }
    setSubmittingVerif(true);
    try {
      await apiRequest('/api/verification/student-card', {
        method: 'POST',
        body: JSON.stringify({
          method: verifMethod,
          provinceId: verifProvinceId,
          institutionId: verifInstitutionId,
          university: verifUniversity,
          studentCode,
          documentUrl: documentUrl.trim(),
        }),
      });
      setStudentCode('');
      setDocumentUrl('');
      await refreshMe();
      setNotice('Đã gửi hồ sơ xác minh sinh viên tới quản trị viên để duyệt thủ công.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể gửi yêu cầu xác minh.');
    } finally {
      setSubmittingVerif(false);
    }
  }

  return (
    <div className="space-y-8 max-w-5xl">
      <ToastNotification message={notice} tone="success" />

      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900">Hồ sơ &amp; Xác minh</h1>
          <p className="text-sm text-slate-600 mt-0.5">
            {p?.verifiedStudent ? (
              <ScaleIn className="inline-flex items-center gap-1.5 text-sky-700 font-semibold">
                <CheckCircle2 className="w-4 h-4" />
                <span>Verified Student · Đã xác minh tư cách sinh viên</span>
              </ScaleIn>
            ) : (
              'Gửi thẻ sinh viên hoặc giấy xác nhận sinh viên để quản trị viên duyệt và cấp huy hiệu Verified Student.'
            )}
          </p>
        </div>

        <div className="text-xs text-slate-500">
          Nhóm độ tuổi:{' '}
          <span className="font-semibold text-slate-800">
            {p?.ageGroup === '16_17' ? '16–17 tuổi (Bảo vệ tăng cường)' : '18+ tuổi'}
          </span>
        </div>
      </div>

      {/* Profile Completion Bar */}
      <FadeIn className="bg-white rounded-3xl border border-slate-200 p-5 sm:p-6 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="text-xs font-semibold text-slate-500">Mức độ hoàn thiện hồ sơ</p>
            <p className="font-display text-lg font-bold text-slate-900">
              <span className="font-mono-tabular text-rose-600">{completion.percent}%</span>{' '}
              ({completion.completedSteps}/{completion.totalSteps} mục)
            </p>
          </div>
          {completion.missingHints.length > 0 && (
            <p className="text-xs text-slate-600">
              Cần bổ sung: <span className="font-semibold">{completion.missingHints.slice(0, 3).join(', ')}</span>
              {completion.missingHints.length > 3 ? ` (+${completion.missingHints.length - 3})` : ''}
            </p>
          )}
        </div>
        <AnimatedProgressBar percent={completion.percent} />
      </FadeIn>

      {error && (
        <div className="p-3.5 rounded-2xl bg-rose-50 border border-rose-200 text-rose-900 text-sm">
          {error}
        </div>
      )}

      {/* Edit Profile Form */}
      <form
        onSubmit={handleSaveProfile}
        className="bg-white rounded-3xl border border-slate-200 p-6 space-y-5"
      >
        <h2 className="font-display text-lg font-bold text-slate-900">Thông tin hồ sơ cá nhân</h2>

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
            testIdPrefix="profile-loc"
          />
        </div>

        <div className="grid sm:grid-cols-2 gap-4">
          <div>
            <label htmlFor="prof-name" className="block text-xs font-semibold text-slate-700 mb-1">
              Tên hiển thị
            </label>
            <input
              id="prof-name"
              type="text"
              required
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm"
            />
          </div>

          <div>
            <label htmlFor="prof-major" className="block text-xs font-semibold text-slate-700 mb-1">
              Ngành học
            </label>
            <input
              id="prof-major"
              type="text"
              required
              value={major}
              onChange={(e) => setMajor(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm"
            />
          </div>

          <div>
            <label htmlFor="prof-goal" className="block text-xs font-semibold text-slate-700 mb-1">
              Mục tiêu kết nối
            </label>
            <select
              id="prof-goal"
              value={connectionGoal}
              onChange={(e) => setConnectionGoal(e.target.value as typeof connectionGoal)}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm bg-white"
            >
              {Object.entries(CONNECTION_GOAL_LABELS).map(([k, lbl]) => {
                if (p?.ageGroup === '16_17' && k === 'dating') return null;
                return (
                  <option key={k} value={k}>
                    {lbl}
                  </option>
                );
              })}
            </select>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="prof-height" className="block text-xs font-semibold text-slate-700 mb-1">
                Chiều cao (cm, tùy chọn)
              </label>
              <input
                id="prof-height"
                type="number"
                value={heightCm}
                onChange={(e) => setHeightCm(e.target.value)}
                placeholder="170"
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm font-mono-tabular"
              />
            </div>
            <div>
              <label htmlFor="prof-rel" className="block text-xs font-semibold text-slate-700 mb-1">
                Tình trạng (tùy chọn)
              </label>
              <input
                id="prof-rel"
                type="text"
                value={relationshipStatus}
                onChange={(e) => setRelationshipStatus(e.target.value)}
                placeholder="Độc thân"
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm"
              />
            </div>
          </div>
        </div>

        <div>
          <label htmlFor="prof-bio" className="block text-xs font-semibold text-slate-700 mb-1">
            Giới thiệu bản thân
          </label>
          <textarea
            id="prof-bio"
            rows={3}
            value={bio}
            onChange={(e) => setBio(e.target.value)}
            className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm"
          />
        </div>

        <div className="grid sm:grid-cols-2 gap-4">
          <div>
            <label htmlFor="prof-pq" className="block text-xs font-semibold text-slate-700 mb-1">
              Câu hỏi mở trên hồ sơ
            </label>
            <input
              id="prof-pq"
              type="text"
              value={promptQ}
              onChange={(e) => setPromptQ(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm"
            />
          </div>
          <div>
            <label htmlFor="prof-pa" className="block text-xs font-semibold text-slate-700 mb-1">
              Câu trả lời của bạn
            </label>
            <input
              id="prof-pa"
              type="text"
              value={promptA}
              onChange={(e) => setPromptA(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm"
            />
          </div>
        </div>

        <div>
          <span className="block text-xs font-semibold text-slate-700 mb-2">Thẻ sở thích</span>
          <div className="flex flex-wrap gap-2">
            {interestsCatalog.map((item) => {
              const active = selectedInterests.includes(item.slug);
              return (
                <motion.button
                  whileTap={{ scale: 0.94 }}
                  key={item.id}
                  type="button"
                  onClick={() =>
                    setSelectedInterests((prev) =>
                      prev.includes(item.slug)
                        ? prev.filter((s) => s !== item.slug)
                        : [...prev, item.slug].slice(0, 8),
                    )
                  }
                  className={`min-h-[36px] px-3 py-1.5 rounded-xl text-xs font-medium border transition-colors cursor-pointer ${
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

        <motion.button
          whileTap={{ scale: 0.985 }}
          type="submit"
          disabled={saving}
          className="min-h-[44px] px-6 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-sm font-semibold cursor-pointer disabled:opacity-60"
        >
          {saving ? 'Đang lưu...' : 'Lưu thay đổi hồ sơ'}
        </motion.button>
      </form>

      {/* Album Ảnh & Personality Test */}
      <div className="grid lg:grid-cols-2 gap-6">
        <section className="bg-white rounded-3xl border border-slate-200 p-6 space-y-4">
          <h2 className="font-display text-lg font-bold text-slate-900">Album ảnh cá nhân</h2>
          <div className="grid grid-cols-3 gap-3">
            {currentUser.photos.map((ph) => (
              <div
                key={ph.id}
                className="group relative aspect-[3/4] rounded-2xl overflow-hidden bg-slate-100"
              >
                <SafeImage
                  src={ph.url}
                  alt="Ảnh hồ sơ"
                  className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-105"
                />
                <button
                  type="button"
                  onClick={() => handleDeletePhoto(ph.id)}
                  aria-label="Xóa ảnh"
                  className="absolute top-2 right-2 p-1.5 rounded-lg bg-slate-900/70 text-white hover:bg-rose-600 cursor-pointer transition-colors"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
          <form onSubmit={handleAddPhoto} className="space-y-3 pt-2 border-t border-slate-100">
            <div>
              <label htmlFor="photo-url" className="block text-xs font-semibold text-slate-700 mb-1">
                Thêm ảnh (URL an toàn)
              </label>
              <input
                id="photo-url"
                type="text"
                value={newPhotoUrl}
                onChange={(e) => setNewPhotoUrl(e.target.value)}
                placeholder="https://... hoặc /src/assets/images/..."
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
              />
            </div>
            <div className="flex items-center gap-3">
              <select
                value={photoVisibility}
                onChange={(e) => setPhotoVisibility(e.target.value as 'public' | 'matches_only')}
                aria-label="Quyền xem ảnh"
                className="px-3 py-2 rounded-xl border border-slate-300 text-xs bg-white"
              >
                <option value="public">Công khai</option>
                <option value="matches_only">Chỉ người đã Match</option>
              </select>
              <motion.button
                whileTap={{ scale: 0.96 }}
                type="submit"
                className="min-h-[38px] px-4 py-2 rounded-xl bg-slate-900 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <ImagePlus className="w-4 h-4" />
                <span>Thêm vào album</span>
              </motion.button>
            </div>
          </form>
        </section>

        {/* Personality Quiz */}
        <section className="bg-white rounded-3xl border border-slate-200 p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-lg font-bold text-slate-900">
              Kiểm tra tính cách
            </h2>
            {currentUser.personality && (
              <span className="font-mono-tabular text-sm font-bold text-blue-600">
                {currentUser.personality.mbtiType}
              </span>
            )}
          </div>

          <div className="space-y-3 text-xs">
            <div>
              <label htmlFor="qz-energy" className="font-semibold text-slate-700 flex justify-between">
                <span>Mức độ hướng ngoại khi gặp bạn mới</span>
                <span className="font-mono-tabular">{quizEnergy}%</span>
              </label>
              <input
                id="qz-energy"
                type="range"
                min={10}
                max={100}
                value={quizEnergy}
                onChange={(e) => setQuizEnergy(Number(e.target.value))}
                className="w-full mt-1 accent-blue-600"
              />
            </div>

            <div>
              <label htmlFor="qz-open" className="font-semibold text-slate-700 flex justify-between">
                <span>Yêu thích trải nghiệm ý tưởng mới</span>
                <span className="font-mono-tabular">{quizOpenness}%</span>
              </label>
              <input
                id="qz-open"
                type="range"
                min={10}
                max={100}
                value={quizOpenness}
                onChange={(e) => setQuizOpenness(Number(e.target.value))}
                className="w-full mt-1 accent-blue-600"
              />
            </div>

            <div>
              <label htmlFor="qz-emp" className="font-semibold text-slate-700 flex justify-between">
                <span>Độ lắng nghe &amp; đồng cảm</span>
                <span className="font-mono-tabular">{quizEmpathy}%</span>
              </label>
              <input
                id="qz-emp"
                type="range"
                min={10}
                max={100}
                value={quizEmpathy}
                onChange={(e) => setQuizEmpathy(Number(e.target.value))}
                className="w-full mt-1 accent-blue-600"
              />
            </div>

            <div>
              <label htmlFor="qz-comm" className="block font-semibold text-slate-700 mb-1">
                Phong cách giao tiếp
              </label>
              <select
                id="qz-comm"
                value={quizComm}
                onChange={(e) => setQuizComm(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white"
              >
                <option value="Chân thành & dí dỏm">Chân thành &amp; dí dỏm</option>
                <option value="Tinh tế & giàu cảm xúc">Tinh tế &amp; giàu cảm xúc</option>
                <option value="Hòa đồng & hài hước">Hòa đồng &amp; hài hước</option>
                <option value="Rõ ràng & điềm tĩnh">Rõ ràng &amp; điềm tĩnh</option>
              </select>
            </div>
          </div>

          <motion.button
            whileTap={{ scale: 0.96 }}
            type="button"
            onClick={handleSavePersonality}
            className="min-h-[42px] px-5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Award className="w-4 h-4" />
            <span>Cập nhật kết quả tính cách</span>
          </motion.button>
        </section>
      </div>

      {/* Student Verification Section (Manual Admin Review Only) */}
      <section className="bg-white rounded-3xl border border-slate-200 p-6 space-y-5">
        <div className="flex items-start gap-3">
          <ShieldCheck className="w-6 h-6 text-sky-600 shrink-0 mt-0.5" />
          <div>
            <h2 className="font-display text-lg font-bold text-slate-900">
              Xác minh tư cách sinh viên (Verified Student)
            </h2>
            <p className="text-xs text-slate-600 mt-0.5">
              Tải lên ảnh thẻ sinh viên hoặc giấy xác nhận sinh viên hợp lệ. Quản trị viên sẽ kiểm
              tra thủ công và cấp huy hiệu Verified Student sau khi duyệt.
            </p>
          </div>
        </div>

        <form
          onSubmit={handleSubmitStudentCard}
          className="relative z-20 p-5 rounded-2xl bg-slate-50 border border-slate-200/80 space-y-4"
        >
          <LocationInstitutionPicker
            provinceId={verifProvinceId}
            institutionTypeId={verifTypeId}
            institutionId={verifInstitutionId}
            institutionName={verifUniversity}
            onChange={(next) => {
              setVerifProvinceId(next.provinceId);
              setVerifTypeId(next.institutionTypeId);
              setVerifInstitutionId(next.institutionId);
              setVerifUniversity(next.institutionName);
            }}
            requiredProvince
            requiredInstitution
            isAuthenticated
            showTypeFilter={false}
            compact
            provinceLabel="Tỉnh / Thành phố của trường"
            schoolLabel="Trường đang theo học"
            testIdPrefix="verif-loc"
          />

          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="verif-method" className="block text-xs font-semibold text-slate-700 mb-1">
                Loại giấy tờ
              </label>
              <select
                id="verif-method"
                value={verifMethod}
                onChange={(e) =>
                  setVerifMethod(e.target.value as 'student_card' | 'student_document')
                }
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white"
              >
                <option value="student_card">Thẻ sinh viên</option>
                <option value="student_document">Giấy xác nhận sinh viên</option>
              </select>
            </div>

            <div>
              <label htmlFor="verif-code" className="block text-xs font-semibold text-slate-700 mb-1">
                Mã số sinh viên
              </label>
              <input
                id="verif-code"
                type="text"
                required
                value={studentCode}
                onChange={(e) => setStudentCode(e.target.value)}
                placeholder="Ví dụ: 21520123"
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white font-mono-tabular"
              />
            </div>
          </div>

          <div className="grid sm:grid-cols-2 gap-4 items-start">
            <div>
              <label htmlFor="verif-file" className="block text-xs font-semibold text-slate-700 mb-1">
                Tải ảnh thẻ / giấy tờ (tối đa 1.2MB)
              </label>
              <input
                id="verif-file"
                type="file"
                accept="image/*"
                onChange={(e) => handleDocumentFileSelect(e.target.files)}
                className="w-full text-xs text-slate-600 file:mr-3 file:py-2 file:px-3 file:rounded-xl file:border-0 file:text-xs file:font-semibold file:bg-slate-900 file:text-white hover:file:bg-slate-800 cursor-pointer"
              />
            </div>

            <div>
              <label htmlFor="verif-doc-url" className="block text-xs font-semibold text-slate-700 mb-1">
                Hoặc dán liên kết ảnh giấy tờ (HTTPS)
              </label>
              <input
                id="verif-doc-url"
                type="text"
                value={documentUrl}
                onChange={(e) => setDocumentUrl(e.target.value)}
                placeholder="https://..."
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white"
              />
            </div>
          </div>

          {documentUrl && (
            <div className="flex items-center gap-3 p-3 rounded-xl bg-white border border-slate-200">
              <img
                src={documentUrl}
                alt="Xem trước giấy tờ xác minh"
                className="w-16 h-12 rounded-lg object-cover border border-slate-200"
              />
              <span className="text-xs text-slate-600 flex-1 truncate">
                Đã đính kèm tài liệu xác minh sẵn sàng gửi duyệt.
              </span>
            </div>
          )}

          <motion.button
            whileTap={{ scale: 0.985 }}
            type="submit"
            disabled={submittingVerif}
            className="min-h-[42px] px-5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold cursor-pointer disabled:opacity-60"
          >
            {submittingVerif ? 'Đang gửi hồ sơ...' : 'Gửi hồ sơ xác minh cho Admin'}
          </motion.button>

          {currentUser.studentVerifications.length > 0 && (
            <div className="pt-3 border-t border-slate-200 space-y-1.5">
              <p className="text-xs font-semibold text-slate-700">Lịch sử gửi xác minh:</p>
              {currentUser.studentVerifications.map((v) => (
                <p key={v.id} className="text-xs text-slate-600">
                  {v.method === 'student_document' ? 'Giấy xác nhận SV' : 'Thẻ sinh viên'} ·{' '}
                  {v.university} ({v.studentCode || 'Không có MSSV'}) · Trạng thái:{' '}
                  <span className="font-semibold text-slate-900">{v.status}</span>
                  {v.reviewNote ? ` · Ghi chú: ${v.reviewNote}` : ''}
                </p>
              ))}
            </div>
          )}
        </form>
      </section>
    </div>
  );
}
