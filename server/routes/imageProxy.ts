import { createHash } from 'node:crypto';
import net from 'node:net';
import { Readable } from 'node:stream';
import type { ReadableStream as WebReadableStream } from 'node:stream/web';
import type { Request, Response } from 'express';

const SAFE_RASTER_IMAGE_TYPES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'image/gif',
  'image/avif',
]);

const DEFAULT_ALLOWED_IMAGE_HOSTS =
  '2xstorage.com,mangakakalove.com,mangakakalot.gg,mangakakalot.tv,mkklcdnv6temp.com,mkklcdnv6.com,uploads.mangadex.org,mangadex.network,mangadex.org';

const MAX_PROXY_IMAGE_BYTES = 15 * 1024 * 1024; // 15 MB cap on proxied images
const MAX_PROXY_REDIRECTS = 2;
const MAX_COVER_CACHE_BYTES = 30 * 1024 * 1024;
const MAX_COVER_ITEM_BYTES = 250 * 1024;
const COVER_CACHE_TTL_MS = 60 * 60 * 1000;
const IMAGE_CACHE_CONTROL = 'public, max-age=86400, s-maxage=604800, immutable';

interface CachedCoverEntry {
  buf: Buffer;
  contentType: string;
  etag: string;
  expiresAt: number;
}

function isPrivateOrBlockedHost(hostname: string): boolean {
  const lower = hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (
    lower === 'localhost' ||
    lower.endsWith('.localhost') ||
    lower.endsWith('.local') ||
    lower.endsWith('.internal')
  ) {
    return true;
  }

  const ipVersion = net.isIP(lower);
  if (ipVersion === 4) {
    const parts = lower.split('.').map(Number);
    if (parts.length !== 4 || parts.some((n) => Number.isNaN(n))) return true;
    const [a, b] = parts;
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    return false;
  }

  if (ipVersion === 6) {
    if (lower === '::1' || lower === '::') return true;
    if (lower.startsWith('fc') || lower.startsWith('fd') || lower.startsWith('fe80:')) return true;
    if (lower.startsWith('::ffff:')) {
      const mapped = lower.slice('::ffff:'.length);
      return isPrivateOrBlockedHost(mapped);
    }
    return false;
  }

  return false;
}

function validateProxyTarget(rawUrl: string, allowedImageHosts: string[]): URL | null {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') return null;
    if (parsed.username || parsed.password) return null;
    if (parsed.port && parsed.port !== '443') return null;

    const hostname = parsed.hostname.toLowerCase();
    if (!hostname || isPrivateOrBlockedHost(hostname)) return null;

    const hostAllowed = allowedImageHosts.some(
      (host) => hostname === host || hostname.endsWith(`.${host}`)
    );
    return hostAllowed ? parsed : null;
  } catch {
    return null;
  }
}

function computeEtag(buf: Buffer): string {
  return `"${createHash('sha1').update(buf).digest('base64url').slice(0, 20)}"`;
}

function setImageSecurityHeaders(res: Response, contentType?: string) {
  if (contentType) {
    res.setHeader('Content-Type', contentType);
  }
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
  res.setHeader('Cache-Control', IMAGE_CACHE_CONTROL);
}

async function fetchValidatedImage(
  startUrl: URL,
  allowedImageHosts: string[]
): Promise<globalThis.Response | null> {
  let currentUrl = startUrl;
  for (let hop = 0; hop <= MAX_PROXY_REDIRECTS; hop++) {
    const hostname = currentUrl.hostname.toLowerCase();
    const isKakalotCdn =
      hostname.includes('2xstorage') ||
      hostname.includes('mangakakalove') ||
      hostname.includes('mangakakalot') ||
      hostname.includes('mkklcdn') ||
      hostname.includes('blazefast');

    const headers: Record<string, string> = {
      'User-Agent': isKakalotCdn
        ? 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36'
        : 'KaguraMangaReader/1.0',
      Accept: 'image/avif,image/webp,image/apng,image/png,image/jpeg,image/gif,*/*;q=0.5',
    };
    if (isKakalotCdn) {
      headers.Referer = 'https://www.mangakakalove.com/';
    }

    const upstream = await fetch(currentUrl.toString(), {
      headers,
      redirect: 'manual',
      signal: AbortSignal.timeout(15_000),
    });

    if (upstream.status >= 300 && upstream.status < 400) {
      const location = upstream.headers.get('location');
      if (!location || hop === MAX_PROXY_REDIRECTS) return null;
      const resolvedRedirect = new URL(location, currentUrl).toString();
      const validatedNext = validateProxyTarget(resolvedRedirect, allowedImageHosts);
      if (!validatedNext) return null;
      currentUrl = validatedNext;
      continue;
    }

    return upstream;
  }
  return null;
}

/**
 * Hardened image proxy handler with host allowlist, redirect re-validation,
 * raster-only MIME filtering, 15 MB size cap, bounded LRU caching, ETag/304,
 * and concurrent request deduplication.
 */
export function createImageProxyHandler() {
  const allowedImageHosts = (process.env.IMAGE_PROXY_ALLOWED_HOSTS || DEFAULT_ALLOWED_IMAGE_HOSTS)
    .split(',')
    .map((host) => host.trim().toLowerCase())
    .filter(Boolean);

  const coverCache = new Map<string, CachedCoverEntry>();
  const coverInFlight = new Map<string, Promise<CachedCoverEntry | null>>();
  let coverCacheBytes = 0;

  const getCachedCover = (url: string): CachedCoverEntry | null => {
    const hit = coverCache.get(url);
    if (!hit) return null;
    if (Date.now() > hit.expiresAt) {
      coverCache.delete(url);
      coverCacheBytes -= hit.buf.byteLength;
      return null;
    }
    coverCache.delete(url);
    coverCache.set(url, hit);
    return hit;
  };

  const setCachedCover = (
    url: string,
    buf: Buffer,
    contentType: string
  ): CachedCoverEntry | null => {
    if (buf.byteLength > MAX_COVER_ITEM_BYTES) return null;
    const prev = coverCache.get(url);
    if (prev) {
      coverCacheBytes -= prev.buf.byteLength;
      coverCache.delete(url);
    }
    while (coverCacheBytes + buf.byteLength > MAX_COVER_CACHE_BYTES && coverCache.size > 0) {
      const oldestKey = coverCache.keys().next().value;
      if (!oldestKey) break;
      const oldest = coverCache.get(oldestKey);
      if (oldest) coverCacheBytes -= oldest.buf.byteLength;
      coverCache.delete(oldestKey);
    }
    const entry: CachedCoverEntry = {
      buf,
      contentType,
      etag: computeEtag(buf),
      expiresAt: Date.now() + COVER_CACHE_TTL_MS,
    };
    coverCache.set(url, entry);
    coverCacheBytes += buf.byteLength;
    return entry;
  };

  const sendCachedCover = (req: Request, res: Response, entry: CachedCoverEntry) => {
    res.setHeader('ETag', entry.etag);
    setImageSecurityHeaders(res);
    if (req.headers['if-none-match'] === entry.etag) {
      return res.status(304).end();
    }
    res.setHeader('Content-Type', entry.contentType);
    return res.send(entry.buf);
  };

  const sendBufferedImage = (
    req: Request,
    res: Response,
    cacheKey: string,
    buf: Buffer,
    contentType: string,
    settleInFlight: (entry: CachedCoverEntry | null) => void
  ) => {
    const entry = setCachedCover(cacheKey, buf, contentType);
    settleInFlight(entry);
    if (entry) {
      return sendCachedCover(req, res, entry);
    }
    setImageSecurityHeaders(res, contentType);
    return res.send(buf);
  };

  return async (req: Request, res: Response) => {
    const target = typeof req.query.url === 'string' ? req.query.url.trim() : '';
    if (!target || target.length > 2048) {
      return res.status(400).send('Invalid image URL');
    }

    const initialParsed = validateProxyTarget(target, allowedImageHosts);
    if (!initialParsed) {
      return res.status(403).send('Image host is not allowed');
    }

    const cacheKey = initialParsed.toString();

    try {
      const cached = getCachedCover(cacheKey);
      if (cached) {
        return sendCachedCover(req, res, cached);
      }

      const existingInFlight = coverInFlight.get(cacheKey);
      if (existingInFlight) {
        const shared = await existingInFlight;
        if (shared) {
          return sendCachedCover(req, res, shared);
        }
      }

      let resolveInFlight: ((entry: CachedCoverEntry | null) => void) | null = null;
      let inFlightSettled = false;
      const settleInFlight = (entry: CachedCoverEntry | null) => {
        if (inFlightSettled) return;
        inFlightSettled = true;
        resolveInFlight?.(entry);
        coverInFlight.delete(cacheKey);
      };

      const inFlightPromise = new Promise<CachedCoverEntry | null>((resolve) => {
        resolveInFlight = resolve;
      });
      coverInFlight.set(cacheKey, inFlightPromise);

      let upstream: globalThis.Response | null;
      try {
        upstream = await fetchValidatedImage(initialParsed, allowedImageHosts);
      } catch (err) {
        settleInFlight(null);
        throw err;
      }

      if (!upstream) {
        settleInFlight(null);
        return res.status(403).send('Image redirect blocked');
      }

      if (!upstream.ok) {
        settleInFlight(null);
        return res.status(upstream.status).send('Failed to load image');
      }

      const rawContentType = (upstream.headers.get('content-type') || '')
        .split(';')[0]
        .trim()
        .toLowerCase();
      if (!SAFE_RASTER_IMAGE_TYPES.has(rawContentType)) {
        settleInFlight(null);
        return res.status(415).send('Unsupported image content type');
      }

      const contentLength = Number(upstream.headers.get('content-length') || '0');
      if (contentLength > MAX_PROXY_IMAGE_BYTES) {
        settleInFlight(null);
        return res.status(413).send('Image exceeds size limit');
      }

      if (contentLength > 0 && contentLength <= MAX_COVER_ITEM_BYTES) {
        try {
          const buf = Buffer.from(await upstream.arrayBuffer());
          return sendBufferedImage(req, res, cacheKey, buf, rawContentType, settleInFlight);
        } catch (err) {
          settleInFlight(null);
          throw err;
        }
      }

      if (contentLength > MAX_COVER_ITEM_BYTES && upstream.body) {
        settleInFlight(null);
        setImageSecurityHeaders(res, rawContentType);
        res.setHeader('Content-Length', String(contentLength));
        const nodeStream = Readable.fromWeb(upstream.body as unknown as WebReadableStream);
        let streamedBytes = 0;
        nodeStream.on('data', (chunk: Buffer) => {
          streamedBytes += chunk.byteLength;
          if (streamedBytes > MAX_PROXY_IMAGE_BYTES) {
            nodeStream.destroy(new Error('Image exceeds size limit'));
          }
        });
        nodeStream.on('error', () => {
          if (!res.headersSent) {
            res.status(502).send('Image stream error');
          } else {
            res.end();
          }
        });
        nodeStream.pipe(res);
        return;
      }

      if (upstream.body) {
        const reader = upstream.body.getReader();
        const buffered: Buffer[] = [];
        let totalBytes = 0;
        let overflowed = false;

        try {
          while (true) {
            const { value, done } = await reader.read();
            if (done) break;
            if (!value) continue;
            const chunk = Buffer.from(value);
            totalBytes += chunk.byteLength;

            if (totalBytes > MAX_PROXY_IMAGE_BYTES) {
              settleInFlight(null);
              void reader.cancel().catch(() => {});
              if (!res.headersSent) {
                return res.status(413).send('Image exceeds size limit');
              }
              return res.end();
            }

            if (!overflowed && totalBytes <= MAX_COVER_ITEM_BYTES) {
              buffered.push(chunk);
              continue;
            }

            if (!overflowed) {
              overflowed = true;
              settleInFlight(null);
              setImageSecurityHeaders(res, rawContentType);
              for (const b of buffered) {
                res.write(b);
              }
              buffered.length = 0;
            }

            res.write(chunk);
          }

          if (overflowed) {
            return res.end();
          }

          const buf = Buffer.concat(buffered, totalBytes);
          return sendBufferedImage(req, res, cacheKey, buf, rawContentType, settleInFlight);
        } catch (err) {
          settleInFlight(null);
          throw err;
        }
      }

      const buf = Buffer.from(await upstream.arrayBuffer());
      if (buf.byteLength > MAX_PROXY_IMAGE_BYTES) {
        settleInFlight(null);
        return res.status(413).send('Image exceeds size limit');
      }
      return sendBufferedImage(req, res, cacheKey, buf, rawContentType, settleInFlight);
    } catch (err) {
      coverInFlight.delete(cacheKey);
      console.error('Image proxy error:', err);
      if (!res.headersSent) {
        res.status(502).send('Image proxy error');
      }
    }
  };
}
