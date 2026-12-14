import {
  analyzeCompatibility,
  type CompatibilityAnalysis,
  type MatchingWeights,
  type PersonalityTraitsInput,
} from '../lib/matchingEngine.ts';

export type AgeGroup = 'under_16' | '16_17' | '18_plus';

export type ConnectionGoal =
  | 'dating'
  | 'friendship'
  | 'study_buddy'
  | 'hobby_partner'
  | 'event_companion';

export interface PrivacySettings {
  hideOnline: boolean;
  hideActivity: boolean;
  hideExactDistance: boolean;
  albumVisibility: 'public' | 'matches_only';
  profileVisibility: 'public' | 'students_only';
  showRelationshipStatus: boolean;
  showSeekingPreference: boolean;
  incognitoMode: boolean;
  dataConsent: boolean;
  notifyMatches: boolean;
  notifyMessages: boolean;
}

export interface DiscoverableUser {
  userId: number;
  displayName?: string;
  status: string;
  age: number;
  ageGroup: '16_17' | '18_plus';
  gender: string;
  provinceId?: number | null;
  institutionId?: number | null;
  institutionTypeId?: number | null;
  university: string;
  major: string;
  city: string;
  connectionGoal: ConnectionGoal;
  verifiedStudent: boolean;
  privacy: PrivacySettings;
  seekingGenders: string[];
  seekingGoals: string[];
  interestSlugs: string[];
  interestLabels?: string[];
  mbtiType?: string;
  personalityTraits?: PersonalityTraitsInput;
  communicationStyle?: string;
  studyStyle?: string;
  sleepSchedule?: string;
  values?: string[];
  latitudeApprox?: number | null;
  longitudeApprox?: number | null;
  promptsJson?: Array<{ question: string; answer: string }>;
}

export interface DiscoveryFilters {
  provinceId?: number;
  institutionTypeId?: number;
  institutionId?: number;
  city?: string;
  university?: string;
  major?: string;
  goal?: string;
  gender?: string;
  minAge?: number;
  maxAge?: number;
  sameUniversityOnly?: boolean;
  sameMajorOnly?: boolean;
  verifiedOnly?: boolean;
  interestSlug?: string;
  maxDistanceKm?: number;
}

export function applyCascadingProvinceChange(
  current: {
    provinceId?: number | null;
    institutionTypeId?: number | null;
    institutionId?: number | null;
    university?: string;
  },
  nextProvinceId: number | null,
): {
  provinceId: number | null;
  institutionTypeId: number | null;
  institutionId: number | null;
  university: string;
} {
  if (current.provinceId === nextProvinceId) {
    return {
      provinceId: current.provinceId ?? null,
      institutionTypeId: current.institutionTypeId ?? null,
      institutionId: current.institutionId ?? null,
      university: current.university ?? '',
    };
  }
  return {
    provinceId: nextProvinceId,
    institutionTypeId: null,
    institutionId: null,
    university: '',
  };
}

export function computeProfileCompletion(input: {
  displayName?: string | null;
  provinceId?: number | null;
  city?: string | null;
  institutionId?: number | null;
  university?: string | null;
  major?: string | null;
  bio?: string | null;
  photoCount?: number;
  interestCount?: number;
  hasPersonality?: boolean;
  verifiedStudent?: boolean;
  promptsCount?: number;
}): { percent: number; completedSteps: number; totalSteps: number; missingHints: string[] } {
  const checks: Array<{ ok: boolean; hint: string }> = [
    { ok: Boolean(input.displayName && input.displayName.trim().length >= 2), hint: 'Tên hiển thị' },
    { ok: Boolean(input.provinceId || (input.city && input.city.trim())), hint: 'Tỉnh/Thành phố' },
    {
      ok: Boolean(
        input.institutionId ||
          (input.university && input.university.trim() && input.university !== 'Chưa chọn trường'),
      ),
      hint: 'Trường học',
    },
    { ok: Boolean(input.major && input.major.trim().length >= 2), hint: 'Ngành học' },
    { ok: Boolean(input.bio && input.bio.trim().length >= 20), hint: 'Giới thiệu bản thân' },
    { ok: (input.photoCount ?? 0) >= 1, hint: 'Ảnh đại diện' },
    { ok: (input.interestCount ?? 0) >= 3, hint: 'Ít nhất 3 sở thích' },
    { ok: Boolean(input.hasPersonality), hint: 'Trắc nghiệm tính cách' },
    { ok: (input.promptsCount ?? 0) >= 1, hint: 'Câu hỏi gợi mở' },
    { ok: Boolean(input.verifiedStudent), hint: 'Xác minh sinh viên' },
  ];
  const completedSteps = checks.filter((c) => c.ok).length;
  const totalSteps = checks.length;
  const percent = Math.round((completedSteps / totalSteps) * 100);
  const missingHints = checks.filter((c) => !c.ok).map((c) => c.hint);
  return { percent, completedSteps, totalSteps, missingHints };
}

export function classifyAgeGroup(age: number): AgeGroup {
  if (!Number.isFinite(age) || age < 16) return 'under_16';
  if (age < 18) return '16_17';
  return '18_plus';
}

export function calculateApproxDistanceKm(
  lat1?: number | null,
  lon1?: number | null,
  lat2?: number | null,
  lon2?: number | null,
): number | null {
  if (lat1 == null || lon1 == null || lat2 == null || lon2 == null) return null;
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.max(1, Math.round(R * c));
}

export function canUsersDiscoverEachOther(
  viewer: DiscoverableUser,
  candidate: DiscoverableUser,
  filters: DiscoveryFilters,
  context: {
    blockedIds: Set<number>;
    alreadySwipedIds: Set<number>;
    matchedIds?: Set<number>;
    candidateLikedViewerIds: Set<number>;
  },
): boolean {
  if (viewer.userId === candidate.userId) return false;
  if (candidate.status !== 'active') return false;
  if (context.blockedIds.has(candidate.userId)) return false;
  if (context.alreadySwipedIds.has(candidate.userId)) return false;
  if (context.matchedIds?.has(candidate.userId)) return false;

  // Mandatory Age Safety Policy:
  // 16-17 minors and 18+ adults are strictly isolated in Discovery and Dating.
  if (viewer.ageGroup !== candidate.ageGroup) return false;
  if (viewer.ageGroup === '16_17' && candidate.connectionGoal === 'dating') {
    return false;
  }

  // Incognito mode: hidden unless candidate already liked the viewer
  if (candidate.privacy.incognitoMode && !context.candidateLikedViewerIds.has(candidate.userId)) {
    return false;
  }

  // Students-only visibility
  if (candidate.privacy.profileVisibility === 'students_only' && !viewer.verifiedStudent) {
    return false;
  }

  // Filters
  if (filters.provinceId != null && candidate.provinceId !== filters.provinceId) return false;
  if (filters.institutionTypeId != null && candidate.institutionTypeId !== filters.institutionTypeId) {
    return false;
  }
  if (filters.institutionId != null && candidate.institutionId !== filters.institutionId) {
    return false;
  }
  if (filters.city && candidate.city !== filters.city) return false;
  if (filters.university && candidate.university !== filters.university) return false;
  if (filters.major && !candidate.major.toLowerCase().includes(filters.major.toLowerCase())) {
    return false;
  }
  if (filters.sameUniversityOnly) {
    if (viewer.institutionId != null && candidate.institutionId != null) {
      if (candidate.institutionId !== viewer.institutionId) return false;
    } else if (candidate.university !== viewer.university) {
      return false;
    }
  }
  if (filters.sameMajorOnly && candidate.major !== viewer.major) return false;
  if (filters.verifiedOnly && !candidate.verifiedStudent) return false;
  if (filters.goal && filters.goal !== 'all' && candidate.connectionGoal !== filters.goal) {
    return false;
  }
  if (filters.gender && filters.gender !== 'all' && candidate.gender !== filters.gender) {
    return false;
  }

  // Respect seeking gender preference on both sides
  if (
    viewer.seekingGenders.length > 0 &&
    !viewer.seekingGenders.includes('all') &&
    !viewer.seekingGenders.includes(candidate.gender)
  ) {
    return false;
  }
  if (
    candidate.seekingGenders.length > 0 &&
    !candidate.seekingGenders.includes('all') &&
    !candidate.seekingGenders.includes(viewer.gender)
  ) {
    return false;
  }

  if (filters.minAge != null && candidate.age < filters.minAge) return false;
  if (filters.maxAge != null && candidate.age > filters.maxAge) return false;
  if (filters.interestSlug && !candidate.interestSlugs.includes(filters.interestSlug)) {
    return false;
  }

  if (filters.maxDistanceKm != null && filters.maxDistanceKm > 0) {
    const dist = calculateApproxDistanceKm(
      viewer.latitudeApprox,
      viewer.longitudeApprox,
      candidate.latitudeApprox,
      candidate.longitudeApprox,
    );
    if (dist != null && dist > filters.maxDistanceKm) return false;
  }

  return true;
}

export function canSendDirectMessage(params: {
  senderAgeGroup: '16_17' | '18_plus';
  recipientAgeGroup: '16_17' | '18_plus';
  hasActiveMatch: boolean;
  isBlocked: boolean;
}): { allowed: boolean; reason?: string } {
  if (params.isBlocked) {
    return { allowed: false, reason: 'Không thể nhắn tin do một trong hai người đã chặn nhau.' };
  }
  if (params.senderAgeGroup !== params.recipientAgeGroup) {
    return {
      allowed: false,
      reason: 'Chính sách bảo vệ độ tuổi không cho phép nhắn tin riêng giữa nhóm 16–17 và 18+.',
    };
  }
  if (!params.hasActiveMatch) {
    return {
      allowed: false,
      reason: 'Chỉ có thể nhắn tin riêng sau khi hai bạn đã Match hai chiều.',
    };
  }
  return { allowed: true };
}

export function sanitizeProfileForViewer<
  T extends {
    userId: number;
    privacy: PrivacySettings;
    relationshipStatus?: string | null;
    seekingGenders?: string[];
    lastActiveAt?: Date | string | null;
    photos: Array<{ id: number; url: string; isPrimary: boolean; visibility: string }>;
    approxDistanceKm?: number | null;
  },
>(profile: T, viewerId: number, isMatched: boolean) {
  const isOwner = profile.userId === viewerId;
  const visiblePhotos = isOwner
    ? profile.photos
    : profile.photos.filter(
        (p) =>
          p.isPrimary ||
          (profile.privacy.albumVisibility === 'public' && p.visibility === 'public') ||
          isMatched,
      );

  const onlineHidden = !isOwner && profile.privacy.hideOnline;
  const activityHidden = !isOwner && profile.privacy.hideActivity;
  const distanceHidden = !isOwner && profile.privacy.hideExactDistance;

  return {
    ...profile,
    photos: visiblePhotos.length > 0 ? visiblePhotos : profile.photos.slice(0, 1),
    relationshipStatus:
      isOwner || profile.privacy.showRelationshipStatus ? profile.relationshipStatus : null,
    seekingGenders:
      isOwner || profile.privacy.showSeekingPreference ? profile.seekingGenders : undefined,
    isOnline: onlineHidden ? null : !activityHidden,
    lastActiveAt: onlineHidden || activityHidden ? null : profile.lastActiveAt ?? null,
    approxDistanceKm: distanceHidden ? null : profile.approxDistanceKm ?? null,
  };
}

export function computeCompatibility(
  viewer: DiscoverableUser,
  candidate: DiscoverableUser,
  customWeights?: MatchingWeights,
): CompatibilityAnalysis {
  return analyzeCompatibility(
    {
      userId: viewer.userId,
      displayName: viewer.displayName ?? 'Bạn',
      provinceId: viewer.provinceId,
      institutionId: viewer.institutionId,
      university: viewer.university,
      major: viewer.major,
      city: viewer.city,
      connectionGoal: viewer.connectionGoal,
      seekingGoals: viewer.seekingGoals,
      interestSlugs: viewer.interestSlugs,
      interestLabels: viewer.interestLabels,
      mbtiType: viewer.mbtiType,
      personalityTraits: viewer.personalityTraits,
      communicationStyle: viewer.communicationStyle,
      studyStyle: viewer.studyStyle,
      sleepSchedule: viewer.sleepSchedule,
      values: viewer.values,
      latitudeApprox: viewer.latitudeApprox,
      longitudeApprox: viewer.longitudeApprox,
      promptsJson: viewer.promptsJson,
    },
    {
      userId: candidate.userId,
      displayName: candidate.displayName ?? 'Sinh viên',
      provinceId: candidate.provinceId,
      institutionId: candidate.institutionId,
      university: candidate.university,
      major: candidate.major,
      city: candidate.city,
      connectionGoal: candidate.connectionGoal,
      seekingGoals: candidate.seekingGoals,
      interestSlugs: candidate.interestSlugs,
      interestLabels: candidate.interestLabels,
      mbtiType: candidate.mbtiType,
      personalityTraits: candidate.personalityTraits,
      communicationStyle: candidate.communicationStyle,
      studyStyle: candidate.studyStyle,
      sleepSchedule: candidate.sleepSchedule,
      values: candidate.values,
      latitudeApprox: candidate.latitudeApprox,
      longitudeApprox: candidate.longitudeApprox,
      promptsJson: candidate.promptsJson,
    },
    customWeights,
  );
}

export function isValidSafeUrl(rawUrl: string): boolean {
  const trimmed = rawUrl.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith('/src/assets/images/')) return true;
  if (trimmed.startsWith('data:image/')) return true;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function isVietnameseEduEmail(email: string): boolean {
  const lower = email.trim().toLowerCase();
  return /^[^\s@]+@[^\s@]+\.edu\.vn$/.test(lower);
}
