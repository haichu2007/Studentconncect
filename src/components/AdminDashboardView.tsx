import { useEffect, useState } from 'react';
import {
  Building2,
  Check,
  FileText,
  GraduationCap,
  MapPin,
  PlusCircle,
  ShieldCheck,
  Sliders,
  UserCog,
  X,
} from 'lucide-react';
import { motion } from 'motion/react';
import { apiRequest } from '../lib/api.ts';
import type {
  InstitutionItem,
  InstitutionSuggestionItem,
  InstitutionTypeItem,
  ProvinceItem,
} from '../types/app.ts';
import {
  AnimatedProgressBar,
  FadeIn,
  MOTION_EASE,
  ModalTransition,
  SkeletonBlock,
} from './MotionPrimitives.tsx';

interface AdminOverviewData {
  currentAdminRole?: 'super_admin' | 'admin' | 'moderator' | null;
  stats: {
    totalUsers: number;
    verifiedStudents: number;
    minorGroupUsers: number;
    activeMatches: number;
    totalMessages: number;
    pendingVerifications: number;
    pendingReports: number;
    pendingInstitutionSuggestions?: number;
    totalProvinces?: number;
    totalInstitutions?: number;
  };
  provinceDistribution?: Array<{ label: string; count: number }>;
  users: Array<{
    id: number;
    email: string;
    role: string;
    adminRole?: string | null;
    status: string;
    displayName: string;
    university: string;
    city?: string;
    ageGroup: string;
    verifiedStudent: boolean;
  }>;
  verifications: Array<{
    id: number;
    userId: number;
    userDisplayName: string;
    method: 'student_card' | 'student_document' | string;
    university: string;
    studentCode?: string | null;
    documentUrl?: string | null;
    status: string;
    reviewNote?: string | null;
  }>;
  reports: Array<{
    id: number;
    reporterName: string;
    reportedName: string;
    reportedUserId: number;
    reason: string;
    details: string;
    aiRiskScore?: number | null;
    aiAssessment?: string | null;
    status: string;
  }>;
  institutionSuggestions?: InstitutionSuggestionItem[];
  auditLogs: Array<{
    id: number;
    adminName: string;
    action: string;
    targetType: string;
    targetId?: number | null;
    createdAt: string;
  }>;
  configs?: Array<{
    id: number;
    key: string;
    valueJson: Record<string, unknown>;
  }>;
}

interface AdminDashboardViewProps {
  currentUserId: number;
  currentAdminRole: 'super_admin' | 'admin' | 'moderator' | null;
}

export function AdminDashboardView({
  currentUserId,
  currentAdminRole,
}: AdminDashboardViewProps) {
  const [data, setData] = useState<AdminOverviewData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actionMsg, setActionMsg] = useState<string | null>(null);
  const [tab, setTab] = useState<
    'verifications' | 'reports' | 'institutions' | 'users' | 'staff' | 'configs' | 'audit'
  >('verifications');
  const [previewDocUrl, setPreviewDocUrl] = useState<string | null>(null);

  // Institutions & Suggestions catalog state
  const [provinces, setProvinces] = useState<ProvinceItem[]>([]);
  const [instTypes, setInstTypes] = useState<InstitutionTypeItem[]>([]);
  const [filterProvinceId, setFilterProvinceId] = useState<string>('');
  const [catalogInstitutions, setCatalogInstitutions] = useState<InstitutionItem[]>([]);
  const [loadingInstitutions, setLoadingInstitutions] = useState(false);

  // Add new institution form
  const [newInstProvinceId, setNewInstProvinceId] = useState<string>('');
  const [newInstTypeId, setNewInstTypeId] = useState<string>('1');
  const [newInstName, setNewInstName] = useState('');
  const [newInstShortName, setNewInstShortName] = useState('');
  const [newInstWebsite, setNewInstWebsite] = useState('');
  const [creatingInst, setCreatingInst] = useState(false);

  const effectiveRole = data?.currentAdminRole ?? currentAdminRole;
  const isSuperAdmin = effectiveRole === 'super_admin';
  const canBanOrConfig = effectiveRole === 'super_admin' || effectiveRole === 'admin';

  async function loadAdmin() {
    setLoading(true);
    setError(null);
    try {
      const res = await apiRequest<AdminOverviewData>('/api/admin/overview');
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể tải dữ liệu quản trị.');
    } finally {
      setLoading(false);
    }
  }

  async function loadCatalogMeta() {
    try {
      const [provRes, typeRes] = await Promise.all([
        apiRequest<{ provinces: ProvinceItem[] }>('/api/catalog/provinces', {}, false),
        apiRequest<{ types: InstitutionTypeItem[] }>('/api/catalog/institution-types', {}, false),
      ]);
      setProvinces(provRes.provinces);
      setInstTypes(typeRes.types);
      if (provRes.provinces[0] && !newInstProvinceId) {
        setNewInstProvinceId(String(provRes.provinces[0].id));
      }
      if (typeRes.types[0]) {
        setNewInstTypeId(String(typeRes.types[0].id));
      }
    } catch {
      // Ignore secondary metadata errors
    }
  }

  async function loadAdminInstitutions(provFilter: string) {
    setLoadingInstitutions(true);
    try {
      const qs = provFilter ? `?provinceId=${encodeURIComponent(provFilter)}` : '';
      const res = await apiRequest<{ institutions: InstitutionItem[] }>(
        `/api/admin/institutions${qs}`,
      );
      setCatalogInstitutions(res.institutions);
    } catch {
      setCatalogInstitutions([]);
    } finally {
      setLoadingInstitutions(false);
    }
  }

  useEffect(() => {
    loadAdmin();
    loadCatalogMeta();
  }, []);

  useEffect(() => {
    if (tab === 'institutions') {
      loadAdminInstitutions(filterProvinceId);
    }
  }, [tab, filterProvinceId]);

  async function reviewVerification(id: number, decision: 'approved' | 'rejected') {
    setError(null);
    setActionMsg(null);
    try {
      await apiRequest(`/api/admin/verifications/${id}/review`, {
        method: 'POST',
        body: JSON.stringify({
          decision,
          reviewNote:
            decision === 'approved'
              ? 'Đã đối chiếu thẻ/giấy tờ sinh viên hợp lệ.'
              : 'Cần bổ sung ảnh thẻ/giấy tờ sinh viên rõ nét hơn.',
        }),
      });
      setActionMsg(
        decision === 'approved'
          ? 'Đã duyệt xác minh sinh viên và cấp huy hiệu Verified Student.'
          : 'Đã từ chối yêu cầu xác minh.',
      );
      await loadAdmin();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể duyệt xác minh.');
    }
  }

  async function reviewReport(
    id: number,
    targetUserStatus?: 'active' | 'warned' | 'suspended' | 'banned',
  ) {
    setError(null);
    setActionMsg(null);
    try {
      await apiRequest(`/api/admin/reports/${id}/review`, {
        method: 'POST',
        body: JSON.stringify({
          status: 'resolved',
          targetUserStatus,
          resolutionNote: 'Quản trị viên đã xem xét và xử lý theo quy trình.',
        }),
      });
      setActionMsg('Đã xử lý báo cáo và ghi nhận Audit Log.');
      await loadAdmin();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể xử lý báo cáo.');
    }
  }

  async function updateUserStatus(
    userId: number,
    status: 'active' | 'warned' | 'suspended' | 'banned',
  ) {
    setError(null);
    setActionMsg(null);
    try {
      await apiRequest(`/api/admin/users/${userId}/status`, {
        method: 'POST',
        body: JSON.stringify({ status }),
      });
      setActionMsg(`Đã cập nhật trạng thái tài khoản #${userId} thành ${status}.`);
      await loadAdmin();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể cập nhật trạng thái người dùng.');
    }
  }

  async function updateStaffRole(targetUserId: number, nextRole: 'user' | 'moderator' | 'admin') {
    setError(null);
    setActionMsg(null);
    try {
      await apiRequest('/api/admin/staff/role', {
        method: 'POST',
        body: JSON.stringify({ targetUserId, nextRole }),
      });
      setActionMsg(`Đã cập nhật quyền tài khoản #${targetUserId} thành ${nextRole}.`);
      await loadAdmin();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể cập nhật phân quyền.');
    }
  }

  async function toggleSafetyPolicyFlag(key: string, valueJson: Record<string, unknown>, field: string) {
    setError(null);
    setActionMsg(null);
    try {
      await apiRequest('/api/admin/configs', {
        method: 'PUT',
        body: JSON.stringify({
          key,
          valueJson: { ...valueJson, [field]: !valueJson[field] },
        }),
      });
      setActionMsg('Đã lưu cấu hình an toàn hệ thống.');
      await loadAdmin();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể cập nhật cấu hình.');
    }
  }

  async function reviewInstitutionSuggestion(id: number, decision: 'approved' | 'rejected') {
    setError(null);
    setActionMsg(null);
    try {
      await apiRequest(`/api/admin/institution-suggestions/${id}/review`, {
        method: 'POST',
        body: JSON.stringify({
          decision,
          reviewNote:
            decision === 'approved'
              ? 'Đã đối chiếu tên trường và bổ sung vào danh mục chính thức.'
              : 'Đề xuất chưa đủ thông tin xác thực tên trường/địa phương.',
        }),
      });
      setActionMsg(
        decision === 'approved'
          ? 'Đã duyệt đề xuất và bổ sung trường học vào danh mục chính thức.'
          : 'Đã từ chối đề xuất trường học.',
      );
      await Promise.all([loadAdmin(), loadAdminInstitutions(filterProvinceId)]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể duyệt đề xuất trường học.');
    }
  }

  async function handleCreateInstitution(e: React.FormEvent) {
    e.preventDefault();
    if (!newInstProvinceId || !newInstTypeId || newInstName.trim().length < 4) return;
    setCreatingInst(true);
    setError(null);
    setActionMsg(null);
    try {
      await apiRequest('/api/admin/institutions', {
        method: 'POST',
        body: JSON.stringify({
          name: newInstName.trim(),
          shortName: newInstShortName.trim(),
          provinceId: Number(newInstProvinceId),
          typeId: Number(newInstTypeId),
          website: newInstWebsite.trim() || undefined,
        }),
      });
      setActionMsg(`Đã thêm trường "${newInstName.trim()}" vào danh mục chính thức.`);
      setNewInstName('');
      setNewInstShortName('');
      setNewInstWebsite('');
      await Promise.all([loadAdmin(), loadAdminInstitutions(filterProvinceId)]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể thêm trường học mới.');
    } finally {
      setCreatingInst(false);
    }
  }

  if (loading) {
    return (
      <div className="space-y-4">
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <SkeletonBlock className="h-24 rounded-2xl" />
          <SkeletonBlock className="h-24 rounded-2xl" />
          <SkeletonBlock className="h-24 rounded-2xl" />
          <SkeletonBlock className="h-24 rounded-2xl" />
        </div>
        <SkeletonBlock className="h-64 rounded-3xl" />
      </div>
    );
  }

  if (error && !data) {
    return (
      <div className="p-4 rounded-2xl bg-rose-50 border border-rose-200 text-rose-800 text-sm">
        {error}
      </div>
    );
  }

  if (!data) {
    return null;
  }

  const suggestionCount = data.institutionSuggestions?.length ?? 0;
  const tabsList: Array<{ id: typeof tab; label: string }> = [
    { id: 'verifications', label: `Xác minh (${data.verifications.length})` },
    { id: 'reports', label: `Báo cáo & An toàn (${data.reports.length})` },
    { id: 'institutions', label: `Trường học & Đề xuất (${suggestionCount})` },
    { id: 'users', label: `Người dùng (${data.users.length})` },
    ...(isSuperAdmin ? [{ id: 'staff' as const, label: 'Phân quyền' }] : []),
    ...(canBanOrConfig ? [{ id: 'configs' as const, label: 'Cấu hình' }] : []),
    { id: 'audit', label: `Audit Log (${data.auditLogs.length})` },
  ];

  const provinceDist = data.provinceDistribution ?? [];
  const maxProvinceCount = Math.max(1, ...provinceDist.map((item) => item.count));

  const safetyPolicy = data.configs?.find((c) => c.key === 'safety_policy')?.valueJson ?? null;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900">
            Bảng điều khiển Quản trị &amp; Kiểm duyệt
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Quyền hiện tại:{' '}
            <span className="font-semibold text-slate-900">
              {effectiveRole === 'super_admin'
                ? 'Super Admin (Toàn quyền)'
                : effectiveRole === 'admin'
                  ? 'Admin (Quản trị & Cấu hình)'
                  : 'Moderator (Kiểm duyệt & Xác minh)'}
            </span>
            {' · '}Mọi thao tác quản trị đều được ghi nhận Audit Log.
          </p>
        </div>
      </div>

      {actionMsg && (
        <div className="p-3.5 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-sm">
          {actionMsg}
        </div>
      )}

      {error && (
        <div className="p-3.5 rounded-2xl bg-rose-50 border border-rose-200 text-rose-800 text-sm">
          {error}
        </div>
      )}

      {/* KPI Strip */}
      <FadeIn className="grid grid-cols-2 lg:grid-cols-5 gap-4">
        <div className="bg-white rounded-2xl border border-slate-200 p-4">
          <p className="text-xs text-slate-500">Tổng thành viên</p>
          <p className="font-mono-tabular text-2xl font-bold text-slate-900 mt-1">
            {data.stats.totalUsers}
          </p>
          <p className="text-xs text-emerald-700 mt-1">
            {data.stats.verifiedStudents} Verified · {data.stats.minorGroupUsers} nhóm 16–17
          </p>
        </div>
        <div className="bg-white rounded-2xl border border-slate-200 p-4">
          <p className="text-xs text-slate-500">Match &amp; Chat</p>
          <p className="font-mono-tabular text-2xl font-bold text-slate-900 mt-1">
            {data.stats.activeMatches} Match
          </p>
          <p className="text-xs text-slate-600 mt-1 font-mono-tabular">
            {data.stats.totalMessages} tin nhắn
          </p>
        </div>
        <div className="bg-white rounded-2xl border border-slate-200 p-4">
          <p className="text-xs text-slate-500">Chờ duyệt sinh viên</p>
          <p className="font-mono-tabular text-2xl font-bold text-blue-700 mt-1">
            {data.stats.pendingVerifications}
          </p>
        </div>
        <div className="bg-white rounded-2xl border border-slate-200 p-4">
          <p className="text-xs text-slate-500">Báo cáo chờ xử lý</p>
          <p className="font-mono-tabular text-2xl font-bold text-rose-600 mt-1">
            {data.stats.pendingReports}
          </p>
        </div>
        <div className="bg-white rounded-2xl border border-slate-200 p-4 col-span-2 lg:col-span-1">
          <p className="text-xs text-slate-500">Danh mục Trường &amp; Địa phương</p>
          <p className="font-mono-tabular text-2xl font-bold text-teal-700 mt-1">
            {data.stats.totalInstitutions ?? catalogInstitutions.length} trường
          </p>
          <p className="text-xs text-slate-600 mt-1">
            {data.stats.totalProvinces ?? 34} ĐVHC · {data.stats.pendingInstitutionSuggestions ?? 0}{' '}
            đề xuất chờ
          </p>
        </div>
      </FadeIn>

      {/* Lightweight Province Distribution Visualization */}
      {provinceDist.length > 0 && (
        <FadeIn delay={0.05} className="bg-white rounded-3xl border border-slate-200 p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-display text-sm font-bold text-slate-900 inline-flex items-center gap-2">
              <MapPin className="w-4 h-4 text-rose-500" />
              <span>Phân bố thành viên theo Tỉnh/Thành phố</span>
            </h2>
            <span className="text-[11px] text-slate-500">Top {provinceDist.length} địa phương</span>
          </div>
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-x-6 gap-y-3">
            {provinceDist.map((item) => {
              const pct = Math.round((item.count / maxProvinceCount) * 100);
              return (
                <div key={item.label} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-slate-700 truncate">{item.label}</span>
                    <span className="font-mono-tabular font-semibold text-slate-900">
                      {item.count}
                    </span>
                  </div>
                  <AnimatedProgressBar
                    percent={pct}
                    barClassName="bg-gradient-to-r from-rose-500 to-teal-500"
                  />
                </div>
              );
            })}
          </div>
        </FadeIn>
      )}

      {/* Animated Tabs */}
      <div className="flex flex-wrap gap-1 p-1 bg-slate-200/70 rounded-2xl w-fit max-w-full">
        {tabsList.map((item) => {
          const isActive = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`relative px-4 py-2 rounded-xl text-xs font-semibold cursor-pointer whitespace-nowrap transition-colors ${
                isActive ? 'text-slate-900' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {isActive && (
                <motion.span
                  layoutId="admin-tab-bg"
                  transition={{ duration: 0.2, ease: MOTION_EASE }}
                  className="absolute inset-0 bg-white rounded-xl shadow-sm"
                />
              )}
              <span className="relative z-10">{item.label}</span>
            </button>
          );
        })}
      </div>

      {/* Verifications Tab */}
      {tab === 'verifications' && (
        <div className="bg-white rounded-3xl border border-slate-200 divide-y divide-slate-100 overflow-hidden">
          {data.verifications.length === 0 ? (
            <div className="p-10 text-center text-sm text-slate-500">
              Chưa có hồ sơ xác minh thẻ sinh viên hoặc giấy tờ nào cần duyệt.
            </div>
          ) : (
            data.verifications.map((v) => (
              <div key={v.id} className="p-4 sm:p-5 flex flex-wrap items-center justify-between gap-4">
                <div className="space-y-1">
                  <p className="text-sm font-bold text-slate-900">
                    {v.userDisplayName} · {v.university}
                  </p>
                  <p className="text-xs text-slate-500">
                    Loại giấy tờ:{' '}
                    {v.method === 'student_document' ? 'Giấy xác nhận sinh viên' : 'Thẻ sinh viên'}{' '}
                    · MSSV:{' '}
                    <span className="font-mono-tabular">{v.studentCode || 'Không có'}</span> ·
                    Trạng thái: <span className="font-semibold text-slate-800">{v.status}</span>
                  </p>
                  {v.documentUrl && (
                    <button
                      type="button"
                      onClick={() => setPreviewDocUrl(v.documentUrl!)}
                      className="text-xs font-semibold text-blue-600 hover:underline cursor-pointer"
                    >
                      Xem ảnh giấy tờ xác minh
                    </button>
                  )}
                </div>
                {v.status === 'pending' && (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => reviewVerification(v.id, 'approved')}
                      className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-emerald-600 text-white text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Check className="w-3.5 h-3.5" />
                      <span>Duyệt Verified</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => reviewVerification(v.id, 'rejected')}
                      className="min-h-[38px] px-3.5 py-1.5 rounded-xl border border-slate-300 text-slate-700 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                      <span>Từ chối</span>
                    </button>
                  </div>
                )}
              </div>
            ))
          )}
        </div>
      )}

      {/* Reports Tab */}
      {tab === 'reports' && (
        <div className="bg-white rounded-3xl border border-slate-200 divide-y divide-slate-100 overflow-hidden">
          {data.reports.length === 0 ? (
            <div className="p-10 text-center text-sm text-slate-500">
              Chưa có báo cáo vi phạm hoặc khiếu nại nào trong hệ thống.
            </div>
          ) : (
            data.reports.map((r) => (
              <div key={r.id} className="p-4 sm:p-5 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-sm font-bold text-slate-900">
                    {r.reporterName} báo cáo {r.reportedName} · {r.reason}
                  </p>
                  <span className="font-mono-tabular text-xs font-semibold text-slate-600">
                    Trạng thái: {r.status}
                    {r.aiRiskScore != null ? ` · Điểm rủi ro: ${r.aiRiskScore}/100` : ''}
                  </span>
                </div>
                <p className="text-xs text-slate-600">{r.details}</p>
                {r.aiAssessment && (
                  <p className="text-xs text-blue-800 bg-blue-50 px-3 py-2 rounded-xl">
                    Đánh giá quy tắc hỗ trợ: {r.aiAssessment}
                  </p>
                )}
                {(r.status === 'pending' || r.status === 'appealed') && (
                  <div className="flex flex-wrap gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => reviewReport(r.id, 'warned')}
                      className="px-3 py-1.5 rounded-xl bg-amber-600 text-white text-xs font-semibold cursor-pointer"
                    >
                      Cảnh báo tài khoản
                    </button>
                    <button
                      type="button"
                      onClick={() => reviewReport(r.id, 'suspended')}
                      className="px-3 py-1.5 rounded-xl bg-rose-600 text-white text-xs font-semibold cursor-pointer"
                    >
                      Tạm khóa
                    </button>
                    {canBanOrConfig && (
                      <button
                        type="button"
                        onClick={() => reviewReport(r.id, 'banned')}
                        className="px-3 py-1.5 rounded-xl bg-slate-900 text-white text-xs font-semibold cursor-pointer"
                      >
                        Khóa vĩnh viễn
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => reviewReport(r.id)}
                      className="px-3 py-1.5 rounded-xl border border-slate-300 text-xs font-semibold cursor-pointer"
                    >
                      Đóng báo cáo (An toàn)
                    </button>
                  </div>
                )}
              </div>
            ))
          )}
        </div>
      )}

      {/* Institutions & Suggestions Tab */}
      {tab === 'institutions' && (
        <div className="space-y-6">
          {/* Student Institution Suggestions Queue */}
          <div className="bg-white rounded-3xl border border-slate-200 overflow-hidden">
            <div className="p-4 sm:p-5 border-b border-slate-100 flex items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-base font-bold text-slate-900 inline-flex items-center gap-2">
                  <Building2 className="w-4 h-4 text-rose-500" />
                  <span>Đề xuất bổ sung trường mới từ sinh viên</span>
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Khi duyệt, trường mới sẽ được tự động thêm vào danh mục chính thức theo Tỉnh/Thành phố tương ứng.
                </p>
              </div>
            </div>

            {!data.institutionSuggestions || data.institutionSuggestions.length === 0 ? (
              <div className="p-8 text-center text-sm text-slate-500">
                Chưa có đề xuất bổ sung trường nào từ sinh viên.
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {data.institutionSuggestions.map((s) => (
                  <div
                    key={s.id}
                    className="p-4 sm:p-5 flex flex-wrap items-center justify-between gap-4"
                  >
                    <div className="space-y-1 min-w-0">
                      <p className="text-sm font-bold text-slate-900">
                        {s.name}{' '}
                        {s.shortName ? (
                          <span className="text-slate-500 font-semibold">({s.shortName})</span>
                        ) : null}
                      </p>
                      <p className="text-xs text-slate-600">
                        Địa phương: <strong>{s.provinceName}</strong> · Loại hình:{' '}
                        <strong>{s.typeName}</strong> · Đề xuất bởi: {s.suggestedByName}
                      </p>
                      {(s.website || s.note) && (
                        <p className="text-xs text-slate-500">
                          {s.website ? `Web: ${s.website}` : ''}
                          {s.website && s.note ? ' · ' : ''}
                          {s.note}
                        </p>
                      )}
                      <p className="text-xs">
                        Trạng thái:{' '}
                        <span
                          className={`font-semibold ${
                            s.status === 'approved'
                              ? 'text-emerald-700'
                              : s.status === 'rejected'
                                ? 'text-rose-700'
                                : 'text-amber-700'
                          }`}
                        >
                          {s.status}
                        </span>
                      </p>
                    </div>

                    {s.status === 'pending' && (
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => reviewInstitutionSuggestion(s.id, 'approved')}
                          className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Check className="w-3.5 h-3.5" />
                          <span>Duyệt &amp; Thêm trường</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => reviewInstitutionSuggestion(s.id, 'rejected')}
                          className="min-h-[38px] px-3.5 py-1.5 rounded-xl border border-slate-300 hover:bg-slate-50 text-slate-700 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                        >
                          <X className="w-3.5 h-3.5" />
                          <span>Từ chối</span>
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Official Institution Catalog & Add New */}
          <div className="grid lg:grid-cols-3 gap-6">
            <form
              onSubmit={handleCreateInstitution}
              className="bg-white rounded-3xl border border-slate-200 p-5 space-y-3.5 h-fit"
            >
              <h3 className="font-display text-base font-bold text-slate-900 inline-flex items-center gap-2">
                <PlusCircle className="w-4 h-4 text-teal-600" />
                <span>Thêm trường vào danh mục</span>
              </h3>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Tỉnh/Thành phố (34 ĐVHC) *
                </label>
                <select
                  value={newInstProvinceId}
                  onChange={(e) => setNewInstProvinceId(e.target.value)}
                  className="w-full min-h-[40px] px-3 py-2 rounded-xl border border-slate-300 text-xs bg-white"
                >
                  {provinces.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Loại hình trường *
                </label>
                <select
                  value={newInstTypeId}
                  onChange={(e) => setNewInstTypeId(e.target.value)}
                  className="w-full min-h-[40px] px-3 py-2 rounded-xl border border-slate-300 text-xs bg-white"
                >
                  {instTypes.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Tên đầy đủ của trường *
                </label>
                <input
                  type="text"
                  required
                  minLength={4}
                  value={newInstName}
                  onChange={(e) => setNewInstName(e.target.value)}
                  placeholder="VD: Trường Đại học Công nghệ Thông tin..."
                  className="w-full min-h-[40px] px-3 py-2 rounded-xl border border-slate-300 text-xs"
                />
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Tên viết tắt
                  </label>
                  <input
                    type="text"
                    value={newInstShortName}
                    onChange={(e) => setNewInstShortName(e.target.value)}
                    placeholder="VD: UIT"
                    className="w-full min-h-[40px] px-3 py-2 rounded-xl border border-slate-300 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Website</label>
                  <input
                    type="url"
                    value={newInstWebsite}
                    onChange={(e) => setNewInstWebsite(e.target.value)}
                    placeholder="https://..."
                    className="w-full min-h-[40px] px-3 py-2 rounded-xl border border-slate-300 text-xs"
                  />
                </div>
              </div>
              <button
                type="submit"
                disabled={creatingInst}
                className="w-full min-h-[42px] px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-60 text-white text-xs font-semibold cursor-pointer"
              >
                {creatingInst ? 'Đang lưu...' : 'Thêm trường chính thức'}
              </button>
            </form>

            <div className="lg:col-span-2 bg-white rounded-3xl border border-slate-200 overflow-hidden">
              <div className="p-4 sm:p-5 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
                <h3 className="font-display text-base font-bold text-slate-900 inline-flex items-center gap-2">
                  <GraduationCap className="w-4 h-4 text-slate-700" />
                  <span>Danh mục trường học ({catalogInstitutions.length})</span>
                </h3>
                <select
                  value={filterProvinceId}
                  onChange={(e) => setFilterProvinceId(e.target.value)}
                  className="min-h-[38px] px-3 py-1.5 rounded-xl border border-slate-300 text-xs bg-white"
                >
                  <option value="">Tất cả 34 Tỉnh/Thành phố</option>
                  {provinces.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.shortName} ({p.institutionCount ?? 0})
                    </option>
                  ))}
                </select>
              </div>

              {loadingInstitutions ? (
                <div className="p-5 space-y-2.5">
                  <SkeletonBlock className="h-10 w-full" />
                  <SkeletonBlock className="h-10 w-full" />
                  <SkeletonBlock className="h-10 w-full" />
                </div>
              ) : catalogInstitutions.length === 0 ? (
                <div className="p-8 text-center text-sm text-slate-500">
                  Không có trường học nào trong địa phương đã lọc.
                </div>
              ) : (
                <div className="max-h-[420px] overflow-y-auto divide-y divide-slate-100">
                  {catalogInstitutions.map((inst) => (
                    <div
                      key={inst.id}
                      className="px-4 py-3 flex items-center justify-between gap-3 text-xs"
                    >
                      <div className="min-w-0">
                        <p className="font-semibold text-slate-900 truncate">{inst.name}</p>
                        <p className="text-slate-500 truncate">
                          {inst.shortName} · {inst.typeName} · {inst.provinceName}
                        </p>
                      </div>
                      {inst.website && (
                        <span className="text-[11px] text-slate-400 shrink-0 truncate max-w-[160px]">
                          {inst.website}
                        </span>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Users Management Tab */}
      {tab === 'users' && (
        <div className="bg-white rounded-3xl border border-slate-200 overflow-x-auto">
          {data.users.length === 0 ? (
            <div className="p-10 text-center text-sm text-slate-500">
              Chưa có tài khoản thành viên nào trong hệ thống.
            </div>
          ) : (
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <tr>
                  <th className="py-3 px-4 font-semibold">Thành viên</th>
                  <th className="py-3 px-4 font-semibold">Trường</th>
                  <th className="py-3 px-4 font-semibold">Nhóm tuổi</th>
                  <th className="py-3 px-4 font-semibold">Vai trò</th>
                  <th className="py-3 px-4 font-semibold">Trạng thái</th>
                  <th className="py-3 px-4 font-semibold text-right">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.users.map((u) => (
                  <tr key={u.id} className="hover:bg-slate-50/70">
                    <td className="py-3 px-4">
                      <p className="font-semibold text-slate-900">{u.displayName}</p>
                      <p className="text-slate-500">{u.email}</p>
                    </td>
                    <td className="py-3 px-4 text-slate-700">{u.university}</td>
                    <td className="py-3 px-4 font-mono-tabular">
                      {u.ageGroup === '16_17' ? '16–17' : '18+'}
                    </td>
                    <td className="py-3 px-4 font-mono-tabular text-slate-700">
                      {u.adminRole || u.role}
                    </td>
                    <td className="py-3 px-4 font-semibold text-slate-800">{u.status}</td>
                    <td className="py-3 px-4 text-right space-x-2 whitespace-nowrap">
                      {u.id !== currentUserId && u.role !== 'admin' && (
                        <>
                          <button
                            type="button"
                            onClick={() => updateUserStatus(u.id, 'active')}
                            className="px-2.5 py-1 rounded-lg border border-slate-300 hover:bg-slate-100 cursor-pointer"
                          >
                            Kích hoạt
                          </button>
                          <button
                            type="button"
                            onClick={() => updateUserStatus(u.id, 'suspended')}
                            className="px-2.5 py-1 rounded-lg border border-rose-300 text-rose-700 hover:bg-rose-50 cursor-pointer"
                          >
                            Tạm khóa
                          </button>
                          {canBanOrConfig && (
                            <button
                              type="button"
                              onClick={() => updateUserStatus(u.id, 'banned')}
                              className="px-2.5 py-1 rounded-lg bg-slate-900 text-white hover:bg-slate-800 cursor-pointer"
                            >
                              Khóa vĩnh viễn
                            </button>
                          )}
                        </>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}

      {/* Staff RBAC Management Tab (Super Admin Only) */}
      {tab === 'staff' && isSuperAdmin && (
        <div className="bg-white rounded-3xl border border-slate-200 overflow-x-auto">
          <div className="p-4 border-b border-slate-100 flex items-center gap-2 text-xs text-slate-600">
            <UserCog className="w-4 h-4 text-rose-600 shrink-0" />
            <span>
              Chỉ Super Admin có quyền cấp hoặc thu hồi vai trò Admin / Moderator cho các tài khoản
              trong hệ thống.
            </span>
          </div>
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
              <tr>
                <th className="py-3 px-4 font-semibold">Tài khoản</th>
                <th className="py-3 px-4 font-semibold">Quyền hiện tại</th>
                <th className="py-3 px-4 font-semibold text-right">Phân quyền</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {data.users.map((u) => {
                const isTargetSuperAdmin = u.adminRole === 'super_admin' || u.id === currentUserId;
                return (
                  <tr key={u.id}>
                    <td className="py-3 px-4">
                      <p className="font-semibold text-slate-900">{u.displayName}</p>
                      <p className="text-slate-500">{u.email}</p>
                    </td>
                    <td className="py-3 px-4 font-mono-tabular font-semibold text-slate-800">
                      {u.adminRole || u.role}
                    </td>
                    <td className="py-3 px-4 text-right space-x-2 whitespace-nowrap">
                      {isTargetSuperAdmin ? (
                        <span className="text-slate-400">Không thể sửa quyền Super Admin</span>
                      ) : (
                        <>
                          <button
                            type="button"
                            onClick={() => updateStaffRole(u.id, 'user')}
                            className="px-2.5 py-1 rounded-lg border border-slate-300 hover:bg-slate-100 cursor-pointer"
                          >
                            Thành viên
                          </button>
                          <button
                            type="button"
                            onClick={() => updateStaffRole(u.id, 'moderator')}
                            className="px-2.5 py-1 rounded-lg border border-blue-300 text-blue-700 hover:bg-blue-50 cursor-pointer"
                          >
                            Cấp Moderator
                          </button>
                          <button
                            type="button"
                            onClick={() => updateStaffRole(u.id, 'admin')}
                            className="px-2.5 py-1 rounded-lg border border-rose-300 text-rose-700 hover:bg-rose-50 cursor-pointer"
                          >
                            Cấp Admin
                          </button>
                        </>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Platform Configs Tab (Admin / Super Admin Only) */}
      {tab === 'configs' && canBanOrConfig && (
        <div className="bg-white rounded-3xl border border-slate-200 p-6 space-y-4">
          <div className="flex items-center gap-2">
            <Sliders className="w-5 h-5 text-slate-700" />
            <h2 className="font-display text-lg font-bold text-slate-900">
              Cấu hình Chính sách An toàn Hệ thống
            </h2>
          </div>
          {!safetyPolicy ? (
            <p className="text-sm text-slate-500">Chưa có bản ghi cấu hình.</p>
          ) : (
            <div className="space-y-3 text-sm">
              {[
                {
                  key: 'enforceStrictMinorIsolation',
                  label: 'Tách biệt nghiêm ngặt nhóm tuổi 16–17 và 18+',
                },
                {
                  key: 'requireManualReviewBeforePermanentBan',
                  label: 'Yêu cầu kiểm duyệt viên xác nhận trước khi khóa vĩnh viễn',
                },
                {
                  key: 'allowUnverifiedLimitedMode',
                  label: 'Cho phép tài khoản mới sử dụng chế độ giới hạn trước khi xác minh SV',
                },
              ].map((item) => (
                <div
                  key={item.key}
                  className="p-4 rounded-2xl bg-slate-50 border border-slate-200 flex items-center justify-between gap-4"
                >
                  <span className="font-medium text-slate-800">{item.label}</span>
                  <button
                    type="button"
                    onClick={() => toggleSafetyPolicyFlag('safety_policy', safetyPolicy, item.key)}
                    className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold cursor-pointer ${
                      safetyPolicy[item.key]
                        ? 'bg-emerald-600 text-white'
                        : 'bg-slate-200 text-slate-700'
                    }`}
                  >
                    {safetyPolicy[item.key] ? 'Đang bật' : 'Đang tắt'}
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Audit Logs Tab */}
      {tab === 'audit' && (
        <div className="bg-white rounded-3xl border border-slate-200 divide-y divide-slate-100 overflow-hidden">
          {data.auditLogs.length === 0 ? (
            <div className="p-10 text-center text-sm text-slate-500">
              Chưa có nhật ký Audit Log nào được ghi nhận.
            </div>
          ) : (
            data.auditLogs.map((log) => (
              <div key={log.id} className="p-4 flex items-center justify-between gap-4 text-xs">
                <div className="flex items-center gap-2.5">
                  {log.action.includes('VERIFICATION') ? (
                    <ShieldCheck className="w-4 h-4 text-emerald-600" />
                  ) : (
                    <FileText className="w-4 h-4 text-slate-500" />
                  )}
                  <div>
                    <span className="font-semibold text-slate-900">{log.adminName}</span> ·{' '}
                    <span className="font-mono-tabular text-slate-700">{log.action}</span> ·{' '}
                    <span className="text-slate-500">
                      {log.targetType}#{log.targetId ?? '-'}
                    </span>
                  </div>
                </div>
                <span className="font-mono-tabular text-slate-400">
                  {new Date(log.createdAt).toLocaleString('vi-VN')}
                </span>
              </div>
            ))
          )}
        </div>
      )}

      {/* Document Preview Modal */}
      <ModalTransition
        open={Boolean(previewDocUrl)}
        onClose={() => setPreviewDocUrl(null)}
        ariaLabel="Giấy tờ xác minh sinh viên"
        panelClassName="bg-white rounded-3xl max-w-lg w-full p-5 space-y-4 shadow-2xl border border-slate-200"
      >
        <div className="flex items-center justify-between">
          <h3 className="font-display font-bold text-slate-900">
            Giấy tờ xác minh sinh viên
          </h3>
          <button
            type="button"
            onClick={() => setPreviewDocUrl(null)}
            className="p-1.5 rounded-lg hover:bg-slate-100 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        {previewDocUrl && (
          <img
            src={previewDocUrl}
            alt="Tài liệu xác minh sinh viên"
            className="w-full max-h-[65vh] object-contain rounded-2xl border border-slate-200 bg-slate-50"
          />
        )}
      </ModalTransition>
    </div>
  );
}
