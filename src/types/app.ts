export interface ProvinceItem {
  id: number;
  code: string;
  name: string;
  shortName: string;
  region: string;
  administrativeType: string;
  latitudeApprox: number;
  longitudeApprox: number;
  mergedFromJson: string[];
  institutionCount?: number;
}

export interface InstitutionTypeItem {
  id: number;
  code: 'university' | 'academy' | 'college' | 'other' | string;
  name: string;
  sortOrder: number;
}

export interface InstitutionItem {
  id: number;
  code: string;
  name: string;
  shortName: string;
  provinceId: number;
  provinceName?: string;
  typeId: number;
  typeCode?: string;
  typeName?: string;
  website?: string | null;
  logoUrl?: string | null;
  source?: string;
  aliases?: string[];
}

export interface InstitutionSuggestionItem {
  id: number;
  suggestedByUserId?: number | null;
  suggestedByName?: string;
  name: string;
  shortName: string;
  provinceId: number;
  provinceName?: string;
  typeId: number;
  typeName?: string;
  website?: string | null;
  note: string;
  status: 'pending' | 'approved' | 'rejected';
  reviewNote?: string | null;
  approvedInstitutionId?: number | null;
  createdAt: string;
}

export interface UserAccount {
  id: number;
  uid: string;
  email: string;
  fullName?: string | null;
  birthDate?: string | null;
  phone?: string | null;
  provinceId?: number | null;
  institutionId?: number | null;
  role: 'user' | 'moderator' | 'admin';
  adminRole?: 'super_admin' | 'admin' | 'moderator' | null;
  status: 'active' | 'warned' | 'suspended' | 'banned';
  onboardingCompleted: boolean;
  lastActiveAt?: string | null;
}

export interface PrivacyConfig {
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

export interface UserPhoto {
  id: number;
  userId: number;
  url: string;
  isPrimary: boolean;
  sortOrder: number;
  visibility: 'public' | 'matches_only';
}

export interface InterestItem {
  id: number;
  slug: string;
  label: string;
  category: string;
}

export interface PersonalityResult {
  id: number;
  userId: number;
  mbtiType: string;
  traitsJson: {
    energy: number;
    openness: number;
    empathy: number;
    planning: number;
    communicationStyle: string;
  };
  summary: string;
}

export interface PreferencesConfig {
  seekingGendersJson: string[];
  seekingGoalsJson: string[];
  minAge: number;
  maxAge: number;
  preferredProvinceId?: number | null;
  preferredCity: string;
  sameUniversityOnly: boolean;
  sameMajorOnly: boolean;
  maxDistanceKm: number;
  nationwide: boolean;
}

export interface UserProfile {
  id: number;
  userId: number;
  displayName: string;
  age: number;
  ageGroup: '16_17' | '18_plus';
  gender: string;
  provinceId?: number | null;
  institutionId?: number | null;
  institutionTypeId?: number | null;
  university: string;
  major: string;
  city: string;
  bio: string;
  promptsJson: Array<{ question: string; answer: string }>;
  connectionGoal: 'dating' | 'friendship' | 'study_buddy' | 'hobby_partner' | 'event_companion';
  heightCm?: number | null;
  relationshipStatus?: string | null;
  lifestyleJson: {
    sleepSchedule?: string;
    studyStyle?: string;
    communicationStyle?: string;
    values?: string[];
  };
  privacyJson: PrivacyConfig;
  verifiedStudent: boolean;
  verifiedIdentity: boolean;
  verifiedAge: boolean;
  badgesJson: string[];
}

export interface StudentVerificationItem {
  id: number;
  method: 'student_card' | 'student_document';
  provinceId?: number | null;
  institutionId?: number | null;
  university: string;
  studentCode?: string | null;
  documentUrl?: string | null;
  status: 'pending' | 'approved' | 'rejected';
  reviewNote?: string | null;
  createdAt: string;
}

export interface UserBundle {
  user: UserAccount;
  profile: UserProfile | null;
  photos: UserPhoto[];
  interests: InterestItem[];
  personality: PersonalityResult | null;
  preferences: PreferencesConfig | null;
  ageVerification: { birthYear: number; declaredAgeGroup: '16_17' | '18_plus'; status: string } | null;
  studentVerifications: StudentVerificationItem[];
  unreadNotifications?: number;
}

export interface DiscoveryCandidate {
  userId: number;
  displayName: string;
  age: number;
  ageGroup: '16_17' | '18_plus';
  gender: string;
  provinceId?: number | null;
  institutionId?: number | null;
  institutionTypeId?: number | null;
  university: string;
  major: string;
  city: string;
  bio: string;
  promptsJson: Array<{ question: string; answer: string }>;
  connectionGoal: string;
  heightCm?: number | null;
  relationshipStatus?: string | null;
  lifestyleJson: {
    sleepSchedule?: string;
    studyStyle?: string;
    communicationStyle?: string;
    values?: string[];
  };
  verifiedStudent: boolean;
  verifiedIdentity: boolean;
  verifiedAge: boolean;
  badgesJson: string[];
  isOnline?: boolean | null;
  lastActiveAt?: string | null;
  approxDistanceKm?: number | null;
  photos: UserPhoto[];
  interests: InterestItem[];
  personality: PersonalityResult | null;
  compatibility: {
    score: number;
    sharedInterests: string[];
    reasons: string[];
    summary?: string;
    icebreakers?: string[];
  };
}

export interface CriterionBreakdownItem {
  key: string;
  label: string;
  weightPercent: number;
  similarityScore: number;
  note: string;
}

export interface CompatibilityInsight {
  score: number;
  summary: string;
  reasons: string[];
  sharedHighlights: string[];
  icebreakers: string[];
  breakdown?: CriterionBreakdownItem[];
  disclaimer: string;
}

export interface MatchItem {
  matchId: number;
  conversationId: number | null;
  matchType: string;
  compatibilityScore: number;
  compatibilityReason: string;
  createdAt: string;
  partner: DiscoveryCandidate;
}

export interface ConversationSummary {
  id: number;
  type: 'direct' | 'group';
  partnerId?: number;
  title: string;
  subtitle?: string;
  avatarUrl?: string | null;
  verifiedStudent?: boolean;
  isOnline?: boolean | null;
  groupCategory?: string | null;
  groupTag?: string | null;
  memberCount?: number;
  isMember?: boolean;
  lastMessage?: {
    id: number;
    content: string;
    messageType: string;
    isRecalled: boolean;
    createdAt: string;
  } | null;
  updatedAt: string;
}

export interface ChatMessageItem {
  id: number;
  conversationId: number;
  senderId: number;
  content: string;
  messageType: 'text' | 'image' | 'video' | 'file' | 'voice' | 'call_event';
  isRecalled: boolean;
  createdAt: string;
  sender: {
    displayName: string;
    avatarUrl: string | null;
  };
  attachments: Array<{
    id: number;
    fileName: string;
    mimeType: string;
    fileSize: number;
    url: string;
    durationSec?: number | null;
  }>;
}

export interface NotificationItem {
  id: number;
  type: 'new_match' | 'new_message' | 'verification' | 'moderation';
  title: string;
  body: string;
  relatedId?: number | null;
  isRead: boolean;
  createdAt: string;
}

export type AppView =
  | 'discovery'
  | 'ai'
  | 'matches'
  | 'chat'
  | 'notifications'
  | 'profile'
  | 'privacy'
  | 'safety'
  | 'admin';

export const CONNECTION_GOAL_LABELS: Record<string, string> = {
  dating: 'Hẹn hò nghiêm túc',
  friendship: 'Kết bạn mới',
  study_buddy: 'Tìm bạn học nhóm',
  hobby_partner: 'Cùng sở thích',
  event_companion: 'Đi chơi & Sự kiện',
};

export const VIETNAMESE_UNIVERSITIES = [
  'ĐH Bách Khoa TP.HCM (HCMUT)',
  'ĐH Quốc Gia Hà Nội (VNU)',
  'ĐH Kinh Tế Quốc Dân (NEU)',
  'ĐH Ngoại Thương (FTU)',
  'ĐH Bách Khoa Hà Nội (HUST)',
  'ĐH Kiến Trúc Hà Nội (HAU)',
  'ĐH KHXH&NV TP.HCM',
  'ĐH Kinh Tế TP.HCM (UEH)',
  'ĐH Kinh Tế - ĐH Đà Nẵng',
  'ĐH Cần Thơ (CTU)',
  'ĐH FPT',
  'THPT Chuyên Lê Hồng Phong',
];

export const VIETNAMESE_CITIES = [
  'TP. Hồ Chí Minh',
  'Hà Nội',
  'Đà Nẵng',
  'Cần Thơ',
  'Hải Phòng',
  'Huế',
  'Bình Dương',
  'Đồng Nai',
];
