import crypto from 'crypto';
import { Types } from 'mongoose';
import { env } from '../config/env';

/**
 * Derives a dedicated signing key for parent share links so we never reuse
 * the raw JWT refresh secret directly (key separation best practice).
 */
function getParentLinkKey(): Buffer {
  const baseSecret = env.PARENT_LINK_SECRET || env.JWT_REFRESH_SECRET;
  return crypto
    .createHmac('sha256', baseSecret)
    .update('attendly-parent-capability-key-v1')
    .digest();
}

function computeSignature(studentId: string, version: number): string {
  return crypto
    .createHmac('sha256', getParentLinkKey())
    .update(`attendly:parent:v1:${studentId.toLowerCase()}:${version}`)
    .digest('base64url');
}

/**
 * Builds an unguessable, revocable capability token for a student's read-only view.
 * Format: <24-char ObjectId hex>.<43-char base64url HMAC-SHA256>
 */
export function createParentLinkToken(studentId: string, version: number): string {
  const normalizedId = studentId.toLowerCase();
  const sig = computeSignature(normalizedId, version);
  return `${normalizedId}.${sig}`;
}

/**
 * Extracts studentId from a capability token only if syntax matches strictly.
 * Does NOT trust the token until verifyParentLinkToken succeeds.
 */
export function parseParentLinkToken(token: string): { studentId: string; sig: string } | null {
  if (!token || typeof token !== 'string') return null;
  const parts = token.trim().split('.');
  if (parts.length !== 2) return null;
  const [studentId, sig] = parts;
  if (!Types.ObjectId.isValid(studentId) || !/^[a-fA-F0-9]{24}$/.test(studentId)) return null;
  if (!/^[A-Za-z0-9_-]{43}$/.test(sig)) return null;
  return { studentId: studentId.toLowerCase(), sig };
}

/**
 * Constant-time HMAC verification against the student's current active link version.
 * Incrementing `version` in ParentAccess immediately invalidates every older URL.
 */
export function verifyParentLinkToken(token: string, expectedVersion: number): string | null {
  const parsed = parseParentLinkToken(token);
  if (!parsed) return null;

  const expectedSig = computeSignature(parsed.studentId, expectedVersion);
  const actualBuf = Buffer.from(parsed.sig, 'utf8');
  const expectedBuf = Buffer.from(expectedSig, 'utf8');
  if (actualBuf.length !== expectedBuf.length) return null;
  if (!crypto.timingSafeEqual(actualBuf, expectedBuf)) return null;

  return parsed.studentId;
}
