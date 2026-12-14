import { relations } from 'drizzle-orm';
import {
  boolean,
  doublePrecision,
  index,
  integer,
  jsonb,
  pgTable,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';

// ---------------------------------------------------------------------------
// Geographic & Educational Institution Catalog (Vietnam 34 Provinces/Cities)
// ---------------------------------------------------------------------------
export const provinces = pgTable(
  'provinces',
  {
    id: serial('id').primaryKey(),
    code: text('code').notNull().unique(),
    name: text('name').notNull().unique(),
    shortName: text('short_name').notNull(),
    region: text('region').notNull(), // 'Miền Bắc' | 'Miền Trung' | 'Miền Nam'
    administrativeType: text('administrative_type').notNull(), // 'Thành phố trực thuộc TW' | 'Tỉnh'
    latitudeApprox: doublePrecision('latitude_approx').notNull(),
    longitudeApprox: doublePrecision('longitude_approx').notNull(),
    mergedFromJson: jsonb('merged_from_json').$type<string[]>().notNull().default([]),
    sortOrder: integer('sort_order').notNull().default(100),
    isActive: boolean('is_active').notNull().default(true),
  },
  (table) => [
    index('provinces_active_sort_idx').on(table.isActive, table.sortOrder),
  ],
);

export const institutionTypes = pgTable('institution_types', {
  id: serial('id').primaryKey(),
  code: text('code').notNull().unique(), // 'university' | 'academy' | 'college' | 'other'
  name: text('name').notNull(),
  sortOrder: integer('sort_order').notNull().default(0),
});

export const institutions = pgTable(
  'institutions',
  {
    id: serial('id').primaryKey(),
    code: text('code').notNull().unique(),
    name: text('name').notNull(),
    shortName: text('short_name').notNull(),
    provinceId: integer('province_id')
      .notNull()
      .references(() => provinces.id, { onDelete: 'restrict' }),
    typeId: integer('type_id')
      .notNull()
      .references(() => institutionTypes.id, { onDelete: 'restrict' }),
    website: text('website'),
    logoUrl: text('logo_url'),
    source: text('source').notNull().default('Bộ GD&ĐT / Cổng thông tin chính thức trường'),
    isActive: boolean('is_active').notNull().default(true),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('institutions_province_idx').on(table.provinceId),
    index('institutions_type_idx').on(table.typeId),
    index('institutions_active_idx').on(table.isActive),
  ],
);

export const institutionAliases = pgTable(
  'institution_aliases',
  {
    id: serial('id').primaryKey(),
    institutionId: integer('institution_id')
      .notNull()
      .references(() => institutions.id, { onDelete: 'cascade' }),
    alias: text('alias').notNull(),
  },
  (table) => [
    uniqueIndex('institution_aliases_unique_idx').on(table.institutionId, table.alias),
    index('institution_aliases_inst_idx').on(table.institutionId),
  ],
);

export const institutionSuggestions = pgTable(
  'institution_suggestions',
  {
    id: serial('id').primaryKey(),
    suggestedByUserId: integer('suggested_by_user_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    name: text('name').notNull(),
    shortName: text('short_name').notNull().default(''),
    provinceId: integer('province_id')
      .notNull()
      .references(() => provinces.id, { onDelete: 'cascade' }),
    typeId: integer('type_id')
      .notNull()
      .references(() => institutionTypes.id, { onDelete: 'restrict' }),
    website: text('website'),
    note: text('note').notNull().default(''),
    status: text('status').notNull().default('pending'), // 'pending' | 'approved' | 'rejected'
    reviewedByAdminId: integer('reviewed_by_admin_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    reviewNote: text('review_note'),
    approvedInstitutionId: integer('approved_institution_id').references(() => institutions.id, {
      onDelete: 'set null',
    }),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('institution_suggestions_status_idx').on(table.status),
    index('institution_suggestions_province_idx').on(table.provinceId),
  ],
);

// ---------------------------------------------------------------------------
// Core Users, Profiles & Social Graph
// ---------------------------------------------------------------------------
export const users = pgTable(
  'users',
  {
    id: serial('id').primaryKey(),
    uid: text('uid').notNull().unique(),
    email: text('email').notNull().unique(),
    fullName: text('full_name'),
    birthDate: text('birth_date'),
    passwordHash: text('password_hash'),
    phone: text('phone'),
    provinceId: integer('province_id').references(() => provinces.id, { onDelete: 'set null' }),
    institutionId: integer('institution_id').references(() => institutions.id, {
      onDelete: 'set null',
    }),
    role: text('role').notNull().default('user'), // 'user' | 'moderator' | 'admin'
    status: text('status').notNull().default('active'), // 'active' | 'warned' | 'suspended' | 'banned'
    onboardingCompleted: boolean('onboarding_completed').notNull().default(false),
    lastActiveAt: timestamp('last_active_at').defaultNow(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('users_status_idx').on(table.status),
    index('users_role_idx').on(table.role),
  ],
);

export const profiles = pgTable(
  'profiles',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .notNull()
      .unique()
      .references(() => users.id, { onDelete: 'cascade' }),
    displayName: text('display_name').notNull(),
    age: integer('age').notNull(),
    ageGroup: text('age_group').notNull(), // '16_17' | '18_plus'
    gender: text('gender').notNull(),
    provinceId: integer('province_id').references(() => provinces.id, { onDelete: 'set null' }),
    institutionId: integer('institution_id').references(() => institutions.id, {
      onDelete: 'set null',
    }),
    university: text('university').notNull(),
    major: text('major').notNull(),
    city: text('city').notNull(),
    bio: text('bio').notNull().default(''),
    promptsJson: jsonb('prompts_json')
      .$type<Array<{ question: string; answer: string }>>()
      .notNull()
      .default([]),
    connectionGoal: text('connection_goal').notNull().default('friendship'), // 'dating' | 'friendship' | 'study_buddy' | 'hobby_partner' | 'event_companion'
    heightCm: integer('height_cm'),
    relationshipStatus: text('relationship_status'),
    lifestyleJson: jsonb('lifestyle_json')
      .$type<{
        sleepSchedule?: string;
        studyStyle?: string;
        communicationStyle?: string;
        values?: string[];
      }>()
      .notNull()
      .default({}),
    privacyJson: jsonb('privacy_json')
      .$type<{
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
      }>()
      .notNull()
      .default({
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
      }),
    verifiedStudent: boolean('verified_student').notNull().default(false),
    verifiedIdentity: boolean('verified_identity').notNull().default(false),
    verifiedAge: boolean('verified_age').notNull().default(true),
    badgesJson: jsonb('badges_json').$type<string[]>().notNull().default([]),
    latitudeApprox: doublePrecision('latitude_approx'),
    longitudeApprox: doublePrecision('longitude_approx'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('profiles_age_group_idx').on(table.ageGroup),
    index('profiles_city_idx').on(table.city),
    index('profiles_university_idx').on(table.university),
    index('profiles_province_idx').on(table.provinceId),
    index('profiles_institution_idx').on(table.institutionId),
    index('profiles_goal_idx').on(table.connectionGoal),
  ],
);

export const photos = pgTable(
  'photos',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    url: text('url').notNull(),
    isPrimary: boolean('is_primary').notNull().default(false),
    sortOrder: integer('sort_order').notNull().default(0),
    visibility: text('visibility').notNull().default('public'), // 'public' | 'matches_only'
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('photos_user_idx').on(table.userId)],
);

export const interests = pgTable('interests', {
  id: serial('id').primaryKey(),
  slug: text('slug').notNull().unique(),
  label: text('label').notNull(),
  category: text('category').notNull(),
});

export const profileInterests = pgTable(
  'profile_interests',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    interestId: integer('interest_id')
      .notNull()
      .references(() => interests.id, { onDelete: 'cascade' }),
  },
  (table) => [
    uniqueIndex('profile_interests_unique_idx').on(table.userId, table.interestId),
  ],
);

export const personalityResults = pgTable('personality_results', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .notNull()
    .unique()
    .references(() => users.id, { onDelete: 'cascade' }),
  mbtiType: text('mbti_type').notNull(),
  traitsJson: jsonb('traits_json')
    .$type<{
      energy: number;
      openness: number;
      empathy: number;
      planning: number;
      communicationStyle: string;
    }>()
    .notNull(),
  summary: text('summary').notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const preferences = pgTable('preferences', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .notNull()
    .unique()
    .references(() => users.id, { onDelete: 'cascade' }),
  seekingGendersJson: jsonb('seeking_genders_json').$type<string[]>().notNull().default(['all']),
  seekingGoalsJson: jsonb('seeking_goals_json')
    .$type<string[]>()
    .notNull()
    .default(['friendship', 'study_buddy', 'dating']),
  minAge: integer('min_age').notNull().default(18),
  maxAge: integer('max_age').notNull().default(25),
  preferredProvinceId: integer('preferred_province_id').references(() => provinces.id, {
    onDelete: 'set null',
  }),
  preferredCity: text('preferred_city').default(''),
  sameUniversityOnly: boolean('same_university_only').notNull().default(false),
  sameMajorOnly: boolean('same_major_only').notNull().default(false),
  maxDistanceKm: integer('max_distance_km').notNull().default(50),
  nationwide: boolean('nationwide').notNull().default(true),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const likes = pgTable(
  'likes',
  {
    id: serial('id').primaryKey(),
    fromUserId: integer('from_user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    toUserId: integer('to_user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    action: text('action').notNull(), // 'like' | 'pass'
    goalContext: text('goal_context').notNull().default('friendship'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('likes_pair_unique_idx').on(table.fromUserId, table.toUserId),
    index('likes_to_user_idx').on(table.toUserId),
  ],
);

export const matches = pgTable(
  'matches',
  {
    id: serial('id').primaryKey(),
    userAId: integer('user_a_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    userBId: integer('user_b_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    matchType: text('match_type').notNull().default('friendship'),
    compatibilityScore: integer('compatibility_score').notNull().default(80),
    compatibilityReason: text('compatibility_reason').notNull().default(''),
    status: text('status').notNull().default('active'), // 'active' | 'unmatched'
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('matches_pair_unique_idx').on(table.userAId, table.userBId),
    index('matches_user_a_idx').on(table.userAId),
    index('matches_user_b_idx').on(table.userBId),
  ],
);

export const conversations = pgTable(
  'conversations',
  {
    id: serial('id').primaryKey(),
    type: text('type').notNull().default('direct'), // 'direct' | 'group'
    matchId: integer('match_id').references(() => matches.id, { onDelete: 'set null' }),
    title: text('title'),
    groupCategory: text('group_category'), // 'university' | 'major' | 'interest' | 'goal'
    groupTag: text('group_tag'),
    createdByUserId: integer('created_by_user_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [index('conversations_type_idx').on(table.type)],
);

export const conversationMembers = pgTable(
  'conversation_members',
  {
    id: serial('id').primaryKey(),
    conversationId: integer('conversation_id')
      .notNull()
      .references(() => conversations.id, { onDelete: 'cascade' }),
    userId: integer('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    role: text('role').notNull().default('member'), // 'owner' | 'member'
    lastReadAt: timestamp('last_read_at').defaultNow(),
    joinedAt: timestamp('joined_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('conv_member_unique_idx').on(table.conversationId, table.userId),
    index('conv_member_user_idx').on(table.userId),
  ],
);

export const messages = pgTable(
  'messages',
  {
    id: serial('id').primaryKey(),
    conversationId: integer('conversation_id')
      .notNull()
      .references(() => conversations.id, { onDelete: 'cascade' }),
    senderId: integer('sender_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    content: text('content').notNull(),
    messageType: text('message_type').notNull().default('text'), // 'text' | 'image' | 'video' | 'file' | 'voice' | 'call_event'
    isRecalled: boolean('is_recalled').notNull().default(false),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('messages_conv_created_idx').on(table.conversationId, table.createdAt)],
);

export const messageAttachments = pgTable(
  'message_attachments',
  {
    id: serial('id').primaryKey(),
    messageId: integer('message_id')
      .notNull()
      .references(() => messages.id, { onDelete: 'cascade' }),
    fileName: text('file_name').notNull(),
    mimeType: text('mime_type').notNull(),
    fileSize: integer('file_size').notNull(),
    url: text('url').notNull(),
    durationSec: integer('duration_sec'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('attachments_message_idx').on(table.messageId)],
);

export const notifications = pgTable(
  'notifications',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    type: text('type').notNull(), // 'new_match' | 'new_message' | 'verification' | 'moderation'
    title: text('title').notNull(),
    body: text('body').notNull(),
    relatedId: integer('related_id'),
    isRead: boolean('is_read').notNull().default(false),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('notifications_user_read_idx').on(table.userId, table.isRead)],
);

export const reports = pgTable(
  'reports',
  {
    id: serial('id').primaryKey(),
    reporterId: integer('reporter_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    reportedUserId: integer('reported_user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    reason: text('reason').notNull(),
    details: text('details').notNull().default(''),
    aiRiskScore: integer('ai_risk_score'),
    aiAssessment: text('ai_assessment'),
    status: text('status').notNull().default('pending'), // 'pending' | 'reviewed' | 'resolved' | 'appealed'
    resolutionNote: text('resolution_note'),
    appealText: text('appeal_text'),
    reviewedByAdminId: integer('reviewed_by_admin_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [index('reports_status_idx').on(table.status)],
);

export const blocks = pgTable(
  'blocks',
  {
    id: serial('id').primaryKey(),
    blockerId: integer('blocker_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    blockedUserId: integer('blocked_user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    reason: text('reason'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [uniqueIndex('blocks_pair_unique_idx').on(table.blockerId, table.blockedUserId)],
);

export const studentVerifications = pgTable(
  'student_verifications',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    method: text('method').notNull().default('student_card'), // 'student_card' | 'student_document'
    provinceId: integer('province_id').references(() => provinces.id, { onDelete: 'set null' }),
    institutionId: integer('institution_id').references(() => institutions.id, {
      onDelete: 'set null',
    }),
    university: text('university').notNull(),
    studentCode: text('student_code'),
    documentUrl: text('document_url'),
    status: text('status').notNull().default('pending'), // 'pending' | 'approved' | 'rejected'
    reviewNote: text('review_note'),
    reviewedByAdminId: integer('reviewed_by_admin_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [index('student_verif_status_idx').on(table.status)],
);

export const passwordResetTokens = pgTable(
  'password_reset_tokens',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    tokenHash: text('token_hash').notNull().unique(),
    expiresAt: timestamp('expires_at').notNull(),
    usedAt: timestamp('used_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('password_reset_user_idx').on(table.userId)],
);

export const ageVerifications = pgTable('age_verifications', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .notNull()
    .unique()
    .references(() => users.id, { onDelete: 'cascade' }),
  birthYear: integer('birth_year').notNull(),
  declaredAgeGroup: text('declared_age_group').notNull(), // '16_17' | '18_plus'
  verificationMethod: text('verification_method').notNull().default('birth_year_declaration'),
  status: text('status').notNull().default('verified'),
  verifiedAt: timestamp('verified_at').defaultNow().notNull(),
});

export const admins = pgTable('admins', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .notNull()
    .unique()
    .references(() => users.id, { onDelete: 'cascade' }),
  adminRole: text('admin_role').notNull().default('moderator'), // 'super_admin' | 'admin' | 'moderator'
  permissionsJson: jsonb('permissions_json').$type<string[]>().notNull().default(['all']),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const auditLogs = pgTable(
  'audit_logs',
  {
    id: serial('id').primaryKey(),
    adminUserId: integer('admin_user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    action: text('action').notNull(),
    targetType: text('target_type').notNull(),
    targetId: integer('target_id'),
    detailsJson: jsonb('details_json').$type<Record<string, unknown>>().notNull().default({}),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('audit_logs_created_idx').on(table.createdAt)],
);

export const platformConfigs = pgTable('platform_configs', {
  id: serial('id').primaryKey(),
  key: text('key').notNull().unique(),
  valueJson: jsonb('value_json').$type<Record<string, unknown>>().notNull().default({}),
  updatedByAdminId: integer('updated_by_admin_id').references(() => users.id, {
    onDelete: 'set null',
  }),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const usersRelations = relations(users, ({ one, many }) => ({
  profile: one(profiles, { fields: [users.id], references: [profiles.userId] }),
  photos: many(photos),
  personality: one(personalityResults, { fields: [users.id], references: [personalityResults.userId] }),
  preferences: one(preferences, { fields: [users.id], references: [preferences.userId] }),
  ageVerification: one(ageVerifications, { fields: [users.id], references: [ageVerifications.userId] }),
  adminRecord: one(admins, { fields: [users.id], references: [admins.userId] }),
}));
