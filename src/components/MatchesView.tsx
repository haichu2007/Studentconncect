import { useEffect, useState } from 'react';
import { CheckCircle2, MessageCircle, UserMinus } from 'lucide-react';
import { motion } from 'motion/react';
import { apiRequest } from '../lib/api.ts';
import { CONNECTION_GOAL_LABELS, type MatchItem } from '../types/app.ts';
import { FadeIn, HoverLift, SkeletonBlock } from './MotionPrimitives.tsx';
import { SafeImage } from './SafeImage.tsx';

interface MatchesViewProps {
  onOpenChat: (conversationId: number) => void;
}

export function MatchesView({ onOpenChat }: MatchesViewProps) {
  const [matches, setMatches] = useState<MatchItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  async function loadMatches() {
    setLoading(true);
    try {
      const data = await apiRequest<{ matches: MatchItem[] }>('/api/matches');
      setMatches(data.matches);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể tải danh sách Match.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadMatches();
  }, []);

  async function handleUnmatch(matchId: number) {
    await apiRequest(`/api/matches/${matchId}/unmatch`, { method: 'POST' });
    setMatches((prev) => prev.filter((m) => m.matchId !== matchId));
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold text-slate-900">
          Kết nối đã Match ({matches.length})
        </h1>
        <p className="text-sm text-slate-600 mt-1">
          Chỉ những người cùng Like lẫn nhau mới xuất hiện tại đây và được mở quyền nhắn tin riêng.
        </p>
      </div>

      {error && (
        <div className="p-4 rounded-2xl bg-rose-50 border border-rose-200 text-rose-800 text-sm">
          {error}
        </div>
      )}

      {loading ? (
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-5">
          <SkeletonBlock className="h-64 rounded-3xl" />
          <SkeletonBlock className="h-64 rounded-3xl" />
          <SkeletonBlock className="h-64 rounded-3xl hidden lg:block" />
        </div>
      ) : matches.length === 0 ? (
        <FadeIn className="bg-white rounded-3xl border border-slate-200 p-10 text-center max-w-lg mx-auto">
          <p className="font-display text-lg font-bold text-slate-900">Chưa có Match nào</p>
          <p className="text-sm text-slate-600 mt-1">
            Hãy ghé mục Khám phá và gửi lượt Thích đến những sinh viên có cùng sở thích với bạn.
          </p>
        </FadeIn>
      ) : (
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-5">
          {matches.map((m, idx) => (
            <FadeIn key={m.matchId} delay={Math.min(idx * 0.04, 0.2)}>
              <HoverLift className="bg-white rounded-3xl border border-slate-200 overflow-hidden flex flex-col h-full shadow-sm hover:shadow-md transition-shadow">
                <div className="aspect-[4/3] bg-slate-100 relative overflow-hidden group">
                  <SafeImage
                    src={m.partner.photos[0]?.url}
                    alt={m.partner.displayName}
                    fallbackLabel={m.partner.displayName}
                    className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-slate-950/75 via-transparent to-transparent" />
                  <div className="absolute bottom-3 left-4 right-4 text-white">
                    <p className="font-display font-bold text-lg flex items-center gap-1.5">
                      <span>
                        {m.partner.displayName}, {m.partner.age}
                      </span>
                      {m.partner.verifiedStudent && <CheckCircle2 className="w-4 h-4 text-sky-400" />}
                    </p>
                    <p className="text-xs text-slate-200 truncate">
                      {m.partner.university} · {m.partner.major}
                    </p>
                  </div>
                </div>

                <div className="p-4 flex-1 flex flex-col justify-between space-y-3">
                  <div className="text-xs text-slate-600 space-y-1">
                    <p className="font-semibold text-slate-800">
                      {CONNECTION_GOAL_LABELS[m.matchType] ?? m.matchType} ·{' '}
                      <span className="font-mono-tabular text-blue-600">
                        {m.compatibilityScore}% tương thích
                      </span>
                    </p>
                    <p className="line-clamp-2">{m.compatibilityReason}</p>
                  </div>

                  <div className="flex items-center gap-2 pt-1">
                    {m.conversationId && (
                      <motion.button
                        whileTap={{ scale: 0.96 }}
                        type="button"
                        onClick={() => onOpenChat(m.conversationId!)}
                        className="flex-1 min-h-[42px] px-3 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                      >
                        <MessageCircle className="w-4 h-4" />
                        <span>Nhắn tin</span>
                      </motion.button>
                    )}
                    <motion.button
                      whileTap={{ scale: 0.94 }}
                      type="button"
                      onClick={() => handleUnmatch(m.matchId)}
                      aria-label={`Hủy kết nối với ${m.partner.displayName}`}
                      className="min-h-[42px] min-w-[42px] px-3 py-2 rounded-xl border border-slate-300 hover:bg-slate-100 text-slate-600 text-xs font-semibold inline-flex items-center justify-center cursor-pointer"
                      title="Hủy kết nối"
                    >
                      <UserMinus className="w-4 h-4" />
                    </motion.button>
                  </div>
                </div>
              </HoverLift>
            </FadeIn>
          ))}
        </div>
      )}
    </div>
  );
}
