import http from 'node:http';
import compression from 'compression';
import express from 'express';
import path from 'node:path';
import dotenv from 'dotenv';
import { applySecurityMiddleware } from './server/middleware/security.ts';
import { createApiRouter } from './server/routes/api.ts';
import { startCatalogRefreshScheduler, warmCatalogCaches } from './server/services/mangahook.ts';

dotenv.config();

async function startServer() {
  const app = express();
  const httpServer = http.createServer(app);

  const trustProxyEnv = process.env.TRUST_PROXY_HOPS;
  const parsedHops = trustProxyEnv ? Number(trustProxyEnv) : NaN;
  const trustProxy = Number.isInteger(parsedHops) && parsedHops >= 0
    ? parsedHops
    : process.env.NODE_ENV === 'production'
      ? 1
      : false;

  app.set('trust proxy', trustProxy);
  app.disable('x-powered-by');
  app.use(compression({ threshold: 1024 }));
  app.use(express.json({ limit: '100kb' }));
  app.use(express.urlencoded({ extended: true, limit: '100kb' }));

  applySecurityMiddleware(app, {
    includeProductionCsp: true,
    defaultCorsOrigin: 'http://localhost:3000',
  });

  // Mount catalog & proxy API routes
  app.use('/api', createApiRouter());

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const hmrDisabled = process.env.DISABLE_HMR === 'true';
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: hmrDisabled ? false : { server: httpServer },
        watch: hmrDisabled ? null : undefined,
      },
      appType: 'spa',
    });

    if (hmrDisabled) {
      app.get('/@vite/client', async (_req, res, next) => {
        try {
          const result = await vite.transformRequest('/@vite/client');
          if (!result?.code) return next();
          const patched = result.code.replace(
            /transport\.connect\s*\(\s*createHMRHandler\s*\(\s*handleMessage\s*\)\s*\)\s*;?/,
            '/* HMR WebSocket connection disabled when DISABLE_HMR=true */'
          );
          res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
          res.send(patched);
        } catch (err) {
          next(err);
        }
      });
    }

    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(
      express.static(distDir, {
        maxAge: '7d',
        immutable: true,
        index: false,
      })
    );
    app.get('*', (_req, res) => {
      res.setHeader('Cache-Control', 'no-cache');
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const port = Number(process.env.PORT) || 3000;
  httpServer.listen(port, '0.0.0.0', () => {
    console.log(`Kagura Manga server running on http://0.0.0.0:${port}`);
    warmCatalogCaches();
    startCatalogRefreshScheduler();
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
