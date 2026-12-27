import express from 'express';
import type { Request, Response } from 'express';
import { createRateLimiter } from '../middleware/rateLimit.ts';
import {
  GENRE_OPTIONS,
  fetchAuthorWorks,
  fetchChapterDetail,
  fetchDailyFeaturedSeries,
  fetchMangaDetail,
  fetchMangaList,
  searchAuthors,
  searchManga,
} from '../services/mangahook.ts';
import { createImageProxyHandler } from './imageProxy.ts';
import { UpstreamHttpError } from '../services/mangahook/utils.ts';

function sanitizeText(raw: unknown, maxLen: number): string {
  if (typeof raw !== 'string') return '';
  return raw.trim().slice(0, maxLen);
}

function createCatalogListHandler(origin: 'manga' | 'manhwa') {
  const routeName = origin === 'manhwa' ? '/api/manhwaList' : '/api/mangaList';
  return async (req: Request, res: Response) => {
    try {
      const page = Number(req.query.page ?? 1);
      const type = typeof req.query.type === 'string' ? req.query.type.slice(0, 32) : 'latest';
      const state = typeof req.query.state === 'string' ? req.query.state.slice(0, 32) : 'all';
      const category =
        typeof req.query.category === 'string' ? req.query.category.slice(0, 64) : 'all';

      const data = await fetchMangaList({ page, type, state, category, origin });
      res.setHeader(
        'Cache-Control',
        'public, max-age=30, s-maxage=60, stale-while-revalidate=300'
      );
      res.json(data);
    } catch (err) {
      console.error(`GET ${routeName} error:`, err);
      res.status(502).json({
        message: `Unable to load ${origin} catalog right now. Please try again.`,
      });
    }
  };
}

export function createApiRouter() {
  const router = express.Router();
  const searchRateLimit = createRateLimiter({ windowMs: 60_000, max: 60 });

  router.get('/health', (_req: Request, res: Response) => {
    res.json({ status: 'ok' });
  });

  router.get('/genres', (_req: Request, res: Response) => {
    res.setHeader(
      'Cache-Control',
      'public, max-age=86400, s-maxage=86400, stale-while-revalidate=604800'
    );
    res.json({ genres: GENRE_OPTIONS });
  });

  router.get('/featured', async (req: Request, res: Response) => {
    try {
      const origin = req.query.origin === 'manhwa' ? 'manhwa' : 'manga';
      const data = await fetchDailyFeaturedSeries(origin);
      res.setHeader(
        'Cache-Control',
        'public, max-age=120, s-maxage=300, stale-while-revalidate=900'
      );
      res.json(data);
    } catch (err) {
      console.error('GET /api/featured error:', err);
      res.status(502).json({ message: 'Unable to load daily featured series right now.' });
    }
  });

  router.get('/mangaList', createCatalogListHandler('manga'));
  router.get('/manhwaList', createCatalogListHandler('manhwa'));

  router.get('/manga/:id', async (req: Request, res: Response) => {
    try {
      const id = sanitizeText(req.params.id, 180);
      if (!id) {
        return res.status(400).json({ message: 'Invalid series identifier.' });
      }
      const wantsRefresh = req.query.refresh === '1' || req.query.refresh === 'true';
      const data = await fetchMangaDetail(id, { bypassCache: wantsRefresh });
      res.setHeader(
        'Cache-Control',
        wantsRefresh
          ? 'no-store'
          : 'public, max-age=30, s-maxage=60, stale-while-revalidate=300'
      );
      res.json(data);
    } catch (err) {
      if (err instanceof UpstreamHttpError && err.status === 404) {
        return res.status(404).json({ message: 'Series not found.' });
      }
      console.error('GET /api/manga/:id error:', err);
      res.status(502).json({ message: 'Unable to load series details right now. Please try again.' });
    }
  });

  router.get('/manga/:id/:ch', async (req: Request, res: Response) => {
    try {
      const id = sanitizeText(req.params.id, 180);
      const ch = sanitizeText(req.params.ch, 180);
      if (!id || !ch) {
        return res.status(400).json({ message: 'Invalid chapter identifier.' });
      }
      const data = await fetchChapterDetail(id, ch);
      res.setHeader(
        'Cache-Control',
        'public, max-age=60, s-maxage=300, stale-while-revalidate=1800'
      );
      res.json(data);
    } catch (err) {
      if (err instanceof UpstreamHttpError && err.status === 404) {
        return res.status(404).json({ message: 'Chapter not found.' });
      }
      console.error('GET /api/manga/:id/:ch error:', err);
      res.status(502).json({ message: 'Unable to load chapter pages right now. Please try again.' });
    }
  });

  router.get('/search/:query', searchRateLimit, async (req: Request, res: Response) => {
    try {
      const query = sanitizeText(req.params.query, 120);
      const page = Number(req.query.page ?? 1);
      const data = await searchManga(query, page);
      res.setHeader(
        'Cache-Control',
        'public, max-age=60, s-maxage=300, stale-while-revalidate=1800'
      );
      res.json(data);
    } catch (err) {
      console.error('GET /api/search/:query error:', err);
      res.status(502).json({ message: 'Search is temporarily unavailable. Please try again.' });
    }
  });

  router.get('/author/search', searchRateLimit, async (req: Request, res: Response) => {
    try {
      const q = sanitizeText(req.query.q, 120);
      const page = Number(req.query.page ?? 1);
      const limit = req.query.limit !== undefined ? Number(req.query.limit) : undefined;
      if (!q) {
        return res.json({ authors: [], metaData: { total: 0, totalPages: 1 } });
      }
      const data = await searchAuthors(q, page, limit);
      res.setHeader(
        'Cache-Control',
        'public, max-age=60, s-maxage=300, stale-while-revalidate=1800'
      );
      res.json(data);
    } catch (err) {
      console.error('GET /api/author/search error:', err);
      res.status(502).json({ message: 'Author search is temporarily unavailable. Please try again.' });
    }
  });

  router.get('/author', searchRateLimit, async (req: Request, res: Response) => {
    try {
      const name = sanitizeText(req.query.name, 120);
      const id = sanitizeText(req.query.id, 64);
      const page = Number(req.query.page ?? 1);
      if (!name && !id) {
        return res.status(400).json({ message: 'Author name or ID is required.' });
      }
      const data = await fetchAuthorWorks({ name, id, page });
      res.setHeader(
        'Cache-Control',
        'public, max-age=60, s-maxage=300, stale-while-revalidate=1800'
      );
      res.json(data);
    } catch (err) {
      console.error('GET /api/author error:', err);
      res.status(502).json({ message: 'Unable to load author works right now. Please try again.' });
    }
  });

  router.get('/proxy/image', createImageProxyHandler());

  router.use((_req: Request, res: Response) => {
    res.status(404).json({ message: 'API route not found.' });
  });

  return router;
}
