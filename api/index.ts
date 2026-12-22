import compression from 'compression';
import express from 'express';
import { applySecurityMiddleware } from '../server/middleware/security.ts';
import { createApiRouter } from '../server/routes/api.ts';

const app = express();

app.set('trust proxy', 1);
app.disable('x-powered-by');
app.use(compression({ threshold: 1024 }));
app.use(express.json({ limit: '100kb' }));
app.use(express.urlencoded({ extended: true, limit: '100kb' }));

applySecurityMiddleware(app);

app.get('/api', (_req, res) => {
  res.json({ ok: true, service: 'Kagura Manga API' });
});

app.use('/api', createApiRouter());

export default app;
