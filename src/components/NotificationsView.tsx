import { useEffect, useState } from 'react';
import { Bell, CheckCheck, Heart, MessageCircle, ShieldCheck } from 'lucide-react';
import { motion } from 'motion/react';
import { apiRequest } from '../lib/api.ts';
import type { NotificationItem } from '../types/app.ts';
import { FadeIn, SkeletonBlock } from './MotionPrimitives.tsx';

interface NotificationsViewProps {
  onOpenChat: (conversationId: number) => void;
  onClearedUnread: () => void;
}

export function NotificationsView({ onOpenChat, onClearedUnread }: NotificationsViewProps) {
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [loading, setLoading] = useState(true);

  async function loadNotifications() {
    setLoading(true);
    try {
      const data = await apiRequest<{ notifications: NotificationItem[] }>('/api/notifications');
      setItems(data.notifications);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadNotifications();
  }, []);

  async function handleReadAll() {
    await apiRequest('/api/notifications/read-all', { method: 'POST' });
    setItems((prev) => prev.map((n) => ({ ...n, isRead: true })));
    onClearedUnread();
  }

  return (
    <div className="max-w-3xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900">Thông báo quan trọng</h1>
          <p className="text-sm text-slate-600 mt-1">
            Chỉ thông báo Match mới, tin nhắn mới và trạng thái xác minh/an toàn — không gửi quảng cáo.
          </p>
        </div>

        <motion.button
          whileTap={{ scale: 0.96 }}
          type="button"
          onClick={handleReadAll}
          className="min-h-[40px] px-4 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
        >
          <CheckCheck className="w-4 h-4" />
          <span>Đánh dấu đã đọc</span>
        </motion.button>
      </div>

      {loading ? (
        <div className="space-y-3">
          <SkeletonBlock className="h-20 rounded-2xl" />
          <SkeletonBlock className="h-20 rounded-2xl" />
          <SkeletonBlock className="h-20 rounded-2xl" />
        </div>
      ) : items.length === 0 ? (
        <FadeIn className="bg-white rounded-3xl border border-slate-200 p-10 text-center">
          <Bell className="w-8 h-8 text-slate-400 mx-auto mb-2" />
          <p className="font-semibold text-slate-800">Chưa có thông báo mới</p>
        </FadeIn>
      ) : (
        <FadeIn className="bg-white rounded-3xl border border-slate-200 divide-y divide-slate-100 overflow-hidden">
          {items.map((n) => (
            <div
              key={n.id}
              className={`p-4 sm:p-5 flex items-start justify-between gap-4 transition-colors ${
                n.isRead ? 'bg-white' : 'bg-rose-50/40'
              }`}
            >
              <div className="flex items-start gap-3">
                <div className="mt-0.5 text-rose-600">
                  {n.type === 'new_match' ? (
                    <Heart className="w-5 h-5" />
                  ) : n.type === 'new_message' ? (
                    <MessageCircle className="w-5 h-5 text-blue-600" />
                  ) : (
                    <ShieldCheck className="w-5 h-5 text-emerald-600" />
                  )}
                </div>
                <div>
                  <p className="text-sm font-bold text-slate-900">{n.title}</p>
                  <p className="text-sm text-slate-600 mt-0.5">{n.body}</p>
                  <p className="text-xs text-slate-400 mt-1 font-mono-tabular">
                    {new Date(n.createdAt).toLocaleString('vi-VN')}
                  </p>
                </div>
              </div>

              {n.relatedId && (n.type === 'new_match' || n.type === 'new_message') && (
                <motion.button
                  whileTap={{ scale: 0.96 }}
                  type="button"
                  onClick={() => onOpenChat(n.relatedId!)}
                  className="min-h-[36px] px-3 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold shrink-0 cursor-pointer"
                >
                  Mở chat
                </motion.button>
              )}
            </div>
          ))}
        </FadeIn>
      )}
    </div>
  );
}
