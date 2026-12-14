import { generateIcebreakers } from './icebreakerTemplates.ts';

export interface MatchingWeights {
  personality: number; // 20%
  interests: number; // 20%
  connectionGoal: number; // 20%
  values: number; // 10%
  communicationStyle: number; // 10%
  lifestyle: number; // 10%
  schoolAndMajor: number; // 5%
  distance: number; // 5%
}

export const DEFAULT_MATCHING_WEIGHTS: MatchingWeights = {
  personality: 0.2,
  interests: 0.2,
  connectionGoal: 0.2,
  values: 0.1,
  communicationStyle: 0.1,
  lifestyle: 0.1,
  schoolAndMajor: 0.05,
  distance: 0.05,
};

export interface PersonalityTraitsInput {
  energy?: number;
  openness?: number;
  empathy?: number;
  planning?: number;
}

export interface MatchingProfileInput {
  userId: number;
  displayName: string;
  provinceId?: number | null;
  institutionId?: number | null;
  university: string;
  major: string;
  city: string;
  connectionGoal: string;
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

export interface CriterionBreakdown {
  key: keyof MatchingWeights;
  label: string;
  weightPercent: number;
  similarityScore: number; // 0-100
  note: string;
}

export interface CompatibilityAnalysis {
  score: number; // 0-100
  sharedInterests: string[];
  sharedInterestLabels: string[];
  summary: string;
  reasons: string[];
  sharedHighlights: string[];
  icebreakers: string[];
  breakdown: CriterionBreakdown[];
  disclaimer: string;
}

function normalizeText(v?: string | null): string {
  return (v ?? '').trim().toLowerCase();
}

export function normalizeWeights(weights: MatchingWeights = DEFAULT_MATCHING_WEIGHTS): MatchingWeights {
  const sum =
    weights.personality +
    weights.interests +
    weights.connectionGoal +
    weights.values +
    weights.communicationStyle +
    weights.lifestyle +
    weights.schoolAndMajor +
    weights.distance;

  if (sum <= 0) return DEFAULT_MATCHING_WEIGHTS;
  return {
    personality: weights.personality / sum,
    interests: weights.interests / sum,
    connectionGoal: weights.connectionGoal / sum,
    values: weights.values / sum,
    communicationStyle: weights.communicationStyle / sum,
    lifestyle: weights.lifestyle / sum,
    schoolAndMajor: weights.schoolAndMajor / sum,
    distance: weights.distance / sum,
  };
}

function computeDistanceKm(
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

function scorePersonality(
  a: MatchingProfileInput,
  b: MatchingProfileInput,
): { score: number; note: string } {
  let mbtiScore = 0.5;
  let hasMbti = false;
  if (a.mbtiType && b.mbtiType && a.mbtiType.length === 4 && b.mbtiType.length === 4) {
    hasMbti = true;
    const mA = a.mbtiType.toUpperCase();
    const mB = b.mbtiType.toUpperCase();
    let matches = 0;
    // N/S and F/T alignment carry extra conversational harmony; E/I and P/J can complement
    if (mA[0] === mB[0]) matches += 0.85;
    else matches += 0.55;
    if (mA[1] === mB[1]) matches += 1.0;
    else matches += 0.35;
    if (mA[2] === mB[2]) matches += 1.0;
    else matches += 0.4;
    if (mA[3] === mB[3]) matches += 0.85;
    else matches += 0.5;
    mbtiScore = matches / 4;
  }

  let traitScore = 0.5;
  let hasTraits = false;
  if (a.personalityTraits && b.personalityTraits) {
    const dims: Array<keyof PersonalityTraitsInput> = ['energy', 'openness', 'empathy', 'planning'];
    let diffSum = 0;
    let count = 0;
    for (const d of dims) {
      const va = a.personalityTraits[d];
      const vb = b.personalityTraits[d];
      if (typeof va === 'number' && typeof vb === 'number') {
        diffSum += Math.abs(va - vb) / 100;
        count += 1;
      }
    }
    if (count > 0) {
      hasTraits = true;
      traitScore = Math.max(0.15, 1 - diffSum / count);
    }
  }

  if (!hasMbti && !hasTraits) {
    return { score: 0.5, note: 'Hai bạn chưa hoàn tất đầy đủ bài trắc nghiệm tính cách' };
  }

  const combined =
    hasMbti && hasTraits ? mbtiScore * 0.45 + traitScore * 0.55 : hasTraits ? traitScore : mbtiScore;

  const note =
    combined >= 0.78
      ? `Tính cách hài hòa cao (${a.mbtiType ?? ''} & ${b.mbtiType ?? ''})`.trim()
      : combined >= 0.6
        ? 'Tính cách có nhiều nét cân bằng và bổ trợ'
        : 'Tính cách mang lại góc nhìn mới mẻ cho nhau';

  return { score: Math.min(1, Math.max(0, combined)), note };
}

function scoreInterests(
  a: MatchingProfileInput,
  b: MatchingProfileInput,
): { score: number; sharedSlugs: string[]; sharedLabels: string[]; note: string } {
  const setA = new Set(a.interestSlugs);
  const sharedSlugs = b.interestSlugs.filter((s) => setA.has(s));

  const labelsMapA = new Map<string, string>();
  a.interestSlugs.forEach((slug, i) => {
    labelsMapA.set(slug, a.interestLabels?.[i] ?? slug);
  });
  const labelsMapB = new Map<string, string>();
  b.interestSlugs.forEach((slug, i) => {
    labelsMapB.set(slug, b.interestLabels?.[i] ?? slug);
  });

  const sharedLabels = sharedSlugs.map((slug) => labelsMapB.get(slug) ?? labelsMapA.get(slug) ?? slug);

  if (a.interestSlugs.length === 0 || b.interestSlugs.length === 0) {
    return {
      score: 0.4,
      sharedSlugs: [],
      sharedLabels: [],
      note: 'Chưa có nhiều dữ liệu sở thích để đối chiếu',
    };
  }

  const unionSize = new Set([...a.interestSlugs, ...b.interestSlugs]).size;
  const jaccard = unionSize > 0 ? sharedSlugs.length / unionSize : 0;
  const minLen = Math.min(a.interestSlugs.length, b.interestSlugs.length);
  const overlapRatio = minLen > 0 ? sharedSlugs.length / minLen : 0;

  // Kết hợp Overlap Coefficient và Jaccard để công bằng khi số thẻ sở thích khác nhau
  const raw = sharedSlugs.length === 0 ? 0.12 : Math.min(1, overlapRatio * 0.65 + jaccard * 0.35 + 0.1);
  const note =
    sharedLabels.length > 0
      ? `Chung ${sharedLabels.length} sở thích: ${sharedLabels.slice(0, 3).join(', ')}`
      : 'Sở thích khác biệt, dễ mở rộng trải nghiệm mới';

  return { score: raw, sharedSlugs, sharedLabels, note };
}

function scoreConnectionGoal(
  a: MatchingProfileInput,
  b: MatchingProfileInput,
): { score: number; note: string } {
  if (a.connectionGoal === b.connectionGoal) {
    return { score: 1.0, note: 'Cùng mục tiêu kết nối chính' };
  }
  const aWantsB = a.seekingGoals.includes(b.connectionGoal);
  const bWantsA = b.seekingGoals.includes(a.connectionGoal);
  if (aWantsB && bWantsA) {
    return { score: 0.86, note: 'Mục tiêu kết nối khớp hai chiều' };
  }
  if (aWantsB || bWantsA) {
    return { score: 0.68, note: 'Mục tiêu kết nối có sự giao thoa tích cực' };
  }

  const socialGoals = new Set(['friendship', 'study_buddy', 'hobby_partner', 'event_companion']);
  if (socialGoals.has(a.connectionGoal) && socialGoals.has(b.connectionGoal)) {
    return { score: 0.5, note: 'Đều hướng tới mở rộng kết nối bạn bè sinh viên' };
  }
  return { score: 0.25, note: 'Mục tiêu kết nối hiện tại hơi khác nhau' };
}

function scoreValues(
  a: MatchingProfileInput,
  b: MatchingProfileInput,
): { score: number; sharedValues: string[]; note: string } {
  const valsA = (a.values ?? []).map((v) => v.trim()).filter(Boolean);
  const valsB = (b.values ?? []).map((v) => v.trim()).filter(Boolean);
  if (valsA.length === 0 || valsB.length === 0) {
    return { score: 0.5, sharedValues: [], note: 'Chưa đủ thông tin quan điểm sống' };
  }
  const normA = new Set(valsA.map(normalizeText));
  const sharedValues = valsB.filter((v) => normA.has(normalizeText(v)));
  const unionSize = new Set([...valsA.map(normalizeText), ...valsB.map(normalizeText)]).size;
  const sim =
    sharedValues.length > 0
      ? Math.min(1, (sharedValues.length / Math.min(valsA.length, valsB.length)) * 0.7 + (sharedValues.length / unionSize) * 0.3)
      : 0.25;

  return {
    score: sim,
    sharedValues,
    note:
      sharedValues.length > 0
        ? `Đồng điệu giá trị: ${sharedValues.slice(0, 2).join(', ')}`
        : 'Quan điểm sống đa dạng, tôn trọng lẫn nhau',
  };
}

function scoreCommunicationStyle(
  a: MatchingProfileInput,
  b: MatchingProfileInput,
): { score: number; note: string } {
  const sA = normalizeText(a.communicationStyle);
  const sB = normalizeText(b.communicationStyle);
  if (!sA || !sB) {
    return { score: 0.5, note: 'Chưa cập nhật phong cách giao tiếp' };
  }
  if (sA === sB) {
    return { score: 1.0, note: `Cùng phong cách giao tiếp: ${b.communicationStyle}` };
  }
  const warmKeywords = ['chân thành', 'dí dỏm', 'hòa đồng', 'hài hước', 'cởi mở', 'tinh tế'];
  const aWarm = warmKeywords.some((k) => sA.includes(k));
  const bWarm = warmKeywords.some((k) => sB.includes(k));
  if (aWarm && bWarm) {
    return { score: 0.75, note: 'Phong cách trò chuyện cởi mở và thân thiện' };
  }
  return { score: 0.4, note: 'Phong cách giao tiếp bổ trợ cho nhau' };
}

function scoreLifestyle(
  a: MatchingProfileInput,
  b: MatchingProfileInput,
): { score: number; note: string } {
  const sleepA = normalizeText(a.sleepSchedule);
  const sleepB = normalizeText(b.sleepSchedule);
  const studyA = normalizeText(a.studyStyle);
  const studyB = normalizeText(b.studyStyle);

  let sleepSim = 0.5;
  if (sleepA && sleepB) {
    if (sleepA === sleepB) sleepSim = 1.0;
    else if (
      (sleepA.includes('sớm') || sleepA.includes('11h') || sleepA.includes('12h')) &&
      (sleepB.includes('sớm') || sleepB.includes('11h') || sleepB.includes('12h'))
    ) {
      sleepSim = 0.8;
    } else if (sleepA.includes('linh hoạt') || sleepB.includes('linh hoạt')) {
      sleepSim = 0.65;
    } else {
      sleepSim = 0.35;
    }
  }

  let studySim = 0.5;
  if (studyA && studyB) {
    if (studyA === studyB) studySim = 1.0;
    else if (
      (studyA.includes('nhóm') || studyA.includes('cà phê') || studyA.includes('dự án')) &&
      (studyB.includes('nhóm') || studyB.includes('cà phê') || studyB.includes('dự án'))
    ) {
      studySim = 0.82;
    } else if (
      (studyA.includes('thư viện') || studyA.includes('tự học')) &&
      (studyB.includes('thư viện') || studyB.includes('tự học'))
    ) {
      studySim = 0.78;
    } else {
      studySim = 0.42;
    }
  }

  const combined = sleepSim * 0.5 + studySim * 0.5;
  return {
    score: combined,
    note:
      combined >= 0.75
        ? 'Nhịp sinh hoạt và thói quen học tập khá tương đồng'
        : 'Thói quen sinh hoạt linh hoạt, dễ điều chỉnh khi hẹn gặp',
  };
}

function scoreSchoolAndMajor(
  a: MatchingProfileInput,
  b: MatchingProfileInput,
): { score: number; sameUni: boolean; sameMajor: boolean; note: string } {
  const hasSameInstId =
    a.institutionId != null && b.institutionId != null && a.institutionId === b.institutionId;
  const bothHaveInstIds = a.institutionId != null && b.institutionId != null;
  const sameUni = hasSameInstId
    ? true
    : !bothHaveInstIds &&
      Boolean(
        a.university &&
          b.university &&
          a.university !== 'Chưa chọn trường' &&
          b.university !== 'Chưa chọn trường' &&
          normalizeText(a.university) === normalizeText(b.university),
      );
  const sameMajor = Boolean(a.major && b.major && normalizeText(a.major) === normalizeText(b.major));

  if (sameUni && sameMajor) {
    return {
      score: 1.0,
      sameUni,
      sameMajor,
      note: `Cùng trường ${b.university} & cùng ngành ${b.major}`,
    };
  }
  if (sameUni) {
    return { score: 0.72, sameUni, sameMajor, note: `Cùng học tại ${b.university}` };
  }
  if (sameMajor) {
    return { score: 0.62, sameUni, sameMajor, note: `Cùng chuyên ngành ${b.major}` };
  }

  const techKeywords = ['máy tính', 'công nghệ', 'phần mềm', 'dữ liệu', 'trí tuệ'];
  const designKeywords = ['thiết kế', 'đồ họa', 'kiến trúc', 'truyền thông'];
  const econKeywords = ['kinh tế', 'marketing', 'quản trị', 'tài chính', 'ngoại thương'];

  const clusterMatch = [techKeywords, designKeywords, econKeywords].some(
    (cluster) =>
      cluster.some((k) => normalizeText(a.major).includes(k)) &&
      cluster.some((k) => normalizeText(b.major).includes(k)),
  );

  if (clusterMatch) {
    return {
      score: 0.45,
      sameUni,
      sameMajor,
      note: 'Ngành học cùng khối kiến thức, dễ trao đổi tài liệu',
    };
  }

  return {
    score: 0.2,
    sameUni,
    sameMajor,
    note: 'Khác trường & ngành, giúp mở rộng góc nhìn liên ngành',
  };
}

function scoreDistance(
  a: MatchingProfileInput,
  b: MatchingProfileInput,
): { score: number; distanceKm: number | null; note: string } {
  const dist = computeDistanceKm(
    a.latitudeApprox,
    a.longitudeApprox,
    b.latitudeApprox,
    b.longitudeApprox,
  );
  const sameProvince =
    a.provinceId != null && b.provinceId != null
      ? a.provinceId === b.provinceId
      : Boolean(a.city && b.city && normalizeText(a.city) === normalizeText(b.city));

  if (sameProvince && (dist == null || dist <= 35)) {
    return { score: 0.94, distanceKm: dist, note: `Cùng học tập tại ${b.city}` };
  }

  if (dist != null) {
    if (dist <= 5) return { score: 1.0, distanceKm: dist, note: `Cùng khu vực ${b.city}` };
    if (dist <= 15) return { score: 0.86, distanceKm: dist, note: `Gần nhau trong ${b.city}` };
    if (dist <= 35) return { score: 0.68, distanceKm: dist, note: `Thuận tiện gặp mặt tại ${b.city}` };
    if (dist <= 100) return { score: 0.45, distanceKm: dist, note: 'Khoảng cách liên vùng vừa phải' };
    return { score: 0.22, distanceKm: dist, note: `Kết nối liên tỉnh (${a.city} – ${b.city})` };
  }

  if (sameProvince) {
    return { score: 0.9, distanceKm: null, note: `Cùng học tập tại ${b.city}` };
  }
  return { score: 0.25, distanceKm: null, note: `Khác tỉnh/thành (${b.city})` };
}

/**
 * Thuật toán chấm điểm tương thích nội bộ dựa trên 8 tiêu chí có trọng số (Tổng = 100%).
 * Chạy hoàn toàn offline/server-side, không gọi bất kỳ API AI bên ngoài nào.
 */
export function analyzeCompatibility(
  viewer: MatchingProfileInput,
  candidate: MatchingProfileInput,
  customWeights: MatchingWeights = DEFAULT_MATCHING_WEIGHTS,
): CompatibilityAnalysis {
  const w = normalizeWeights(customWeights);

  const personalityRes = scorePersonality(viewer, candidate);
  const interestsRes = scoreInterests(viewer, candidate);
  const goalRes = scoreConnectionGoal(viewer, candidate);
  const valuesRes = scoreValues(viewer, candidate);
  const commRes = scoreCommunicationStyle(viewer, candidate);
  const lifestyleRes = scoreLifestyle(viewer, candidate);
  const schoolRes = scoreSchoolAndMajor(viewer, candidate);
  const distanceRes = scoreDistance(viewer, candidate);

  const weightedTotal =
    personalityRes.score * w.personality +
    interestsRes.score * w.interests +
    goalRes.score * w.connectionGoal +
    valuesRes.score * w.values +
    commRes.score * w.communicationStyle +
    lifestyleRes.score * w.lifestyle +
    schoolRes.score * w.schoolAndMajor +
    distanceRes.score * w.distance;

  const finalScore = Math.min(100, Math.max(0, Math.round(weightedTotal * 100)));

  const breakdown: CriterionBreakdown[] = [
    {
      key: 'personality',
      label: 'Tính cách',
      weightPercent: Math.round(w.personality * 100),
      similarityScore: Math.round(personalityRes.score * 100),
      note: personalityRes.note,
    },
    {
      key: 'interests',
      label: 'Sở thích & Đam mê',
      weightPercent: Math.round(w.interests * 100),
      similarityScore: Math.round(interestsRes.score * 100),
      note: interestsRes.note,
    },
    {
      key: 'connectionGoal',
      label: 'Mục tiêu kết nối',
      weightPercent: Math.round(w.connectionGoal * 100),
      similarityScore: Math.round(goalRes.score * 100),
      note: goalRes.note,
    },
    {
      key: 'values',
      label: 'Quan điểm sống & Giá trị',
      weightPercent: Math.round(w.values * 100),
      similarityScore: Math.round(valuesRes.score * 100),
      note: valuesRes.note,
    },
    {
      key: 'communicationStyle',
      label: 'Phong cách giao tiếp',
      weightPercent: Math.round(w.communicationStyle * 100),
      similarityScore: Math.round(commRes.score * 100),
      note: commRes.note,
    },
    {
      key: 'lifestyle',
      label: 'Lối sống & Thói quen',
      weightPercent: Math.round(w.lifestyle * 100),
      similarityScore: Math.round(lifestyleRes.score * 100),
      note: lifestyleRes.note,
    },
    {
      key: 'schoolAndMajor',
      label: 'Trường học & Ngành học',
      weightPercent: Math.round(w.schoolAndMajor * 100),
      similarityScore: Math.round(schoolRes.score * 100),
      note: schoolRes.note,
    },
    {
      key: 'distance',
      label: 'Khoảng cách địa lý',
      weightPercent: Math.round(w.distance * 100),
      similarityScore: Math.round(distanceRes.score * 100),
      note: distanceRes.note,
    },
  ];

  // Rút trích các lý do nổi bật nhất (ưu tiên tiêu chí có điểm >= 65)
  const sortedStrong = [...breakdown]
    .filter((item) => item.similarityScore >= 65)
    .sort((a, b) => b.similarityScore * b.weightPercent - a.similarityScore * a.weightPercent);

  const reasons =
    sortedStrong.length > 0
      ? sortedStrong.slice(0, 4).map((item) => item.note)
      : ['Hồ sơ có nhiều góc nhìn mới mẻ để bạn khám phá và mở rộng kết nối'];

  const sharedHighlights: string[] = [];
  if (interestsRes.sharedLabels.length > 0) {
    sharedHighlights.push(`Sở thích chung: ${interestsRes.sharedLabels.join(', ')}`);
  }
  if (valuesRes.sharedValues.length > 0) {
    sharedHighlights.push(`Giá trị đồng điệu: ${valuesRes.sharedValues.join(', ')}`);
  }
  if (goalRes.score >= 0.68) {
    sharedHighlights.push(goalRes.note);
  }
  if (schoolRes.sameUni || schoolRes.sameMajor) {
    sharedHighlights.push(schoolRes.note);
  }

  const summary =
    finalScore >= 78
      ? `Bạn và ${candidate.displayName} đạt ${finalScore}% tương thích — rất đồng điệu về ${sortedStrong
          .slice(0, 2)
          .map((s) => s.label.toLowerCase())
          .join(' và ')}.`
      : finalScore >= 60
        ? `Bạn và ${candidate.displayName} đạt ${finalScore}% tương thích với nhiều điểm chung để bắt đầu làm quen.`
        : `Bạn và ${candidate.displayName} đạt ${finalScore}% tương thích — sự khác biệt có thể mang lại nhiều câu chuyện thú vị.`;

  const icebreakers = generateIcebreakers({
    viewerName: viewer.displayName,
    candidateName: candidate.displayName,
    viewerUniversity: viewer.university,
    candidateUniversity: candidate.university,
    viewerMajor: viewer.major,
    candidateMajor: candidate.major,
    viewerCity: viewer.city,
    candidateCity: candidate.city,
    viewerGoal: viewer.connectionGoal,
    candidateGoal: candidate.connectionGoal,
    sharedInterestSlugs: interestsRes.sharedSlugs,
    sharedInterestLabels: interestsRes.sharedLabels,
    candidateInterests: candidate.interestLabels ?? candidate.interestSlugs,
    candidatePrompts: candidate.promptsJson,
  });

  return {
    score: finalScore,
    sharedInterests: interestsRes.sharedSlugs,
    sharedInterestLabels: interestsRes.sharedLabels,
    summary,
    reasons,
    sharedHighlights,
    icebreakers,
    breakdown,
    disclaimer:
      'Điểm tương thích được tính tự động từ 8 tiêu chí hồ sơ công khai nhằm hỗ trợ gợi ý tham khảo, không đánh giá giá trị con người.',
  };
}
