import crypto from 'crypto';
import type {NextFunction, Request, Response} from 'express';

export interface PactRequest extends Request {
  pactUserId?: string;
  pactIsGuest?: boolean;
  pactSessionId?: string;
  pactRequestId?: string;
}

interface SessionRecord {
  sessionId: string;
  userId: string;
  isGuest: boolean;
  createdAt: number;
  expiresAt: number;
}

const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days
const GUEST_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours
export const SESSION_COOKIE_NAME = 'pact_sid';

// Signing key: prefer process.env.SESSION_SECRET, fallback to high-entropy in-memory key
const SIGNING_KEY =
  process.env.SESSION_SECRET && process.env.SESSION_SECRET.length >= 32
    ? process.env.SESSION_SECRET
    : crypto.randomBytes(32).toString('hex');

// Server-side active session registry (allows immediate logout/revocation)
const activeSessions = new Map<string, SessionRecord>();

function signPayload(payloadB64: string): string {
  return crypto.createHmac('sha256', SIGNING_KEY).update(payloadB64).digest('base64url');
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64, {N: 16384, r: 8, p: 1}).toString('hex');
  return `scrypt$${salt}$${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split('$');
  if (parts.length !== 3 || parts[0] !== 'scrypt') return false;
  const [, salt, expectedHex] = parts;
  if (!salt || !expectedHex) return false;
  const derived = crypto.scryptSync(password, salt, 64, {N: 16384, r: 8, p: 1});
  const expected = Buffer.from(expectedHex, 'hex');
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

/**
 * Mints a cryptographically signed, server-registered session token.
 * Guest sessions and authenticated personal accounts remain strictly separated.
 */
export function issueSessionToken(userId: string, isGuest: boolean): {
  token: string;
  sessionId: string;
  expiresAt: number;
} {
  const sessionId = crypto.randomBytes(18).toString('base64url');
  const now = Date.now();
  const expiresAt = now + (isGuest ? GUEST_TTL_MS : SESSION_TTL_MS);

  activeSessions.set(sessionId, {
    sessionId,
    userId,
    isGuest,
    createdAt: now,
    expiresAt,
  });

  const payload = JSON.stringify({
    sid: sessionId,
    uid: userId,
    guest: isGuest,
    exp: expiresAt,
  });
  const payloadB64 = Buffer.from(payload, 'utf-8').toString('base64url');
  const signature = signPayload(payloadB64);

  return {
    token: `${payloadB64}.${signature}`,
    sessionId,
    expiresAt,
  };
}

export function verifySessionToken(token: string): SessionRecord | null {
  if (!token || typeof token !== 'string') return null;
  const dotIdx = token.indexOf('.');
  if (dotIdx <= 0 || dotIdx !== token.lastIndexOf('.')) return null;

  const payloadB64 = token.slice(0, dotIdx);
  const providedSig = token.slice(dotIdx + 1);
  if (!payloadB64 || !providedSig) return null;

  const expectedSig = signPayload(payloadB64);
  const providedBuf = Buffer.from(providedSig, 'utf-8');
  const expectedBuf = Buffer.from(expectedSig, 'utf-8');
  if (providedBuf.length !== expectedBuf.length) return null;
  if (!crypto.timingSafeEqual(providedBuf, expectedBuf)) return null;

  try {
    const decoded = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf-8')) as {
      sid?: string;
      uid?: string;
      guest?: boolean;
      exp?: number;
    };
    if (!decoded.sid || !decoded.uid || typeof decoded.exp !== 'number') return null;
    if (Date.now() > decoded.exp) {
      activeSessions.delete(decoded.sid);
      return null;
    }

    const record = activeSessions.get(decoded.sid);
    if (!record || record.userId !== decoded.uid) {
      return null;
    }
    return record;
  } catch {
    return null;
  }
}

export function revokeSession(sessionId: string): void {
  activeSessions.delete(sessionId);
}

export function parseCookies(cookieHeader: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!cookieHeader) return out;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (key) out[key] = decodeURIComponent(val);
  }
  return out;
}

export function setSessionCookie(res: Response, token: string, isGuest: boolean): void {
  const maxAgeSec = Math.floor((isGuest ? GUEST_TTL_MS : SESSION_TTL_MS) / 1000);
  const parts = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}`,
    'Path=/',
    `Max-Age=${maxAgeSec}`,
    'HttpOnly',
    'SameSite=None',
    'Secure',
    'Partitioned',
  ];
  res.append('Set-Cookie', parts.join('; '));
}

export function clearSessionCookie(res: Response): void {
  res.append(
    'Set-Cookie',
    `${SESSION_COOKIE_NAME}=; Path=/; Max-Age=0; HttpOnly; SameSite=None; Secure; Partitioned`,
  );
}

function isMutatingMethod(method: string): boolean {
  return method === 'POST' || method === 'PUT' || method === 'PATCH' || method === 'DELETE';
}

function passesCsrfCheck(req: Request): boolean {
  // Explicit custom header confirms non-simple cross-site request
  if (req.headers['x-requested-with'] === 'PACT-SPA') {
    return true;
  }
  const origin = req.headers.origin;
  const host = (req.headers['x-forwarded-host'] || req.headers.host || '').toString().split(',')[0].trim();
  if (typeof origin === 'string' && host) {
    try {
      const originHost = new URL(origin).host;
      if (originHost === host) return true;
    } catch {
      return false;
    }
  }
  return false;
}

/**
 * Enforces verified server-issued session authentication on every protected API route.
 * Accepts:
 *   1. Authorization: Bearer <signed-server-token> (held in client JS memory only), OR
 *   2. HttpOnly pact_sid cookie (with CSRF Origin / X-Requested-With check on mutations).
 * Rejects any unverified or client-invented workspace identifiers with 401.
 */
export function requireWorkspaceAuth(req: PactRequest, res: Response, next: NextFunction): void {
  const reqId = crypto.randomUUID().slice(0, 12);
  req.pactRequestId = reqId;
  res.setHeader('X-Request-Id', reqId);

  const authHeader = req.headers.authorization;
  let token = '';
  let usedCookie = false;

  if (typeof authHeader === 'string' && authHeader.startsWith('Bearer ')) {
    token = authHeader.slice(7).trim();
  } else {
    const cookies = parseCookies(req.headers.cookie);
    if (cookies[SESSION_COOKIE_NAME]) {
      token = cookies[SESSION_COOKIE_NAME];
      usedCookie = true;
    }
  }

  const session = verifySessionToken(token);
  if (!session) {
    res.status(401).json({
      error: 'Authentication required. Please start a guest session or sign in.',
      requestId: reqId,
    });
    return;
  }

  if (usedCookie && isMutatingMethod(req.method) && !passesCsrfCheck(req)) {
    res.status(403).json({
      error: 'Cross-site request validation failed.',
      requestId: reqId,
    });
    return;
  }

  req.pactUserId = session.userId;
  req.pactIsGuest = session.isGuest;
  req.pactSessionId = session.sessionId;
  next();
}

// Lightweight sliding-window rate limiter per user/IP + route bucket
const rateBuckets = new Map<string, {count: number; resetAt: number}>();

export function rateLimit(maxRequests: number, windowMs: number) {
  return (req: PactRequest, res: Response, next: NextFunction): void => {
    const key = `${req.pactUserId ?? req.ip ?? 'anon'}:${req.baseUrl}${req.path}`;
    const now = Date.now();
    const bucket = rateBuckets.get(key);
    if (!bucket || now > bucket.resetAt) {
      rateBuckets.set(key, {count: 1, resetAt: now + windowMs});
      next();
      return;
    }
    if (bucket.count >= maxRequests) {
      res.status(429).json({
        error: 'Too many requests. Please wait a moment and try again.',
        retryAfterSec: Math.ceil((bucket.resetAt - now) / 1000),
      });
      return;
    }
    bucket.count += 1;
    next();
  };
}
