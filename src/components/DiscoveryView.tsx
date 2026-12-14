import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Ban,
  CheckCircle2,
  Compass,
  Flag,
  Heart,
  MapPin,
  MessageCircle,
  RefreshCw,
  SlidersHorizontal,
  Sparkles,
  X,
} from 'lucide-react';
import {
  AnimatePresence,
  motion,
  useMotionValue,
  useReducedMotion,
  useTransform,
  type PanInfo,
} from 'motion/react';
import { apiRequest } from '../lib/api.ts';
import {
  CONNECTION_GOAL_LABELS,
  type CompatibilityInsight,
  type DiscoveryCandidate,
  type InterestItem,
  type UserBundle,
} from '../types/app.ts';
import { LocationInstitutionPicker } from './LocationInstitutionPicker.tsx';
import {
  FadeIn,
  MatchConfetti,
  ModalTransition,
  MOTION_EASE,
  ScaleIn,
  SkeletonBlock,
} from './MotionPrimitives.tsx';
import { SafeImage } from './SafeImage.tsx';

interface DiscoveryViewProps {
  currentUser: UserBundle;
  interestsCatalog: InterestItem[];
  onOpenChat: (conversationId: number) => void;
}

interface DraggableSwipeCardProps {
  candidate: DiscoveryCandidate;
  activePhotoIdx: number;
  onSelectPhoto: (idx: number) => void;
  onSwipe: (candidate: DiscoveryCandidate, action: 'like' | 'pass') => void;
  isSwiping: boolean;
  exitAction: 'like' | 'pass' | null;
}

function DraggableSwipeCard({
  candidate,
  activePhotoIdx,
  onSelectPhoto,
  onSwipe,
  isSwiping,
  exitAction,
}: DraggableSwipeCardProps) {
  const prefersReduced = useReducedMotion();
  const x = useMotionValue(0);
  const rotate = useTransform(x, [-190, 190], [-9, 9]);
  const likeOpacity = useTransform(x, [25, 115], [0, 1]);
  const passOpacity = useTransform(x, [-115, -25], [1, 0]);

  function handleDragEnd(_event: MouseEvent | TouchEvent | PointerEvent, info: PanInfo) {
    if (isSwiping) return;
    if (info.offset.x > 105 || info.velocity.x > 480) {
      onSwipe(candidate, 'like');
    } else if (info.offset.x < -105 || info.velocity.x < -480) {
      onSwipe(candidate, 'pass');
    }
  }

  return (
    <motion.div
      key={candidate.userId}
      style={prefersReduced ? undefined : { x, rotate }}
      drag={prefersReduced || isSwiping ? false : 'x'}
      dragConstraints={{ left: 0, right: 0 }}
      dragElastic={0.5}
      onDragEnd={handleDragEnd}
      initial={prefersReduced ? { opacity: 1 } : { opacity: 0, scale: 0.96, y: 12 }}
      animate={{ opacity: 1, scale: 1, y: 0, x: 0 }}
      exit={
        prefersReduced
          ? { opacity: 0 }
          : {
              opacity: 0,
              x: exitAction === 'like' ? 280 : exitAction === 'pass' ? -280 : 0,
              rotate: exitAction === 'like' ? 10 : exitAction === 'pass' ? -10 : 0,
              transition: { duration: 0.22, ease: MOTION_EASE },
            }
      }
      transition={{ duration: prefersReduced ? 0 : 0.26, ease: MOTION_EASE }}
      className="lg:col-span-5 bg-white rounded-3xl border border-slate-200 overflow-hidden shadow-sm select-none touch-pan-y"
    >
      <div className="relative aspect-[3/4] bg-slate-100">
        <SafeImage
          src={candidate.photos[activePhotoIdx]?.url ?? candidate.photos[0]?.url ?? null}
          alt={`Ảnh đại diện của ${candidate.displayName}`}
          fallbackLabel={candidate.displayName}
          className="w-full h-full object-cover pointer-events-none"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-slate-950/85 via-slate-950/20 to-transparent pointer-events-none" />

        {/* Live drag stamps */}
        {!prefersReduced && (
          <>
            <motion.div
              style={{ opacity: likeOpacity }}
              className="pointer-events-none absolute top-7 left-5 px-3.5 py-1.5 rounded-xl border-2 border-emerald-400 bg-emerald-500/20 backdrop-blur-sm text-emerald-100 font-display font-extrabold text-sm tracking-wider -rotate-12"
            >
              THÍCH
            </motion.div>
            <motion.div
              style={{ opacity: passOpacity }}
              className="pointer-events-none absolute top-7 right-5 px-3.5 py-1.5 rounded-xl border-2 border-rose-400 bg-rose-500/20 backdrop-blur-sm text-rose-100 font-display font-extrabold text-sm tracking-wider rotate-12"
            >
              BỎ QUA
            </motion.div>
          </>
        )}

        {candidate.photos.length > 1 && (
          <div className="absolute top-3 left-3 right-3 flex gap-1.5 z-10">
            {candidate.photos.map((ph, idx) => (
              <button
                key={ph.id}
                type="button"
                aria-label={`Xem ảnh ${idx + 1}`}
                onClick={() => onSelectPhoto(idx)}
                className={`h-1.5 flex-1 rounded-full cursor-pointer transition-colors ${
                  idx === activePhotoIdx ? 'bg-white' : 'bg-white/40'
                }`}
              />
            ))}
          </div>
        )}

        <div className="absolute bottom-0 left-0 right-0 p-5 text-white pointer-events-none">
          <div className="flex items-center gap-2 mb-1">
            <h2 className="font-display text-2xl font-bold">
              {candidate.displayName},{' '}
              <span className="font-mono-tabular">{candidate.age}</span>
            </h2>
            {candidate.verifiedStudent && (
              <CheckCircle2
                className="w-5 h-5 text-sky-400 shrink-0"
                aria-label="Đã xác minh sinh viên"
              />
            )}
          </div>

          <p className="text-sm text-slate-200">
            {candidate.university} · {candidate.major}
          </p>
          <p className="text-xs text-slate-300 mt-1 flex items-center gap-1.5">
            <MapPin className="w-3.5 h-3.5" />
            <span>
              {candidate.city}
              {candidate.approxDistanceKm != null
                ? ` · Cách bạn ~${candidate.approxDistanceKm} km`
                : ''}
              {' · '}
              {CONNECTION_GOAL_LABELS[candidate.connectionGoal] ?? candidate.connectionGoal}
            </span>
          </p>
        </div>
      </div>

      {/* Swipe Actions */}
      <div className="p-4 flex items-center justify-between gap-3 bg-white">
        <motion.button
          whileHover={prefersReduced ? undefined : { scale: 1.02 }}
          whileTap={prefersReduced ? undefined : { scale: 0.94 }}
          type="button"
          disabled={isSwiping}
          onClick={() => onSwipe(candidate, 'pass')}
          aria-label={`Bỏ qua ${candidate.displayName}`}
          className="flex-1 min-h-[48px] py-2.5 px-4 rounded-2xl border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-60"
        >
          <X className="w-5 h-5" />
          <span>Bỏ qua</span>
        </motion.button>

        <motion.button
          whileHover={prefersReduced ? undefined : { scale: 1.02 }}
          whileTap={prefersReduced ? undefined : { scale: 0.94 }}
          type="button"
          disabled={isSwiping}
          onClick={() => onSwipe(candidate, 'like')}
          aria-label={`Thích ${candidate.displayName}`}
          className="flex-1 min-h-[48px] py-2.5 px-4 rounded-2xl bg-rose-600 hover:bg-rose-700 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-60"
        >
          <Heart className="w-5 h-5" />
          <span>Thích</span>
        </motion.button>
      </div>
    </motion.div>
  );
}

export function DiscoveryView({
  currentUser,
  interestsCatalog,
  onOpenChat,
}: DiscoveryViewProps) {
  const prefersReduced = useReducedMotion();
  const [candidates, setCandidates] = useState<DiscoveryCandidate[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [showFilters, setShowFilters] = useState(false);

  // Cascading Location + Institution Filters
  const [provinceId, setProvinceId] = useState<number | null>(null);
  const [institutionTypeId, setInstitutionTypeId] = useState<number | null>(null);
  const [institutionId, setInstitutionId] = useState<number | null>(null);
  const [universityName, setUniversityName] = useState('');
  const [major, setMajor] = useState('');
  const [goal, setGoal] = useState('all');
  const [gender, setGender] = useState('all');
  const [sameUniversityOnly, setSameUniversityOnly] = useState(false);
  const [sameMajorOnly, setSameMajorOnly] = useState(false);
  const [verifiedOnly, setVerifiedOnly] = useState(false);
  const [interestSlug, setInterestSlug] = useState('');
  const [maxDistanceKm, setMaxDistanceKm] = useState<number>(0);

  // Single-submit swipe guard
  const isSwipingRef = useRef(false);
  const [isSwiping, setIsSwiping] = useState(false);
  const [exitAction, setExitAction] = useState<'like' | 'pass' | null>(null);

  // Profile detail & Compatibility insight
  const [detailCandidate, setDetailCandidate] = useState<DiscoveryCandidate | null>(null);
  const [compatInsight, setCompatInsight] = useState<CompatibilityInsight | null>(null);
  const [insightLoading, setInsightLoading] = useState(false);
  const [insightError, setInsightError] = useState<string | null>(null);
  const [activePhotoIdx, setActivePhotoIdx] = useState(0);

  // Match celebration modal
  const [matchModal, setMatchModal] = useState<{
    conversationId: number;
    displayName: string;
    university: string;
    photoUrl: string | null;
  } | null>(null);

  // Report modal
  const [reportTarget, setReportTarget] = useState<DiscoveryCandidate | null>(null);
  const [reportReason, setReportReason] = useState('Tài khoản giả mạo / Spam');
  const [reportDetails, setReportDetails] = useState('');
  const [safetyMsg, setSafetyMsg] = useState<string | null>(null);

  const fetchCandidates = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (provinceId) params.set('provinceId', String(provinceId));
      if (institutionTypeId) params.set('institutionTypeId', String(institutionTypeId));
      if (institutionId) params.set('institutionId', String(institutionId));
      if (major.trim()) params.set('major', major.trim());
      if (goal !== 'all') params.set('goal', goal);
      if (gender !== 'all') params.set('gender', gender);
      if (sameUniversityOnly) params.set('sameUniversityOnly', 'true');
      if (sameMajorOnly) params.set('sameMajorOnly', 'true');
      if (verifiedOnly) params.set('verifiedOnly', 'true');
      if (interestSlug) params.set('interestSlug', interestSlug);
      if (maxDistanceKm > 0) params.set('maxDistanceKm', String(maxDistanceKm));

      const data = await apiRequest<{ candidates: DiscoveryCandidate[] }>(
        `/api/discovery?${params.toString()}`,
      );
      setCandidates(data.candidates);
      setActivePhotoIdx(0);
      setCompatInsight(null);
      setInsightError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể tải danh sách khám phá.');
    } finally {
      setLoading(false);
    }
  }, [
    provinceId,
    institutionTypeId,
    institutionId,
    major,
    goal,
    gender,
    sameUniversityOnly,
    sameMajorOnly,
    verifiedOnly,
    interestSlug,
    maxDistanceKm,
  ]);

  useEffect(() => {
    fetchCandidates();
  }, [fetchCandidates]);

  const activeCandidate = candidates[0] ?? null;

  async function handleSwipe(candidate: DiscoveryCandidate, action: 'like' | 'pass') {
    if (isSwipingRef.current) return;
    isSwipingRef.current = true;
    setIsSwiping(true);
    setExitAction(action);

    setCandidates((prev) => prev.filter((c) => c.userId !== candidate.userId));
    setDetailCandidate(null);
    setCompatInsight(null);
    setActivePhotoIdx(0);

    try {
      const result = await apiRequest<{
        matched: boolean;
        conversationId?: number;
        matchedProfile?: {
          displayName: string;
          university: string;
          photoUrl: string | null;
        };
      }>('/api/discovery/swipe', {
        method: 'POST',
        body: JSON.stringify({
          toUserId: candidate.userId,
          action,
          goalContext: candidate.connectionGoal,
        }),
      });

      if (result.matched && result.conversationId && result.matchedProfile) {
        setMatchModal({
          conversationId: result.conversationId,
          displayName: result.matchedProfile.displayName,
          university: result.matchedProfile.university,
          photoUrl: result.matchedProfile.photoUrl,
        });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể xử lý thao tác.');
    } finally {
      isSwipingRef.current = false;
      setIsSwiping(false);
    }
  }

  async function handleAnalyzeCompatibility(candidate: DiscoveryCandidate) {
    setInsightLoading(true);
    setInsightError(null);
    try {
      const data = await apiRequest<{ insight: CompatibilityInsight }>('/api/matching/compatibility', {
        method: 'POST',
        body: JSON.stringify({ targetUserId: candidate.userId }),
      });
      setCompatInsight(data.insight);
    } catch (err) {
      setInsightError(err instanceof Error ? err.message : 'Không thể phân tích độ tương thích.');
    } finally {
      setInsightLoading(false);
    }
  }

  async function handleResetPasses() {
    await apiRequest('/api/discovery/reset-passes', { method: 'POST' });
    fetchCandidates();
  }

  async function handleBlock(candidate: DiscoveryCandidate) {
    await apiRequest('/api/safety/block', {
      method: 'POST',
      body: JSON.stringify({ blockedUserId: candidate.userId, reason: 'Người dùng tự chặn' }),
    });
    setCandidates((prev) => prev.filter((c) => c.userId !== candidate.userId));
    setDetailCandidate(null);
    setSafetyMsg(`Đã chặn ${candidate.displayName}. Họ sẽ không còn thấy bạn.`);
  }

  async function handleReportSubmit() {
    if (!reportTarget) return;
    await apiRequest('/api/safety/report', {
      method: 'POST',
      body: JSON.stringify({
        reportedUserId: reportTarget.userId,
        reason: reportReason,
        details: reportDetails,
      }),
    });
    setSafetyMsg(`Đã gửi báo cáo về ${reportTarget.displayName} tới đội ngũ kiểm duyệt.`);
    setReportTarget(null);
    setReportDetails('');
  }

  const isMinor = currentUser.profile?.ageGroup === '16_17';

  return (
    <div className="space-y-6">
      {/* Header & Filter Bar */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900">Khám phá kết nối</h1>
          <p className="text-sm text-slate-600 mt-0.5">
            {isMinor
              ? 'Chế độ 16–17 An toàn: Chỉ hiển thị bạn học & kết bạn cùng nhóm tuổi.'
              : 'Kéo thẻ hoặc bấm Like để mở kết nối hai chiều.'}
          </p>
        </div>

        <motion.button
          whileTap={{ scale: 0.97 }}
          type="button"
          onClick={() => setShowFilters((v) => !v)}
          className="min-h-[42px] px-4 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-sm font-semibold inline-flex items-center gap-2 cursor-pointer whitespace-nowrap"
        >
          <SlidersHorizontal className="w-4 h-4" />
          <span>{showFilters ? 'Ẩn bộ lọc' : 'Bộ lọc tìm kiếm'}</span>
        </motion.button>
      </div>

      {safetyMsg && (
        <FadeIn className="p-3.5 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-sm flex items-center justify-between">
          <span>{safetyMsg}</span>
          <button
            type="button"
            onClick={() => setSafetyMsg(null)}
            className="text-xs font-semibold underline cursor-pointer"
          >
            Đóng
          </button>
        </FadeIn>
      )}

      <AnimatePresence>
        {showFilters && (
          <motion.section
            initial={prefersReduced ? { opacity: 1 } : { opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={prefersReduced ? { opacity: 0 } : { opacity: 0, y: -6 }}
            transition={{ duration: prefersReduced ? 0 : 0.2, ease: MOTION_EASE }}
            aria-label="Bộ lọc tìm kiếm"
            className="relative z-30 bg-white rounded-2xl border border-slate-200 p-5 space-y-4"
          >
            <LocationInstitutionPicker
              provinceId={provinceId}
              institutionTypeId={institutionTypeId}
              institutionId={institutionId}
              institutionName={universityName}
              onChange={(next) => {
                setProvinceId(next.provinceId);
                setInstitutionTypeId(next.institutionTypeId);
                setInstitutionId(next.institutionId);
                setUniversityName(next.institutionName);
              }}
              clearableProvince
              compact
              showTypeFilter
              allowSuggestSchool={false}
              provinceLabel="Lọc theo Tỉnh / Thành phố"
              schoolLabel="Lọc theo Trường học"
              testIdPrefix="disc-loc"
            />

            <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4 pt-2 border-t border-slate-100">
              <div>
                <label htmlFor="flt-goal" className="block text-xs font-semibold text-slate-700 mb-1">
                  Mục tiêu kết nối
                </label>
                <select
                  id="flt-goal"
                  value={goal}
                  onChange={(e) => setGoal(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white"
                >
                  <option value="all">Tất cả mục tiêu</option>
                  {Object.entries(CONNECTION_GOAL_LABELS).map(([k, lbl]) => {
                    if (isMinor && k === 'dating') return null;
                    return (
                      <option key={k} value={k}>
                        {lbl}
                      </option>
                    );
                  })}
                </select>
              </div>

              <div>
                <label htmlFor="flt-gender" className="block text-xs font-semibold text-slate-700 mb-1">
                  Giới tính
                </label>
                <select
                  id="flt-gender"
                  value={gender}
                  onChange={(e) => setGender(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white"
                >
                  <option value="all">Tất cả</option>
                  <option value="Nam">Nam</option>
                  <option value="Nữ">Nữ</option>
                  <option value="Phi nhị nguyên">Phi nhị nguyên</option>
                </select>
              </div>

              <div>
                <label htmlFor="flt-major" className="block text-xs font-semibold text-slate-700 mb-1">
                  Ngành học
                </label>
                <input
                  id="flt-major"
                  type="text"
                  value={major}
                  onChange={(e) => setMajor(e.target.value)}
                  placeholder="Ví dụ: Khoa học Máy tính"
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                />
              </div>

              <div>
                <label htmlFor="flt-interest" className="block text-xs font-semibold text-slate-700 mb-1">
                  Sở thích
                </label>
                <select
                  id="flt-interest"
                  value={interestSlug}
                  onChange={(e) => setInterestSlug(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white"
                >
                  <option value="">Bất kỳ</option>
                  {interestsCatalog.map((i) => (
                    <option key={i.id} value={i.slug}>
                      {i.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="flt-dist" className="block text-xs font-semibold text-slate-700 mb-1">
                  Khoảng cách tối đa ({maxDistanceKm === 0 ? 'Không giới hạn' : `${maxDistanceKm} km`})
                </label>
                <input
                  id="flt-dist"
                  type="range"
                  min={0}
                  max={100}
                  step={10}
                  value={maxDistanceKm}
                  onChange={(e) => setMaxDistanceKm(Number(e.target.value))}
                  className="w-full mt-2 accent-rose-600"
                />
              </div>

              <div className="sm:col-span-2 lg:col-span-3 flex flex-wrap items-center gap-x-5 gap-y-2 text-xs font-medium text-slate-700 pt-2">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={sameUniversityOnly}
                    onChange={(e) => setSameUniversityOnly(e.target.checked)}
                  />
                  <span>Chỉ cùng trường với mình</span>
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={sameMajorOnly}
                    onChange={(e) => setSameMajorOnly(e.target.checked)}
                  />
                  <span>Chỉ cùng ngành học</span>
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={verifiedOnly}
                    onChange={(e) => setVerifiedOnly(e.target.checked)}
                  />
                  <span>Chỉ hồ sơ Verified Student</span>
                </label>
              </div>
            </div>
          </motion.section>
        )}
      </AnimatePresence>

      {error && (
        <div className="p-4 rounded-2xl bg-rose-50 border border-rose-200 text-rose-800 text-sm">
          {error}
        </div>
      )}

      {loading ? (
        <div className="grid lg:grid-cols-12 gap-6">
          <SkeletonBlock className="lg:col-span-5 h-[480px] rounded-3xl" />
          <SkeletonBlock className="lg:col-span-7 h-[480px] rounded-3xl" />
        </div>
      ) : !activeCandidate ? (
        <ScaleIn className="bg-white rounded-3xl border border-slate-200 p-10 text-center max-w-xl mx-auto">
          <div className="w-12 h-12 rounded-2xl bg-slate-100 text-slate-500 flex items-center justify-center mx-auto mb-3">
            <Compass className="w-6 h-6" />
          </div>
          <p className="font-display text-xl font-bold text-slate-900 mb-2">
            Chưa có hồ sơ phù hợp. Hãy quay lại sau khi có thêm thành viên.
          </p>
          <p className="text-sm text-slate-600 mb-6">
            Bạn có thể điều chỉnh bộ lọc tỉnh/thành phố, trường học hoặc làm mới các hồ sơ từng bỏ qua.
          </p>
          <motion.button
            whileTap={{ scale: 0.96 }}
            type="button"
            onClick={handleResetPasses}
            className="min-h-[44px] px-5 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold inline-flex items-center gap-2 cursor-pointer"
          >
            <RefreshCw className="w-4 h-4" />
            <span>Làm mới danh sách gợi ý</span>
          </motion.button>
        </ScaleIn>
      ) : (
        <div className="grid lg:grid-cols-12 gap-6 items-start">
          {/* Left Card: Interactive Draggable Swipe Card */}
          <AnimatePresence mode="wait">
            <DraggableSwipeCard
              key={activeCandidate.userId}
              candidate={activeCandidate}
              activePhotoIdx={activePhotoIdx}
              onSelectPhoto={setActivePhotoIdx}
              onSwipe={handleSwipe}
              isSwiping={isSwiping}
              exitAction={exitAction}
            />
          </AnimatePresence>

          {/* Right Panel: Hinge-style Prompts, Compatibility & Safety */}
          <FadeIn
            key={`panel-${activeCandidate.userId}`}
            y={8}
            className="lg:col-span-7 bg-white rounded-3xl border border-slate-200 p-6 sm:p-7 space-y-6"
          >
            <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-100">
              <div>
                <p className="text-xs font-medium text-slate-500">Độ tương thích gợi ý</p>
                <p className="font-display text-2xl font-bold text-slate-900">
                  <span className="font-mono-tabular">{activeCandidate.compatibility.score}%</span>{' '}
                  phù hợp
                </p>
              </div>

              <div className="flex items-center gap-2">
                <motion.button
                  whileTap={{ scale: 0.97 }}
                  type="button"
                  onClick={() => handleAnalyzeCompatibility(activeCandidate)}
                  disabled={insightLoading}
                  className="min-h-[40px] px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap disabled:opacity-60"
                >
                  <Sparkles className="w-4 h-4" />
                  <span>
                    {insightLoading
                      ? 'Đang phân tích...'
                      : 'Phân tích tương thích & Gợi ý bắt chuyện'}
                  </span>
                </motion.button>
                <button
                  type="button"
                  onClick={() => setDetailCandidate(activeCandidate)}
                  className="min-h-[40px] px-3.5 py-2 rounded-xl border border-slate-300 hover:bg-slate-50 text-slate-700 text-xs font-semibold cursor-pointer whitespace-nowrap"
                >
                  Xem đầy đủ
                </button>
              </div>
            </div>

            {/* Bio */}
            <div>
              <h3 className="text-sm font-bold text-slate-900 mb-1.5">Giới thiệu</h3>
              <p className="text-sm text-slate-700 leading-relaxed">
                {activeCandidate.bio || 'Sinh viên đang tìm kiếm kết nối chất lượng trên StudentConnect.'}
              </p>
            </div>

            {/* Metadata strip */}
            <div className="text-xs text-slate-600 flex flex-wrap items-center gap-x-2 gap-y-1">
              <span>Giới tính: {activeCandidate.gender}</span>
              <span aria-hidden="true">·</span>
              <span>
                Tính cách: {activeCandidate.personality?.mbtiType ?? 'Đang cập nhật'}
              </span>
              {activeCandidate.heightCm && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>Chiều cao: {activeCandidate.heightCm} cm</span>
                </>
              )}
              {activeCandidate.relationshipStatus && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>{activeCandidate.relationshipStatus}</span>
                </>
              )}
            </div>

            {/* Shared Interests & Reasons */}
            <div className="space-y-2">
              <h3 className="text-sm font-bold text-slate-900">Điểm chung nổi bật</h3>
              <p className="text-sm text-slate-600">
                {activeCandidate.compatibility.reasons.join(' · ')}
              </p>
              <p className="text-xs text-slate-500">
                Sở thích:{' '}
                {activeCandidate.interests.map((i) => i.label).join(' · ') || 'Chưa cập nhật'}
              </p>
            </div>

            {/* Hinge-style Open Prompts */}
            {activeCandidate.promptsJson.length > 0 && (
              <div className="space-y-3 pt-2 border-t border-slate-100">
                <h3 className="text-sm font-bold text-slate-900">Câu chuyện cá nhân</h3>
                {activeCandidate.promptsJson.map((prompt, idx) => (
                  <div key={idx} className="p-4 rounded-2xl bg-slate-50">
                    <p className="text-xs font-semibold text-rose-600 mb-1">{prompt.question}</p>
                    <p className="text-sm text-slate-800">{prompt.answer}</p>
                  </div>
                ))}
              </div>
            )}

            {/* Compatibility & Icebreaker Insight Box */}
            {insightError && (
              <div className="p-3.5 rounded-2xl bg-amber-50 border border-amber-200 text-amber-900 text-xs">
                {insightError}
              </div>
            )}

            <AnimatePresence>
              {compatInsight && (
                <motion.div
                  initial={prefersReduced ? { opacity: 1 } : { opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: prefersReduced ? 0 : 0.22, ease: MOTION_EASE }}
                  className="p-4 rounded-2xl bg-blue-50/70 border border-blue-200 space-y-3"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-blue-900 inline-flex items-center gap-1.5">
                      <Sparkles className="w-4 h-4 text-blue-600" />
                      <span>Phân tích 8 tiêu chí tương thích</span>
                    </span>
                    <span className="font-mono-tabular text-xs font-bold text-blue-700">
                      {compatInsight.score}%
                    </span>
                  </div>
                  <p className="text-sm text-slate-800">{compatInsight.summary}</p>
                  {compatInsight.breakdown && compatInsight.breakdown.length > 0 && (
                    <div className="grid sm:grid-cols-2 gap-2 pt-1">
                      {compatInsight.breakdown.map((b) => (
                        <div key={b.key} className="bg-white/80 rounded-xl px-3 py-2 text-xs">
                          <div className="flex items-center justify-between font-semibold text-slate-800">
                            <span>
                              {b.label} ({b.weightPercent}%)
                            </span>
                            <span className="font-mono-tabular text-blue-700">{b.similarityScore}%</span>
                          </div>
                          <p className="text-[11px] text-slate-500 mt-0.5">{b.note}</p>
                        </div>
                      ))}
                    </div>
                  )}
                  {compatInsight.icebreakers.length > 0 && (
                    <div>
                      <p className="text-xs font-semibold text-slate-700 mb-1">
                        Gợi ý câu mở đầu trò chuyện:
                      </p>
                      <ul className="space-y-1 text-xs text-slate-700 list-disc pl-4">
                        {compatInsight.icebreakers.map((line, i) => (
                          <li key={i}>{line}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                  <p className="text-[11px] text-slate-500">{compatInsight.disclaimer}</p>
                </motion.div>
              )}
            </AnimatePresence>

            {/* Safety Actions */}
            <div className="pt-3 border-t border-slate-100 flex items-center justify-end gap-4 text-xs">
              <button
                type="button"
                onClick={() => setReportTarget(activeCandidate)}
                className="inline-flex items-center gap-1.5 text-slate-500 hover:text-rose-600 cursor-pointer"
              >
                <Flag className="w-3.5 h-3.5" />
                <span>Báo cáo</span>
              </button>
              <button
                type="button"
                onClick={() => handleBlock(activeCandidate)}
                className="inline-flex items-center gap-1.5 text-slate-500 hover:text-slate-900 cursor-pointer"
              >
                <Ban className="w-3.5 h-3.5" />
                <span>Chặn hồ sơ</span>
              </button>
            </div>
          </FadeIn>
        </div>
      )}

      {/* Detailed Profile Modal */}
      <ModalTransition
        open={Boolean(detailCandidate)}
        onClose={() => setDetailCandidate(null)}
        ariaLabel="Chi tiết hồ sơ"
        panelClassName="w-full max-w-2xl bg-white rounded-3xl border border-slate-200 shadow-xl p-6 max-h-[90vh] overflow-y-auto space-y-5 relative"
      >
        {detailCandidate && (
          <>
            <button
              type="button"
              onClick={() => setDetailCandidate(null)}
              aria-label="Đóng chi tiết hồ sơ"
              className="absolute top-4 right-4 min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>

            <h2 className="font-display text-2xl font-bold text-slate-900">
              {detailCandidate.displayName}, {detailCandidate.age}
            </h2>
            <p className="text-sm text-slate-600">
              {detailCandidate.university} · {detailCandidate.major} · {detailCandidate.city}
            </p>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              {detailCandidate.photos.map((ph) => (
                <div key={ph.id} className="aspect-[3/4] rounded-2xl overflow-hidden bg-slate-100">
                  <SafeImage
                    src={ph.url}
                    alt={detailCandidate.displayName}
                    className="w-full h-full object-cover"
                  />
                </div>
              ))}
            </div>

            <p className="text-sm text-slate-700 leading-relaxed">{detailCandidate.bio}</p>

            <div className="text-xs text-slate-600 space-y-1">
              <p>
                <span className="font-semibold text-slate-800">Nhịp sinh hoạt:</span>{' '}
                {detailCandidate.lifestyleJson?.sleepSchedule || 'Linh hoạt'}
              </p>
              <p>
                <span className="font-semibold text-slate-800">Phong cách học tập:</span>{' '}
                {detailCandidate.lifestyleJson?.studyStyle || 'Linh hoạt'}
              </p>
              <p>
                <span className="font-semibold text-slate-800">Giao tiếp:</span>{' '}
                {detailCandidate.lifestyleJson?.communicationStyle || 'Thân thiện'}
              </p>
            </div>

            <div className="flex gap-3 pt-2">
              <button
                type="button"
                disabled={isSwiping}
                onClick={() => handleSwipe(detailCandidate, 'pass')}
                className="flex-1 min-h-[44px] rounded-xl border border-slate-300 font-semibold text-sm cursor-pointer disabled:opacity-60"
              >
                Bỏ qua
              </button>
              <button
                type="button"
                disabled={isSwiping}
                onClick={() => handleSwipe(detailCandidate, 'like')}
                className="flex-1 min-h-[44px] rounded-xl bg-rose-600 text-white font-semibold text-sm cursor-pointer disabled:opacity-60"
              >
                Thích hồ sơ
              </button>
            </div>
          </>
        )}
      </ModalTransition>

      {/* Bidirectional Match Celebration Modal */}
      <ModalTransition
        open={Boolean(matchModal)}
        onClose={() => setMatchModal(null)}
        ariaLabel="Chúc mừng Match hai chiều"
        panelClassName="relative w-full max-w-md bg-white rounded-3xl border border-slate-200 p-7 text-center space-y-4 shadow-2xl overflow-hidden"
      >
        {matchModal && (
          <>
            <MatchConfetti />
            <div className="relative z-10 flex items-center justify-center -space-x-3 pt-2">
              <motion.div
                initial={prefersReduced ? { opacity: 1 } : { x: -30, opacity: 0, scale: 0.85 }}
                animate={{ x: 0, opacity: 1, scale: 1 }}
                transition={{ duration: prefersReduced ? 0 : 0.32, ease: MOTION_EASE }}
                className="w-20 h-20 rounded-full overflow-hidden border-4 border-white shadow-md bg-slate-100"
              >
                <SafeImage
                  src={currentUser.photos[0]?.url ?? null}
                  alt={currentUser.profile?.displayName ?? 'Bạn'}
                  fallbackLabel={currentUser.profile?.displayName ?? 'Bạn'}
                  className="w-full h-full object-cover"
                />
              </motion.div>
              <motion.div
                initial={prefersReduced ? { opacity: 1 } : { scale: 0 }}
                animate={{ scale: 1 }}
                transition={{ duration: prefersReduced ? 0 : 0.25, delay: 0.14, ease: MOTION_EASE }}
                className="w-9 h-9 rounded-full bg-rose-600 text-white flex items-center justify-center shadow-md z-10 border-2 border-white"
              >
                <Heart className="w-4 h-4 fill-current" />
              </motion.div>
              <motion.div
                initial={prefersReduced ? { opacity: 1 } : { x: 30, opacity: 0, scale: 0.85 }}
                animate={{ x: 0, opacity: 1, scale: 1 }}
                transition={{ duration: prefersReduced ? 0 : 0.32, ease: MOTION_EASE }}
                className="w-20 h-20 rounded-full overflow-hidden border-4 border-rose-500 shadow-md bg-slate-100"
              >
                <SafeImage
                  src={matchModal.photoUrl}
                  alt={matchModal.displayName}
                  fallbackLabel={matchModal.displayName}
                  className="w-full h-full object-cover"
                />
              </motion.div>
            </div>

            <p className="relative z-10 text-xs font-bold uppercase tracking-wider text-rose-600">
              It&apos;s a Match · Kết nối hai chiều thành công
            </p>
            <h2 className="relative z-10 font-display text-2xl font-extrabold text-slate-900">
              Bạn và {matchModal.displayName} đã Match!
            </h2>
            <p className="relative z-10 text-sm text-slate-600">
              {matchModal.university} · Quyền nhắn tin riêng đã được mở khóa cho hai bạn.
            </p>
            <div className="relative z-10 flex gap-3 pt-2">
              <button
                type="button"
                onClick={() => setMatchModal(null)}
                className="flex-1 min-h-[44px] rounded-xl border border-slate-300 text-sm font-semibold text-slate-700 cursor-pointer"
              >
                Khám phá tiếp
              </button>
              <motion.button
                whileTap={{ scale: 0.96 }}
                type="button"
                onClick={() => {
                  const convId = matchModal.conversationId;
                  setMatchModal(null);
                  onOpenChat(convId);
                }}
                className="flex-1 min-h-[44px] rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-sm font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <MessageCircle className="w-4 h-4" />
                <span>Nhắn tin ngay</span>
              </motion.button>
            </div>
          </>
        )}
      </ModalTransition>

      {/* Report Modal */}
      <ModalTransition
        open={Boolean(reportTarget)}
        onClose={() => setReportTarget(null)}
        ariaLabel="Báo cáo người dùng"
        panelClassName="w-full max-w-md bg-white rounded-3xl border border-slate-200 p-6 space-y-4"
      >
        {reportTarget && (
          <>
            <h3 className="font-display text-lg font-bold text-slate-900">
              Báo cáo {reportTarget.displayName}
            </h3>
            <div>
              <label htmlFor="rpt-reason" className="block text-xs font-semibold text-slate-700 mb-1">
                Lý do báo cáo
              </label>
              <select
                id="rpt-reason"
                value={reportReason}
                onChange={(e) => setReportReason(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white"
              >
                <option value="Tài khoản giả mạo / Spam">Tài khoản giả mạo / Spam</option>
                <option value="Quấy rối hoặc ngôn từ không phù hợp">
                  Quấy rối hoặc ngôn từ không phù hợp
                </option>
                <option value="Nghi ngờ sai độ tuổi quy định">Nghi ngờ sai độ tuổi quy định</option>
                <option value="Lừa đảo tài chính">Lừa đảo tài chính</option>
              </select>
            </div>
            <div>
              <label htmlFor="rpt-details" className="block text-xs font-semibold text-slate-700 mb-1">
                Chi tiết bổ sung
              </label>
              <textarea
                id="rpt-details"
                rows={3}
                value={reportDetails}
                onChange={(e) => setReportDetails(e.target.value)}
                placeholder="Mô tả ngắn sự việc để quản trị viên xem xét..."
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
              />
            </div>
            <div className="flex gap-3">
              <button
                type="button"
                onClick={() => setReportTarget(null)}
                className="flex-1 min-h-[42px] rounded-xl border border-slate-300 text-sm font-semibold cursor-pointer"
              >
                Hủy
              </button>
              <button
                type="button"
                onClick={handleReportSubmit}
                className="flex-1 min-h-[42px] rounded-xl bg-rose-600 text-white text-sm font-semibold cursor-pointer"
              >
                Gửi báo cáo
              </button>
            </div>
          </>
        )}
      </ModalTransition>
    </div>
  );
}
