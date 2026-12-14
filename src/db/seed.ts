import { eq } from 'drizzle-orm';
import { hashPassword } from '../lib/authSession.ts';
import { db } from './index.ts';
import {
  admins,
  auditLogs,
  institutionAliases,
  institutions,
  institutionTypes,
  interests,
  platformConfigs,
  profiles,
  provinces,
  users,
} from './schema.ts';
import {
  VIETNAM_INSTITUTIONS_CATALOG,
  VIETNAM_INSTITUTION_TYPES,
  VIETNAM_PROVINCES_34,
} from './vietnamEducationCatalog.ts';

let initPromise: Promise<void> | null = null;

const DEFAULT_INTERESTS = [
  { slug: 'coffee', label: 'Cà phê & Trò chuyện', category: 'Đời sống' },
  { slug: 'coding', label: 'Lập trình & AI', category: 'Công nghệ' },
  { slug: 'study-group', label: 'Học nhóm thư viện', category: 'Học tập' },
  { slug: 'guitar', label: 'Guitar & Acoustic', category: 'Âm nhạc' },
  { slug: 'indie-music', label: 'Nhạc Indie Việt', category: 'Âm nhạc' },
  { slug: 'photography', label: 'Chụp ảnh Film', category: 'Nghệ thuật' },
  { slug: 'design', label: 'UI/UX & Thiết kế', category: 'Nghệ thuật' },
  { slug: 'badminton', label: 'Cầu lông', category: 'Thể thao' },
  { slug: 'running', label: 'Chạy bộ công viên', category: 'Thể thao' },
  { slug: 'boardgame', label: 'Boardgame', category: 'Giải trí' },
  { slug: 'english', label: 'Luyện nói tiếng Anh', category: 'Học tập' },
  { slug: 'startup', label: 'Khởi nghiệp sinh viên', category: 'Kinh doanh' },
  { slug: 'travel', label: 'Phượt & Cắm trại', category: 'Du lịch' },
  { slug: 'books', label: 'Đọc sách & Podcast', category: 'Học tập' },
  { slug: 'volunteering', label: 'Hoạt động tình nguyện', category: 'Cộng đồng' },
  { slug: 'matcha', label: 'Khám phá quán Matcha', category: 'Ẩm thực' },
];

export async function ensureSeedData(): Promise<void> {
  if (initPromise) return initPromise;
  initPromise = initializeSystemCatalogAndEnvAdmin().catch((err) => {
    initPromise = null;
    console.error('System initialization error:', err);
    throw err;
  });
  return initPromise;
}

/**
 * Khởi tạo danh mục sở thích, danh mục 34 tỉnh/thành phố và trường học Việt Nam,
 * cùng tài khoản Super Admin nếu được cấu hình qua biến môi trường.
 * Không tạo bất kỳ tài khoản sinh viên, hồ sơ, match, chat hay thông báo mẫu nào.
 */
async function seedVietnamEducationCatalog(): Promise<void> {
  const provinceCodeToId = new Map<string, number>();
  for (const prov of VIETNAM_PROVINCES_34) {
    const [row] = await db
      .insert(provinces)
      .values({
        code: prov.code,
        name: prov.name,
        shortName: prov.shortName,
        region: prov.region,
        administrativeType: prov.administrativeType,
        latitudeApprox: prov.latitudeApprox,
        longitudeApprox: prov.longitudeApprox,
        mergedFromJson: prov.mergedFrom,
        sortOrder: prov.sortOrder,
        isActive: true,
      })
      .onConflictDoUpdate({
        target: provinces.code,
        set: {
          name: prov.name,
          shortName: prov.shortName,
          region: prov.region,
          administrativeType: prov.administrativeType,
          latitudeApprox: prov.latitudeApprox,
          longitudeApprox: prov.longitudeApprox,
          mergedFromJson: prov.mergedFrom,
          sortOrder: prov.sortOrder,
          isActive: true,
        },
      })
      .returning({ id: provinces.id, code: provinces.code });
    provinceCodeToId.set(row.code, row.id);
  }

  const typeCodeToId = new Map<string, number>();
  for (const t of VIETNAM_INSTITUTION_TYPES) {
    const [row] = await db
      .insert(institutionTypes)
      .values({
        code: t.code,
        name: t.name,
        sortOrder: t.sortOrder,
      })
      .onConflictDoUpdate({
        target: institutionTypes.code,
        set: { name: t.name, sortOrder: t.sortOrder },
      })
      .returning({ id: institutionTypes.id, code: institutionTypes.code });
    typeCodeToId.set(row.code, row.id);
  }

  for (const inst of VIETNAM_INSTITUTIONS_CATALOG) {
    const provinceId = provinceCodeToId.get(inst.provinceCode);
    const typeId = typeCodeToId.get(inst.typeCode);
    if (!provinceId || !typeId) continue;

    const [savedInst] = await db
      .insert(institutions)
      .values({
        code: inst.code,
        name: inst.name,
        shortName: inst.shortName,
        provinceId,
        typeId,
        website: inst.website ?? null,
        source: inst.source,
        isActive: true,
      })
      .onConflictDoUpdate({
        target: institutions.code,
        set: {
          name: inst.name,
          shortName: inst.shortName,
          provinceId,
          typeId,
          website: inst.website ?? null,
          source: inst.source,
          isActive: true,
          updatedAt: new Date(),
        },
      })
      .returning({ id: institutions.id });

    const aliasValues = Array.from(
      new Set([inst.shortName, ...inst.aliases].map((a) => a.trim()).filter(Boolean)),
    ).map((alias) => ({ institutionId: savedInst.id, alias }));

    if (aliasValues.length > 0) {
      await db.insert(institutionAliases).values(aliasValues).onConflictDoNothing();
    }
  }
}

async function initializeSystemCatalogAndEnvAdmin(): Promise<void> {
  await db.insert(interests).values(DEFAULT_INTERESTS).onConflictDoNothing();
  await seedVietnamEducationCatalog();

  await db
    .insert(platformConfigs)
    .values({
      key: 'safety_policy',
      valueJson: {
        enforceStrictMinorIsolation: true,
        requireManualReviewBeforePermanentBan: true,
        maxUploadMb: 5,
        allowUnverifiedLimitedMode: true,
      },
    })
    .onConflictDoNothing();

  await syncEnvSuperAdmin();
}

export async function syncEnvSuperAdmin(): Promise<{ configured: boolean; adminEmail?: string }> {
  const rawEmail = process.env['ADMIN_EMAIL']?.trim().toLowerCase();
  const rawPassword = process.env['ADMIN_PASSWORD'] ?? '';

  if (!rawEmail || !rawPassword) {
    return { configured: false };
  }

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(rawEmail) || rawPassword.length < 8) {
    console.warn('ADMIN_EMAIL or ADMIN_PASSWORD in environment variables is invalid (min 8 chars).');
    return { configured: false };
  }

  const passwordHash = hashPassword(rawPassword);
  const [existing] = await db.select().from(users).where(eq(users.email, rawEmail)).limit(1);

  let adminUserId: number;
  if (existing) {
    await db
      .update(users)
      .set({
        passwordHash,
        role: 'admin',
        status: 'active',
        onboardingCompleted: true,
        updatedAt: new Date(),
      })
      .where(eq(users.id, existing.id));
    adminUserId = existing.id;
  } else {
    const [inserted] = await db
      .insert(users)
      .values({
        uid: `superadmin_${Date.now()}`,
        email: rawEmail,
        fullName: 'Super Admin',
        passwordHash,
        role: 'admin',
        status: 'active',
        onboardingCompleted: true,
      })
      .returning();
    adminUserId = inserted.id;

    await db.insert(auditLogs).values({
      adminUserId,
      action: 'ENV_ADMIN_BOOTSTRAP',
      targetType: 'users',
      targetId: adminUserId,
      detailsJson: { email: rawEmail, source: 'environment_variables' },
    });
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

  const [existingProfile] = await db
    .select()
    .from(profiles)
    .where(eq(profiles.userId, adminUserId))
    .limit(1);

  if (!existingProfile) {
    await db.insert(profiles).values({
      userId: adminUserId,
      displayName: 'Quản trị viên Hệ thống',
      age: 25,
      ageGroup: '18_plus',
      gender: 'Khác',
      university: 'Ban Quản trị StudentConnect',
      major: 'Quản trị Hệ thống',
      city: 'TP. Hồ Chí Minh',
      bio: 'Tài khoản quản trị hệ thống StudentConnect.',
      connectionGoal: 'friendship',
      verifiedStudent: false,
      verifiedIdentity: true,
      verifiedAge: true,
      badgesJson: ['Super Admin'],
    });
  }

  return { configured: true, adminEmail: rawEmail };
}
