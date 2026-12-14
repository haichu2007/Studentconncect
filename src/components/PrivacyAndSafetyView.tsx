import { useEffect, useState, type FormEvent } from 'react';
import { Download, Lock, ShieldAlert, Trash2, UserCheck } from 'lucide-react';
import { apiRequest } from '../lib/api.ts';
import type { PrivacyConfig, UserBundle } from '../types/app.ts';

interface PrivacyAndSafetyViewProps {
  currentUser: UserBundle;
  onUpdated: (bundle: UserBundle) => void;
  onLoggedOut: () => void;
}

export function PrivacyAndSafetyView({
  currentUser,
  onUpdated,
  onLoggedOut,
}: PrivacyAndSafetyViewProps) {
  const defaultPrivacy: PrivacyConfig = currentUser.profile?.privacyJson ?? {
    hideOnline: false,
    hideActivity: false,
    hideExactDistance: false,
    albumVisibility: 'public',
    profileVisibility: 'public',
    showRelationshipStatus: true,
    showSeekingPreference: false,
    incognitoMode: false,
    dataConsent: true,
    notifyMatches: true,
    notifyMessages: true,
  };

  const [privacy, setPrivacy] = useState<PrivacyConfig>(defaultPrivacy);
  const [blocks, setBlocks] = useState<
    Array<{ id: number; blockedUserId: number; displayName: string; university: string }>
  >([]);
  const [appealText, setAppealText] = useState('');
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => {
    apiRequest<{
      blocks: Array<{ id: number; blockedUserId: number; displayName: string; university: string }>;
    }>('/api/safety/blocks')
      .then((d) => setBlocks(d.blocks))
      .catch(() => {});
  }, []);

  async function savePrivacy(next: PrivacyConfig) {
    setPrivacy(next);
    setNotice(null);
    try {
      await apiRequest('/api/profile/privacy', {
        method: 'PUT',
        body: JSON.stringify(next),
      });
      const fresh = await apiRequest<UserBundle>('/api/auth/me');
      onUpdated(fresh);
      setNotice('Đã lưu thiết lập quyền riêng tư lên máy chủ.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể cập nhật quyền riêng tư.');
    }
  }

  async function handleUnblock(userId: number) {
    await apiRequest(`/api/safety/block/${userId}`, { method: 'DELETE' });
    setBlocks((prev) => prev.filter((b) => b.blockedUserId !== userId));
  }

  async function handleExportData() {
    const data = await apiRequest<Record<string, unknown>>('/api/privacy/export');
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `studentconnect-data-${currentUser.user.id}.json`;
    a.click();
    URL.revokeObjectURL(url);
    setNotice('Đã tải xuống bản sao dữ liệu cá nhân của bạn.');
  }

  async function handleSubmitAppeal(e: FormEvent) {
    e.preventDefault();
    if (!appealText.trim()) return;
    await apiRequest('/api/safety/appeal', {
      method: 'POST',
      body: JSON.stringify({ appealText }),
    });
    setAppealText('');
    setNotice('Đã gửi yêu cầu hỗ trợ / khiếu nại tới đội ngũ kiểm duyệt.');
  }

  async function handleDeleteAccount() {
    setError(null);
    try {
      await apiRequest('/api/account/delete', { method: 'POST' });
      onLoggedOut();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể xóa tài khoản.');
    }
  }

  const toggleItems: Array<{ key: keyof PrivacyConfig; label: string; desc: string }> = [
    {
      key: 'hideOnline',
      label: 'Ẩn trạng thái đang online',
      desc: 'Người khác và đối tác chat không thấy trạng thái online của bạn.',
    },
    {
      key: 'hideActivity',
      label: 'Ẩn thời gian hoạt động gần nhất',
      desc: 'Không hiển thị dấu thời gian hoạt động trên hồ sơ.',
    },
    {
      key: 'hideExactDistance',
      label: 'Ẩn khoảng cách tương đối',
      desc: 'Chỉ hiển thị tỉnh/thành phố, không tính khoảng cách km.',
    },
    {
      key: 'incognitoMode',
      label: 'Chế độ ẩn danh khi khám phá',
      desc: 'Chỉ hiển thị hồ sơ của bạn với những người bạn đã gửi lượt Thích.',
    },
    {
      key: 'showRelationshipStatus',
      label: 'Hiển thị tình trạng quan hệ trên hồ sơ',
      desc: 'Tắt nếu bạn muốn giữ thông tin này riêng tư.',
    },
    {
      key: 'showSeekingPreference',
      label: 'Cho phép hiển thị đối tượng tìm kiếm',
      desc: 'Mặc định ẩn để tôn trọng sự riêng tư và xu hướng cá nhân.',
    },
    {
      key: 'notifyMatches',
      label: 'Nhận thông báo khi có Match mới',
      desc: 'Thông báo tức thời khi có kết nối hai chiều.',
    },
    {
      key: 'notifyMessages',
      label: 'Nhận thông báo khi có tin nhắn mới',
      desc: 'Không gửi thông báo quảng cáo hay gợi ý tràn lan.',
    },
  ];

  return (
    <div className="max-w-4xl space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold text-slate-900">
          Quyền riêng tư, Tài khoản &amp; An toàn
        </h1>
        <p className="text-sm text-slate-600 mt-1">
          Mọi thiết lập quyền riêng tư đều được kiểm soát và thực thi trực tiếp tại máy chủ.
        </p>
      </div>

      {notice && (
        <div className="p-3.5 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-sm">
          {notice}
        </div>
      )}
      {error && (
        <div className="p-3.5 rounded-2xl bg-rose-50 border border-rose-200 text-rose-900 text-sm">
          {error}
        </div>
      )}

      {/* Privacy Switches */}
      <section className="bg-white rounded-3xl border border-slate-200 p-6 space-y-4">
        <div className="flex items-center gap-2">
          <Lock className="w-5 h-5 text-slate-700" />
          <h2 className="font-display text-lg font-bold text-slate-900">Kiểm soát hiển thị</h2>
        </div>

        <div className="grid sm:grid-cols-2 gap-4 pb-3 border-b border-slate-100">
          <div>
            <label htmlFor="priv-album" className="block text-xs font-semibold text-slate-700 mb-1">
              Quyền xem album ảnh phụ
            </label>
            <select
              id="priv-album"
              value={privacy.albumVisibility}
              onChange={(e) =>
                savePrivacy({
                  ...privacy,
                  albumVisibility: e.target.value as 'public' | 'matches_only',
                })
              }
              className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white"
            >
              <option value="public">Người dùng đủ điều kiện khám phá</option>
              <option value="matches_only">Chỉ người đã Match hai chiều</option>
            </select>
          </div>

          <div>
            <label htmlFor="priv-prof" className="block text-xs font-semibold text-slate-700 mb-1">
              Phạm vi hiển thị hồ sơ
            </label>
            <select
              id="priv-prof"
              value={privacy.profileVisibility}
              onChange={(e) =>
                savePrivacy({
                  ...privacy,
                  profileVisibility: e.target.value as 'public' | 'students_only',
                })
              }
              className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white"
            >
              <option value="public">Tất cả thành viên cùng nhóm tuổi</option>
              <option value="students_only">Chỉ sinh viên đã xác minh (Verified Student)</option>
            </select>
          </div>
        </div>

        <div className="divide-y divide-slate-100">
          {toggleItems.map((item) => (
            <label
              key={item.key}
              className="py-3 flex items-center justify-between gap-4 cursor-pointer"
            >
              <div>
                <p className="text-sm font-semibold text-slate-900">{item.label}</p>
                <p className="text-xs text-slate-500">{item.desc}</p>
              </div>
              <input
                type="checkbox"
                checked={Boolean(privacy[item.key])}
                onChange={(e) => savePrivacy({ ...privacy, [item.key]: e.target.checked })}
                className="w-5 h-5 accent-rose-600 rounded"
              />
            </label>
          ))}
        </div>
      </section>

      {/* Blocked Users */}
      <section className="bg-white rounded-3xl border border-slate-200 p-6 space-y-3">
        <div className="flex items-center gap-2">
          <UserCheck className="w-5 h-5 text-slate-700" />
          <h2 className="font-display text-lg font-bold text-slate-900">
            Danh sách đã chặn ({blocks.length})
          </h2>
        </div>
        {blocks.length === 0 ? (
          <p className="text-xs text-slate-500">Bạn chưa chặn người dùng nào.</p>
        ) : (
          <div className="divide-y divide-slate-100">
            {blocks.map((b) => (
              <div key={b.id} className="py-2.5 flex items-center justify-between gap-3">
                <div>
                  <p className="text-sm font-semibold text-slate-900">{b.displayName}</p>
                  <p className="text-xs text-slate-500">{b.university}</p>
                </div>
                <button
                  type="button"
                  onClick={() => handleUnblock(b.blockedUserId)}
                  className="px-3 py-1.5 rounded-xl border border-slate-300 text-xs font-semibold hover:bg-slate-50 cursor-pointer"
                >
                  Bỏ chặn
                </button>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Support & Appeal */}
      <form
        onSubmit={handleSubmitAppeal}
        className="bg-white rounded-3xl border border-slate-200 p-6 space-y-3"
      >
        <div className="flex items-center gap-2">
          <ShieldAlert className="w-5 h-5 text-amber-600" />
          <h2 className="font-display text-lg font-bold text-slate-900">
            Báo cáo, Trợ giúp &amp; Khiếu nại kiểm duyệt
          </h2>
        </div>
        <textarea
          rows={3}
          value={appealText}
          onChange={(e) => setAppealText(e.target.value)}
          placeholder="Gửi câu hỏi an toàn, phản hồi hoặc khiếu nại quyết định kiểm duyệt..."
          className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm"
        />
        <button
          type="submit"
          className="min-h-[40px] px-4 py-2 rounded-xl bg-slate-900 text-white text-xs font-semibold cursor-pointer"
        >
          Gửi tới đội ngũ An toàn
        </button>
      </form>

      {/* Data Export & Account Deletion */}
      <section className="bg-white rounded-3xl border border-slate-200 p-6 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <h2 className="font-display text-base font-bold text-slate-900">
            Dữ liệu cá nhân &amp; Tài khoản
          </h2>
          <p className="text-xs text-slate-500">
            Tải về toàn bộ dữ liệu của bạn hoặc yêu cầu xóa vĩnh viễn khỏi hệ thống.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={handleExportData}
            className="min-h-[40px] px-4 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Download className="w-4 h-4" />
            <span>Tải dữ liệu cá nhân</span>
          </button>

          {!confirmDelete ? (
            <button
              type="button"
              onClick={() => setConfirmDelete(true)}
              className="min-h-[40px] px-4 py-2 rounded-xl border border-rose-300 text-rose-700 hover:bg-rose-50 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Trash2 className="w-4 h-4" />
              <span>Xóa tài khoản</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={handleDeleteAccount}
              className="min-h-[40px] px-4 py-2 rounded-xl bg-rose-600 text-white text-xs font-semibold cursor-pointer"
            >
              Xác nhận xóa vĩnh viễn
            </button>
          )}
        </div>
      </section>
    </div>
  );
}
