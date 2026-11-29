import type { Express, NextFunction, Request, Response } from 'express';

export const SITE_CSP = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline' https://apis.google.com https://accounts.google.com https://www.gstatic.com https://*.firebaseapp.com",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src 'self' https://fonts.gstatic.com data:",
  "img-src 'self' data: blob: https://lh3.googleusercontent.com https://*.googleusercontent.com",
  "connect-src 'self' https://*.googleapis.com https://*.firebaseio.com https://*.firebaseapp.com wss://*.firebaseio.com https://identitytoolkit.googleapis.com https://securetoken.googleapis.com https://firestore.googleapis.com https://accounts.google.com",
  "frame-src 'self' https://*.firebaseapp.com https://accounts.google.com https://*.google.com",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self' https://accounts.google.com https://*.firebaseapp.com",
].join('; ');

export function applySecurityMiddleware(
  app: Express,
  options: { includeProductionCsp?: boolean; defaultCorsOrigin?: string } = {}
) {
  app.use((req: Request, res: Response, next: NextFunction) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    res.setHeader('Cross-Origin-Opener-Policy', 'same-origin-allow-popups');
    if (
      options.includeProductionCsp &&
      process.env.NODE_ENV === 'production' &&
      !req.path.startsWith('/api')
    ) {
      res.setHeader('Content-Security-Policy', SITE_CSP);
    }
    next();
  });

  const rawOrigins = process.env.CORS_ORIGIN?.trim() || options.defaultCorsOrigin || '';
  const allowedOrigins = rawOrigins
    .split(',')
    .map((o) => o.trim())
    .filter((o) => Boolean(o) && o !== '*');

  app.use('/api', (req: Request, res: Response, next: NextFunction) => {
    const origin = req.headers.origin;
    const requestHost = req.headers['x-forwarded-host'] || req.headers.host;
    const isSameOrigin = Boolean(
      origin &&
        requestHost &&
        (origin === `https://${requestHost}` || origin === `http://${requestHost}`)
    );

    if (origin && (isSameOrigin || allowedOrigins.includes(origin))) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
    }

    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
    if (req.method === 'OPTIONS') {
      return res.sendStatus(204);
    }
    next();
  });
}
