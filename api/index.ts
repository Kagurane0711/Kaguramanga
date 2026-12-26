import express from 'express';
import { configureExpressApp } from '../server/middleware/appSetup.ts';
import { createApiRouter } from '../server/routes/api.ts';

const app = express();

configureExpressApp(app, { trustProxy: 1 });

app.get('/api', (_req, res) => {
  res.json({ ok: true, service: 'Kagura Manga API' });
});

app.use('/api', createApiRouter());

export default app;
