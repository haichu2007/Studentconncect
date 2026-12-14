import type { Express, NextFunction, Request, Response } from 'express';
import { and, asc, desc, eq, inArray, or } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  admins,
  ageVerifications,
  auditLogs,
  blocks,
  conversationMembers,
  conversations,
  institutionAliases,
  institutions,
  institutionSuggestions,
  institutionTypes,
  interests,
  likes,
  matches,
  messageAttachments,
  messages,
  notifications,
  passwordResetTokens,
  personalityResults,
  photos,
  platformConfigs,
  preferences,
  profileInterests,
  profiles,
  provinces,
  reports,
  studentVerifications,
  users,
} from '../db/schema.ts';
import { ensureSeedData } from '../db/seed.ts';
import {
  generateResetToken,
  hashPassword,
  hashResetToken,
  signSessionToken,
  verifyPassword,
} from '../lib/authSession.ts';
import { analyzeCompatibility } from '../lib/matchingEngine.ts';
import { assessModerationRiskByRules } from '../lib/moderationRules.ts';
import {
  canPerformAdminAction,
  LoginBruteForceGuard,
  validateRegistrationInput,
} from '../lib/security.ts';
import {
  requireAdmin,
  requireAuth,
  requireSuperAdmin,
  type AuthRequest,
} from '../middleware/auth.ts';
import {
  calculateApproxDistanceKm,
  canSendDirectMessage,
  canUsersDiscoverEachOther,
  classifyAgeGroup,
  computeCompatibility,
  isValidSafeUrl,
  sanitizeProfileForViewer,
  type ConnectionGoal,
  type DiscoverableUser,
  type PrivacySettings,
} from '../utils/matchingRules.ts';
import { isUserConnectedWs, sendToUser, sendToUsers } from './realtime.ts';

// Sliding-window in-memory rate limiter
const rateBuckets = new Map<string, number[]>();
function rateLimit(keyPrefix: string, maxRequests: number, windowMs: number) {
  return (req: Request, res: Response, next: NextFunction) => {
    const ip = req.ip || 'unknown';
    const key = `${keyPrefix}:${ip}`;
    const now = Date.now();
    const hits = (rateBuckets.get(key) ?? []).filter((t) => now - t < windowMs);
    if (hits.length >= maxRequests) {
      res.status(429).json({ error: 'Thao tác quá nhanh. Vui lòng thử lại sau ít phút.' });
      return;
    }
    hits.push(now);
    rateBuckets.set(key, hits);
    next();
  };
}

const userLoginGuard = new LoginBruteForceGuard(5, 15 * 60_000, 15 * 60_000);
const adminLoginGuard = new LoginBruteForceGuard(5, 15 * 60_000, 15 * 60_000);

function stripVietnameseAccents(input: string): string {
  return input
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .trim();
}

async function resolveProvinceAndInstitution(params: {
  provinceId?: unknown;
  institutionId?: unknown;
  cityFallback?: string;
}): Promise<{
  province: typeof provinces.$inferSelect | null;
  institution: typeof institutions.$inferSelect | null;
  error?: string;
}> {
  let province: typeof provinces.$inferSelect | null = null;

  if (params.provinceId !== undefined && params.provinceId !== null && params.provinceId !== '') {
    const pid = Number(params.provinceId);
    if (!Number.isInteger(pid) || pid <= 0) {
      return { province: null, institution: null, error: 'Tỉnh/Thành phố không hợp lệ.' };
    }
    const [found] = await db
      .select()
      .from(provinces)
      .where(and(eq(provinces.id, pid), eq(provinces.isActive, true)))
      .limit(1);
    if (!found) {
      return { province: null, institution: null, error: 'Không tìm thấy Tỉnh/Thành phố đã chọn.' };
    }
    province = found;
  } else if (params.cityFallback?.trim()) {
    const normCity = stripVietnameseAccents(params.cityFallback);
    const allProv = await db.select().from(provinces).where(eq(provinces.isActive, true));
    province =
      allProv.find(
        (p) =>
          stripVietnameseAccents(p.shortName) === normCity ||
          stripVietnameseAccents(p.name) === normCity ||
          (p.mergedFromJson ?? []).some((m) => stripVietnameseAccents(m) === normCity),
      ) ?? null;
  }

  let institution: typeof institutions.$inferSelect | null = null;
  if (params.institutionId !== undefined && params.institutionId !== null && params.institutionId !== '') {
    const iid = Number(params.institutionId);
    if (!Number.isInteger(iid) || iid <= 0) {
      return { province, institution: null, error: 'Trường học không hợp lệ.' };
    }
    const [foundInst] = await db
      .select()
      .from(institutions)
      .where(and(eq(institutions.id, iid), eq(institutions.isActive, true)))
      .limit(1);
    if (!foundInst) {
      return { province, institution: null, error: 'Không tìm thấy trường học đã chọn.' };
    }
    if (!province) {
      const [instProv] = await db
        .select()
        .from(provinces)
        .where(eq(provinces.id, foundInst.provinceId))
        .limit(1);
      province = instProv ?? null;
    } else if (foundInst.provinceId !== province.id) {
      return {
        province,
        institution: null,
        error: 'Trường học đã chọn không thuộc Tỉnh/Thành phố hiện tại. Vui lòng chọn lại trường.',
      };
    }
    institution = foundInst;
  }

  return { province, institution };
}

async function loadFullUserBundle(userId: number) {
  const [userRow] = await db.select().from(users).where(eq(users.id, userId)).limit(1);
  if (!userRow) return null;

  const [profileRow] = await db.select().from(profiles).where(eq(profiles.userId, userId)).limit(1);
  const [instRow] = profileRow?.institutionId
    ? await db
        .select()
        .from(institutions)
        .where(eq(institutions.id, profileRow.institutionId))
        .limit(1)
    : [];
  const photoRows = await db
    .select()
    .from(photos)
    .where(eq(photos.userId, userId))
    .orderBy(photos.sortOrder, photos.id);
  const interestRows = await db
    .select({
      id: interests.id,
      slug: interests.slug,
      label: interests.label,
      category: interests.category,
    })
    .from(profileInterests)
    .innerJoin(interests, eq(profileInterests.interestId, interests.id))
    .where(eq(profileInterests.userId, userId));
  const [personalityRow] = await db
    .select()
    .from(personalityResults)
    .where(eq(personalityResults.userId, userId))
    .limit(1);
  const [prefRow] = await db
    .select()
    .from(preferences)
    .where(eq(preferences.userId, userId))
    .limit(1);
  const [ageVerifRow] = await db
    .select()
    .from(ageVerifications)
    .where(eq(ageVerifications.userId, userId))
    .limit(1);
  const verifRows = await db
    .select()
    .from(studentVerifications)
    .where(eq(studentVerifications.userId, userId))
    .orderBy(desc(studentVerifications.createdAt))
    .limit(3);

  const [adminRow] =
    userRow.role === 'admin' || userRow.role === 'moderator'
      ? await db.select().from(admins).where(eq(admins.userId, userId)).limit(1)
      : [];

  return {
    user: {
      id: userRow.id,
      uid: userRow.uid,
      email: userRow.email,
      fullName: userRow.fullName,
      birthDate: userRow.birthDate,
      phone: userRow.phone,
      provinceId: userRow.provinceId ?? profileRow?.provinceId ?? null,
      institutionId: userRow.institutionId ?? profileRow?.institutionId ?? null,
      role: userRow.role,
      adminRole: adminRow?.adminRole ?? (userRow.role === 'moderator' ? 'moderator' : userRow.role === 'admin' ? 'admin' : null),
      status: userRow.status,
      onboardingCompleted: userRow.onboardingCompleted,
      lastActiveAt: userRow.lastActiveAt,
      createdAt: userRow.createdAt,
    },
    profile: profileRow
      ? {
          ...profileRow,
          institutionTypeId: instRow?.typeId ?? null,
        }
      : null,
    photos: photoRows,
    interests: interestRows,
    personality: personalityRow ?? null,
    preferences: prefRow ?? null,
    ageVerification: ageVerifRow ?? null,
    studentVerifications: verifRows.map((v) => ({
      id: v.id,
      method: v.method,
      provinceId: v.provinceId ?? null,
      institutionId: v.institutionId ?? null,
      university: v.university,
      studentCode: v.studentCode,
      documentUrl: v.documentUrl,
      status: v.status,
      reviewNote: v.reviewNote,
      createdAt: v.createdAt,
    })),
  };
}

function bundleToDiscoverable(
  bundle: NonNullable<Awaited<ReturnType<typeof loadFullUserBundle>>>,
): DiscoverableUser | null {
  if (!bundle.profile) return null;
  const p = bundle.profile;
  const lifestyle = (p.lifestyleJson ?? {}) as {
    communicationStyle?: string;
    studyStyle?: string;
    sleepSchedule?: string;
    values?: string[];
  };
  return {
    userId: bundle.user.id,
    displayName: p.displayName,
    status: bundle.user.status,
    age: p.age,
    ageGroup: p.ageGroup === '16_17' ? '16_17' : '18_plus',
    gender: p.gender,
    provinceId: p.provinceId ?? null,
    institutionId: p.institutionId ?? null,
    institutionTypeId: p.institutionTypeId ?? null,
    university: p.university,
    major: p.major,
    city: p.city,
    connectionGoal: p.connectionGoal as ConnectionGoal,
    verifiedStudent: p.verifiedStudent,
    privacy: p.privacyJson as PrivacySettings,
    seekingGenders: (bundle.preferences?.seekingGendersJson as string[]) ?? ['all'],
    seekingGoals: (bundle.preferences?.seekingGoalsJson as string[]) ?? ['friendship'],
    interestSlugs: bundle.interests.map((i) => i.slug),
    interestLabels: bundle.interests.map((i) => i.label),
    mbtiType: bundle.personality?.mbtiType,
    personalityTraits: bundle.personality?.traitsJson,
    communicationStyle: lifestyle.communicationStyle ?? bundle.personality?.traitsJson?.communicationStyle,
    studyStyle: lifestyle.studyStyle,
    sleepSchedule: lifestyle.sleepSchedule,
    values: lifestyle.values,
    latitudeApprox: p.latitudeApprox,
    longitudeApprox: p.longitudeApprox,
    promptsJson: p.promptsJson,
  };
}

export function registerApiRoutes(app: Express): void {
  // Ensure seed data lazily on first API call
  app.use('/api', async (_req, _res, next) => {
    try {
      await ensureSeedData();
      next();
    } catch (error) {
      next(error);
    }
  });

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, service: 'StudentConnect API' });
  });

  app.get('/api/catalog/interests', async (_req, res) => {
    try {
      const list = await db.select().from(interests).orderBy(interests.category, interests.label);
      res.json({ interests: list });
    } catch (error) {
      console.error('Interests error:', error);
      res.status(500).json({ error: 'Không thể tải danh sách sở thích.' });
    }
  });

  app.get('/api/catalog/provinces', async (_req, res) => {
    try {
      const [provRows, instRows] = await Promise.all([
        db
          .select()
          .from(provinces)
          .where(eq(provinces.isActive, true))
          .orderBy(asc(provinces.sortOrder), asc(provinces.name)),
        db
          .select({ id: institutions.id, provinceId: institutions.provinceId })
          .from(institutions)
          .where(eq(institutions.isActive, true)),
      ]);
      const countMap = new Map<number, number>();
      for (const i of instRows) {
        countMap.set(i.provinceId, (countMap.get(i.provinceId) ?? 0) + 1);
      }
      res.json({
        provinces: provRows.map((p) => ({
          id: p.id,
          code: p.code,
          name: p.name,
          shortName: p.shortName,
          region: p.region,
          administrativeType: p.administrativeType,
          latitudeApprox: p.latitudeApprox,
          longitudeApprox: p.longitudeApprox,
          mergedFromJson: p.mergedFromJson ?? [],
          institutionCount: countMap.get(p.id) ?? 0,
        })),
      });
    } catch (error) {
      console.error('Provinces error:', error);
      res.status(500).json({ error: 'Không thể tải danh sách tỉnh/thành phố.' });
    }
  });

  app.get('/api/catalog/institution-types', async (_req, res) => {
    try {
      const types = await db
        .select()
        .from(institutionTypes)
        .orderBy(asc(institutionTypes.sortOrder));
      res.json({ types });
    } catch (error) {
      console.error('Institution types error:', error);
      res.status(500).json({ error: 'Không thể tải danh mục loại hình trường.' });
    }
  });

  // Dependent Institution Catalog: strictly requires a selected provinceId
  app.get('/api/catalog/institutions', async (req, res) => {
    try {
      const provinceId = Number(req.query['provinceId']);
      if (!Number.isInteger(provinceId) || provinceId <= 0) {
        res.status(400).json({
          error: 'Vui lòng chọn Tỉnh/Thành phố trước khi tải danh sách trường học.',
        });
        return;
      }

      const typeIdRaw = req.query['typeId'] ? Number(req.query['typeId']) : null;
      const searchQ = typeof req.query['q'] === 'string' ? stripVietnameseAccents(req.query['q']) : '';

      const conditions = [
        eq(institutions.provinceId, provinceId),
        eq(institutions.isActive, true),
      ];
      if (typeIdRaw && Number.isInteger(typeIdRaw) && typeIdRaw > 0) {
        conditions.push(eq(institutions.typeId, typeIdRaw));
      }

      const [instRows, typesRows, aliasRows] = await Promise.all([
        db
          .select()
          .from(institutions)
          .where(and(...conditions))
          .orderBy(asc(institutions.typeId), asc(institutions.name)),
        db.select().from(institutionTypes),
        db.select().from(institutionAliases),
      ]);

      const typeMap = new Map(typesRows.map((t) => [t.id, t]));
      const aliasMap = new Map<number, string[]>();
      for (const a of aliasRows) {
        const list = aliasMap.get(a.institutionId) ?? [];
        list.push(a.alias);
        aliasMap.set(a.institutionId, list);
      }

      const mapped = instRows
        .map((inst) => {
          const t = typeMap.get(inst.typeId);
          const aliases = aliasMap.get(inst.id) ?? [];
          return {
            id: inst.id,
            code: inst.code,
            name: inst.name,
            shortName: inst.shortName,
            provinceId: inst.provinceId,
            typeId: inst.typeId,
            typeCode: t?.code ?? 'other',
            typeName: t?.name ?? 'Khác',
            website: inst.website,
            logoUrl: inst.logoUrl,
            source: inst.source,
            aliases,
          };
        })
        .filter((inst) => {
          if (!searchQ) return true;
          const haystack = [inst.name, inst.shortName, inst.code, ...inst.aliases]
            .map(stripVietnameseAccents)
            .join(' ');
          return haystack.includes(searchQ);
        });

      res.json({ institutions: mapped, provinceId });
    } catch (error) {
      console.error('Institutions error:', error);
      res.status(500).json({ error: 'Không thể tải danh sách trường học.' });
    }
  });

  app.post(
    '/api/catalog/institution-suggestions',
    requireAuth,
    rateLimit('inst-suggest', 10, 60 * 60_000),
    async (req: AuthRequest, res) => {
      try {
        const userId = req.authUser!.id;
        const { name, shortName, provinceId, typeId, website, note } = req.body as {
          name?: string;
          shortName?: string;
          provinceId?: number;
          typeId?: number;
          website?: string;
          note?: string;
        };

        const cleanName = (name ?? '').trim();
        const pid = Number(provinceId);
        const tid = Number(typeId);
        if (cleanName.length < 4) {
          res.status(400).json({ error: 'Tên trường đề xuất cần ít nhất 4 ký tự.' });
          return;
        }
        if (!Number.isInteger(pid) || pid <= 0 || !Number.isInteger(tid) || tid <= 0) {
          res.status(400).json({ error: 'Vui lòng chọn đầy đủ Tỉnh/Thành phố và Loại hình trường.' });
          return;
        }

        const [[provRow], [typeRow]] = await Promise.all([
          db.select().from(provinces).where(eq(provinces.id, pid)).limit(1),
          db.select().from(institutionTypes).where(eq(institutionTypes.id, tid)).limit(1),
        ]);
        if (!provRow || !typeRow) {
          res.status(400).json({ error: 'Tỉnh/Thành phố hoặc loại hình trường không tồn tại.' });
          return;
        }

        const cleanWebsite = website?.trim() || null;
        if (cleanWebsite && !isValidSafeUrl(cleanWebsite)) {
          res.status(400).json({ error: 'Địa chỉ website trường không hợp lệ.' });
          return;
        }

        const [created] = await db
          .insert(institutionSuggestions)
          .values({
            suggestedByUserId: userId,
            name: cleanName.slice(0, 180),
            shortName: (shortName ?? '').trim().slice(0, 40),
            provinceId: pid,
            typeId: tid,
            website: cleanWebsite,
            note: (note ?? '').trim().slice(0, 400),
            status: 'pending',
          })
          .returning();

        res.status(201).json({ suggestion: created });
      } catch (error) {
        console.error('Suggest institution error:', error);
        res.status(500).json({ error: 'Không thể gửi đề xuất trường học.' });
      }
    },
  );

  // ---------------------------------------------------------------------------
  // Authentication (Email/Password, Secure Token Password Reset, Google Sign-In via Firebase)
  // ---------------------------------------------------------------------------
  app.post('/api/auth/register', rateLimit('auth-register', 15, 60_000), async (req, res) => {
    try {
      const validation = validateRegistrationInput(req.body ?? {});
      if (!validation.valid || !validation.cleanEmail || !validation.cleanFullName) {
        res.status(400).json({ error: validation.error || 'Dữ liệu đăng ký không hợp lệ.' });
        return;
      }

      const cleanEmail = validation.cleanEmail;
      const password = String((req.body as { password?: string }).password ?? '');
      const birthDate = String((req.body as { birthDate?: string }).birthDate ?? '').trim();
      const rawProvinceId = (req.body as { provinceId?: number | null }).provinceId;
      const rawInstitutionId = (req.body as { institutionId?: number | null }).institutionId;

      const resolvedLoc = await resolveProvinceAndInstitution({
        provinceId: rawProvinceId,
        institutionId: rawInstitutionId,
      });
      if (resolvedLoc.error) {
        res.status(400).json({ error: resolvedLoc.error });
        return;
      }

      const existing = await db.select().from(users).where(eq(users.email, cleanEmail)).limit(1);
      if (existing[0]) {
        res.status(409).json({ error: 'Email này đã được đăng ký.' });
        return;
      }

      const uid = `local_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
      const [created] = await db
        .insert(users)
        .values({
          uid,
          email: cleanEmail,
          fullName: validation.cleanFullName,
          birthDate,
          passwordHash: hashPassword(password),
          provinceId: resolvedLoc.province?.id ?? null,
          institutionId: resolvedLoc.institution?.id ?? null,
          role: 'user',
          status: 'active',
          onboardingCompleted: false,
        })
        .returning();

      if (validation.birthYear && validation.ageGroup) {
        await db.insert(ageVerifications).values({
          userId: created.id,
          birthYear: validation.birthYear,
          declaredAgeGroup: validation.ageGroup,
          verificationMethod: 'birth_date_registration',
          status: 'verified',
        });
      }

      const token = signSessionToken({ uid: created.uid, userId: created.id, email: created.email });
      const bundle = await loadFullUserBundle(created.id);
      res.status(201).json({ token, ...bundle });
    } catch (error) {
      console.error('Register error:', error);
      res.status(500).json({ error: 'Đăng ký thất bại. Vui lòng thử lại.' });
    }
  });

  app.post('/api/auth/login', rateLimit('auth-login', 20, 60_000), async (req, res) => {
    try {
      const { email, password } = req.body as { email?: string; password?: string };
      const cleanEmail = (email ?? '').trim().toLowerCase();
      if (!cleanEmail || !password) {
        res.status(400).json({ error: 'Vui lòng nhập đầy đủ email và mật khẩu.' });
        return;
      }

      const guardKey = `user:${cleanEmail}:${req.ip || 'unknown'}`;
      const lockState = userLoginGuard.isLocked(guardKey);
      if (lockState.locked) {
        res.status(429).json({
          error: `Đăng nhập bị tạm khóa do nhập sai nhiều lần. Vui lòng thử lại sau ${lockState.retryAfterSeconds} giây.`,
        });
        return;
      }

      const [userRow] = await db.select().from(users).where(eq(users.email, cleanEmail)).limit(1);
      if (!userRow || !userRow.passwordHash || !verifyPassword(password, userRow.passwordHash)) {
        const failInfo = userLoginGuard.recordFailure(guardKey);
        res.status(failInfo.locked ? 429 : 401).json({
          error: failInfo.locked
            ? 'Bạn đã nhập sai mật khẩu quá số lần cho phép. Tài khoản tạm khóa đăng nhập trong 15 phút.'
            : 'Email hoặc mật khẩu chưa chính xác.',
        });
        return;
      }

      if (userRow.status === 'banned' || userRow.status === 'suspended') {
        res.status(403).json({
          error:
            userRow.status === 'banned'
              ? 'Tài khoản đã bị khóa.'
              : 'Tài khoản đang tạm khóa để xem xét.',
        });
        return;
      }

      userLoginGuard.clear(guardKey);
      await db.update(users).set({ lastActiveAt: new Date() }).where(eq(users.id, userRow.id));
      const token = signSessionToken({ uid: userRow.uid, userId: userRow.id, email: userRow.email });
      const bundle = await loadFullUserBundle(userRow.id);
      res.json({ token, ...bundle });
    } catch (error) {
      console.error('Login error:', error);
      res.status(500).json({ error: 'Không thể đăng nhập lúc này.' });
    }
  });

  app.post('/api/auth/forgot-password', rateLimit('auth-reset', 6, 15 * 60_000), async (req, res) => {
    try {
      const cleanEmail = String(req.body?.email ?? '').trim().toLowerCase();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
        res.status(400).json({ error: 'Vui lòng nhập địa chỉ email hợp lệ.' });
        return;
      }

      const [userRow] = await db.select().from(users).where(eq(users.email, cleanEmail)).limit(1);
      if (userRow && userRow.passwordHash) {
        const rawToken = generateResetToken();
        await db.insert(passwordResetTokens).values({
          userId: userRow.id,
          tokenHash: hashResetToken(rawToken),
          expiresAt: new Date(Date.now() + 15 * 60_000),
        });
      }

      res.json({
        ok: true,
        message:
          'Nếu email đã được đăng ký, yêu cầu đặt lại mật khẩu qua liên kết bảo mật một lần đã được ghi nhận (hiệu lực 15 phút). Không dùng mã OTP hoặc mật khẩu tạm trên giao diện.',
      });
    } catch (error) {
      console.error('Forgot password error:', error);
      res.status(500).json({ error: 'Không thể xử lý yêu cầu đặt lại mật khẩu.' });
    }
  });

  app.post('/api/auth/reset-password', rateLimit('auth-reset', 10, 15 * 60_000), async (req, res) => {
    try {
      const { token, newPassword, confirmPassword } = req.body as {
        token?: string;
        newPassword?: string;
        confirmPassword?: string;
      };
      if (!token || !token.trim()) {
        res.status(400).json({ error: 'Liên kết đặt lại mật khẩu không hợp lệ hoặc bị thiếu.' });
        return;
      }
      if (!newPassword || newPassword.length < 8) {
        res.status(400).json({ error: 'Mật khẩu mới cần ít nhất 8 ký tự.' });
        return;
      }
      if (newPassword !== confirmPassword) {
        res.status(400).json({ error: 'Mật khẩu xác nhận không khớp.' });
        return;
      }

      const tokenHash = hashResetToken(token);
      const [resetRow] = await db
        .select()
        .from(passwordResetTokens)
        .where(eq(passwordResetTokens.tokenHash, tokenHash))
        .limit(1);

      if (!resetRow || resetRow.usedAt || resetRow.expiresAt.getTime() < Date.now()) {
        res.status(400).json({ error: 'Liên kết đặt lại mật khẩu đã hết hạn hoặc đã được sử dụng.' });
        return;
      }

      await db
        .update(passwordResetTokens)
        .set({ usedAt: new Date() })
        .where(eq(passwordResetTokens.id, resetRow.id));

      await db
        .update(users)
        .set({ passwordHash: hashPassword(newPassword), updatedAt: new Date() })
        .where(eq(users.id, resetRow.userId));

      res.json({ ok: true });
    } catch (error) {
      console.error('Reset password error:', error);
      res.status(500).json({ error: 'Không thể đặt lại mật khẩu.' });
    }
  });

  // ---------------------------------------------------------------------------
  // Dedicated Admin Portal Auth & First-Run Super Admin Bootstrap
  // ---------------------------------------------------------------------------
  app.get('/api/admin/auth/status', async (_req, res) => {
    try {
      const superAdmins = await db
        .select({ id: admins.id })
        .from(admins)
        .where(eq(admins.adminRole, 'super_admin'))
        .limit(1);
      const envConfigured = Boolean(
        process.env['ADMIN_EMAIL']?.trim() && process.env['ADMIN_PASSWORD']?.trim(),
      );
      res.json({
        hasSuperAdmin: superAdmins.length > 0,
        envConfigured,
      });
    } catch (error) {
      console.error('Admin auth status error:', error);
      res.status(500).json({ error: 'Không thể kiểm tra trạng thái quản trị.' });
    }
  });

  app.post('/api/admin/auth/bootstrap', rateLimit('admin-bootstrap', 5, 15 * 60_000), async (req, res) => {
    try {
      const envConfigured = Boolean(
        process.env['ADMIN_EMAIL']?.trim() && process.env['ADMIN_PASSWORD']?.trim(),
      );
      if (envConfigured) {
        res.status(403).json({
          error: 'Tài khoản Super Admin đã được cấu hình qua biến môi trường máy chủ.',
        });
        return;
      }

      const existingSuper = await db
        .select({ id: admins.id })
        .from(admins)
        .where(eq(admins.adminRole, 'super_admin'))
        .limit(1);

      if (existingSuper.length > 0) {
        res.status(403).json({
          error: 'Hệ thống đã có Super Admin. Không thể khởi tạo lại qua endpoint này.',
        });
        return;
      }

      const { fullName, email, password, confirmPassword } = req.body as {
        fullName?: string;
        email?: string;
        password?: string;
        confirmPassword?: string;
      };

      const cleanEmail = (email ?? '').trim().toLowerCase();
      const cleanName = (fullName ?? 'Super Admin').trim();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
        res.status(400).json({ error: 'Email quản trị không hợp lệ.' });
        return;
      }
      if (!password || password.length < 10) {
        res.status(400).json({ error: 'Mật khẩu Super Admin phải có ít nhất 10 ký tự.' });
        return;
      }
      if (password !== confirmPassword) {
        res.status(400).json({ error: 'Mật khẩu xác nhận không khớp.' });
        return;
      }

      const existingEmail = await db
        .select()
        .from(users)
        .where(eq(users.email, cleanEmail))
        .limit(1);

      const passwordHash = hashPassword(password);
      let adminUserId: number;
      if (existingEmail[0]) {
        const [updated] = await db
          .update(users)
          .set({
            fullName: cleanName,
            passwordHash,
            role: 'admin',
            status: 'active',
            onboardingCompleted: true,
            updatedAt: new Date(),
          })
          .where(eq(users.id, existingEmail[0].id))
          .returning();
        adminUserId = updated.id;
      } else {
        const [created] = await db
          .insert(users)
          .values({
            uid: `superadmin_${Date.now()}`,
            email: cleanEmail,
            fullName: cleanName,
            passwordHash,
            role: 'admin',
            status: 'active',
            onboardingCompleted: true,
          })
          .returning();
        adminUserId = created.id;
      }

      await db
        .insert(admins)
        .values({
          userId: adminUserId,
          adminRole: 'super_admin',
          permissionsJson: ['all'],
        })
        .onConflictDoUpdate({
          target: admins.userId,
          set: { adminRole: 'super_admin', permissionsJson: ['all'] },
        });

      const [existingProf] = await db
        .select()
        .from(profiles)
        .where(eq(profiles.userId, adminUserId))
        .limit(1);

      if (!existingProf) {
        await db.insert(profiles).values({
          userId: adminUserId,
          displayName: cleanName,
          age: 25,
          ageGroup: '18_plus',
          gender: 'Khác',
          university: 'Ban Quản trị StudentConnect',
          major: 'Quản trị Hệ thống',
          city: 'TP. Hồ Chí Minh',
          bio: 'Tài khoản Super Admin hệ thống.',
          connectionGoal: 'friendship',
          verifiedStudent: false,
          verifiedIdentity: true,
          verifiedAge: true,
          badgesJson: ['Super Admin'],
        });
      }

      await db.insert(auditLogs).values({
        adminUserId,
        action: 'FIRST_RUN_SUPER_ADMIN_BOOTSTRAP',
        targetType: 'users',
        targetId: adminUserId,
        detailsJson: { email: cleanEmail, ip: req.ip || 'unknown' },
      });

      const token = signSessionToken({
        uid: existingEmail[0]?.uid ?? `superadmin_${adminUserId}`,
        userId: adminUserId,
        email: cleanEmail,
      });
      const bundle = await loadFullUserBundle(adminUserId);
      res.status(201).json({ token, ...bundle });
    } catch (error) {
      console.error('Admin bootstrap error:', error);
      res.status(500).json({ error: 'Không thể khởi tạo tài khoản Super Admin.' });
    }
  });

  app.post('/api/admin/auth/login', rateLimit('admin-login', 10, 15 * 60_000), async (req, res) => {
    try {
      const { email, password } = req.body as { email?: string; password?: string };
      const cleanEmail = (email ?? '').trim().toLowerCase();
      if (!cleanEmail || !password) {
        res.status(400).json({ error: 'Vui lòng nhập email và mật khẩu quản trị.' });
        return;
      }

      const guardKey = `admin:${cleanEmail}:${req.ip || 'unknown'}`;
      const lockState = adminLoginGuard.isLocked(guardKey);
      if (lockState.locked) {
        res.status(429).json({
          error: `Cổng quản trị tạm khóa do thử đăng nhập sai nhiều lần. Vui lòng thử lại sau ${lockState.retryAfterSeconds} giây.`,
        });
        return;
      }

      const [userRow] = await db.select().from(users).where(eq(users.email, cleanEmail)).limit(1);
      const validCreds =
        Boolean(userRow) &&
        Boolean(userRow?.passwordHash) &&
        verifyPassword(password, userRow!.passwordHash!);

      if (!validCreds || !userRow) {
        const failInfo = adminLoginGuard.recordFailure(guardKey);
        if (userRow && (userRow.role === 'admin' || userRow.role === 'moderator')) {
          await db.insert(auditLogs).values({
            adminUserId: userRow.id,
            action: failInfo.locked ? 'ADMIN_LOGIN_LOCKED' : 'ADMIN_LOGIN_FAILED',
            targetType: 'auth',
            targetId: userRow.id,
            detailsJson: { ip: req.ip || 'unknown' },
          });
        }
        res.status(failInfo.locked ? 429 : 401).json({
          error: failInfo.locked
            ? 'Đã vượt quá số lần đăng nhập thất bại. Vui lòng đợi 15 phút.'
            : 'Email hoặc mật khẩu quản trị không chính xác.',
        });
        return;
      }

      const [adminRow] = await db
        .select()
        .from(admins)
        .where(eq(admins.userId, userRow.id))
        .limit(1);

      if ((userRow.role !== 'admin' && userRow.role !== 'moderator') || !adminRow) {
        adminLoginGuard.recordFailure(guardKey);
        res.status(403).json({
          error: 'Tài khoản này không có quyền quản trị viên hoặc kiểm duyệt viên.',
        });
        return;
      }

      if (userRow.status === 'banned' || userRow.status === 'suspended') {
        res.status(403).json({ error: 'Tài khoản quản trị hiện đang bị tạm khóa.' });
        return;
      }

      adminLoginGuard.clear(guardKey);
      await db.update(users).set({ lastActiveAt: new Date() }).where(eq(users.id, userRow.id));
      await db.insert(auditLogs).values({
        adminUserId: userRow.id,
        action: 'ADMIN_LOGIN_SUCCESS',
        targetType: 'auth',
        targetId: userRow.id,
        detailsJson: { adminRole: adminRow.adminRole, ip: req.ip || 'unknown' },
      });

      const token = signSessionToken({ uid: userRow.uid, userId: userRow.id, email: userRow.email });
      const bundle = await loadFullUserBundle(userRow.id);
      res.json({ token, ...bundle });
    } catch (error) {
      console.error('Admin login error:', error);
      res.status(500).json({ error: 'Không thể đăng nhập cổng quản trị lúc này.' });
    }
  });

  // ---------------------------------------------------------------------------
  // Current User & Onboarding
  // ---------------------------------------------------------------------------
  app.get('/api/auth/me', requireAuth, async (req: AuthRequest, res) => {
    try {
      const userId = req.authUser!.id;
      const bundle = await loadFullUserBundle(userId);
      const unreadNotifs = await db
        .select()
        .from(notifications)
        .where(and(eq(notifications.userId, userId), eq(notifications.isRead, false)));
      res.json({
        ...bundle,
        unreadNotifications: unreadNotifs.length,
      });
    } catch (error) {
      console.error('/api/auth/me error:', error);
      res.status(500).json({ error: 'Không thể tải thông tin tài khoản.' });
    }
  });

  app.post('/api/onboarding', requireAuth, async (req: AuthRequest, res) => {
    try {
      const userId = req.authUser!.id;
      const body = req.body as {
        displayName?: string;
        birthYear?: number;
        gender?: string;
        provinceId?: number | null;
        institutionId?: number | null;
        university?: string;
        major?: string;
        city?: string;
        bio?: string;
        connectionGoal?: string;
        seekingGenders?: string[];
        seekingGoals?: string[];
        interestSlugs?: string[];
        photoUrl?: string;
        dataConsent?: boolean;
      };

      const displayName = (body.displayName ?? '').trim();
      const birthYear = Number(body.birthYear);
      const currentYear = 2026;
      const age = currentYear - birthYear;
      const ageGroup = classifyAgeGroup(age);

      if (!displayName || displayName.length < 2) {
        res.status(400).json({ error: 'Tên hiển thị cần ít nhất 2 ký tự.' });
        return;
      }
      if (ageGroup === 'under_16' || birthYear < 1995 || birthYear > currentYear - 16) {
        res.status(400).json({
          error: 'StudentConnect chỉ hỗ trợ người dùng từ 16 tuổi trở lên theo chính sách an toàn.',
        });
        return;
      }

      const resolvedLoc = await resolveProvinceAndInstitution({
        provinceId: body.provinceId,
        institutionId: body.institutionId,
        cityFallback: body.city,
      });
      if (resolvedLoc.error) {
        res.status(400).json({ error: resolvedLoc.error });
        return;
      }

      const resolvedCity = resolvedLoc.province?.shortName ?? body.city?.trim() ?? '';
      const resolvedUniversity =
        resolvedLoc.institution?.name ?? (body.university?.trim() || 'Chưa chọn trường');

      if (!resolvedCity || !body.major?.trim() || !body.gender?.trim()) {
        res.status(400).json({ error: 'Vui lòng chọn Tỉnh/Thành phố, ngành học và giới tính.' });
        return;
      }

      const safePhoto = body.photoUrl && isValidSafeUrl(body.photoUrl) ? body.photoUrl : null;

      await db
        .insert(ageVerifications)
        .values({
          userId,
          birthYear,
          declaredAgeGroup: ageGroup,
          verificationMethod: 'birth_year_declaration',
          status: 'verified',
        })
        .onConflictDoUpdate({
          target: ageVerifications.userId,
          set: { birthYear, declaredAgeGroup: ageGroup, verifiedAt: new Date() },
        });

      const goal = body.connectionGoal || (ageGroup === '16_17' ? 'study_buddy' : 'friendship');
      const latApprox = resolvedLoc.province?.latitudeApprox ?? 10.7769;
      const lonApprox = resolvedLoc.province?.longitudeApprox ?? 106.7009;

      await db
        .insert(profiles)
        .values({
          userId,
          displayName,
          age,
          ageGroup,
          gender: body.gender.trim(),
          provinceId: resolvedLoc.province?.id ?? null,
          institutionId: resolvedLoc.institution?.id ?? null,
          university: resolvedUniversity,
          major: body.major.trim(),
          city: resolvedCity,
          bio: (body.bio ?? '').trim(),
          connectionGoal: goal,
          verifiedAge: true,
          badgesJson: ageGroup === '16_17' ? ['Nhóm 16–17 An toàn'] : [],
          latitudeApprox: latApprox,
          longitudeApprox: lonApprox,
        })
        .onConflictDoUpdate({
          target: profiles.userId,
          set: {
            displayName,
            age,
            ageGroup,
            gender: body.gender.trim(),
            provinceId: resolvedLoc.province?.id ?? null,
            institutionId: resolvedLoc.institution?.id ?? null,
            university: resolvedUniversity,
            major: body.major.trim(),
            city: resolvedCity,
            bio: (body.bio ?? '').trim(),
            connectionGoal: goal,
            latitudeApprox: latApprox,
            longitudeApprox: lonApprox,
            updatedAt: new Date(),
          },
        });

      const existingPhotos = await db.select().from(photos).where(eq(photos.userId, userId));
      if (existingPhotos.length === 0 && safePhoto) {
        await db.insert(photos).values({
          userId,
          url: safePhoto,
          isPrimary: true,
          sortOrder: 0,
          visibility: 'public',
        });
      }

      const minAge = ageGroup === '16_17' ? 16 : 18;
      const maxAge = ageGroup === '16_17' ? 17 : 26;
      await db
        .insert(preferences)
        .values({
          userId,
          seekingGendersJson: body.seekingGenders?.length ? body.seekingGenders : ['all'],
          seekingGoalsJson: body.seekingGoals?.length ? body.seekingGoals : [goal],
          minAge,
          maxAge,
          preferredProvinceId: resolvedLoc.province?.id ?? null,
          preferredCity: resolvedCity,
          nationwide: true,
        })
        .onConflictDoUpdate({
          target: preferences.userId,
          set: {
            seekingGendersJson: body.seekingGenders?.length ? body.seekingGenders : ['all'],
            seekingGoalsJson: body.seekingGoals?.length ? body.seekingGoals : [goal],
            minAge,
            maxAge,
            preferredProvinceId: resolvedLoc.province?.id ?? null,
            preferredCity: resolvedCity,
            updatedAt: new Date(),
          },
        });

      if (Array.isArray(body.interestSlugs) && body.interestSlugs.length > 0) {
        await db.delete(profileInterests).where(eq(profileInterests.userId, userId));
        const catalog = await db
          .select()
          .from(interests)
          .where(inArray(interests.slug, body.interestSlugs));
        for (const item of catalog) {
          await db.insert(profileInterests).values({ userId, interestId: item.id }).onConflictDoNothing();
        }
      }

      await db
        .update(users)
        .set({
          provinceId: resolvedLoc.province?.id ?? null,
          institutionId: resolvedLoc.institution?.id ?? null,
          onboardingCompleted: true,
          updatedAt: new Date(),
        })
        .where(eq(users.id, userId));

      const bundle = await loadFullUserBundle(userId);
      res.json(bundle);
    } catch (error) {
      console.error('Onboarding error:', error);
      res.status(500).json({ error: 'Không thể hoàn tất hồ sơ khởi tạo.' });
    }
  });

  // ---------------------------------------------------------------------------
  // Profile, Photos, Personality, Privacy & Preferences
  // ---------------------------------------------------------------------------
  app.put('/api/profile', requireAuth, async (req: AuthRequest, res) => {
    try {
      const userId = req.authUser!.id;
      const body = req.body as {
        displayName?: string;
        gender?: string;
        provinceId?: number | null;
        institutionId?: number | null;
        university?: string;
        major?: string;
        city?: string;
        bio?: string;
        connectionGoal?: string;
        heightCm?: number | null;
        relationshipStatus?: string | null;
        promptsJson?: Array<{ question: string; answer: string }>;
        lifestyleJson?: Record<string, unknown>;
        interestSlugs?: string[];
      };

      const [existingProf] = await db
        .select()
        .from(profiles)
        .where(eq(profiles.userId, userId))
        .limit(1);

      const locationPatch: Record<string, unknown> = {};
      if (
        body.provinceId !== undefined ||
        body.institutionId !== undefined ||
        body.city !== undefined ||
        body.university !== undefined
      ) {
        const targetProvinceId =
          body.provinceId !== undefined ? body.provinceId : existingProf?.provinceId;
        const targetInstitutionId =
          body.institutionId !== undefined ? body.institutionId : existingProf?.institutionId;
        const resolvedLoc = await resolveProvinceAndInstitution({
          provinceId: targetProvinceId,
          institutionId: targetInstitutionId,
          cityFallback: body.city ?? existingProf?.city,
        });
        if (resolvedLoc.error) {
          res.status(400).json({ error: resolvedLoc.error });
          return;
        }
        if (resolvedLoc.province) {
          locationPatch['provinceId'] = resolvedLoc.province.id;
          locationPatch['city'] = resolvedLoc.province.shortName;
          locationPatch['latitudeApprox'] = resolvedLoc.province.latitudeApprox;
          locationPatch['longitudeApprox'] = resolvedLoc.province.longitudeApprox;
        } else if (body.city) {
          locationPatch['city'] = body.city.trim();
        }
        if (body.institutionId === null) {
          locationPatch['institutionId'] = null;
          locationPatch['university'] = body.university?.trim() || 'Chưa chọn trường';
        } else if (resolvedLoc.institution) {
          locationPatch['institutionId'] = resolvedLoc.institution.id;
          locationPatch['university'] = resolvedLoc.institution.name;
        } else if (body.university !== undefined) {
          locationPatch['university'] = body.university.trim() || 'Chưa chọn trường';
        }

        await db
          .update(users)
          .set({
            ...(locationPatch['provinceId'] !== undefined
              ? { provinceId: locationPatch['provinceId'] as number | null }
              : {}),
            ...(locationPatch['institutionId'] !== undefined
              ? { institutionId: locationPatch['institutionId'] as number | null }
              : {}),
            updatedAt: new Date(),
          })
          .where(eq(users.id, userId));
      }

      await db
        .update(profiles)
        .set({
          ...(body.displayName ? { displayName: body.displayName.trim() } : {}),
          ...(body.gender ? { gender: body.gender.trim() } : {}),
          ...(body.major ? { major: body.major.trim() } : {}),
          ...(body.bio !== undefined ? { bio: body.bio.trim() } : {}),
          ...(body.connectionGoal ? { connectionGoal: body.connectionGoal } : {}),
          ...(body.heightCm !== undefined ? { heightCm: body.heightCm } : {}),
          ...(body.relationshipStatus !== undefined
            ? { relationshipStatus: body.relationshipStatus }
            : {}),
          ...(body.promptsJson ? { promptsJson: body.promptsJson.slice(0, 4) } : {}),
          ...(body.lifestyleJson ? { lifestyleJson: body.lifestyleJson } : {}),
          ...locationPatch,
          updatedAt: new Date(),
        })
        .where(eq(profiles.userId, userId));

      if (Array.isArray(body.interestSlugs)) {
        await db.delete(profileInterests).where(eq(profileInterests.userId, userId));
        if (body.interestSlugs.length > 0) {
          const catalog = await db
            .select()
            .from(interests)
            .where(inArray(interests.slug, body.interestSlugs));
          for (const item of catalog) {
            await db.insert(profileInterests).values({ userId, interestId: item.id }).onConflictDoNothing();
          }
        }
      }

      const bundle = await loadFullUserBundle(userId);
      res.json(bundle);
    } catch (error) {
      console.error('Update profile error:', error);
      res.status(500).json({ error: 'Không thể cập nhật hồ sơ.' });
    }
  });

  app.put('/api/profile/privacy', requireAuth, async (req: AuthRequest, res) => {
    try {
      const userId = req.authUser!.id;
      const [current] = await db.select().from(profiles).where(eq(profiles.userId, userId)).limit(1);
      if (!current) {
        res.status(404).json({ error: 'Chưa có hồ sơ.' });
        return;
      }
      const nextPrivacy = { ...(current.privacyJson as PrivacySettings), ...req.body };
      const [updated] = await db
        .update(profiles)
        .set({ privacyJson: nextPrivacy, updatedAt: new Date() })
        .where(eq(profiles.userId, userId))
        .returning();
      res.json({ privacy: updated.privacyJson });
    } catch (error) {
      console.error('Privacy update error:', error);
      res.status(500).json({ error: 'Không thể lưu cài đặt quyền riêng tư.' });
    }
  });

  app.put('/api/profile/preferences', requireAuth, async (req: AuthRequest, res) => {
    try {
      const userId = req.authUser!.id;
      const [currentProfile] = await db
        .select()
        .from(profiles)
        .where(eq(profiles.userId, userId))
        .limit(1);
      const isMinor = currentProfile?.ageGroup === '16_17';
      const body = req.body as {
        seekingGendersJson?: string[];
        seekingGoalsJson?: string[];
        minAge?: number;
        maxAge?: number;
        preferredProvinceId?: number | null;
        preferredCity?: string;
        sameUniversityOnly?: boolean;
        sameMajorOnly?: boolean;
        maxDistanceKm?: number;
        nationwide?: boolean;
      };

      const minAge = isMinor ? 16 : Math.max(18, Number(body.minAge ?? 18));
      const maxAge = isMinor ? 17 : Math.min(35, Math.max(minAge, Number(body.maxAge ?? 26)));

      let resolvedPrefProvince: typeof provinces.$inferSelect | null = null;
      if (body.preferredProvinceId) {
        const [p] = await db
          .select()
          .from(provinces)
          .where(eq(provinces.id, Number(body.preferredProvinceId)))
          .limit(1);
        resolvedPrefProvince = p ?? null;
      }

      const [updated] = await db
        .insert(preferences)
        .values({
          userId,
          seekingGendersJson: body.seekingGendersJson ?? ['all'],
          seekingGoalsJson: body.seekingGoalsJson ?? ['friendship'],
          minAge,
          maxAge,
          preferredProvinceId: resolvedPrefProvince?.id ?? null,
          preferredCity: resolvedPrefProvince?.shortName ?? body.preferredCity ?? '',
          sameUniversityOnly: Boolean(body.sameUniversityOnly),
          sameMajorOnly: Boolean(body.sameMajorOnly),
          maxDistanceKm: Number(body.maxDistanceKm ?? 50),
          nationwide: body.nationwide ?? true,
        })
        .onConflictDoUpdate({
          target: preferences.userId,
          set: {
            ...(body.seekingGendersJson ? { seekingGendersJson: body.seekingGendersJson } : {}),
            ...(body.seekingGoalsJson ? { seekingGoalsJson: body.seekingGoalsJson } : {}),
            minAge,
            maxAge,
            ...(body.preferredProvinceId !== undefined
              ? {
                  preferredProvinceId: resolvedPrefProvince?.id ?? null,
                  preferredCity: resolvedPrefProvince?.shortName ?? body.preferredCity ?? '',
                }
              : body.preferredCity !== undefined
                ? { preferredCity: body.preferredCity }
                : {}),
            ...(body.sameUniversityOnly !== undefined
              ? { sameUniversityOnly: body.sameUniversityOnly }
              : {}),
            ...(body.sameMajorOnly !== undefined ? { sameMajorOnly: body.sameMajorOnly } : {}),
            ...(body.maxDistanceKm !== undefined ? { maxDistanceKm: body.maxDistanceKm } : {}),
            ...(body.nationwide !== undefined ? { nationwide: body.nationwide } : {}),
            updatedAt: new Date(),
          },
        })
        .returning();
      res.json({ preferences: updated });
    } catch (error) {
      console.error('Preferences update error:', error);
      res.status(500).json({ error: 'Không thể cập nhật bộ lọc ưu tiên.' });
    }
  });

  app.put('/api/profile/personality', requireAuth, async (req: AuthRequest, res) => {
    try {
      const userId = req.authUser!.id;
      const { mbtiType, traitsJson, summary } = req.body as {
        mbtiType?: string;
        traitsJson?: {
          energy: number;
          openness: number;
          empathy: number;
          planning: number;
          communicationStyle: string;
        };
        summary?: string;
      };
      if (!mbtiType || !traitsJson || !summary) {
        res.status(400).json({ error: 'Thiếu dữ liệu kết quả trắc nghiệm.' });
        return;
      }
      const [saved] = await db
        .insert(personalityResults)
        .values({ userId, mbtiType, traitsJson, summary })
        .onConflictDoUpdate({
          target: personalityResults.userId,
          set: { mbtiType, traitsJson, summary, updatedAt: new Date() },
        })
        .returning();
      res.json({ personality: saved });
    } catch (error) {
      console.error('Personality save error:', error);
      res.status(500).json({ error: 'Không thể lưu kết quả tính cách.' });
    }
  });

  app.post('/api/profile/photos', requireAuth, async (req: AuthRequest, res) => {
    try {
      const userId = req.authUser!.id;
      const { url, isPrimary, visibility } = req.body as {
        url?: string;
        isPrimary?: boolean;
        visibility?: 'public' | 'matches_only';
      };
      if (!url || !isValidSafeUrl(url) || url.length > 2_000_000) {
        res.status(400).json({ error: 'Ảnh không hợp lệ hoặc vượt quá giới hạn dung lượng (tối đa ~1.5MB).' });
        return;
      }
      if (isPrimary) {
        await db.update(photos).set({ isPrimary: false }).where(eq(photos.userId, userId));
      }
      const existing = await db.select().from(photos).where(eq(photos.userId, userId));
      const [inserted] = await db
        .insert(photos)
        .values({
          userId,
          url,
          isPrimary: Boolean(isPrimary) || existing.length === 0,
          sortOrder: existing.length,
          visibility: visibility === 'matches_only' ? 'matches_only' : 'public',
        })
        .returning();
      res.status(201).json({ photo: inserted });
    } catch (error) {
      console.error('Upload photo error:', error);
      res.status(500).json({ error: 'Không thể thêm ảnh vào album.' });
    }
  });

  app.delete('/api/profile/photos/:id', requireAuth, async (req: AuthRequest, res) => {
    try {
      const userId = req.authUser!.id;
      const photoId = Number(req.params['id']);
      await db
        .delete(photos)
        .where(and(eq(photos.id, photoId), eq(photos.userId, userId)));
      res.json({ ok: true });
    } catch (error) {
      console.error('Delete photo error:', error);
      res.status(500).json({ error: 'Không thể xóa ảnh.' });
    }
  });

  // ---------------------------------------------------------------------------
  // Student Verification (Student Card / Student Document Manual Admin Review)
  // ---------------------------------------------------------------------------
  app.post('/api/verification/student-card', requireAuth, async (req: AuthRequest, res) => {
    try {
      const userId = req.authUser!.id;
      const { method, provinceId, institutionId, university, studentCode, documentUrl } = req.body as {
        method?: string;
        provinceId?: number | null;
        institutionId?: number | null;
        university?: string;
        studentCode?: string;
        documentUrl?: string;
      };
      const resolvedLoc = await resolveProvinceAndInstitution({
        provinceId,
        institutionId,
      });
      if (resolvedLoc.error) {
        res.status(400).json({ error: resolvedLoc.error });
        return;
      }

      const resolvedUniName = resolvedLoc.institution?.name ?? university?.trim() ?? '';
      if (!resolvedUniName || !studentCode?.trim()) {
        res.status(400).json({ error: 'Vui lòng chọn/nhập tên trường và mã số sinh viên.' });
        return;
      }
      if (!documentUrl || !isValidSafeUrl(documentUrl) || documentUrl.length > 2_000_000) {
        res.status(400).json({
          error: 'Vui lòng tải lên ảnh thẻ sinh viên hoặc cung cấp liên kết giấy tờ xác minh hợp lệ.',
        });
        return;
      }

      const verifMethod = method === 'student_document' ? 'student_document' : 'student_card';
      const [created] = await db
        .insert(studentVerifications)
        .values({
          userId,
          method: verifMethod,
          provinceId: resolvedLoc.province?.id ?? null,
          institutionId: resolvedLoc.institution?.id ?? null,
          university: resolvedUniName,
          studentCode: studentCode.trim(),
          documentUrl: documentUrl.trim(),
          status: 'pending',
        })
        .returning();
      res.status(201).json({ verification: created });
    } catch (error) {
      console.error('Student card submit error:', error);
      res.status(500).json({ error: 'Không thể gửi hồ sơ xác minh sinh viên.' });
    }
  });

  // ---------------------------------------------------------------------------
  // Discovery, Profile Detail & Bidirectional Swipe/Match
  // ---------------------------------------------------------------------------
  app.get('/api/discovery', requireAuth, async (req: AuthRequest, res) => {
    try {
      const viewerId = req.authUser!.id;
      const viewerBundle = await loadFullUserBundle(viewerId);
      const viewerDiscoverable = viewerBundle ? bundleToDiscoverable(viewerBundle) : null;
      if (!viewerDiscoverable) {
        res.status(400).json({ error: 'Vui lòng hoàn tất hồ sơ trước khi khám phá.' });
        return;
      }

      const [
        allUsers,
        allProfiles,
        allInstitutions,
        allPhotos,
        allInterestLinks,
        allPersonalities,
        allPreferences,
        myLikes,
        incomingLikes,
        myMatches,
        myBlocks,
        blockedByMe,
      ] = await Promise.all([
        db.select().from(users).where(eq(users.status, 'active')),
        db.select().from(profiles).where(eq(profiles.ageGroup, viewerDiscoverable.ageGroup)),
        db.select({ id: institutions.id, typeId: institutions.typeId }).from(institutions),
        db.select().from(photos).orderBy(photos.sortOrder, photos.id),
        db
          .select({
            userId: profileInterests.userId,
            id: interests.id,
            slug: interests.slug,
            label: interests.label,
            category: interests.category,
          })
          .from(profileInterests)
          .innerJoin(interests, eq(profileInterests.interestId, interests.id)),
        db.select().from(personalityResults),
        db.select().from(preferences),
        db.select().from(likes).where(eq(likes.fromUserId, viewerId)),
        db.select().from(likes).where(eq(likes.toUserId, viewerId)),
        db
          .select()
          .from(matches)
          .where(
            and(
              eq(matches.status, 'active'),
              or(eq(matches.userAId, viewerId), eq(matches.userBId, viewerId)),
            ),
          ),
        db.select().from(blocks).where(eq(blocks.blockedUserId, viewerId)),
        db.select().from(blocks).where(eq(blocks.blockerId, viewerId)),
      ]);

      const blockedIds = new Set<number>([
        ...myBlocks.map((b) => b.blockerId),
        ...blockedByMe.map((b) => b.blockedUserId),
      ]);
      const alreadySwipedIds = new Set<number>(myLikes.map((l) => l.toUserId));
      const matchedIds = new Set<number>(
        myMatches.map((m) => (m.userAId === viewerId ? m.userBId : m.userAId)),
      );
      const candidateLikedViewerIds = new Set<number>(
        incomingLikes.filter((l) => l.action === 'like').map((l) => l.fromUserId),
      );

      // Build O(1) lookup maps for high-performance bulk filtering & scoring
      const userMap = new Map(allUsers.map((u) => [u.id, u]));
      const instTypeMap = new Map(allInstitutions.map((inst) => [inst.id, inst.typeId]));
      const photosMap = new Map<number, typeof allPhotos>();
      for (const ph of allPhotos) {
        const list = photosMap.get(ph.userId) ?? [];
        list.push(ph);
        photosMap.set(ph.userId, list);
      }
      const interestsMap = new Map<
        number,
        Array<{ id: number; slug: string; label: string; category: string }>
      >();
      for (const item of allInterestLinks) {
        const list = interestsMap.get(item.userId) ?? [];
        list.push({ id: item.id, slug: item.slug, label: item.label, category: item.category });
        interestsMap.set(item.userId, list);
      }
      const personalityMap = new Map(allPersonalities.map((p) => [p.userId, p]));
      const preferencesMap = new Map(allPreferences.map((p) => [p.userId, p]));

      const filters = {
        provinceId: req.query['provinceId'] ? Number(req.query['provinceId']) : undefined,
        institutionTypeId: req.query['institutionTypeId']
          ? Number(req.query['institutionTypeId'])
          : undefined,
        institutionId: req.query['institutionId'] ? Number(req.query['institutionId']) : undefined,
        city: typeof req.query['city'] === 'string' && req.query['city'] ? req.query['city'] : undefined,
        university:
          typeof req.query['university'] === 'string' && req.query['university']
            ? req.query['university']
            : undefined,
        major:
          typeof req.query['major'] === 'string' && req.query['major'] ? req.query['major'] : undefined,
        goal: typeof req.query['goal'] === 'string' ? req.query['goal'] : undefined,
        gender: typeof req.query['gender'] === 'string' ? req.query['gender'] : undefined,
        minAge: req.query['minAge'] ? Number(req.query['minAge']) : undefined,
        maxAge: req.query['maxAge'] ? Number(req.query['maxAge']) : undefined,
        sameUniversityOnly: req.query['sameUniversityOnly'] === 'true',
        sameMajorOnly: req.query['sameMajorOnly'] === 'true',
        verifiedOnly: req.query['verifiedOnly'] === 'true',
        interestSlug:
          typeof req.query['interestSlug'] === 'string' && req.query['interestSlug']
            ? req.query['interestSlug']
            : undefined,
        maxDistanceKm: req.query['maxDistanceKm'] ? Number(req.query['maxDistanceKm']) : undefined,
      };

      const candidates = [];
      for (const profile of allProfiles) {
        const userRow = userMap.get(profile.userId);
        if (!userRow || userRow.id === viewerId || userRow.role === 'admin' || userRow.role === 'moderator') continue;

        const userInterests = interestsMap.get(userRow.id) ?? [];
        const userPersonality = personalityMap.get(userRow.id) ?? null;
        const userPrefs = preferencesMap.get(userRow.id) ?? null;
        const userPhotos = photosMap.get(userRow.id) ?? [];
        const instTypeId = profile.institutionId ? instTypeMap.get(profile.institutionId) ?? null : null;
        const lifestyle = (profile.lifestyleJson ?? {}) as {
          communicationStyle?: string;
          studyStyle?: string;
          sleepSchedule?: string;
          values?: string[];
        };

        const disc: DiscoverableUser = {
          userId: userRow.id,
          displayName: profile.displayName,
          status: userRow.status,
          age: profile.age,
          ageGroup: profile.ageGroup === '16_17' ? '16_17' : '18_plus',
          gender: profile.gender,
          provinceId: profile.provinceId ?? null,
          institutionId: profile.institutionId ?? null,
          institutionTypeId: instTypeId,
          university: profile.university,
          major: profile.major,
          city: profile.city,
          connectionGoal: profile.connectionGoal as ConnectionGoal,
          verifiedStudent: profile.verifiedStudent,
          privacy: profile.privacyJson as PrivacySettings,
          seekingGenders: (userPrefs?.seekingGendersJson as string[]) ?? ['all'],
          seekingGoals: (userPrefs?.seekingGoalsJson as string[]) ?? ['friendship'],
          interestSlugs: userInterests.map((i) => i.slug),
          interestLabels: userInterests.map((i) => i.label),
          mbtiType: userPersonality?.mbtiType,
          personalityTraits: userPersonality?.traitsJson,
          communicationStyle:
            lifestyle.communicationStyle ?? userPersonality?.traitsJson?.communicationStyle,
          studyStyle: lifestyle.studyStyle,
          sleepSchedule: lifestyle.sleepSchedule,
          values: lifestyle.values,
          latitudeApprox: profile.latitudeApprox,
          longitudeApprox: profile.longitudeApprox,
          promptsJson: profile.promptsJson,
        };

        const allowed = canUsersDiscoverEachOther(viewerDiscoverable, disc, filters, {
          blockedIds,
          alreadySwipedIds,
          matchedIds,
          candidateLikedViewerIds,
        });
        if (!allowed) continue;

        const compat = computeCompatibility(viewerDiscoverable, disc);
        const approxDistanceKm = calculateApproxDistanceKm(
          viewerDiscoverable.latitudeApprox,
          viewerDiscoverable.longitudeApprox,
          disc.latitudeApprox,
          disc.longitudeApprox,
        );

        const sanitized = sanitizeProfileForViewer(
          {
            userId: userRow.id,
            displayName: profile.displayName,
            age: profile.age,
            ageGroup: profile.ageGroup,
            gender: profile.gender,
            provinceId: profile.provinceId ?? null,
            institutionId: profile.institutionId ?? null,
            institutionTypeId: instTypeId,
            university: profile.university,
            major: profile.major,
            city: profile.city,
            bio: profile.bio,
            promptsJson: profile.promptsJson,
            connectionGoal: profile.connectionGoal,
            heightCm: profile.heightCm,
            relationshipStatus: profile.relationshipStatus,
            lifestyleJson: profile.lifestyleJson,
            verifiedStudent: profile.verifiedStudent,
            verifiedIdentity: profile.verifiedIdentity,
            verifiedAge: profile.verifiedAge,
            badgesJson: profile.badgesJson,
            privacy: profile.privacyJson as PrivacySettings,
            seekingGenders: (userPrefs?.seekingGendersJson as string[]) ?? [],
            lastActiveAt: isUserConnectedWs(userRow.id)
              ? new Date().toISOString()
              : userRow.lastActiveAt,
            photos: userPhotos,
            interests: userInterests,
            personality: userPersonality,
            approxDistanceKm,
            compatibility: {
              score: compat.score,
              sharedInterests: compat.sharedInterests,
              reasons: compat.reasons,
              summary: compat.summary,
              icebreakers: compat.icebreakers,
            },
          },
          viewerId,
          false,
        );
        candidates.push(sanitized);
      }

      candidates.sort((a, b) => {
        if (b.compatibility.score !== a.compatibility.score) {
          return b.compatibility.score - a.compatibility.score;
        }
        const aSameGoal = a.connectionGoal === viewerDiscoverable.connectionGoal ? 1 : 0;
        const bSameGoal = b.connectionGoal === viewerDiscoverable.connectionGoal ? 1 : 0;
        return bSameGoal - aSameGoal;
      });
      res.json({ candidates });
    } catch (error) {
      console.error('Discovery error:', error);
      res.status(500).json({ error: 'Không thể tải danh sách khám phá.' });
    }
  });

  app.get('/api/profiles/:userId', requireAuth, async (req: AuthRequest, res) => {
    try {
      const viewerId = req.authUser!.id;
      const targetId = Number(req.params['userId']);
      const viewerBundle = await loadFullUserBundle(viewerId);
      const targetBundle = await loadFullUserBundle(targetId);

      if (!viewerBundle?.profile || !targetBundle?.profile) {
        res.status(404).json({ error: 'Không tìm thấy hồ sơ.' });
        return;
      }

      // Enforce block & age policy
      const [blockRow] = await db
        .select()
        .from(blocks)
        .where(
          or(
            and(eq(blocks.blockerId, viewerId), eq(blocks.blockedUserId, targetId)),
            and(eq(blocks.blockerId, targetId), eq(blocks.blockedUserId, viewerId)),
          ),
        )
        .limit(1);

      if (blockRow) {
        res.status(403).json({ error: 'Hồ sơ này hiện không khả dụng.' });
        return;
      }

      if (
        viewerId !== targetId &&
        req.authUser!.role !== 'admin' &&
        viewerBundle.profile.ageGroup !== targetBundle.profile.ageGroup
      ) {
        res.status(403).json({ error: 'Không thể xem hồ sơ ngoài nhóm độ tuổi an toàn.' });
        return;
      }

      const [matchRow] = await db
        .select()
        .from(matches)
        .where(
          and(
            eq(matches.userAId, Math.min(viewerId, targetId)),
            eq(matches.userBId, Math.max(viewerId, targetId)),
            eq(matches.status, 'active'),
          ),
        )
        .limit(1);

      const viewerDisc = bundleToDiscoverable(viewerBundle)!;
      const targetDisc = bundleToDiscoverable(targetBundle)!;
      const compat = computeCompatibility(viewerDisc, targetDisc);

      const sanitized = sanitizeProfileForViewer(
        {
          userId: targetBundle.user.id,
          displayName: targetBundle.profile.displayName,
          age: targetBundle.profile.age,
          ageGroup: targetBundle.profile.ageGroup,
          gender: targetBundle.profile.gender,
          university: targetBundle.profile.university,
          major: targetBundle.profile.major,
          city: targetBundle.profile.city,
          bio: targetBundle.profile.bio,
          promptsJson: targetBundle.profile.promptsJson,
          connectionGoal: targetBundle.profile.connectionGoal,
          heightCm: targetBundle.profile.heightCm,
          relationshipStatus: targetBundle.profile.relationshipStatus,
          lifestyleJson: targetBundle.profile.lifestyleJson,
          verifiedStudent: targetBundle.profile.verifiedStudent,
          verifiedIdentity: targetBundle.profile.verifiedIdentity,
          verifiedAge: targetBundle.profile.verifiedAge,
          badgesJson: targetBundle.profile.badgesJson,
          privacy: targetBundle.profile.privacyJson as PrivacySettings,
          seekingGenders: (targetBundle.preferences?.seekingGendersJson as string[]) ?? [],
          lastActiveAt: targetBundle.user.lastActiveAt,
          photos: targetBundle.photos,
          interests: targetBundle.interests,
          personality: targetBundle.personality,
          approxDistanceKm: calculateApproxDistanceKm(
            viewerDisc.latitudeApprox,
            viewerDisc.longitudeApprox,
            targetDisc.latitudeApprox,
            targetDisc.longitudeApprox,
          ),
          compatibility: compat,
        },
        viewerId,
        Boolean(matchRow),
      );
      res.json({ profile: sanitized, isMatched: Boolean(matchRow) });
    } catch (error) {
      console.error('Get profile error:', error);
      res.status(500).json({ error: 'Không thể tải chi tiết hồ sơ.' });
    }
  });

  app.post('/api/discovery/swipe', requireAuth, async (req: AuthRequest, res) => {
    try {
      const fromUserId = req.authUser!.id;
      const { toUserId, action, goalContext } = req.body as {
        toUserId?: number;
        action?: 'like' | 'pass';
        goalContext?: string;
      };
      const targetId = Number(toUserId);
      if (!targetId || (action !== 'like' && action !== 'pass') || targetId === fromUserId) {
        res.status(400).json({ error: 'Thao tác không hợp lệ.' });
        return;
      }

      const [viewerProfile] = await db
        .select()
        .from(profiles)
        .where(eq(profiles.userId, fromUserId))
        .limit(1);
      const [targetProfile] = await db
        .select()
        .from(profiles)
        .where(eq(profiles.userId, targetId))
        .limit(1);

      if (!viewerProfile || !targetProfile) {
        res.status(404).json({ error: 'Hồ sơ không tồn tại.' });
        return;
      }

      if (viewerProfile.ageGroup !== targetProfile.ageGroup) {
        res.status(403).json({
          error: 'Chính sách an toàn độ tuổi không cho phép ghép đôi giữa nhóm 16–17 và 18+.',
        });
        return;
      }

      await db
        .insert(likes)
        .values({
          fromUserId,
          toUserId: targetId,
          action,
          goalContext: goalContext || viewerProfile.connectionGoal,
        })
        .onConflictDoUpdate({
          target: [likes.fromUserId, likes.toUserId],
          set: { action, goalContext: goalContext || viewerProfile.connectionGoal },
        });

      if (action === 'pass') {
        res.json({ matched: false });
        return;
      }

      // Check bidirectional mutual like
      const [mutualLike] = await db
        .select()
        .from(likes)
        .where(
          and(
            eq(likes.fromUserId, targetId),
            eq(likes.toUserId, fromUserId),
            eq(likes.action, 'like'),
          ),
        )
        .limit(1);

      if (!mutualLike) {
        res.json({ matched: false });
        return;
      }

      const userAId = Math.min(fromUserId, targetId);
      const userBId = Math.max(fromUserId, targetId);
      const viewerBundle = await loadFullUserBundle(fromUserId);
      const targetBundle = await loadFullUserBundle(targetId);
      const compat =
        viewerBundle && targetBundle
          ? computeCompatibility(
              bundleToDiscoverable(viewerBundle)!,
              bundleToDiscoverable(targetBundle)!,
            )
          : { score: 85, reasons: ['Cả hai bạn đều muốn kết nối với nhau'] };

      const [existingMatch] = await db
        .select()
        .from(matches)
        .where(and(eq(matches.userAId, userAId), eq(matches.userBId, userBId)))
        .limit(1);

      let matchRecord = existingMatch;
      if (!matchRecord) {
        const [inserted] = await db
          .insert(matches)
          .values({
            userAId,
            userBId,
            matchType: goalContext || viewerProfile.connectionGoal,
            compatibilityScore: compat.score,
            compatibilityReason: compat.reasons.join(' · '),
            status: 'active',
          })
          .returning();
        matchRecord = inserted;
      } else if (matchRecord.status !== 'active') {
        const [reactivated] = await db
          .update(matches)
          .set({ status: 'active' })
          .where(eq(matches.id, matchRecord.id))
          .returning();
        matchRecord = reactivated;
      }

      let [directConv] = await db
        .select()
        .from(conversations)
        .where(eq(conversations.matchId, matchRecord.id))
        .limit(1);

      if (!directConv) {
        const [conv] = await db
          .insert(conversations)
          .values({
            type: 'direct',
            matchId: matchRecord.id,
            createdByUserId: fromUserId,
          })
          .returning();
        directConv = conv;
        await db.insert(conversationMembers).values([
          { conversationId: conv.id, userId: fromUserId, role: 'member' },
          { conversationId: conv.id, userId: targetId, role: 'member' },
        ]);
      }

      const [notifA, notifB] = await db
        .insert(notifications)
        .values([
          {
            userId: fromUserId,
            type: 'new_match',
            title: `Match mới với ${targetProfile.displayName}!`,
            body: 'Hai bạn đã thích nhau. Mở phòng chat để bắt đầu trò chuyện ngay!',
            relatedId: directConv.id,
          },
          {
            userId: targetId,
            type: 'new_match',
            title: `Match mới với ${viewerProfile.displayName}!`,
            body: 'Hai bạn đã thích nhau. Mở phòng chat để bắt đầu trò chuyện ngay!',
            relatedId: directConv.id,
          },
        ])
        .returning();

      sendToUser(fromUserId, 'match:new', { match: matchRecord, conversationId: directConv.id });
      sendToUser(targetId, 'match:new', { match: matchRecord, conversationId: directConv.id });
      sendToUser(fromUserId, 'notification:new', notifA);
      sendToUser(targetId, 'notification:new', notifB);

      res.json({
        matched: true,
        match: matchRecord,
        conversationId: directConv.id,
        matchedProfile: {
          userId: targetProfile.userId,
          displayName: targetProfile.displayName,
          university: targetProfile.university,
          photoUrl: targetBundle?.photos[0]?.url ?? null,
        },
      });
    } catch (error) {
      console.error('Swipe error:', error);
      res.status(500).json({ error: 'Không thể xử lý thao tác tương tác.' });
    }
  });

  // Reset passes so user can re-browse skipped profiles without losing matches
  app.post('/api/discovery/reset-passes', requireAuth, async (req: AuthRequest, res) => {
    try {
      const userId = req.authUser!.id;
      await db
        .delete(likes)
        .where(and(eq(likes.fromUserId, userId), eq(likes.action, 'pass')));
      res.json({ ok: true });
    } catch (error) {
      console.error('Reset passes error:', error);
      res.status(500).json({ error: 'Không thể làm mới danh sách gợi ý.' });
    }
  });

  app.get('/api/matches', requireAuth, async (req: AuthRequest, res) => {
    try {
      const userId = req.authUser!.id;
      const rows = await db
        .select()
        .from(matches)
        .where(
          and(
            eq(matches.status, 'active'),
            or(eq(matches.userAId, userId), eq(matches.userBId, userId)),
          ),
        )
        .orderBy(desc(matches.createdAt));

      const results = [];
      for (const m of rows) {
        const partnerId = m.userAId === userId ? m.userBId : m.userAId;
        const bundle = await loadFullUserBundle(partnerId);
        if (!bundle?.profile) continue;
        const [conv] = await db
          .select()
          .from(conversations)
          .where(eq(conversations.matchId, m.id))
          .limit(1);

        results.push({
          matchId: m.id,
          conversationId: conv?.id ?? null,
          matchType: m.matchType,
          compatibilityScore: m.compatibilityScore,
          compatibilityReason: m.compatibilityReason,
          createdAt: m.createdAt,
          partner: sanitizeProfileForViewer(
            {
              userId: bundle.user.id,
              displayName: bundle.profile.displayName,
              age: bundle.profile.age,
              university: bundle.profile.university,
              major: bundle.profile.major,
              city: bundle.profile.city,
              connectionGoal: bundle.profile.connectionGoal,
              verifiedStudent: bundle.profile.verifiedStudent,
              privacy: bundle.profile.privacyJson as PrivacySettings,
              lastActiveAt: bundle.user.lastActiveAt,
              photos: bundle.photos,
              interests: bundle.interests,
            },
            userId,
            true,
          ),
        });
      }
      res.json({ matches: results });
    } catch (error) {
      console.error('Matches error:', error);
      res.status(500).json({ error: 'Không thể tải danh sách Match.' });
    }
  });

  app.post('/api/matches/:matchId/unmatch', requireAuth, async (req: AuthRequest, res) => {
    try {
      const userId = req.authUser!.id;
      const matchId = Number(req.params['matchId']);
      await db
        .update(matches)
        .set({ status: 'unmatched' })
        .where(
          and(
            eq(matches.id, matchId),
            or(eq(matches.userAId, userId), eq(matches.userBId, userId)),
          ),
        );
      res.json({ ok: true });
    } catch (error) {
      console.error('Unmatch error:', error);
      res.status(500).json({ error: 'Không thể hủy kết nối.' });
    }
  });

  // ---------------------------------------------------------------------------
  // Internal Compatibility Analysis & Icebreakers (8 Weighted Criteria)
  // ---------------------------------------------------------------------------
  app.post('/api/matching/compatibility', requireAuth, async (req: AuthRequest, res) => {
    try {
      const viewerId = req.authUser!.id;
      const targetUserId = Number(req.body?.targetUserId);
      if (!targetUserId) {
        res.status(400).json({ error: 'Thiếu mã hồ sơ cần phân tích.' });
        return;
      }

      const viewerBundle = await loadFullUserBundle(viewerId);
      const targetBundle = await loadFullUserBundle(targetUserId);
      const viewerDisc = viewerBundle ? bundleToDiscoverable(viewerBundle) : null;
      const targetDisc = targetBundle ? bundleToDiscoverable(targetBundle) : null;

      if (!viewerDisc || !targetDisc) {
        res.status(404).json({ error: 'Không tìm thấy hồ sơ.' });
        return;
      }
      if (viewerDisc.ageGroup !== targetDisc.ageGroup) {
        res.status(403).json({ error: 'Không hỗ trợ phân tích ngoài nhóm độ tuổi an toàn.' });
        return;
      }

      const insight = analyzeCompatibility(
        {
          userId: viewerDisc.userId,
          displayName: viewerDisc.displayName ?? 'Bạn',
          provinceId: viewerDisc.provinceId,
          institutionId: viewerDisc.institutionId,
          university: viewerDisc.university,
          major: viewerDisc.major,
          city: viewerDisc.city,
          connectionGoal: viewerDisc.connectionGoal,
          seekingGoals: viewerDisc.seekingGoals,
          interestSlugs: viewerDisc.interestSlugs,
          interestLabels: viewerDisc.interestLabels,
          mbtiType: viewerDisc.mbtiType,
          personalityTraits: viewerDisc.personalityTraits,
          communicationStyle: viewerDisc.communicationStyle,
          studyStyle: viewerDisc.studyStyle,
          sleepSchedule: viewerDisc.sleepSchedule,
          values: viewerDisc.values,
          latitudeApprox: viewerDisc.latitudeApprox,
          longitudeApprox: viewerDisc.longitudeApprox,
          promptsJson: viewerDisc.promptsJson,
        },
        {
          userId: targetDisc.userId,
          displayName: targetDisc.displayName ?? 'Sinh viên',
          provinceId: targetDisc.provinceId,
          institutionId: targetDisc.institutionId,
          university: targetDisc.university,
          major: targetDisc.major,
          city: targetDisc.city,
          connectionGoal: targetDisc.connectionGoal,
          seekingGoals: targetDisc.seekingGoals,
          interestSlugs: targetDisc.interestSlugs,
          interestLabels: targetDisc.interestLabels,
          mbtiType: targetDisc.mbtiType,
          personalityTraits: targetDisc.personalityTraits,
          communicationStyle: targetDisc.communicationStyle,
          studyStyle: targetDisc.studyStyle,
          sleepSchedule: targetDisc.sleepSchedule,
          values: targetDisc.values,
          latitudeApprox: targetDisc.latitudeApprox,
          longitudeApprox: targetDisc.longitudeApprox,
          promptsJson: targetDisc.promptsJson,
        },
      );
      res.json({ insight });
    } catch (error) {
      console.error('Compatibility analysis error:', error);
      res.status(500).json({ error: 'Không thể phân tích độ tương thích lúc này.' });
    }
  });

  // ---------------------------------------------------------------------------
  // Conversations, Group Rooms, Messages, Recall & Notifications
  // ---------------------------------------------------------------------------
  app.get('/api/conversations', requireAuth, async (req: AuthRequest, res) => {
    try {
      const userId = req.authUser!.id;
      const viewerBundle = await loadFullUserBundle(userId);
      const viewerAgeGroup = viewerBundle?.profile?.ageGroup ?? '18_plus';

      const myMemberships = await db
        .select()
        .from(conversationMembers)
        .where(eq(conversationMembers.userId, userId));
      const myConvIds = new Set(myMemberships.map((m) => m.conversationId));

      const allConvs = await db
        .select()
        .from(conversations)
        .orderBy(desc(conversations.updatedAt));

      const directList = [];
      const groupList = [];

      for (const conv of allConvs) {
        const members = await db
          .select()
          .from(conversationMembers)
          .where(eq(conversationMembers.conversationId, conv.id));
        const isMember = myConvIds.has(conv.id);

        const lastMsgs = await db
          .select()
          .from(messages)
          .where(eq(messages.conversationId, conv.id))
          .orderBy(desc(messages.createdAt))
          .limit(1);

        if (conv.type === 'direct') {
          if (!isMember) continue;
          const partnerMember = members.find((m) => m.userId !== userId);
          if (!partnerMember) continue;
          if (conv.matchId) {
            const [mRow] = await db
              .select()
              .from(matches)
              .where(eq(matches.id, conv.matchId))
              .limit(1);
            if (mRow && mRow.status !== 'active') continue;
          }
          const partnerBundle = await loadFullUserBundle(partnerMember.userId);
          if (!partnerBundle?.profile) continue;
          const privacy = partnerBundle.profile.privacyJson as PrivacySettings;
          directList.push({
            id: conv.id,
            type: 'direct',
            partnerId: partnerBundle.user.id,
            title: partnerBundle.profile.displayName,
            subtitle: `${partnerBundle.profile.university} · ${partnerBundle.profile.major}`,
            avatarUrl: partnerBundle.photos[0]?.url ?? null,
            verifiedStudent: partnerBundle.profile.verifiedStudent,
            isOnline: privacy.hideOnline ? null : isUserConnectedWs(partnerBundle.user.id),
            lastMessage: lastMsgs[0] ?? null,
            updatedAt: conv.updatedAt,
          });
        } else {
          // Group chat rooms: isolate 16-17 room from 18+ rooms
          const isMinorRoom = (conv.groupTag ?? '').includes('16–17');
          if (viewerAgeGroup === '16_17' && !isMinorRoom) continue;
          if (viewerAgeGroup === '18_plus' && isMinorRoom) continue;

          groupList.push({
            id: conv.id,
            type: 'group',
            title: conv.title || 'Phòng sinh viên',
            groupCategory: conv.groupCategory,
            groupTag: conv.groupTag,
            memberCount: members.length,
            isMember,
            lastMessage: lastMsgs[0] ?? null,
            updatedAt: conv.updatedAt,
          });
        }
      }

      res.json({ direct: directList, groups: groupList });
    } catch (error) {
      console.error('Conversations error:', error);
      res.status(500).json({ error: 'Không thể tải danh sách hội thoại.' });
    }
  });

  app.post('/api/conversations/group', requireAuth, async (req: AuthRequest, res) => {
    try {
      const userId = req.authUser!.id;
      const [prof] = await db.select().from(profiles).where(eq(profiles.userId, userId)).limit(1);
      const { title, groupCategory, groupTag } = req.body as {
        title?: string;
        groupCategory?: string;
        groupTag?: string;
      };
      if (!title?.trim() || title.trim().length < 3) {
        res.status(400).json({ error: 'Tên nhóm cần ít nhất 3 ký tự.' });
        return;
      }
      const tag =
        prof?.ageGroup === '16_17'
          ? `${(groupTag || 'Học nhóm').trim()} (16–17)`
          : (groupTag || prof?.university || 'Sinh viên').trim();

      const [conv] = await db
        .insert(conversations)
        .values({
          type: 'group',
          title: title.trim(),
          groupCategory: groupCategory || 'interest',
          groupTag: tag,
          createdByUserId: userId,
        })
        .returning();

      await db.insert(conversationMembers).values({
        conversationId: conv.id,
        userId,
        role: 'owner',
      });

      res.status(201).json({ conversation: conv });
    } catch (error) {
      console.error('Create group error:', error);
      res.status(500).json({ error: 'Không thể tạo phòng chat nhóm.' });
    }
  });

  app.post('/api/conversations/group/:id/join', requireAuth, async (req: AuthRequest, res) => {
    try {
      const userId = req.authUser!.id;
      const convId = Number(req.params['id']);
      const [conv] = await db
        .select()
        .from(conversations)
        .where(and(eq(conversations.id, convId), eq(conversations.type, 'group')))
        .limit(1);
      if (!conv) {
        res.status(404).json({ error: 'Không tìm thấy phòng nhóm.' });
        return;
      }
      await db
        .insert(conversationMembers)
        .values({ conversationId: convId, userId, role: 'member' })
        .onConflictDoNothing();
      res.json({ ok: true });
    } catch (error) {
      console.error('Join group error:', error);
      res.status(500).json({ error: 'Không thể tham gia phòng nhóm.' });
    }
  });

  app.get('/api/conversations/:id/messages', requireAuth, async (req: AuthRequest, res) => {
    try {
      const userId = req.authUser!.id;
      const convId = Number(req.params['id']);
      const [membership] = await db
        .select()
        .from(conversationMembers)
        .where(
          and(
            eq(conversationMembers.conversationId, convId),
            eq(conversationMembers.userId, userId),
          ),
        )
        .limit(1);

      if (!membership) {
        res.status(403).json({ error: 'Bạn chưa tham gia cuộc trò chuyện này.' });
        return;
      }

      await db
        .update(conversationMembers)
        .set({ lastReadAt: new Date() })
        .where(eq(conversationMembers.id, membership.id));

      const msgRows = await db
        .select()
        .from(messages)
        .where(eq(messages.conversationId, convId))
        .orderBy(messages.createdAt);

      const allMembers = await db
        .select()
        .from(conversationMembers)
        .where(eq(conversationMembers.conversationId, convId));

      const senderIds = Array.from(new Set(msgRows.map((m) => m.senderId)));
      const senderMap = new Map<number, { displayName: string; avatarUrl: string | null }>();
      for (const sid of senderIds) {
        const [p] = await db.select().from(profiles).where(eq(profiles.userId, sid)).limit(1);
        const [ph] = await db
          .select()
          .from(photos)
          .where(and(eq(photos.userId, sid), eq(photos.isPrimary, true)))
          .limit(1);
        senderMap.set(sid, {
          displayName: p?.displayName ?? 'Sinh viên',
          avatarUrl: ph?.url ?? null,
        });
      }

      const msgIds = msgRows.map((m) => m.id);
      const attachmentRows =
        msgIds.length > 0
          ? await db
              .select()
              .from(messageAttachments)
              .where(inArray(messageAttachments.messageId, msgIds))
          : [];

      const enriched = msgRows.map((m) => ({
        ...m,
        content: m.isRecalled ? 'Tin nhắn đã được thu hồi' : m.content,
        sender: senderMap.get(m.senderId) ?? { displayName: 'Sinh viên', avatarUrl: null },
        attachments: m.isRecalled
          ? []
          : attachmentRows.filter((a) => a.messageId === m.id),
      }));

      res.json({
        messages: enriched,
        members: allMembers.map((m) => ({
          userId: m.userId,
          lastReadAt: m.lastReadAt,
        })),
      });
    } catch (error) {
      console.error('Get messages error:', error);
      res.status(500).json({ error: 'Không thể tải tin nhắn.' });
    }
  });

  app.post('/api/conversations/:id/messages', requireAuth, rateLimit('msg', 40, 60_000), async (req: AuthRequest, res) => {
    try {
      const userId = req.authUser!.id;
      const convId = Number(req.params['id']);
      const { content, messageType, attachment } = req.body as {
        content?: string;
        messageType?: 'text' | 'image' | 'video' | 'file' | 'voice' | 'call_event';
        attachment?: {
          fileName: string;
          mimeType: string;
          fileSize: number;
          url: string;
          durationSec?: number;
        };
      };

      const [membership] = await db
        .select()
        .from(conversationMembers)
        .where(
          and(
            eq(conversationMembers.conversationId, convId),
            eq(conversationMembers.userId, userId),
          ),
        )
        .limit(1);

      if (!membership) {
        res.status(403).json({ error: 'Bạn không thuộc cuộc trò chuyện này.' });
        return;
      }

      const [conv] = await db
        .select()
        .from(conversations)
        .where(eq(conversations.id, convId))
        .limit(1);
      if (!conv) {
        res.status(404).json({ error: 'Hội thoại không tồn tại.' });
        return;
      }

      const members = await db
        .select()
        .from(conversationMembers)
        .where(eq(conversationMembers.conversationId, convId));

      if (conv.type === 'direct') {
        const other = members.find((m) => m.userId !== userId);
        if (!other) {
          res.status(400).json({ error: 'Không tìm thấy người nhận.' });
          return;
        }
        const [senderProf] = await db
          .select()
          .from(profiles)
          .where(eq(profiles.userId, userId))
          .limit(1);
        const [recipProf] = await db
          .select()
          .from(profiles)
          .where(eq(profiles.userId, other.userId))
          .limit(1);
        const [blockRow] = await db
          .select()
          .from(blocks)
          .where(
            or(
              and(eq(blocks.blockerId, userId), eq(blocks.blockedUserId, other.userId)),
              and(eq(blocks.blockerId, other.userId), eq(blocks.blockedUserId, userId)),
            ),
          )
          .limit(1);
        const [matchRow] = conv.matchId
          ? await db
              .select()
              .from(matches)
              .where(and(eq(matches.id, conv.matchId), eq(matches.status, 'active')))
              .limit(1)
          : [];

        const check = canSendDirectMessage({
          senderAgeGroup: senderProf?.ageGroup === '16_17' ? '16_17' : '18_plus',
          recipientAgeGroup: recipProf?.ageGroup === '16_17' ? '16_17' : '18_plus',
          hasActiveMatch: Boolean(matchRow),
          isBlocked: Boolean(blockRow),
        });
        if (!check.allowed) {
          res.status(403).json({ error: check.reason });
          return;
        }
      }

      const trimmed = (content ?? '').trim();
      if (!trimmed && !attachment) {
        res.status(400).json({ error: 'Nội dung tin nhắn không được để trống.' });
        return;
      }

      if (attachment && !isValidSafeUrl(attachment.url)) {
        res.status(400).json({ error: 'Tệp đính kèm không hợp lệ.' });
        return;
      }

      const [inserted] = await db
        .insert(messages)
        .values({
          conversationId: convId,
          senderId: userId,
          content: trimmed || attachment?.fileName || 'Đã gửi tệp đính kèm',
          messageType: messageType || 'text',
        })
        .returning();

      const attachmentsList = [];
      if (attachment) {
        const [att] = await db
          .insert(messageAttachments)
          .values({
            messageId: inserted.id,
            fileName: attachment.fileName.slice(0, 120),
            mimeType: attachment.mimeType.slice(0, 80),
            fileSize: Math.min(10_000_000, Math.max(0, Number(attachment.fileSize || 0))),
            url: attachment.url,
            durationSec: attachment.durationSec ?? null,
          })
          .returning();
        attachmentsList.push(att);
      }

      await db
        .update(conversations)
        .set({ updatedAt: new Date() })
        .where(eq(conversations.id, convId));

      const [senderProf] = await db
        .select()
        .from(profiles)
        .where(eq(profiles.userId, userId))
        .limit(1);
      const [senderPhoto] = await db
        .select()
        .from(photos)
        .where(and(eq(photos.userId, userId), eq(photos.isPrimary, true)))
        .limit(1);

      const fullMessage = {
        ...inserted,
        sender: {
          displayName: senderProf?.displayName ?? 'Sinh viên',
          avatarUrl: senderPhoto?.url ?? null,
        },
        attachments: attachmentsList,
      };

      const memberIds = members.map((m) => m.userId);
      sendToUsers(memberIds, 'message:new', fullMessage);

      // Create important-only notification (new_message) for recipients
      for (const m of members) {
        if (m.userId === userId) continue;
        const [notif] = await db
          .insert(notifications)
          .values({
            userId: m.userId,
            type: 'new_message',
            title: `Tin nhắn từ ${senderProf?.displayName ?? 'Sinh viên'}`,
            body: fullMessage.content.slice(0, 90),
            relatedId: convId,
          })
          .returning();
        sendToUser(m.userId, 'notification:new', notif);
      }

      res.status(201).json({ message: fullMessage });
    } catch (error) {
      console.error('Send message error:', error);
      res.status(500).json({ error: 'Không thể gửi tin nhắn.' });
    }
  });

  app.post('/api/messages/:id/recall', requireAuth, async (req: AuthRequest, res) => {
    try {
      const userId = req.authUser!.id;
      const messageId = Number(req.params['id']);
      const [msg] = await db.select().from(messages).where(eq(messages.id, messageId)).limit(1);
      if (!msg || msg.senderId !== userId) {
        res.status(403).json({ error: 'Bạn chỉ có thể thu hồi tin nhắn của chính mình.' });
        return;
      }
      const [updated] = await db
        .update(messages)
        .set({ isRecalled: true, content: 'Tin nhắn đã được thu hồi' })
        .where(eq(messages.id, messageId))
        .returning();

      const members = await db
        .select()
        .from(conversationMembers)
        .where(eq(conversationMembers.conversationId, msg.conversationId));
      sendToUsers(
        members.map((m) => m.userId),
        'message:recalled',
        { messageId, conversationId: msg.conversationId },
      );

      res.json({ message: updated });
    } catch (error) {
      console.error('Recall message error:', error);
      res.status(500).json({ error: 'Không thể thu hồi tin nhắn.' });
    }
  });

  app.get('/api/notifications', requireAuth, async (req: AuthRequest, res) => {
    try {
      const userId = req.authUser!.id;
      const list = await db
        .select()
        .from(notifications)
        .where(eq(notifications.userId, userId))
        .orderBy(desc(notifications.createdAt))
        .limit(40);
      res.json({ notifications: list });
    } catch (error) {
      console.error('Notifications error:', error);
      res.status(500).json({ error: 'Không thể tải thông báo.' });
    }
  });

  app.post('/api/notifications/read-all', requireAuth, async (req: AuthRequest, res) => {
    try {
      const userId = req.authUser!.id;
      await db
        .update(notifications)
        .set({ isRead: true })
        .where(eq(notifications.userId, userId));
      res.json({ ok: true });
    } catch (error) {
      console.error('Read notifications error:', error);
      res.status(500).json({ error: 'Không thể cập nhật thông báo.' });
    }
  });

  // ---------------------------------------------------------------------------
  // Safety: Blocks, Reports, Appeals, Data Export, Account Deletion
  // ---------------------------------------------------------------------------
  app.get('/api/safety/blocks', requireAuth, async (req: AuthRequest, res) => {
    try {
      const userId = req.authUser!.id;
      const rows = await db.select().from(blocks).where(eq(blocks.blockerId, userId));
      const enriched = [];
      for (const b of rows) {
        const [p] = await db
          .select()
          .from(profiles)
          .where(eq(profiles.userId, b.blockedUserId))
          .limit(1);
        enriched.push({
          ...b,
          displayName: p?.displayName ?? `Người dùng #${b.blockedUserId}`,
          university: p?.university ?? '',
        });
      }
      res.json({ blocks: enriched });
    } catch (error) {
      console.error('List blocks error:', error);
      res.status(500).json({ error: 'Không thể tải danh sách chặn.' });
    }
  });

  app.post('/api/safety/block', requireAuth, async (req: AuthRequest, res) => {
    try {
      const blockerId = req.authUser!.id;
      const blockedUserId = Number(req.body?.blockedUserId);
      const reason = String(req.body?.reason ?? '').trim();
      if (!blockedUserId || blockedUserId === blockerId) {
        res.status(400).json({ error: 'Yêu cầu chặn không hợp lệ.' });
        return;
      }
      await db
        .insert(blocks)
        .values({ blockerId, blockedUserId, reason })
        .onConflictDoNothing();
      await db
        .update(matches)
        .set({ status: 'unmatched' })
        .where(
          and(
            eq(matches.userAId, Math.min(blockerId, blockedUserId)),
            eq(matches.userBId, Math.max(blockerId, blockedUserId)),
          ),
        );
      res.json({ ok: true });
    } catch (error) {
      console.error('Block error:', error);
      res.status(500).json({ error: 'Không thể chặn người dùng.' });
    }
  });

  app.delete('/api/safety/block/:userId', requireAuth, async (req: AuthRequest, res) => {
    try {
      const blockerId = req.authUser!.id;
      const blockedUserId = Number(req.params['userId']);
      await db
        .delete(blocks)
        .where(and(eq(blocks.blockerId, blockerId), eq(blocks.blockedUserId, blockedUserId)));
      res.json({ ok: true });
    } catch (error) {
      console.error('Unblock error:', error);
      res.status(500).json({ error: 'Không thể bỏ chặn.' });
    }
  });

  app.post('/api/safety/report', requireAuth, async (req: AuthRequest, res) => {
    try {
      const reporterId = req.authUser!.id;
      const { reportedUserId, reason, details } = req.body as {
        reportedUserId?: number;
        reason?: string;
        details?: string;
      };
      const targetId = Number(reportedUserId);
      if (!targetId || !reason?.trim()) {
        res.status(400).json({ error: 'Vui lòng chọn lý do báo cáo.' });
        return;
      }

      const triage = assessModerationRiskByRules({
        reason: reason.trim(),
        details: (details ?? '').trim(),
      });
      const aiRiskScore = triage.riskScore;
      const aiAssessment = triage.assessment;

      const [created] = await db
        .insert(reports)
        .values({
          reporterId,
          reportedUserId: targetId,
          reason: reason.trim(),
          details: (details ?? '').trim(),
          aiRiskScore,
          aiAssessment,
          status: 'pending',
        })
        .returning();

      res.status(201).json({ report: created });
    } catch (error) {
      console.error('Report error:', error);
      res.status(500).json({ error: 'Không thể gửi báo cáo.' });
    }
  });

  app.post('/api/safety/appeal', requireAuth, async (req: AuthRequest, res) => {
    try {
      const userId = req.authUser!.id;
      const { reportId, appealText } = req.body as { reportId?: number; appealText?: string };
      if (!appealText?.trim()) {
        res.status(400).json({ error: 'Vui lòng nhập nội dung khiếu nại.' });
        return;
      }
      if (reportId) {
        await db
          .update(reports)
          .set({ status: 'appealed', appealText: appealText.trim(), updatedAt: new Date() })
          .where(and(eq(reports.id, Number(reportId)), eq(reports.reportedUserId, userId)));
      } else {
        await db.insert(reports).values({
          reporterId: userId,
          reportedUserId: userId,
          reason: 'Khiếu nại quyết định kiểm duyệt',
          details: appealText.trim(),
          appealText: appealText.trim(),
          status: 'appealed',
        });
      }
      res.json({ ok: true });
    } catch (error) {
      console.error('Appeal error:', error);
      res.status(500).json({ error: 'Không thể gửi khiếu nại.' });
    }
  });

  app.get('/api/privacy/export', requireAuth, async (req: AuthRequest, res) => {
    try {
      const userId = req.authUser!.id;
      const bundle = await loadFullUserBundle(userId);
      const sentMessages = await db
        .select()
        .from(messages)
        .where(eq(messages.senderId, userId));
      res.json({
        exportedAt: new Date().toISOString(),
        account: bundle,
        messagesSentCount: sentMessages.length,
        messages: sentMessages,
      });
    } catch (error) {
      console.error('Export data error:', error);
      res.status(500).json({ error: 'Không thể xuất dữ liệu cá nhân.' });
    }
  });

  app.post('/api/account/delete', requireAuth, async (req: AuthRequest, res) => {
    try {
      const userId = req.authUser!.id;
      if (req.authUser!.role === 'admin' || req.authUser!.role === 'moderator') {
        res.status(400).json({ error: 'Không thể tự xóa tài khoản quản trị viên từ giao diện thành viên.' });
        return;
      }
      await db.delete(users).where(eq(users.id, userId));
      res.json({ ok: true });
    } catch (error) {
      console.error('Delete account error:', error);
      res.status(500).json({ error: 'Không thể xóa tài khoản lúc này.' });
    }
  });

  // ---------------------------------------------------------------------------
  // Admin Dashboard (RBAC: super_admin / admin / moderator + Audit Log)
  // ---------------------------------------------------------------------------
  app.get('/api/admin/overview', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
    try {
      const [
        allUsers,
        allAdmins,
        allProfiles,
        allMatches,
        allMessages,
        pendingVerifs,
        pendingReports,
        logs,
        configs,
        allProvinces,
        allTypes,
        allInstitutions,
        allSuggestions,
      ] = await Promise.all([
        db.select().from(users),
        db.select().from(admins),
        db.select().from(profiles),
        db.select().from(matches),
        db.select().from(messages),
        db.select().from(studentVerifications).orderBy(desc(studentVerifications.createdAt)),
        db.select().from(reports).orderBy(desc(reports.createdAt)),
        db.select().from(auditLogs).orderBy(desc(auditLogs.createdAt)).limit(50),
        db.select().from(platformConfigs),
        db.select().from(provinces).orderBy(asc(provinces.sortOrder)),
        db.select().from(institutionTypes).orderBy(asc(institutionTypes.sortOrder)),
        db.select().from(institutions).orderBy(asc(institutions.provinceId), asc(institutions.name)),
        db.select().from(institutionSuggestions).orderBy(desc(institutionSuggestions.createdAt)),
      ]);

      const profileMap = new Map(allProfiles.map((p) => [p.userId, p]));
      const adminRoleMap = new Map(allAdmins.map((a) => [a.userId, a.adminRole]));
      const userEmailMap = new Map(allUsers.map((u) => [u.id, u.email]));
      const provinceMap = new Map(allProvinces.map((p) => [p.id, p]));
      const typeMap = new Map(allTypes.map((t) => [t.id, t]));

      // Compute clean province distribution among non-admin users for summary bar visualization
      const provinceCounts = new Map<string, number>();
      for (const u of allUsers) {
        if (u.role === 'admin' || u.role === 'moderator') continue;
        const p = profileMap.get(u.id);
        const label =
          (p?.provinceId ? provinceMap.get(p.provinceId)?.shortName : null) ||
          p?.city ||
          'Chưa cập nhật';
        provinceCounts.set(label, (provinceCounts.get(label) ?? 0) + 1);
      }
      const provinceDistribution = Array.from(provinceCounts.entries())
        .sort((a, b) => b[1] - a[1])
        .slice(0, 6)
        .map(([label, count]) => ({ label, count }));

      res.json({
        currentAdminRole: req.authUser!.adminRole,
        stats: {
          totalUsers: allUsers.length,
          verifiedStudents: allProfiles.filter((p) => p.verifiedStudent).length,
          minorGroupUsers: allProfiles.filter((p) => p.ageGroup === '16_17').length,
          activeMatches: allMatches.filter((m) => m.status === 'active').length,
          totalMessages: allMessages.length,
          pendingVerifications: pendingVerifs.filter((v) => v.status === 'pending').length,
          pendingReports: pendingReports.filter((r) => r.status === 'pending' || r.status === 'appealed')
            .length,
          pendingInstitutionSuggestions: allSuggestions.filter((s) => s.status === 'pending').length,
          totalProvinces: allProvinces.length,
          totalInstitutions: allInstitutions.length,
        },
        provinceDistribution,
        users: allUsers.map((u) => {
          const p = profileMap.get(u.id);
          return {
            id: u.id,
            email: u.email,
            role: u.role,
            adminRole: adminRoleMap.get(u.id) ?? null,
            status: u.status,
            displayName: p?.displayName ?? u.fullName ?? u.email,
            university: p?.university ?? 'Chưa cập nhật',
            city: p?.city ?? 'Chưa cập nhật',
            ageGroup: p?.ageGroup ?? '18_plus',
            verifiedStudent: p?.verifiedStudent ?? false,
            createdAt: u.createdAt,
          };
        }),
        verifications: pendingVerifs.map((v) => ({
          ...v,
          userDisplayName: profileMap.get(v.userId)?.displayName ?? userEmailMap.get(v.userId) ?? `User #${v.userId}`,
        })),
        reports: pendingReports.map((r) => ({
          ...r,
          reporterName: profileMap.get(r.reporterId)?.displayName ?? userEmailMap.get(r.reporterId) ?? `User #${r.reporterId}`,
          reportedName: profileMap.get(r.reportedUserId)?.displayName ?? userEmailMap.get(r.reportedUserId) ?? `User #${r.reportedUserId}`,
        })),
        institutionSuggestions: allSuggestions.map((s) => ({
          ...s,
          suggestedByName: s.suggestedByUserId
            ? profileMap.get(s.suggestedByUserId)?.displayName ??
              userEmailMap.get(s.suggestedByUserId) ??
              `User #${s.suggestedByUserId}`
            : 'Người dùng',
          provinceName: provinceMap.get(s.provinceId)?.shortName ?? `Tỉnh #${s.provinceId}`,
          typeName: typeMap.get(s.typeId)?.name ?? 'Khác',
        })),
        auditLogs: logs.map((l) => ({
          ...l,
          adminName: profileMap.get(l.adminUserId)?.displayName ?? userEmailMap.get(l.adminUserId) ?? `Admin #${l.adminUserId}`,
        })),
        configs,
      });
    } catch (error) {
      console.error('Admin overview error:', error);
      res.status(500).json({ error: 'Không thể tải dữ liệu quản trị.' });
    }
  });

  app.post('/api/admin/users/:id/status', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
    try {
      const adminId = req.authUser!.id;
      const targetId = Number(req.params['id']);
      const { status, note } = req.body as {
        status?: 'active' | 'warned' | 'suspended' | 'banned';
        note?: string;
      };
      if (!status || !['active', 'warned', 'suspended', 'banned'].includes(status)) {
        res.status(400).json({ error: 'Trạng thái không hợp lệ.' });
        return;
      }

      const requiredPermission = status === 'banned' ? 'ban_user' : 'warn_or_suspend';
      if (!canPerformAdminAction(req.authUser!.adminRole, requiredPermission)) {
        res.status(403).json({
          error: 'Vai trò Moderator không có quyền khóa vĩnh viễn tài khoản.',
        });
        return;
      }

      const [targetUser] = await db.select().from(users).where(eq(users.id, targetId)).limit(1);
      if (!targetUser) {
        res.status(404).json({ error: 'Không tìm thấy người dùng.' });
        return;
      }
      if (targetUser.role === 'admin' && req.authUser!.adminRole !== 'super_admin') {
        res.status(403).json({ error: 'Không có quyền thay đổi trạng thái quản trị viên cấp cao hơn.' });
        return;
      }
      if (targetId === adminId) {
        res.status(400).json({ error: 'Không thể tự thay đổi trạng thái tài khoản của chính mình.' });
        return;
      }

      const [updated] = await db
        .update(users)
        .set({ status, updatedAt: new Date() })
        .where(eq(users.id, targetId))
        .returning();

      await db.insert(auditLogs).values({
        adminUserId: adminId,
        action: `USER_STATUS_${status.toUpperCase()}`,
        targetType: 'users',
        targetId,
        detailsJson: { status, note: note ?? '', actorRole: req.authUser!.adminRole },
      });

      await db.insert(notifications).values({
        userId: targetId,
        type: 'moderation',
        title: 'Cập nhật trạng thái tài khoản',
        body:
          note?.trim() ||
          `Trạng thái tài khoản của bạn đã được điều chỉnh thành: ${status}.`,
      });

      res.json({ user: updated });
    } catch (error) {
      console.error('Admin update user status error:', error);
      res.status(500).json({ error: 'Không thể cập nhật trạng thái tài khoản.' });
    }
  });

  app.post('/api/admin/staff/role', requireAuth, requireAdmin, requireSuperAdmin, async (req: AuthRequest, res) => {
    try {
      const superAdminId = req.authUser!.id;
      const { targetUserId, nextRole } = req.body as {
        targetUserId?: number;
        nextRole?: 'user' | 'moderator' | 'admin';
      };
      const targetId = Number(targetUserId);
      if (!targetId || !nextRole || !['user', 'moderator', 'admin'].includes(nextRole)) {
        res.status(400).json({ error: 'Thông tin phân quyền không hợp lệ.' });
        return;
      }
      if (targetId === superAdminId) {
        res.status(400).json({ error: 'Không thể tự hạ quyền tài khoản Super Admin của chính mình.' });
        return;
      }

      const [targetUser] = await db.select().from(users).where(eq(users.id, targetId)).limit(1);
      if (!targetUser) {
        res.status(404).json({ error: 'Không tìm thấy tài khoản.' });
        return;
      }
      const [existingAdmin] = await db
        .select()
        .from(admins)
        .where(eq(admins.userId, targetId))
        .limit(1);
      if (existingAdmin?.adminRole === 'super_admin') {
        res.status(403).json({ error: 'Không thể thay đổi quyền của Super Admin khác.' });
        return;
      }

      await db
        .update(users)
        .set({ role: nextRole, updatedAt: new Date() })
        .where(eq(users.id, targetId));

      if (nextRole === 'user') {
        await db.delete(admins).where(eq(admins.userId, targetId));
      } else {
        await db
          .insert(admins)
          .values({
            userId: targetId,
            adminRole: nextRole,
            permissionsJson: nextRole === 'admin' ? ['moderation', 'verification', 'config'] : ['moderation', 'verification'],
          })
          .onConflictDoUpdate({
            target: admins.userId,
            set: {
              adminRole: nextRole,
              permissionsJson: nextRole === 'admin' ? ['moderation', 'verification', 'config'] : ['moderation', 'verification'],
            },
          });
      }

      await db.insert(auditLogs).values({
        adminUserId: superAdminId,
        action: 'STAFF_ROLE_UPDATED',
        targetType: 'users',
        targetId,
        detailsJson: { targetEmail: targetUser.email, nextRole },
      });

      res.json({ ok: true, targetUserId: targetId, nextRole });
    } catch (error) {
      console.error('Staff role update error:', error);
      res.status(500).json({ error: 'Không thể cập nhật phân quyền.' });
    }
  });

  app.post('/api/admin/verifications/:id/review', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
    try {
      const adminId = req.authUser!.id;
      const verifId = Number(req.params['id']);
      const { decision, reviewNote } = req.body as {
        decision?: 'approved' | 'rejected';
        reviewNote?: string;
      };
      if (decision !== 'approved' && decision !== 'rejected') {
        res.status(400).json({ error: 'Quyết định không hợp lệ.' });
        return;
      }

      const [updated] = await db
        .update(studentVerifications)
        .set({
          status: decision,
          reviewNote: reviewNote ?? '',
          reviewedByAdminId: adminId,
          updatedAt: new Date(),
        })
        .where(eq(studentVerifications.id, verifId))
        .returning();

      if (updated && decision === 'approved') {
        const [prof] = await db
          .select()
          .from(profiles)
          .where(eq(profiles.userId, updated.userId))
          .limit(1);
        const badges = Array.from(new Set([...(prof?.badgesJson ?? []), 'Verified Student']));
        await db
          .update(profiles)
          .set({ verifiedStudent: true, badgesJson: badges, updatedAt: new Date() })
          .where(eq(profiles.userId, updated.userId));
      }

      if (updated) {
        await db.insert(notifications).values({
          userId: updated.userId,
          type: 'verification',
          title:
            decision === 'approved'
              ? 'Xác minh sinh viên thành công!'
              : 'Yêu cầu xác minh sinh viên cần bổ sung',
          body:
            decision === 'approved'
              ? 'Huy hiệu Verified Student đã được gắn lên hồ sơ của bạn.'
              : reviewNote || 'Vui lòng gửi lại ảnh thẻ sinh viên rõ nét hơn.',
        });
        await db.insert(auditLogs).values({
          adminUserId: adminId,
          action: `VERIFICATION_${decision.toUpperCase()}`,
          targetType: 'student_verifications',
          targetId: verifId,
          detailsJson: {
            userId: updated.userId,
            reviewNote: reviewNote ?? '',
            actorRole: req.authUser!.adminRole,
          },
        });
      }

      res.json({ verification: updated });
    } catch (error) {
      console.error('Review verification error:', error);
      res.status(500).json({ error: 'Không thể duyệt xác minh.' });
    }
  });

  app.post('/api/admin/reports/:id/review', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
    try {
      const adminId = req.authUser!.id;
      const reportId = Number(req.params['id']);
      const { status, resolutionNote, targetUserStatus } = req.body as {
        status?: 'reviewed' | 'resolved';
        resolutionNote?: string;
        targetUserStatus?: 'active' | 'warned' | 'suspended' | 'banned';
      };

      if (
        targetUserStatus === 'banned' &&
        !canPerformAdminAction(req.authUser!.adminRole, 'ban_user')
      ) {
        res.status(403).json({
          error: 'Vai trò Moderator không được phép khóa vĩnh viễn tài khoản.',
        });
        return;
      }

      const [updated] = await db
        .update(reports)
        .set({
          status: status || 'resolved',
          resolutionNote: resolutionNote ?? '',
          reviewedByAdminId: adminId,
          updatedAt: new Date(),
        })
        .where(eq(reports.id, reportId))
        .returning();

      if (updated && targetUserStatus) {
        await db
          .update(users)
          .set({ status: targetUserStatus, updatedAt: new Date() })
          .where(eq(users.id, updated.reportedUserId));
      }

      await db.insert(auditLogs).values({
        adminUserId: adminId,
        action: 'REPORT_REVIEWED',
        targetType: 'reports',
        targetId: reportId,
        detailsJson: {
          status: status || 'resolved',
          targetUserStatus,
          resolutionNote,
          actorRole: req.authUser!.adminRole,
        },
      });

      res.json({ report: updated });
    } catch (error) {
      console.error('Review report error:', error);
      res.status(500).json({ error: 'Không thể xử lý báo cáo.' });
    }
  });

  app.put('/api/admin/configs', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
    try {
      if (!canPerformAdminAction(req.authUser!.adminRole, 'manage_config')) {
        res.status(403).json({ error: 'Chỉ Admin hoặc Super Admin mới có thể thay đổi cấu hình hệ thống.' });
        return;
      }
      const adminId = req.authUser!.id;
      const { key, valueJson } = req.body as { key?: string; valueJson?: Record<string, unknown> };
      if (!key || !valueJson) {
        res.status(400).json({ error: 'Thiếu cấu hình.' });
        return;
      }
      const [saved] = await db
        .insert(platformConfigs)
        .values({ key, valueJson, updatedByAdminId: adminId })
        .onConflictDoUpdate({
          target: platformConfigs.key,
          set: { valueJson, updatedByAdminId: adminId, updatedAt: new Date() },
        })
        .returning();

      await db.insert(auditLogs).values({
        adminUserId: adminId,
        action: 'UPDATE_PLATFORM_CONFIG',
        targetType: 'platform_configs',
        targetId: saved.id,
        detailsJson: { key, valueJson, actorRole: req.authUser!.adminRole },
      });

      res.json({ config: saved });
    } catch (error) {
      console.error('Update config error:', error);
      res.status(500).json({ error: 'Không thể lưu cấu hình.' });
    }
  });

  app.post(
    '/api/admin/institution-suggestions/:id/review',
    requireAuth,
    requireAdmin,
    async (req: AuthRequest, res) => {
      try {
        const adminId = req.authUser!.id;
        const suggestionId = Number(req.params['id']);
        const { decision, reviewNote } = req.body as {
          decision?: 'approved' | 'rejected';
          reviewNote?: string;
        };
        if (decision !== 'approved' && decision !== 'rejected') {
          res.status(400).json({ error: 'Quyết định không hợp lệ.' });
          return;
        }

        const [suggestion] = await db
          .select()
          .from(institutionSuggestions)
          .where(eq(institutionSuggestions.id, suggestionId))
          .limit(1);
        if (!suggestion) {
          res.status(404).json({ error: 'Không tìm thấy đề xuất trường học.' });
          return;
        }

        let createdInstitutionId: number | null = suggestion.approvedInstitutionId ?? null;
        if (decision === 'approved' && !createdInstitutionId) {
          const slugBase = stripVietnameseAccents(suggestion.shortName || suggestion.name)
            .replace(/[^a-z0-9]+/g, '-')
            .replace(/^-|-$/g, '')
            .slice(0, 40);
          const code = `${slugBase || 'school'}-${suggestion.provinceId}-${Date.now().toString(36)}`;
          const [createdInst] = await db
            .insert(institutions)
            .values({
              code,
              name: suggestion.name,
              shortName: suggestion.shortName || suggestion.name.slice(0, 32),
              provinceId: suggestion.provinceId,
              typeId: suggestion.typeId,
              website: suggestion.website ?? null,
              source: 'Đề xuất người dùng đã được Quản trị viên phê duyệt',
              isActive: true,
            })
            .returning();
          createdInstitutionId = createdInst.id;

          const aliasesToInsert = Array.from(
            new Set([suggestion.shortName, suggestion.name].map((s) => s.trim()).filter(Boolean)),
          ).map((alias) => ({ institutionId: createdInst.id, alias }));
          if (aliasesToInsert.length > 0) {
            await db.insert(institutionAliases).values(aliasesToInsert).onConflictDoNothing();
          }
        }

        const [updated] = await db
          .update(institutionSuggestions)
          .set({
            status: decision,
            reviewNote: reviewNote?.trim() || '',
            reviewedByAdminId: adminId,
            approvedInstitutionId: createdInstitutionId,
            updatedAt: new Date(),
          })
          .where(eq(institutionSuggestions.id, suggestionId))
          .returning();

        if (suggestion.suggestedByUserId) {
          await db.insert(notifications).values({
            userId: suggestion.suggestedByUserId,
            type: 'verification',
            title:
              decision === 'approved'
                ? 'Đề xuất trường học đã được duyệt'
                : 'Đề xuất trường học chưa được duyệt',
            body:
              decision === 'approved'
                ? `Trường "${suggestion.name}" đã được bổ sung vào danh mục chính thức.`
                : reviewNote?.trim() || `Đề xuất "${suggestion.name}" cần bổ sung thêm thông tin.`,
          });
        }

        await db.insert(auditLogs).values({
          adminUserId: adminId,
          action: `INSTITUTION_SUGGESTION_${decision.toUpperCase()}`,
          targetType: 'institution_suggestions',
          targetId: suggestionId,
          detailsJson: {
            name: suggestion.name,
            provinceId: suggestion.provinceId,
            approvedInstitutionId: createdInstitutionId,
            actorRole: req.authUser!.adminRole,
          },
        });

        res.json({ suggestion: updated, institutionId: createdInstitutionId });
      } catch (error) {
        console.error('Review institution suggestion error:', error);
        res.status(500).json({ error: 'Không thể duyệt đề xuất trường học.' });
      }
    },
  );

  app.get('/api/admin/institutions', requireAuth, requireAdmin, async (req, res) => {
    try {
      const provinceIdFilter = req.query['provinceId'] ? Number(req.query['provinceId']) : null;
      const [instRows, provRows, typeRows] = await Promise.all([
        provinceIdFilter
          ? db
              .select()
              .from(institutions)
              .where(eq(institutions.provinceId, provinceIdFilter))
              .orderBy(asc(institutions.name))
          : db.select().from(institutions).orderBy(asc(institutions.provinceId), asc(institutions.name)),
        db.select().from(provinces),
        db.select().from(institutionTypes),
      ]);
      const provMap = new Map(provRows.map((p) => [p.id, p]));
      const typeMap = new Map(typeRows.map((t) => [t.id, t]));
      res.json({
        institutions: instRows.map((i) => ({
          ...i,
          provinceName: provMap.get(i.provinceId)?.shortName ?? '',
          typeName: typeMap.get(i.typeId)?.name ?? '',
        })),
      });
    } catch (error) {
      console.error('Admin institutions error:', error);
      res.status(500).json({ error: 'Không thể tải danh mục trường học.' });
    }
  });

  app.post('/api/admin/institutions', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
    try {
      const adminId = req.authUser!.id;
      const { name, shortName, provinceId, typeId, website, source } = req.body as {
        name?: string;
        shortName?: string;
        provinceId?: number;
        typeId?: number;
        website?: string;
        source?: string;
      };
      const cleanName = (name ?? '').trim();
      const pid = Number(provinceId);
      const tid = Number(typeId);
      if (cleanName.length < 4 || !pid || !tid) {
        res.status(400).json({ error: 'Vui lòng nhập đầy đủ tên trường, tỉnh/thành và loại hình.' });
        return;
      }
      if (website?.trim() && !isValidSafeUrl(website.trim())) {
        res.status(400).json({ error: 'Website trường không hợp lệ.' });
        return;
      }
      const slugBase = stripVietnameseAccents(shortName || cleanName)
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '')
        .slice(0, 40);
      const code = `${slugBase || 'school'}-${pid}-${Date.now().toString(36)}`;
      const [created] = await db
        .insert(institutions)
        .values({
          code,
          name: cleanName,
          shortName: (shortName ?? '').trim() || cleanName.slice(0, 32),
          provinceId: pid,
          typeId: tid,
          website: website?.trim() || null,
          source: source?.trim() || 'Quản trị viên StudentConnect xác thực',
          isActive: true,
        })
        .returning();

      await db
        .insert(institutionAliases)
        .values([{ institutionId: created.id, alias: created.shortName }])
        .onConflictDoNothing();

      await db.insert(auditLogs).values({
        adminUserId: adminId,
        action: 'ADMIN_CREATE_INSTITUTION',
        targetType: 'institutions',
        targetId: created.id,
        detailsJson: { name: created.name, provinceId: pid, actorRole: req.authUser!.adminRole },
      });

      res.status(201).json({ institution: created });
    } catch (error) {
      console.error('Admin create institution error:', error);
      res.status(500).json({ error: 'Không thể thêm trường học mới.' });
    }
  });
}
