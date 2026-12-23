import type { NextFunction, Request, Response } from 'express';

function getClientIp(req: Request): string {
  // Rely on Express req.ip so proxy headers are only trusted when `trust proxy` is configured.
  const ip = typeof req.ip === 'string' ? req.ip.trim() : '';
  return ip || req.socket.remoteAddress || 'unknown';
}

export function createRateLimiter(options: { windowMs: number; max: number }) {
  const buckets = new Map<string, { count: number; resetAt: number }>();

  return (req: Request, res: Response, next: NextFunction) => {
    const now = Date.now();
    const key = getClientIp(req);
    const existing = buckets.get(key);

    if (!existing || now >= existing.resetAt) {
      if (buckets.size > 5000) {
        for (const [ip, entry] of buckets) {
          if (now >= entry.resetAt) buckets.delete(ip);
          if (buckets.size <= 2500) break;
        }
      }
      buckets.set(key, { count: 1, resetAt: now + options.windowMs });
      return next();
    }

    existing.count += 1;
    if (existing.count > options.max) {
      const retryAfterSec = Math.max(1, Math.ceil((existing.resetAt - now) / 1000));
      res.setHeader('Retry-After', String(retryAfterSec));
      return res.status(429).json({ message: 'Too many requests. Please try again shortly.' });
    }
    return next();
  };
}
