import test from 'node:test';
import assert from 'node:assert/strict';
import {
  generateResetToken,
  hashPassword,
  hashResetToken,
  verifyPassword,
} from '../lib/authSession.ts';
import { generateIcebreakers } from '../lib/icebreakerTemplates.ts';
import {
  analyzeCompatibility,
  DEFAULT_MATCHING_WEIGHTS,
  type MatchingProfileInput,
} from '../lib/matchingEngine.ts';
import { assessModerationRiskByRules } from '../lib/moderationRules.ts';
import {
  canPerformAdminAction,
  LoginBruteForceGuard,
  validateRegistrationInput,
} from '../lib/security.ts';
import {
  applyCascadingProvinceChange,
  calculateApproxDistanceKm,
  canSendDirectMessage,
  canUsersDiscoverEachOther,
  classifyAgeGroup,
  computeCompatibility,
  computeProfileCompletion,
  isValidSafeUrl,
  isVietnameseEduEmail,
  sanitizeProfileForViewer,
  type DiscoverableUser,
  type PrivacySettings,
} from './matchingRules.ts';

const defaultPrivacy: PrivacySettings = {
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

function makeUser(overrides: Partial<DiscoverableUser> = {}): DiscoverableUser {
  return {
    userId: 1,
    displayName: 'Nguyễn Minh Quân',
    status: 'active',
    age: 20,
    ageGroup: '18_plus',
    gender: 'Nam',
    university: 'ĐH Bách Khoa TP.HCM',
    major: 'Khoa học Máy tính',
    city: 'TP. Hồ Chí Minh',
    connectionGoal: 'friendship',
    verifiedStudent: true,
    privacy: { ...defaultPrivacy },
    seekingGenders: ['all'],
    seekingGoals: ['friendship', 'study_buddy'],
    interestSlugs: ['coding', 'coffee', 'photography'],
    interestLabels: ['Lập trình & AI', 'Cà phê & Trò chuyện', 'Chụp ảnh Film'],
    mbtiType: 'ENFP',
    personalityTraits: { energy: 78, openness: 86, empathy: 82, planning: 70 },
    communicationStyle: 'Chân thành & dí dỏm',
    studyStyle: 'Thích học nhóm ở quán cà phê yên tĩnh',
    sleepSchedule: 'Ngủ trước 12h đêm',
    values: ['Tôn trọng ranh giới', 'Ham học hỏi'],
    latitudeApprox: 10.77,
    longitudeApprox: 106.66,
    ...overrides,
  };
}

test('classifyAgeGroup enforces under 16, 16-17, and 18+', () => {
  assert.equal(classifyAgeGroup(15), 'under_16');
  assert.equal(classifyAgeGroup(16), '16_17');
  assert.equal(classifyAgeGroup(17), '16_17');
  assert.equal(classifyAgeGroup(18), '18_plus');
  assert.equal(classifyAgeGroup(22), '18_plus');
});

test('canUsersDiscoverEachOther strictly isolates 16-17 and 18+ groups', () => {
  const adult = makeUser({ userId: 1, age: 21, ageGroup: '18_plus' });
  const minor = makeUser({ userId: 2, age: 17, ageGroup: '16_17' });
  const peerAdult = makeUser({ userId: 3, age: 20, ageGroup: '18_plus', gender: 'Nữ' });

  const ctx = {
    blockedIds: new Set<number>(),
    alreadySwipedIds: new Set<number>(),
    matchedIds: new Set<number>(),
    candidateLikedViewerIds: new Set<number>(),
  };

  assert.equal(canUsersDiscoverEachOther(adult, minor, {}, ctx), false);
  assert.equal(canUsersDiscoverEachOther(minor, adult, {}, ctx), false);
  assert.equal(canUsersDiscoverEachOther(adult, peerAdult, {}, ctx), true);
});

test('canUsersDiscoverEachOther excludes matched, blocked, incognito, and incompatible gender preferences', () => {
  const viewer = makeUser({ userId: 1, gender: 'Nam', seekingGenders: ['all'] });
  const blockedCandidate = makeUser({ userId: 2 });
  const matchedCandidate = makeUser({ userId: 4 });
  const womenOnlyCandidate = makeUser({ userId: 5, gender: 'Nữ', seekingGenders: ['Nữ'] });
  const incognitoCandidate = makeUser({
    userId: 3,
    privacy: { ...defaultPrivacy, incognitoMode: true },
  });

  assert.equal(
    canUsersDiscoverEachOther(viewer, blockedCandidate, {}, {
      blockedIds: new Set([2]),
      alreadySwipedIds: new Set(),
      matchedIds: new Set(),
      candidateLikedViewerIds: new Set(),
    }),
    false,
  );

  assert.equal(
    canUsersDiscoverEachOther(viewer, matchedCandidate, {}, {
      blockedIds: new Set(),
      alreadySwipedIds: new Set(),
      matchedIds: new Set([4]),
      candidateLikedViewerIds: new Set(),
    }),
    false,
  );

  assert.equal(
    canUsersDiscoverEachOther(viewer, womenOnlyCandidate, {}, {
      blockedIds: new Set(),
      alreadySwipedIds: new Set(),
      matchedIds: new Set(),
      candidateLikedViewerIds: new Set(),
    }),
    false,
  );

  assert.equal(
    canUsersDiscoverEachOther(viewer, incognitoCandidate, {}, {
      blockedIds: new Set(),
      alreadySwipedIds: new Set(),
      matchedIds: new Set(),
      candidateLikedViewerIds: new Set(),
    }),
    false,
  );

  assert.equal(
    canUsersDiscoverEachOther(viewer, incognitoCandidate, {}, {
      blockedIds: new Set(),
      alreadySwipedIds: new Set(),
      matchedIds: new Set(),
      candidateLikedViewerIds: new Set([3]),
    }),
    true,
  );
});

test('canSendDirectMessage enforces bidirectional match and age-group isolation', () => {
  assert.equal(
    canSendDirectMessage({
      senderAgeGroup: '18_plus',
      recipientAgeGroup: '18_plus',
      hasActiveMatch: false,
      isBlocked: false,
    }).allowed,
    false,
  );
  assert.equal(
    canSendDirectMessage({
      senderAgeGroup: '18_plus',
      recipientAgeGroup: '16_17',
      hasActiveMatch: true,
      isBlocked: false,
    }).allowed,
    false,
  );
  assert.equal(
    canSendDirectMessage({
      senderAgeGroup: '18_plus',
      recipientAgeGroup: '18_plus',
      hasActiveMatch: true,
      isBlocked: false,
    }).allowed,
    true,
  );
});

test('sanitizeProfileForViewer hides online, exact distance, and restricted album photos', () => {
  const target = {
    userId: 2,
    privacy: {
      ...defaultPrivacy,
      hideOnline: true,
      hideExactDistance: true,
      albumVisibility: 'matches_only' as const,
      showRelationshipStatus: false,
    },
    relationshipStatus: 'Độc thân',
    seekingGenders: ['Nữ'],
    lastActiveAt: '2026-12-13T10:00:00Z',
    approxDistanceKm: 4,
    photos: [
      { id: 1, url: '/src/assets/images/a.jpg', isPrimary: true, visibility: 'public' },
      { id: 2, url: '/src/assets/images/b.jpg', isPrimary: false, visibility: 'matches_only' },
    ],
  };

  const unmatchedView = sanitizeProfileForViewer(target, 1, false);
  assert.equal(unmatchedView.isOnline, null);
  assert.equal(unmatchedView.approxDistanceKm, null);
  assert.equal(unmatchedView.relationshipStatus, null);
  assert.equal(unmatchedView.photos.length, 1);

  const matchedView = sanitizeProfileForViewer(target, 1, true);
  assert.equal(matchedView.photos.length, 2);
});

test('8-criteria matching weights sum to 100% and score compatibility deterministically', () => {
  const weightSum =
    DEFAULT_MATCHING_WEIGHTS.personality +
    DEFAULT_MATCHING_WEIGHTS.interests +
    DEFAULT_MATCHING_WEIGHTS.connectionGoal +
    DEFAULT_MATCHING_WEIGHTS.values +
    DEFAULT_MATCHING_WEIGHTS.communicationStyle +
    DEFAULT_MATCHING_WEIGHTS.lifestyle +
    DEFAULT_MATCHING_WEIGHTS.schoolAndMajor +
    DEFAULT_MATCHING_WEIGHTS.distance;
  assert.ok(Math.abs(weightSum - 1.0) < 1e-9);

  const a = makeUser({ userId: 1 });
  const b = makeUser({
    userId: 2,
    interestSlugs: ['coding', 'coffee'],
    interestLabels: ['Lập trình & AI', 'Cà phê & Trò chuyện'],
    university: 'ĐH Bách Khoa TP.HCM',
  });
  const c = makeUser({
    userId: 3,
    university: 'ĐH Ngoại Thương',
    major: 'Kinh tế',
    city: 'Hà Nội',
    connectionGoal: 'dating',
    seekingGoals: ['dating'],
    interestSlugs: ['cooking'],
    interestLabels: ['Nấu ăn'],
    mbtiType: 'ISTJ',
    personalityTraits: { energy: 25, openness: 30, empathy: 40, planning: 95 },
    communicationStyle: 'Ít nói & nghiêm túc',
    sleepSchedule: 'Ngủ muộn',
    studyStyle: 'Tự học hoàn toàn',
    values: ['Độc lập tài chính'],
    latitudeApprox: 21.02,
    longitudeApprox: 105.85,
  });

  const ab = computeCompatibility(a, b);
  const ac = computeCompatibility(a, c);
  assert.ok(ab.score >= 0 && ab.score <= 100);
  assert.ok(ac.score >= 0 && ac.score <= 100);
  assert.ok(ab.score > ac.score);
  assert.equal(ab.sharedInterests.length, 2);
  assert.equal(ab.breakdown.length, 8);
  assert.equal(
    ab.breakdown.reduce((sum, item) => sum + item.weightPercent, 0),
    100,
  );
  // Deterministic check (re-running yields exact same score)
  assert.equal(computeCompatibility(a, b).score, ab.score);
});

test('custom weights adjust score accurately without network calls', () => {
  const viewer: MatchingProfileInput = {
    userId: 1,
    displayName: 'An',
    university: 'ĐH FPT',
    major: 'CNTT',
    city: 'Hà Nội',
    connectionGoal: 'study_buddy',
    seekingGoals: ['study_buddy'],
    interestSlugs: ['coding'],
    mbtiType: 'INTJ',
    communicationStyle: 'Rõ ràng & điềm tĩnh',
  };
  const candidateSameSchoolDiffGoal: MatchingProfileInput = {
    userId: 2,
    displayName: 'Bình',
    university: 'ĐH FPT',
    major: 'CNTT',
    city: 'Hà Nội',
    connectionGoal: 'dating',
    seekingGoals: ['dating'],
    interestSlugs: ['travel'],
    mbtiType: 'ESFP',
    communicationStyle: 'Hòa đồng & hài hước',
  };

  const defaultScore = analyzeCompatibility(viewer, candidateSameSchoolDiffGoal).score;
  const schoolHeavyScore = analyzeCompatibility(viewer, candidateSameSchoolDiffGoal, {
    personality: 0.05,
    interests: 0.05,
    connectionGoal: 0.05,
    values: 0.05,
    communicationStyle: 0.05,
    lifestyle: 0.05,
    schoolAndMajor: 0.5,
    distance: 0.2,
  }).score;

  assert.ok(schoolHeavyScore > defaultScore);
});

test('Vietnamese icebreaker template engine covers shared photography, football, and university', () => {
  const lines = generateIcebreakers({
    viewerName: 'Minh',
    candidateName: 'Linh',
    viewerUniversity: 'ĐH Bách Khoa TP.HCM',
    candidateUniversity: 'ĐH Bách Khoa TP.HCM',
    viewerMajor: 'CNTT',
    candidateMajor: 'Thiết kế',
    viewerCity: 'TP. Hồ Chí Minh',
    candidateCity: 'TP. Hồ Chí Minh',
    viewerGoal: 'friendship',
    candidateGoal: 'friendship',
    sharedInterestSlugs: ['photography', 'football'],
    sharedInterestLabels: ['Nhiếp ảnh', 'Bóng đá'],
    candidateInterests: ['Nhiếp ảnh', 'Bóng đá'],
  });

  assert.equal(lines.length, 3);
  assert.ok(lines[0].includes('nhiếp ảnh'));
  assert.ok(lines[1].includes('bóng đá'));
  assert.ok(lines[2].includes('cùng trường'));
});

test('rule-based moderation risk scoring flags minor/scam reports higher than spam', () => {
  const minorRisk = assessModerationRiskByRules({
    reason: 'Nghi ngờ sai độ tuổi quy định',
    details: 'Người dùng dưới 16 tuổi nhưng khai báo sai.',
  });
  const spamRisk = assessModerationRiskByRules({
    reason: 'Tin nhắn quảng cáo',
    details: 'Gửi link nhóm bán hàng.',
  });
  assert.ok(minorRisk.riskScore > spamRisk.riskScore);
  assert.equal(minorRisk.recommendedAction, 'review_urgently');
});

test('bcrypt password hashing and one-time reset token helpers work securely', () => {
  const hash = hashPassword('MatKhauSinhVien2026!');
  assert.ok(hash.startsWith('$2'));
  assert.equal(verifyPassword('MatKhauSinhVien2026!', hash), true);
  assert.equal(verifyPassword('WrongPassword!', hash), false);

  const rawToken = generateResetToken();
  assert.ok(rawToken.length >= 32);
  const digestA = hashResetToken(rawToken);
  const digestB = hashResetToken(rawToken);
  assert.equal(digestA, digestB);
  assert.notEqual(digestA, rawToken);
});

test('validateRegistrationInput validates confirmPassword, age >= 16, and terms acceptance', () => {
  const refDate = new Date('2026-06-01T00:00:00Z');

  const under16 = validateRegistrationInput(
    {
      fullName: 'Bé An',
      email: 'bean@example.com',
      password: 'Password123',
      confirmPassword: 'Password123',
      birthDate: '2012-01-15',
      acceptedTerms: true,
    },
    refDate,
  );
  assert.equal(under16.valid, false);

  const mismatch = validateRegistrationInput(
    {
      fullName: 'Nguyễn An',
      email: 'an@example.com',
      password: 'Password123',
      confirmPassword: 'Password999',
      birthDate: '2005-05-10',
      acceptedTerms: true,
    },
    refDate,
  );
  assert.equal(mismatch.valid, false);

  const noTerms = validateRegistrationInput(
    {
      fullName: 'Nguyễn An',
      email: 'an@example.com',
      password: 'Password123',
      confirmPassword: 'Password123',
      birthDate: '2005-05-10',
      acceptedTerms: false,
    },
    refDate,
  );
  assert.equal(noTerms.valid, false);

  const youth17 = validateRegistrationInput(
    {
      fullName: 'Trần Bảo',
      email: 'bao@example.com',
      password: 'Password123',
      confirmPassword: 'Password123',
      birthDate: '2009-01-10',
      acceptedTerms: true,
    },
    refDate,
  );
  assert.equal(youth17.valid, true);
  assert.equal(youth17.ageGroup, '16_17');

  const adult21 = validateRegistrationInput(
    {
      fullName: 'Lê Minh',
      email: 'minh@example.com',
      password: 'Password123',
      confirmPassword: 'Password123',
      birthDate: '2005-01-10',
      acceptedTerms: true,
    },
    refDate,
  );
  assert.equal(adult21.valid, true);
  assert.equal(adult21.ageGroup, '18_plus');
});

test('LoginBruteForceGuard locks after repeated failures and RBAC restricts moderator actions', () => {
  const guard = new LoginBruteForceGuard(5, 60_000, 120_000);
  const now = 1_000_000;
  for (let i = 0; i < 4; i++) {
    const res = guard.recordFailure('admin:test@domain.vn', now + i * 100);
    assert.equal(res.locked, false);
  }
  const fifth = guard.recordFailure('admin:test@domain.vn', now + 500);
  assert.equal(fifth.locked, true);
  assert.equal(guard.isLocked('admin:test@domain.vn', now + 1000).locked, true);

  guard.clear('admin:test@domain.vn');
  assert.equal(guard.isLocked('admin:test@domain.vn', now + 1500).locked, false);

  assert.equal(canPerformAdminAction('super_admin', 'manage_staff'), true);
  assert.equal(canPerformAdminAction('admin', 'ban_user'), true);
  assert.equal(canPerformAdminAction('admin', 'manage_staff'), false);
  assert.equal(canPerformAdminAction('moderator', 'review_verification'), true);
  assert.equal(canPerformAdminAction('moderator', 'ban_user'), false);
  assert.equal(canPerformAdminAction('moderator', 'manage_config'), false);
});

test('URL and distance validation helpers', () => {
  assert.equal(isValidSafeUrl('javascript:alert(1)'), false);
  assert.equal(isValidSafeUrl('/src/assets/images/hero.jpg'), true);
  assert.equal(isVietnameseEduEmail('minh@hcmut.edu.vn'), true);
  assert.equal(isVietnameseEduEmail('user@gmail.com'), false);
  assert.ok(calculateApproxDistanceKm(10.77, 106.66, 10.78, 106.67)! >= 1);
});

test('applyCascadingProvinceChange resets school and type when province changes, preserves when unchanged', () => {
  const unchanged = applyCascadingProvinceChange(
    {
      provinceId: 1,
      institutionTypeId: 2,
      institutionId: 15,
      university: 'ĐH Bách Khoa TP.HCM (HCMUT)',
    },
    1,
  );
  assert.equal(unchanged.provinceId, 1);
  assert.equal(unchanged.institutionId, 15);
  assert.equal(unchanged.institutionTypeId, 2);
  assert.equal(unchanged.university, 'ĐH Bách Khoa TP.HCM (HCMUT)');

  const changed = applyCascadingProvinceChange(
    {
      provinceId: 1,
      institutionTypeId: 2,
      institutionId: 15,
      university: 'ĐH Bách Khoa TP.HCM (HCMUT)',
    },
    2,
  );
  assert.equal(changed.provinceId, 2);
  assert.equal(changed.institutionTypeId, null);
  assert.equal(changed.institutionId, null);
  assert.equal(changed.university, '');

  const cleared = applyCascadingProvinceChange(
    {
      provinceId: 2,
      institutionTypeId: 1,
      institutionId: 21,
      university: 'ĐH Bách Khoa Hà Nội (HUST)',
    },
    null,
  );
  assert.equal(cleared.provinceId, null);
  assert.equal(cleared.institutionId, null);
  assert.equal(cleared.university, '');
});

test('canUsersDiscoverEachOther filters by provinceId, institutionTypeId, institutionId, and sameUniversityOnly via IDs', () => {
  const ctx = {
    blockedIds: new Set<number>(),
    alreadySwipedIds: new Set<number>(),
    matchedIds: new Set<number>(),
    candidateLikedViewerIds: new Set<number>(),
  };

  const viewer = makeUser({
    userId: 1,
    provinceId: 1,
    institutionTypeId: 1,
    institutionId: 101,
    university: 'ĐH Bách Khoa TP.HCM',
  });
  const sameSchool = makeUser({
    userId: 2,
    provinceId: 1,
    institutionTypeId: 1,
    institutionId: 101,
    university: 'ĐH Bách Khoa TP.HCM (HCMUT)',
  });
  const sameProvDiffSchool = makeUser({
    userId: 3,
    provinceId: 1,
    institutionTypeId: 3,
    institutionId: 102,
    university: 'CĐ Kỹ thuật Cao Thắng',
  });
  const otherProv = makeUser({
    userId: 4,
    provinceId: 2,
    institutionTypeId: 1,
    institutionId: 201,
    university: 'ĐH Bách Khoa Hà Nội (HUST)',
    city: 'Hà Nội',
  });

  assert.equal(canUsersDiscoverEachOther(viewer, sameSchool, { provinceId: 1 }, ctx), true);
  assert.equal(canUsersDiscoverEachOther(viewer, otherProv, { provinceId: 1 }, ctx), false);
  assert.equal(canUsersDiscoverEachOther(viewer, sameProvDiffSchool, { institutionTypeId: 3 }, ctx), true);
  assert.equal(canUsersDiscoverEachOther(viewer, sameSchool, { institutionTypeId: 3 }, ctx), false);
  assert.equal(canUsersDiscoverEachOther(viewer, sameSchool, { institutionId: 101 }, ctx), true);
  assert.equal(canUsersDiscoverEachOther(viewer, sameProvDiffSchool, { institutionId: 101 }, ctx), false);

  // sameUniversityOnly compares institutionId reliably even if display label differs slightly
  assert.equal(canUsersDiscoverEachOther(viewer, sameSchool, { sameUniversityOnly: true }, ctx), true);
  assert.equal(
    canUsersDiscoverEachOther(viewer, sameProvDiffSchool, { sameUniversityOnly: true }, ctx),
    false,
  );
});

test('analyzeCompatibility matches accurately using institutionId & provinceId', () => {
  const viewer: MatchingProfileInput = {
    userId: 1,
    displayName: 'Lan',
    provinceId: 2,
    institutionId: 205,
    university: 'ĐH Bách Khoa Hà Nội',
    major: 'Kỹ thuật Phần mềm',
    city: 'Hà Nội',
    connectionGoal: 'study_buddy',
    seekingGoals: ['study_buddy'],
    interestSlugs: ['coding'],
  };
  const sameSchoolDiffAlias: MatchingProfileInput = {
    userId: 2,
    displayName: 'Hùng',
    provinceId: 2,
    institutionId: 205,
    university: 'HUST',
    major: 'Kỹ thuật Phần mềm',
    city: 'Hà Nội',
    connectionGoal: 'study_buddy',
    seekingGoals: ['study_buddy'],
    interestSlugs: ['coding'],
  };
  const diffSchoolOtherProv: MatchingProfileInput = {
    userId: 3,
    displayName: 'Nam',
    provinceId: 1,
    institutionId: 101,
    university: 'ĐH Bách Khoa TP.HCM',
    major: 'Kỹ thuật Phần mềm',
    city: 'TP. Hồ Chí Minh',
    connectionGoal: 'study_buddy',
    seekingGoals: ['study_buddy'],
    interestSlugs: ['coding'],
  };

  const sameScore = analyzeCompatibility(viewer, sameSchoolDiffAlias).score;
  const diffScore = analyzeCompatibility(viewer, diffSchoolOtherProv).score;
  assert.ok(sameScore > diffScore);
});

test('computeProfileCompletion scores completion percentage and returns missing hints accurately', () => {
  const partial = computeProfileCompletion({
    displayName: 'Nguyễn Minh',
    provinceId: 2,
    city: 'Hà Nội',
    institutionId: null,
    university: 'Chưa chọn trường',
    major: 'CNTT',
    bio: 'Sinh viên năm 2 thích học nhóm.',
    photoCount: 1,
    interestCount: 2,
    hasPersonality: false,
    verifiedStudent: false,
    promptsCount: 0,
  });
  assert.equal(partial.completedSteps, 5);
  assert.equal(partial.totalSteps, 10);
  assert.equal(partial.percent, 50);
  assert.ok(partial.missingHints.includes('Trường học'));
  assert.ok(partial.missingHints.includes('Ít nhất 3 sở thích'));

  const full = computeProfileCompletion({
    displayName: 'Nguyễn Minh',
    provinceId: 2,
    city: 'Hà Nội',
    institutionId: 201,
    university: 'ĐH Bách Khoa Hà Nội (HUST)',
    major: 'CNTT',
    bio: 'Sinh viên năm 2 thích học nhóm và lập trình hệ thống.',
    photoCount: 2,
    interestCount: 4,
    hasPersonality: true,
    verifiedStudent: true,
    promptsCount: 2,
  });
  assert.equal(full.percent, 100);
  assert.equal(full.missingHints.length, 0);
});
