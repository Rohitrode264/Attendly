import crypto from 'crypto';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { env } from '../config/env';
import { AttendanceUserRole } from '../models/User.model';

export interface AccessTokenPayload {
  userId: string;
  cpId: string;
  role: AttendanceUserRole;
  sessionId: string;
}

export interface RefreshTokenPayload {
  userId: string;
  cpId: string;
  role: AttendanceUserRole;
  sessionId: string;
}

const BCRYPT_ROUNDS = 12;
const RESEND_BACKOFF_MS = [0, 60_000, 5 * 60_000, 30 * 60_000];
const OTP_RATE_LIMIT_MS = 10 * 60_000;

export class AuthService {
  generateSessionId(): string {
    return crypto.randomUUID();
  }

  async hashPassword(password: string): Promise<string> {
    return bcrypt.hash(password, BCRYPT_ROUNDS);
  }

  async verifyPassword(password: string, passwordHash: string): Promise<boolean> {
    return bcrypt.compare(password, passwordHash);
  }

  hashToken(token: string): string {
    return crypto.createHash('sha256').update(token).digest('hex');
  }

  generateAccessToken(payload: AccessTokenPayload): string {
    return jwt.sign(payload, env.JWT_SECRET, { expiresIn: env.JWT_EXPIRES_IN as jwt.SignOptions['expiresIn'] });
  }

  generateRefreshToken(payload: RefreshTokenPayload): string {
    return jwt.sign(payload, env.JWT_REFRESH_SECRET, {
      expiresIn: env.JWT_REFRESH_EXPIRES_IN as jwt.SignOptions['expiresIn'],
    });
  }

  verifyAccessToken(token: string): AccessTokenPayload {
    return jwt.verify(token, env.JWT_SECRET) as AccessTokenPayload;
  }

  verifyRefreshToken(token: string): RefreshTokenPayload {
    return jwt.verify(token, env.JWT_REFRESH_SECRET) as RefreshTokenPayload;
  }

  generateOtp(): string {
    return String(crypto.randomInt(100000, 1000000));
  }

  checkOtpRateLimit(
    lastSentAt: Date | null | undefined,
    resendCount: number
  ): { canSend: true } | { canSend: false; waitMs: number; waitLabel: string } {
    if (!lastSentAt) return { canSend: true };
    const elapsed = Date.now() - lastSentAt.getTime();
    if (resendCount === 0 && elapsed < OTP_RATE_LIMIT_MS) {
      const waitMs = OTP_RATE_LIMIT_MS - elapsed;
      return { canSend: false, waitMs, waitLabel: this.formatWait(waitMs) };
    }
    const idx = Math.min(resendCount, RESEND_BACKOFF_MS.length - 1);
    const required = RESEND_BACKOFF_MS[idx];
    if (elapsed < required) {
      const waitMs = required - elapsed;
      return { canSend: false, waitMs, waitLabel: this.formatWait(waitMs) };
    }
    return { canSend: true };
  }

  private formatWait(ms: number): string {
    const secs = Math.ceil(ms / 1000);
    if (secs < 60) return `${secs} seconds`;
    const mins = Math.ceil(secs / 60);
    return `${mins} minute${mins > 1 ? 's' : ''}`;
  }
}

export const authService = new AuthService();
