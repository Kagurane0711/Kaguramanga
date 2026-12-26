import compression from 'compression';
import express, { type Express } from 'express';
import { applySecurityMiddleware } from './security.ts';

interface AppSetupOptions {
  trustProxy: number | boolean;
  includeProductionCsp?: boolean;
  defaultCorsOrigin?: string;
}

/**
 * Applies shared Express proxy, body parsing, compression, and security middleware
 * used by both the standalone Node/Bun server and the Vercel serverless entrypoint.
 */
export function configureExpressApp(app: Express, options: AppSetupOptions): void {
  app.set('trust proxy', options.trustProxy);
  app.disable('x-powered-by');
  app.use(compression({ threshold: 1024 }));
  app.use(express.json({ limit: '100kb' }));
  app.use(express.urlencoded({ extended: true, limit: '100kb' }));

  applySecurityMiddleware(app, {
    includeProductionCsp: options.includeProductionCsp,
    defaultCorsOrigin: options.defaultCorsOrigin,
  });
}
