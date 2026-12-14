import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Building2,
  Check,
  ChevronDown,
  Globe,
  GraduationCap,
  MapPin,
  PlusCircle,
  Search,
  Sparkles,
  X,
} from 'lucide-react';
import { apiRequest } from '../lib/api.ts';
import type { InstitutionItem, InstitutionTypeItem, ProvinceItem } from '../types/app.ts';
import { applyCascadingProvinceChange } from '../utils/matchingRules.ts';
import { DropdownTransition, ModalTransition, SkeletonBlock } from './MotionPrimitives.tsx';

function foldVietnamese(input: string): string {
  return input
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .trim();
}

// Module-level cache for provinces & institution types (loaded once cleanly)
let cachedProvincesPromise: Promise<ProvinceItem[]> | null = null;
let cachedTypesPromise: Promise<InstitutionTypeItem[]> | null = null;

async function fetchProvincesCached(): Promise<ProvinceItem[]> {
  if (!cachedProvincesPromise) {
    cachedProvincesPromise = apiRequest<{ provinces: ProvinceItem[] }>(
      '/api/catalog/provinces',
      {},
      false,
    )
      .then((res) => res.provinces)
      .catch((err) => {
        cachedProvincesPromise = null;
        throw err;
      });
  }
  return cachedProvincesPromise;
}

async function fetchTypesCached(): Promise<InstitutionTypeItem[]> {
  if (!cachedTypesPromise) {
    cachedTypesPromise = apiRequest<{ types: InstitutionTypeItem[] }>(
      '/api/catalog/institution-types',
      {},
      false,
    )
      .then((res) => res.types)
      .catch((err) => {
        cachedTypesPromise = null;
        throw err;
      });
  }
  return cachedTypesPromise;
}

export interface LocationInstitutionValue {
  provinceId: number | null;
  provinceName: string;
  institutionTypeId: number | null;
  institutionId: number | null;
  institutionName: string;
}

interface LocationInstitutionPickerProps {
  provinceId: number | null;
  institutionTypeId?: number | null;
  institutionId: number | null;
  institutionName?: string;
  onChange: (next: LocationInstitutionValue) => void;
  requiredProvince?: boolean;
  requiredInstitution?: boolean;
  allowSuggestSchool?: boolean;
  isAuthenticated?: boolean;
  clearableProvince?: boolean;
  compact?: boolean;
  provinceLabel?: string;
  schoolLabel?: string;
  showTypeFilter?: boolean;
  testIdPrefix?: string;
}

export function LocationInstitutionPicker({
  provinceId,
  institutionTypeId = null,
  institutionId,
  institutionName = '',
  onChange,
  requiredProvince = false,
  requiredInstitution = false,
  allowSuggestSchool = true,
  isAuthenticated = false,
  clearableProvince = false,
  compact = false,
  provinceLabel = 'Tỉnh/Thành phố (34 ĐVHC)',
  schoolLabel = 'Trường học',
  showTypeFilter = true,
  testIdPrefix = 'loc-picker',
}: LocationInstitutionPickerProps) {
  const [provinces, setProvinces] = useState<ProvinceItem[]>([]);
  const [types, setTypes] = useState<InstitutionTypeItem[]>([]);
  const [institutions, setInstitutions] = useState<InstitutionItem[]>([]);
  const [loadingCatalog, setLoadingCatalog] = useState(true);
  const [loadingSchools, setLoadingSchools] = useState(false);

  const [provinceOpen, setProvinceOpen] = useState(false);
  const [provinceSearch, setProvinceSearch] = useState('');
  const [schoolOpen, setSchoolOpen] = useState(false);
  const [schoolSearch, setSchoolSearch] = useState('');
  const [selectedTypeId, setSelectedTypeId] = useState<number | null>(institutionTypeId ?? null);

  // Suggest new institution modal state
  const [suggestOpen, setSuggestOpen] = useState(false);
  const [suggestName, setSuggestName] = useState('');
  const [suggestShortName, setSuggestShortName] = useState('');
  const [suggestTypeId, setSuggestTypeId] = useState<number>(1);
  const [suggestWebsite, setSuggestWebsite] = useState('');
  const [suggestNote, setSuggestNote] = useState('');
  const [suggestSaving, setSuggestSaving] = useState(false);
  const [suggestFeedback, setSuggestFeedback] = useState<{ tone: 'ok' | 'err'; text: string } | null>(
    null,
  );

  const provinceWrapperRef = useRef<HTMLDivElement>(null);
  const schoolWrapperRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setSelectedTypeId(institutionTypeId ?? null);
  }, [institutionTypeId]);

  useEffect(() => {
    let active = true;
    setLoadingCatalog(true);
    Promise.all([fetchProvincesCached(), fetchTypesCached()])
      .then(([provList, typeList]) => {
        if (!active) return;
        setProvinces(provList);
        setTypes(typeList);
        if (typeList[0]) setSuggestTypeId(typeList[0].id);
      })
      .finally(() => {
        if (active) setLoadingCatalog(false);
      });
    return () => {
      active = false;
    };
  }, []);

  // Close dropdowns when clicking outside
  useEffect(() => {
    function handleOutside(e: MouseEvent) {
      const target = e.target as Node;
      if (provinceWrapperRef.current && !provinceWrapperRef.current.contains(target)) {
        setProvinceOpen(false);
      }
      if (schoolWrapperRef.current && !schoolWrapperRef.current.contains(target)) {
        setSchoolOpen(false);
      }
    }
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  // Strictly fetch institutions ONLY when provinceId is selected
  useEffect(() => {
    if (!provinceId) {
      setInstitutions([]);
      setLoadingSchools(false);
      return;
    }

    let cancelled = false;
    setLoadingSchools(true);
    const params = new URLSearchParams({ provinceId: String(provinceId) });
    if (selectedTypeId) {
      params.set('typeId', String(selectedTypeId));
    }

    apiRequest<{ institutions: InstitutionItem[] }>(
      `/api/catalog/institutions?${params.toString()}`,
      {},
      false,
    )
      .then((res) => {
        if (!cancelled) setInstitutions(res.institutions);
      })
      .catch(() => {
        if (!cancelled) setInstitutions([]);
      })
      .finally(() => {
        if (!cancelled) setLoadingSchools(false);
      });

    return () => {
      cancelled = true;
    };
  }, [provinceId, selectedTypeId]);

  const selectedProvince = useMemo(
    () => provinces.find((p) => p.id === provinceId) ?? null,
    [provinces, provinceId],
  );

  const selectedInstitution = useMemo(
    () => institutions.find((i) => i.id === institutionId) ?? null,
    [institutions, institutionId],
  );

  const filteredProvinces = useMemo(() => {
    const q = foldVietnamese(provinceSearch);
    if (!q) return provinces;
    return provinces.filter((p) => {
      const haystack = [p.name, p.shortName, p.region, ...(p.mergedFromJson ?? [])]
        .map(foldVietnamese)
        .join(' ');
      return haystack.includes(q);
    });
  }, [provinces, provinceSearch]);

  const filteredInstitutions = useMemo(() => {
    const q = foldVietnamese(schoolSearch);
    if (!q) return institutions;
    return institutions.filter((inst) => {
      const haystack = [inst.name, inst.shortName, inst.code, ...(inst.aliases ?? [])]
        .map(foldVietnamese)
        .join(' ');
      return haystack.includes(q);
    });
  }, [institutions, schoolSearch]);

  function handleSelectProvince(prov: ProvinceItem | null) {
    const nextProvinceId = prov?.id ?? null;
    const cascaded = applyCascadingProvinceChange(
      {
        provinceId,
        institutionTypeId: selectedTypeId,
        institutionId,
        university: institutionName,
      },
      nextProvinceId,
    );
    setSelectedTypeId(cascaded.institutionTypeId);
    setSchoolSearch('');
    setProvinceSearch('');
    setProvinceOpen(false);
    setSchoolOpen(false);
    onChange({
      provinceId: cascaded.provinceId,
      provinceName: prov?.shortName ?? '',
      institutionTypeId: cascaded.institutionTypeId,
      institutionId: cascaded.institutionId,
      institutionName: cascaded.university,
    });
  }

  function handleSelectType(nextTypeId: number | null) {
    setSelectedTypeId(nextTypeId);
    // If current selected school doesn't match the new type filter, clear school selection safely
    const keepsCurrent =
      selectedInstitution && (!nextTypeId || selectedInstitution.typeId === nextTypeId);
    onChange({
      provinceId,
      provinceName: selectedProvince?.shortName ?? '',
      institutionTypeId: nextTypeId,
      institutionId: keepsCurrent ? institutionId : null,
      institutionName: keepsCurrent ? (selectedInstitution?.name ?? institutionName) : '',
    });
  }

  function handleSelectInstitution(inst: InstitutionItem | null) {
    setSchoolOpen(false);
    setSchoolSearch('');
    onChange({
      provinceId,
      provinceName: selectedProvince?.shortName ?? '',
      institutionTypeId: selectedTypeId,
      institutionId: inst?.id ?? null,
      institutionName: inst?.name ?? '',
    });
  }

  async function handleSubmitSuggestion(e: React.FormEvent) {
    e.preventDefault();
    if (!provinceId) return;
    setSuggestSaving(true);
    setSuggestFeedback(null);
    try {
      await apiRequest('/api/catalog/institution-suggestions', {
        method: 'POST',
        body: JSON.stringify({
          name: suggestName,
          shortName: suggestShortName,
          provinceId,
          typeId: suggestTypeId,
          website: suggestWebsite,
          note: suggestNote,
        }),
      });
      setSuggestFeedback({
        tone: 'ok',
        text: 'Đã gửi đề xuất trường mới tới Quản trị viên. Bạn sẽ nhận thông báo khi được duyệt.',
      });
      setSuggestName('');
      setSuggestShortName('');
      setSuggestWebsite('');
      setSuggestNote('');
    } catch (err) {
      setSuggestFeedback({
        tone: 'err',
        text: err instanceof Error ? err.message : 'Không thể gửi đề xuất.',
      });
    } finally {
      setSuggestSaving(false);
    }
  }

  return (
    <div className={compact ? 'space-y-3' : 'space-y-4'}>
      {/* 1. Province / City Searchable Combobox */}
      <div ref={provinceWrapperRef} className={`relative ${provinceOpen ? 'z-50' : 'z-20'}`}>
        <div className="flex items-center justify-between mb-1">
          <label className="text-xs font-semibold text-slate-700">
            {provinceLabel} {requiredProvince && <span className="text-rose-600">*</span>}
          </label>
          {clearableProvince && provinceId && (
            <button
              type="button"
              onClick={() => handleSelectProvince(null)}
              className="text-[11px] font-semibold text-rose-600 hover:text-rose-700 cursor-pointer"
            >
              Tất cả địa phương
            </button>
          )}
        </div>

        {loadingCatalog ? (
          <SkeletonBlock className="h-[44px] w-full" />
        ) : (
          <button
            type="button"
            data-testid={`${testIdPrefix}-province-trigger`}
            onClick={() => {
              setProvinceOpen((v) => !v);
              setSchoolOpen(false);
            }}
            className="w-full min-h-[44px] px-3.5 py-2 rounded-xl border border-slate-300 bg-white hover:border-slate-400 text-left text-sm flex items-center justify-between gap-2 transition-colors cursor-pointer"
          >
            <span className="inline-flex items-center gap-2 min-w-0">
              <MapPin className="w-4 h-4 text-rose-500 shrink-0" />
              {selectedProvince ? (
                <span className="truncate font-medium text-slate-900">
                  {selectedProvince.name}
                  <span className="ml-1.5 text-xs text-slate-500 font-normal">
                    ({selectedProvince.region})
                  </span>
                </span>
              ) : (
                <span className="text-slate-400 truncate">
                  {clearableProvince
                    ? 'Tất cả 34 Tỉnh/Thành phố'
                    : 'Chọn Tỉnh/Thành phố (hỗ trợ tìm tên mới & cũ)'}
                </span>
              )}
            </span>
            <ChevronDown
              className={`w-4 h-4 text-slate-400 shrink-0 transition-transform duration-150 ${
                provinceOpen ? 'rotate-180' : ''
              }`}
            />
          </button>
        )}

        <DropdownTransition
          open={provinceOpen}
          className="absolute left-0 right-0 z-40 mt-1.5 bg-white border border-slate-200 rounded-2xl shadow-xl overflow-hidden"
        >
          <div className="p-2.5 border-b border-slate-100 bg-slate-50">
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                data-testid={`${testIdPrefix}-province-search`}
                value={provinceSearch}
                onChange={(e) => setProvinceSearch(e.target.value)}
                placeholder="Tìm TP.HCM, Hà Nội, Bình Dương, Quảng Nam..."
                className="w-full min-h-[38px] pl-9 pr-8 py-1.5 rounded-xl border border-slate-200 bg-white text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-rose-500"
                autoFocus
              />
              {provinceSearch && (
                <button
                  type="button"
                  onClick={() => setProvinceSearch('')}
                  aria-label="Xóa tìm kiếm tỉnh"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>

          <div className="max-h-60 overflow-y-auto divide-y divide-slate-100">
            {clearableProvince && (
              <button
                type="button"
                onClick={() => handleSelectProvince(null)}
                className={`w-full px-3.5 py-2.5 text-left text-xs font-semibold flex items-center justify-between hover:bg-slate-50 cursor-pointer ${
                  !provinceId ? 'bg-rose-50 text-rose-700' : 'text-slate-700'
                }`}
              >
                <span>Tất cả 34 Tỉnh/Thành phố</span>
                {!provinceId && <Check className="w-3.5 h-3.5 text-rose-600" />}
              </button>
            )}

            {filteredProvinces.length === 0 ? (
              <div className="px-4 py-6 text-center text-xs text-slate-500">
                Không tìm thấy địa phương phù hợp.
              </div>
            ) : (
              filteredProvinces.map((prov) => {
                const isSelected = prov.id === provinceId;
                const mergedHint =
                  prov.mergedFromJson && prov.mergedFromJson.length > 1
                    ? `Gồm: ${prov.mergedFromJson.join(', ')}`
                    : prov.region;
                return (
                  <button
                    key={prov.id}
                    type="button"
                    data-testid={`${testIdPrefix}-province-option-${prov.code}`}
                    onClick={() => handleSelectProvince(prov)}
                    className={`w-full px-3.5 py-2.5 text-left flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                      isSelected ? 'bg-rose-50/90 text-rose-900' : 'hover:bg-slate-50 text-slate-900'
                    }`}
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-semibold truncate">{prov.name}</p>
                      <p className="text-[11px] text-slate-500 truncate">
                        {mergedHint} · {prov.institutionCount ?? 0} trường
                      </p>
                    </div>
                    {isSelected && <Check className="w-4 h-4 text-rose-600 shrink-0" />}
                  </button>
                );
              })
            )}
          </div>
        </DropdownTransition>
      </div>

      {/* 2. Institution Type Filter (shown cleanly once province selected or compact) */}
      {showTypeFilter && (
        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1.5">
            Loại hình trường
          </label>
          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              disabled={!provinceId}
              onClick={() => handleSelectType(null)}
              className={`min-h-[34px] px-3 py-1 rounded-xl text-xs font-semibold border transition-colors ${
                !provinceId
                  ? 'border-slate-200 bg-slate-100 text-slate-400 cursor-not-allowed'
                  : selectedTypeId === null
                    ? 'border-slate-900 bg-slate-900 text-white cursor-pointer'
                    : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300 cursor-pointer'
              }`}
            >
              Tất cả loại hình
            </button>
            {types.map((t) => {
              const active = selectedTypeId === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  disabled={!provinceId}
                  data-testid={`${testIdPrefix}-type-${t.code}`}
                  onClick={() => handleSelectType(active ? null : t.id)}
                  className={`min-h-[34px] px-3 py-1 rounded-xl text-xs font-semibold border transition-colors ${
                    !provinceId
                      ? 'border-slate-200 bg-slate-100 text-slate-400 cursor-not-allowed'
                      : active
                        ? 'border-rose-500 bg-rose-50 text-rose-700 cursor-pointer'
                        : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300 cursor-pointer'
                  }`}
                >
                  {t.name}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* 3. Dependent Searchable School Picker */}
      <div ref={schoolWrapperRef} className={`relative ${schoolOpen ? 'z-50' : 'z-10'}`}>
        <div className="flex items-center justify-between mb-1">
          <label className="text-xs font-semibold text-slate-700">
            {schoolLabel}{' '}
            {requiredInstitution ? (
              <span className="text-rose-600">*</span>
            ) : (
              <span className="text-[11px] font-normal text-slate-500">(Không bắt buộc)</span>
            )}
          </label>
          {institutionId && !requiredInstitution && (
            <button
              type="button"
              onClick={() => handleSelectInstitution(null)}
              className="text-[11px] font-semibold text-slate-500 hover:text-rose-600 cursor-pointer"
            >
              Bỏ chọn trường
            </button>
          )}
        </div>

        <button
          type="button"
          disabled={!provinceId}
          data-testid={`${testIdPrefix}-school-trigger`}
          onClick={() => {
            if (!provinceId) return;
            setSchoolOpen((v) => !v);
            setProvinceOpen(false);
          }}
          className={`w-full min-h-[44px] px-3.5 py-2 rounded-xl border text-left text-sm flex items-center justify-between gap-2 transition-colors ${
            !provinceId
              ? 'border-slate-200 bg-slate-100 text-slate-400 cursor-not-allowed'
              : 'border-slate-300 bg-white hover:border-slate-400 text-slate-900 cursor-pointer'
          }`}
        >
          <span className="inline-flex items-center gap-2 min-w-0">
            <GraduationCap
              className={`w-4 h-4 shrink-0 ${provinceId ? 'text-teal-600' : 'text-slate-400'}`}
            />
            {!provinceId ? (
              <span className="truncate text-xs text-slate-500">
                Vui lòng chọn Tỉnh/Thành phố trước để xem trường học
              </span>
            ) : loadingSchools ? (
              <span className="truncate text-xs text-slate-500">
                Đang tải danh sách trường tại {selectedProvince?.shortName}...
              </span>
            ) : selectedInstitution ? (
              <span className="truncate font-medium text-slate-900">
                {selectedInstitution.name}
              </span>
            ) : institutionName && institutionName !== 'Chưa chọn trường' ? (
              <span className="truncate font-medium text-slate-800">{institutionName}</span>
            ) : (
              <span className="truncate text-slate-400">
                Chọn trường tại {selectedProvince?.shortName} ({institutions.length} trường)
              </span>
            )}
          </span>
          <ChevronDown
            className={`w-4 h-4 text-slate-400 shrink-0 transition-transform duration-150 ${
              schoolOpen ? 'rotate-180' : ''
            }`}
          />
        </button>

        <DropdownTransition
          open={schoolOpen && Boolean(provinceId)}
          className="absolute left-0 right-0 z-40 mt-1.5 bg-white border border-slate-200 rounded-2xl shadow-xl overflow-hidden"
        >
          <div className="p-2.5 border-b border-slate-100 bg-slate-50">
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                data-testid={`${testIdPrefix}-school-search`}
                value={schoolSearch}
                onChange={(e) => setSchoolSearch(e.target.value)}
                placeholder={`Tìm tên trường hoặc viết tắt (VD: Bách khoa, NEU, FPT) tại ${selectedProvince?.shortName}...`}
                className="w-full min-h-[38px] pl-9 pr-8 py-1.5 rounded-xl border border-slate-200 bg-white text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-500"
                autoFocus
              />
              {schoolSearch && (
                <button
                  type="button"
                  onClick={() => setSchoolSearch('')}
                  aria-label="Xóa tìm kiếm trường"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>

          <div className="max-h-64 overflow-y-auto divide-y divide-slate-100">
            {!requiredInstitution && (
              <button
                type="button"
                onClick={() => handleSelectInstitution(null)}
                className={`w-full px-3.5 py-2.5 text-left text-xs font-semibold flex items-center justify-between hover:bg-slate-50 cursor-pointer ${
                  !institutionId ? 'bg-slate-100 text-slate-900' : 'text-slate-600'
                }`}
              >
                <span>Chưa chọn trường (cập nhật sau)</span>
                {!institutionId && <Check className="w-3.5 h-3.5 text-slate-700" />}
              </button>
            )}

            {loadingSchools ? (
              <div className="p-3 space-y-2">
                <SkeletonBlock className="h-10 w-full" />
                <SkeletonBlock className="h-10 w-full" />
                <SkeletonBlock className="h-10 w-full" />
              </div>
            ) : filteredInstitutions.length === 0 ? (
              <div className="p-5 text-center space-y-2.5">
                <Building2 className="w-7 h-7 text-slate-300 mx-auto" />
                <p className="text-xs font-semibold text-slate-700">
                  Không tìm thấy trường phù hợp tại {selectedProvince?.shortName}
                </p>
                <p className="text-[11px] text-slate-500">
                  Nếu trường của bạn chưa có trong danh mục chính thức, bạn có thể gửi đề xuất bổ sung.
                </p>
                {allowSuggestSchool && isAuthenticated && (
                  <button
                    type="button"
                    data-testid={`${testIdPrefix}-suggest-btn`}
                    onClick={() => {
                      setSchoolOpen(false);
                      setSuggestName(schoolSearch.trim());
                      setSuggestFeedback(null);
                      setSuggestOpen(true);
                    }}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold cursor-pointer"
                  >
                    <PlusCircle className="w-3.5 h-3.5" />
                    <span>Đề xuất bổ sung trường mới</span>
                  </button>
                )}
              </div>
            ) : (
              filteredInstitutions.map((inst) => {
                const isSelected = inst.id === institutionId;
                return (
                  <button
                    key={inst.id}
                    type="button"
                    data-testid={`${testIdPrefix}-school-option-${inst.code}`}
                    onClick={() => handleSelectInstitution(inst)}
                    className={`w-full px-3.5 py-2.5 text-left flex items-center justify-between gap-3 transition-colors cursor-pointer ${
                      isSelected ? 'bg-teal-50 text-teal-950' : 'hover:bg-slate-50 text-slate-900'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="w-8 h-8 rounded-lg bg-slate-100 border border-slate-200 flex items-center justify-center text-[10px] font-bold text-slate-700 shrink-0">
                        {inst.shortName.slice(0, 4).toUpperCase()}
                      </span>
                      <div className="min-w-0">
                        <p className="text-xs font-semibold truncate">{inst.name}</p>
                        <p className="text-[11px] text-slate-500 truncate">
                          {inst.shortName} · {inst.typeName}
                        </p>
                      </div>
                    </div>
                    {isSelected && <Check className="w-4 h-4 text-teal-600 shrink-0" />}
                  </button>
                );
              })
            )}
          </div>

          {allowSuggestSchool && isAuthenticated && filteredInstitutions.length > 0 && (
            <div className="p-2.5 bg-slate-50 border-t border-slate-100 flex items-center justify-between gap-2">
              <span className="text-[11px] text-slate-500 truncate">
                Thiếu trường của bạn tại {selectedProvince?.shortName}?
              </span>
              <button
                type="button"
                data-testid={`${testIdPrefix}-suggest-btn`}
                onClick={() => {
                  setSchoolOpen(false);
                  setSuggestFeedback(null);
                  setSuggestOpen(true);
                }}
                className="text-[11px] font-semibold text-rose-600 hover:text-rose-700 inline-flex items-center gap-1 shrink-0 cursor-pointer"
              >
                <PlusCircle className="w-3.5 h-3.5" />
                <span>Đề xuất bổ sung</span>
              </button>
            </div>
          )}
        </DropdownTransition>

        {selectedInstitution?.website && (
          <p className="mt-1 text-[11px] text-slate-500 inline-flex items-center gap-1">
            <Globe className="w-3 h-3 text-slate-400" />
            <span>Nguồn chính thức: {selectedInstitution.website}</span>
          </p>
        )}
      </div>

      {/* Suggest New Institution Modal */}
      <ModalTransition
        open={suggestOpen}
        onClose={() => setSuggestOpen(false)}
        ariaLabel="Đề xuất bổ sung trường mới"
        panelClassName="bg-white rounded-3xl max-w-md w-full p-6 shadow-2xl border border-slate-200 space-y-4"
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h3 className="font-display text-lg font-bold text-slate-900">
              Đề xuất bổ sung trường mới
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Địa phương: <strong className="text-slate-700">{selectedProvince?.name}</strong>
            </p>
          </div>
          <button
            type="button"
            onClick={() => setSuggestOpen(false)}
            className="min-h-[36px] min-w-[36px] rounded-full hover:bg-slate-100 flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4 text-slate-500" />
          </button>
        </div>

        <form onSubmit={handleSubmitSuggestion} className="space-y-3">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Tên đầy đủ của trường *
            </label>
            <input
              type="text"
              required
              minLength={4}
              value={suggestName}
              onChange={(e) => setSuggestName(e.target.value)}
              placeholder="VD: Trường Đại học Kỹ thuật - Công nghệ ..."
              className="w-full min-h-[40px] px-3 py-2 rounded-xl border border-slate-300 text-xs"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Tên viết tắt
              </label>
              <input
                type="text"
                value={suggestShortName}
                onChange={(e) => setSuggestShortName(e.target.value)}
                placeholder="VD: ĐH KTCN"
                className="w-full min-h-[40px] px-3 py-2 rounded-xl border border-slate-300 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Loại hình *</label>
              <select
                value={suggestTypeId}
                onChange={(e) => setSuggestTypeId(Number(e.target.value))}
                className="w-full min-h-[40px] px-3 py-2 rounded-xl border border-slate-300 text-xs bg-white"
              >
                {types.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Website chính thức (để Admin đối chiếu)
            </label>
            <input
              type="url"
              value={suggestWebsite}
              onChange={(e) => setSuggestWebsite(e.target.value)}
              placeholder="https://..."
              className="w-full min-h-[40px] px-3 py-2 rounded-xl border border-slate-300 text-xs"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Ghi chú thêm</label>
            <textarea
              rows={2}
              value={suggestNote}
              onChange={(e) => setSuggestNote(e.target.value)}
              placeholder="Cơ sở chính hoặc thông tin xác thực..."
              className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs"
            />
          </div>

          {suggestFeedback && (
            <div
              className={`rounded-xl px-3 py-2 text-xs font-medium ${
                suggestFeedback.tone === 'ok'
                  ? 'bg-emerald-50 text-emerald-700'
                  : 'bg-rose-50 text-rose-700'
              }`}
            >
              {suggestFeedback.text}
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={() => setSuggestOpen(false)}
              className="min-h-[40px] px-4 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 cursor-pointer"
            >
              Đóng
            </button>
            <button
              type="submit"
              disabled={suggestSaving}
              className="min-h-[40px] px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-60 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>{suggestSaving ? 'Đang gửi...' : 'Gửi đề xuất'}</span>
            </button>
          </div>
        </form>
      </ModalTransition>
    </div>
  );
}
