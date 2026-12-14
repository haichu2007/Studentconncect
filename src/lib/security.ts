export type AdminRoleLevel = 'super_admin' | 'admin' | 'moderator';

export interface RegistrationValidationInput {
  fullName?: string;
  email?: string;
  password?: string;
  confirmPassword?: string;
  birthDate?: string;
  acceptedTerms?: boolean;
}

export interface RegistrationValidationResult {
  valid: boolean;
  error?: string;
  cleanFullName?: string;
  cleanEmail?: string;
  birthYear?: number;
  age?: number;
  ageGroup?: '16_17' | '18_plus';
}

export function computeAgeFromBirthDate(birthDateStr: string, referenceDate = new Date()): number | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(birthDateStr.trim());
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;

  const dob = new Date(Date.UTC(year, month - 1, day));
  if (
    dob.getUTCFullYear() !== year ||
    dob.getUTCMonth() !== month - 1 ||
    dob.getUTCDate() !== day
  ) {
    return null;
  }

  const refYear = referenceDate.getUTCFullYear();
  const refMonth = referenceDate.getUTCMonth() + 1;
  const refDay = referenceDate.getUTCDate();
  let age = refYear - year;
  if (refMonth < month || (refMonth === month && refDay < day)) {
    age -= 1;
  }
  return age;
}

export function validateRegistrationInput(
  input: RegistrationValidationInput,
  referenceDate = new Date(),
): RegistrationValidationResult {
  const cleanFullName = (input.fullName ?? '').trim();
  const cleanEmail = (input.email ?? '').trim().toLowerCase();
  const password = input.password ?? '';
  const confirmPassword = input.confirmPassword ?? '';
  const birthDate = (input.birthDate ?? '').trim();

  if (cleanFullName.length < 2) {
    return { valid: false, error: 'Vui lòng nhập họ và tên đầy đủ (tối thiểu 2 ký tự).' };
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
    return { valid: false, error: 'Email không hợp lệ.' };
  }
  if (password.length < 8) {
    return { valid: false, error: 'Mật khẩu phải có ít nhất 8 ký tự.' };
  }
  if (password !== confirmPassword) {
    return { valid: false, error: 'Mật khẩu xác nhận không khớp.' };
  }

  const age = computeAgeFromBirthDate(birthDate, referenceDate);
  if (age === null) {
    return { valid: false, error: 'Ngày sinh không hợp lệ (định dạng YYYY-MM-DD).' };
  }
  if (age < 16) {
    return {
      valid: false,
      error: 'StudentConnect chỉ hỗ trợ người dùng từ 16 tuổi trở lên theo chính sách an toàn.',
    };
  }
  if (age > 90) {
    return { valid: false, error: 'Vui lòng kiểm tra lại năm sinh.' };
  }

  if (!input.acceptedTerms) {
    return { valid: false, error: 'Bạn cần đồng ý với điều khoản sử dụng để đăng ký.' };
  }

  const birthYear = Number(birthDate.slice(0, 4));
  return {
    valid: true,
    cleanFullName,
    cleanEmail,
    birthYear,
    age,
    ageGroup: age < 18 ? '16_17' : '18_plus',
  };
}

export function canPerformAdminAction(
  adminRole: string | null | undefined,
  action: 'review_verification' | 'review_report' | 'warn_or_suspend' | 'ban_user' | 'manage_config' | 'manage_staff',
): boolean {
  if (adminRole === 'super_admin') return true;
  if (adminRole === 'admin') {
    return action !== 'manage_staff';
  }
  if (adminRole === 'moderator') {
    return action === 'review_verification' || action === 'review_report' || action === 'warn_or_suspend';
  }
  return false;
}

export class LoginBruteForceGuard {
  private attempts = new Map<string, { failures: number; lockedUntil: number; lastAttemptAt: number }>();

  constructor(
    private readonly maxFailures = 5,
    private readonly windowMs = 15 * 60_000,
    private readonly lockDurationMs = 15 * 60_000,
  ) {}

  isLocked(key: string, now = Date.now()): { locked: boolean; retryAfterSeconds: number } {
    const entry = this.attempts.get(key);
    if (!entry) return { locked: false, retryAfterSeconds: 0 };
    if (entry.lockedUntil > now) {
      return {
        locked: true,
        retryAfterSeconds: Math.max(1, Math.ceil((entry.lockedUntil - now) / 1000)),
      };
    }
    if (now - entry.lastAttemptAt > this.windowMs) {
      this.attempts.delete(key);
    }
    return { locked: false, retryAfterSeconds: 0 };
  }

  recordFailure(key: string, now = Date.now()): { locked: boolean; remainingAttempts: number } {
    const current = this.attempts.get(key);
    const resetWindow = !current || now - current.lastAttemptAt > this.windowMs || current.lockedUntil <= now && current.failures >= this.maxFailures;
    const nextFailures = resetWindow ? 1 : current.failures + 1;
    const locked = nextFailures >= this.maxFailures;
    this.attempts.set(key, {
      failures: nextFailures,
      lockedUntil: locked ? now + this.lockDurationMs : 0,
      lastAttemptAt: now,
    });
    return {
      locked,
      remainingAttempts: Math.max(0, this.maxFailures - nextFailures),
    };
  }

  clear(key: string): void {
    this.attempts.delete(key);
  }
}
