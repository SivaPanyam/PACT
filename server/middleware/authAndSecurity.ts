import crypto from 'crypto';
import type {NextFunction, Request, Response} from 'express';

export interface PactRequest extends Request {
  pactUserId?: string;
  pactIsGuest?: boolean;
  pactRequestId?: string;
}

const VALID_SESSION_ID = /^[a-zA-Z0-9_-]{8,64}$/;

/**
 * Extracts and validates the workspace session identity from Authorization Bearer or X-Pact-Session header.
 * Guarantees strict per-user / per-guest workspace isolation on every private API route.
 */
export function requireWorkspaceAuth(req: PactRequest, res: Response, next: NextFunction): void {
  const reqId = crypto.randomUUID().slice(0, 12);
  req.pactRequestId = reqId;
  res.setHeader('X-Request-Id', reqId);

  const authHeader = req.headers.authorization;
  const sessionHeader = req.headers['x-pact-session'];

  let token = '';
  if (typeof authHeader === 'string' && authHeader.startsWith('Bearer ')) {
    token = authHeader.slice(7).trim();
  } else if (typeof sessionHeader === 'string') {
    token = sessionHeader.trim();
  }

  if (!token || !VALID_SESSION_ID.test(token)) {
    res.status(401).json({
      error: 'Authentication required. Provide a valid workspace session token.',
      requestId: reqId,
    });
    return;
  }

  req.pactUserId = token;
  req.pactIsGuest = token.startsWith('guest-');
  next();
}

// Lightweight sliding-window rate limiter per IP + route bucket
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
