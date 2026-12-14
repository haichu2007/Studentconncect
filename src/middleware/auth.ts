import type { NextFunction, Request, Response } from 'express';
import { eq } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { admins, users } from '../db/schema.ts';
import { verifySessionToken } from '../lib/authSession.ts';
import { adminAuth } from '../lib/firebase-admin.ts';

export interface AuthUser {
  id: number;
  uid: string;
  email: string;
  role: string;
  adminRole: 'super_admin' | 'admin' | 'moderator' | null;
  status: string;
  onboardingCompleted: boolean;
}

export interface AuthRequest extends Request {
  authUser?: AuthUser;
}

async function resolveAdminRole(
  userId: number,
  userRole: string,
): Promise<'super_admin' | 'admin' | 'moderator' | null> {
  if (userRole !== 'admin' && userRole !== 'moderator') {
    return null;
  }
  const [adminRec] = await db.select().from(admins).where(eq(admins.userId, userId)).limit(1);
  if (adminRec) {
    if (adminRec.adminRole === 'super_admin') return 'super_admin';
    if (adminRec.adminRole === 'admin') return 'admin';
    if (adminRec.adminRole === 'moderator') return 'moderator';
  }
  return userRole === 'moderator' ? 'moderator' : 'admin';
}

export async function resolveUserFromToken(token: string): Promise<AuthUser | null> {
  const localPayload = verifySessionToken(token);
  if (localPayload) {
    const found = await db
      .select()
      .from(users)
      .where(eq(users.id, localPayload.userId))
      .limit(1);
    const u = found[0];
    if (!u) return null;
    const adminRole = await resolveAdminRole(u.id, u.role);
    return {
      id: u.id,
      uid: u.uid,
      email: u.email,
      role: u.role,
      adminRole,
      status: u.status,
      onboardingCompleted: u.onboardingCompleted,
    };
  }

  const decoded = await adminAuth.verifyIdToken(token);
  const email = (decoded.email ?? `${decoded.uid}@studentconnect.vn`).toLowerCase();

  const existing = await db.select().from(users).where(eq(users.uid, decoded.uid)).limit(1);
  if (existing[0]) {
    const u = existing[0];
    await db.update(users).set({ lastActiveAt: new Date() }).where(eq(users.id, u.id));
    const adminRole = await resolveAdminRole(u.id, u.role);
    return {
      id: u.id,
      uid: u.uid,
      email: u.email,
      role: u.role,
      adminRole,
      status: u.status,
      onboardingCompleted: u.onboardingCompleted,
    };
  }

  const [existingByEmail] = await db.select().from(users).where(eq(users.email, email)).limit(1);
  if (existingByEmail) {
    const [updated] = await db
      .update(users)
      .set({ uid: decoded.uid, lastActiveAt: new Date(), updatedAt: new Date() })
      .where(eq(users.id, existingByEmail.id))
      .returning();
    const adminRole = await resolveAdminRole(updated.id, updated.role);
    return {
      id: updated.id,
      uid: updated.uid,
      email: updated.email,
      role: updated.role,
      adminRole,
      status: updated.status,
      onboardingCompleted: updated.onboardingCompleted,
    };
  }

  const [created] = await db
    .insert(users)
    .values({
      uid: decoded.uid,
      email,
      role: 'user',
      status: 'active',
      onboardingCompleted: false,
    })
    .returning();

  return {
    id: created.id,
    uid: created.uid,
    email: created.email,
    role: created.role,
    adminRole: null,
    status: created.status,
    onboardingCompleted: created.onboardingCompleted,
  };
}

export async function requireAuth(
  req: AuthRequest,
  res: Response,
  next: NextFunction,
): Promise<void> {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Vui lòng đăng nhập để tiếp tục.' });
    return;
  }

  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    res.status(401).json({ error: 'Phiên đăng nhập không hợp lệ.' });
    return;
  }

  try {
    const authUser = await resolveUserFromToken(token);
    if (!authUser) {
      res.status(401).json({ error: 'Phiên đăng nhập đã hết hạn.' });
      return;
    }
    if (authUser.status === 'banned' || authUser.status === 'suspended') {
      res.status(403).json({
        error:
          authUser.status === 'banned'
            ? 'Tài khoản đã bị khóa. Bạn có thể gửi khiếu nại tới quản trị viên.'
            : 'Tài khoản đang bị tạm khóa do vi phạm chính sách cộng đồng.',
      });
      return;
    }
    req.authUser = authUser;
    next();
  } catch (error) {
    console.error('Authentication error:', error);
    res.status(401).json({ error: 'Không thể xác thực phiên đăng nhập.' });
  }
}

export async function requireAdmin(
  req: AuthRequest,
  res: Response,
  next: NextFunction,
): Promise<void> {
  if (!req.authUser) {
    res.status(401).json({ error: 'Yêu cầu đăng nhập.' });
    return;
  }
  if (
    (req.authUser.role !== 'admin' && req.authUser.role !== 'moderator') ||
    !req.authUser.adminRole
  ) {
    res.status(403).json({ error: 'Bạn không có quyền truy cập khu vực quản trị.' });
    return;
  }
  next();
}

export async function requireSuperAdmin(
  req: AuthRequest,
  res: Response,
  next: NextFunction,
): Promise<void> {
  if (!req.authUser) {
    res.status(401).json({ error: 'Yêu cầu đăng nhập.' });
    return;
  }
  if (req.authUser.adminRole !== 'super_admin') {
    res.status(403).json({ error: 'Chỉ Super Admin mới có quyền thực hiện thao tác phân quyền này.' });
    return;
  }
  next();
}
