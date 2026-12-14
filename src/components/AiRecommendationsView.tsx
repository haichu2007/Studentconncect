import { useEffect, useState } from 'react';
import { CheckCircle2, Heart, Sparkles } from 'lucide-react';
import { motion } from 'motion/react';
import { apiRequest } from '../lib/api.ts';
import {
  CONNECTION_GOAL_LABELS,
  type CompatibilityInsight,
  type DiscoveryCandidate,
} from '../types/app.ts';
import { FadeIn, HoverLift, SkeletonBlock } from './MotionPrimitives.tsx';
import { SafeImage } from './SafeImage.tsx';

interface AiRecommendationsViewProps {
  onOpenChat: (conversationId: number) => void;
}

export function AiRecommendationsView({ onOpenChat }: AiRecommendationsViewProps) {
  const [candidates, setCandidates] = useState<DiscoveryCandidate[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [insightsByUser, setInsightsByUser] = useState<Record<number, CompatibilityInsight>>({});
  const [analyzingId, setAnalyzingId] = useState<number | null>(null);
  const [insightError, setInsightError] = useState<string | null>(null);
  const [likedBanner, setLikedBanner] = useState<string | null>(null);

  useEffect(() => {
    (async () => {
      setLoading(true);
      try {
        const data = await apiRequest<{ candidates: DiscoveryCandidate[] }>('/api/discovery');
        setCandidates(data.candidates);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Không thể tải danh sách đề xuất.');
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  async function handleRunCompatibility(candidate: DiscoveryCandidate) {
    setAnalyzingId(candidate.userId);
    setInsightError(null);
    try {
      const data = await apiRequest<{ insight: CompatibilityInsight }>('/api/matching/compatibility', {
        method: 'POST',
        body: JSON.stringify({ targetUserId: candidate.userId }),
      });
      setInsightsByUser((prev) => ({ ...prev, [candidate.userId]: data.insight }));
    } catch (err) {
      setInsightError(err instanceof Error ? err.message : 'Không thể phân tích độ tương thích.');
    } finally {
      setAnalyzingId(null);
    }
  }

  async function handleLike(candidate: DiscoveryCandidate) {
    const res = await apiRequest<{ matched: boolean; conversationId?: number }>(
      '/api/discovery/swipe',
      {
        method: 'POST',
        body: JSON.stringify({
          toUserId: candidate.userId,
          action: 'like',
          goalContext: candidate.connectionGoal,
        }),
      },
    );
    setCandidates((prev) => prev.filter((c) => c.userId !== candidate.userId));
    if (res.matched && res.conversationId) {
      onOpenChat(res.conversationId);
    } else {
      setLikedBanner(
        `Đã gửi lượt thích tới ${candidate.displayName}. Nếu hai bạn cùng thích nhau, Match sẽ tự động mở khóa!`,
      );
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold text-slate-900">
          Đề xuất kết nối phù hợp
        </h1>
        <p className="text-sm text-slate-600 mt-1">
          Xếp hạng nội bộ dựa trên 8 tiêu chí có trọng số: tính cách (20%), sở thích (20%), mục tiêu
          kết nối (20%), quan điểm sống (10%), phong cách giao tiếp (10%), lối sống (10%), trường &amp;
          ngành học (5%) và khoảng cách (5%).
        </p>
      </div>

      {likedBanner && (
        <FadeIn className="p-3.5 rounded-2xl bg-rose-50 border border-rose-200 text-rose-900 text-sm">
          {likedBanner}
        </FadeIn>
      )}

      {insightError && (
        <div className="p-3.5 rounded-2xl bg-amber-50 border border-amber-200 text-amber-900 text-sm">
          {insightError}
        </div>
      )}

      {error && (
        <div className="p-4 rounded-2xl bg-rose-50 border border-rose-200 text-rose-800 text-sm">
          {error}
        </div>
      )}

      {loading ? (
        <div className="grid md:grid-cols-2 gap-6">
          <SkeletonBlock className="h-72 rounded-3xl" />
          <SkeletonBlock className="h-72 rounded-3xl" />
        </div>
      ) : candidates.length === 0 ? (
        <FadeIn className="bg-white rounded-3xl border border-slate-200 p-8 text-center">
          <p className="font-semibold text-slate-800">
            Chưa có hồ sơ phù hợp. Hãy quay lại sau khi có thêm thành viên.
          </p>
          <p className="text-sm text-slate-600 mt-1">
            Khi có sinh viên mới tham gia cùng nhóm độ tuổi an toàn, hệ thống sẽ tự động xếp hạng tại đây.
          </p>
        </FadeIn>
      ) : (
        <div className="grid lg:grid-cols-2 gap-6">
          {candidates.map((c, idx) => {
            const insight = insightsByUser[c.userId];
            return (
              <FadeIn key={c.userId} delay={Math.min(idx * 0.04, 0.2)}>
                <HoverLift className="bg-white rounded-3xl border border-slate-200 p-5 flex flex-col gap-4 h-full shadow-sm hover:shadow-md transition-shadow">
                  <div className="flex items-start gap-4">
                    <div className="w-20 h-24 rounded-2xl overflow-hidden bg-slate-100 shrink-0">
                      <SafeImage
                        src={c.photos[0]?.url}
                        alt={c.displayName}
                        fallbackLabel={c.displayName}
                        className="w-full h-full object-cover"
                      />
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between gap-2">
                        <h2 className="font-display text-lg font-bold text-slate-900 truncate flex items-center gap-1.5">
                          <span>
                            {c.displayName}, {c.age}
                          </span>
                          {c.verifiedStudent && (
                            <CheckCircle2 className="w-4 h-4 text-sky-600 shrink-0" />
                          )}
                        </h2>
                        <span className="font-mono-tabular text-sm font-bold text-blue-600 shrink-0">
                          {insight ? insight.score : c.compatibility.score}%
                        </span>
                      </div>
                      <p className="text-xs text-slate-600 mt-0.5">
                        {c.university} · {c.major} · {c.city}
                      </p>
                      <p className="text-xs text-rose-600 font-medium mt-1">
                        {CONNECTION_GOAL_LABELS[c.connectionGoal] ?? c.connectionGoal}
                      </p>
                      <p className="text-xs text-slate-700 mt-2 line-clamp-2">{c.bio}</p>
                    </div>
                  </div>

                  <div className="text-xs text-slate-600 border-t border-slate-100 pt-3">
                    <span className="font-semibold text-slate-800">Điểm chung nổi bật: </span>
                    {c.compatibility.reasons.join(' · ')}
                  </div>

                  {insight && (
                    <FadeIn className="p-4 rounded-2xl bg-blue-50/70 border border-blue-200 space-y-2.5">
                      <p className="text-xs font-semibold text-blue-900">{insight.summary}</p>
                      {insight.breakdown && insight.breakdown.length > 0 && (
                        <div className="grid grid-cols-2 gap-1.5 text-[11px]">
                          {insight.breakdown.map((b) => (
                            <div
                              key={b.key}
                              className="bg-white/80 rounded-lg px-2.5 py-1.5 flex items-center justify-between gap-2"
                            >
                              <span className="text-slate-700 truncate">
                                {b.label} ({b.weightPercent}%)
                              </span>
                              <span className="font-mono-tabular font-bold text-blue-700 shrink-0">
                                {b.similarityScore}%
                              </span>
                            </div>
                          ))}
                        </div>
                      )}
                      <div className="text-xs text-slate-700">
                        <span className="font-semibold">Gợi ý mở đầu trò chuyện:</span>
                        <ul className="list-disc pl-4 mt-1 space-y-1">
                          {insight.icebreakers.map((ic, i) => (
                            <li key={i}>{ic}</li>
                          ))}
                        </ul>
                      </div>
                      <p className="text-[11px] text-slate-500">{insight.disclaimer}</p>
                    </FadeIn>
                  )}

                  <div className="flex items-center gap-3 mt-auto pt-1">
                    <motion.button
                      whileTap={{ scale: 0.97 }}
                      type="button"
                      disabled={analyzingId === c.userId}
                      onClick={() => handleRunCompatibility(c)}
                      className="flex-1 min-h-[42px] px-3 py-2 rounded-xl border border-blue-200 bg-blue-50 hover:bg-blue-100 text-blue-700 text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60"
                    >
                      <Sparkles className="w-4 h-4" />
                      <span>
                        {analyzingId === c.userId
                          ? 'Đang phân tích...'
                          : 'Phân tích 8 tiêu chí & Bắt chuyện'}
                      </span>
                    </motion.button>

                    <motion.button
                      whileTap={{ scale: 0.95 }}
                      type="button"
                      onClick={() => handleLike(c)}
                      className="min-h-[42px] px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Heart className="w-4 h-4" />
                      <span>Thích</span>
                    </motion.button>
                  </div>
                </HoverLift>
              </FadeIn>
            );
          })}
        </div>
      )}
    </div>
  );
}
