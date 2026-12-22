import type { ChapterImageItem } from '../../types.ts';
import { BROWSER_UA, MANGAKAKALOT_BASE } from './constants.ts';

export interface ImageDimensions {
  width: number;
  height: number;
}

const SLICE_HEIGHT = 1500;
const MAX_SLICES_PER_PAGE = 10;
const PROBE_CONCURRENCY = 12;
const PROBE_TIMEOUT_MS = 2500;
const PROBE_DEADLINE_MS = 4000;
const MAX_HEADER_BYTES = 65_536;

const SLICED_MIRROR_SUFFIXES = [
  '2xstorage.com',
  'mangakakalove.com',
  'mangakakalot.com',
  'mkklcdn.com',
  'mkklcdnv6temp.com',
  'blazefast.co',
];

function isAllowedProbeUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') return false;
    if (parsed.username || parsed.password) return false;
    if (parsed.port && parsed.port !== '443') return false;
    const host = parsed.hostname.toLowerCase();
    return SLICED_MIRROR_SUFFIXES.some(
      (suffix) => host === suffix || host.endsWith(`.${suffix}`)
    );
  } catch {
    return false;
  }
}

export function parseImageHeaderSize(buf: Buffer): ImageDimensions | null {
  if (buf.length < 24) return null;

  // WebP (VP8X / VP8 / VP8L)
  if (buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP') {
    const chunk = buf.toString('ascii', 12, 16);
    if (chunk === 'VP8X' && buf.length >= 30) {
      const width = 1 + (buf[24] | (buf[25] << 8) | (buf[26] << 16));
      const height = 1 + (buf[27] | (buf[28] << 8) | (buf[29] << 16));
      return width > 0 && height > 0 ? { width, height } : null;
    }
    if (chunk === 'VP8 ' && buf.length >= 30) {
      const width = buf.readUInt16LE(26) & 0x3fff;
      const height = buf.readUInt16LE(28) & 0x3fff;
      return width > 0 && height > 0 ? { width, height } : null;
    }
    if (chunk === 'VP8L' && buf.length >= 25) {
      const b0 = buf[21];
      const b1 = buf[22];
      const b2 = buf[23];
      const b3 = buf[24];
      const width = 1 + (((b1 & 0x3f) << 8) | b0);
      const height = 1 + (((b3 & 0x0f) << 10) | (b2 << 2) | ((b1 & 0xc0) >> 6));
      return width > 0 && height > 0 ? { width, height } : null;
    }
    return null;
  }

  // PNG (IHDR chunk starts at byte 12)
  if (
    buf.length >= 24 &&
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47
  ) {
    const width = buf.readUInt32BE(16);
    const height = buf.readUInt32BE(20);
    return width > 0 && height > 0 ? { width, height } : null;
  }

  // JPEG (scan SOF0..SOF3 markers)
  if (buf.length >= 4 && buf[0] === 0xff && buf[1] === 0xd8) {
    let offset = 2;
    while (offset + 9 < buf.length) {
      if (buf[offset] !== 0xff) {
        offset += 1;
        continue;
      }
      const marker = buf[offset + 1];
      if (marker === 0xd8 || marker === 0xd9 || (marker >= 0xd0 && marker <= 0xd7)) {
        offset += 2;
        continue;
      }
      const length = buf.readUInt16BE(offset + 2);
      if (length < 2) return null;
      if (
        (marker >= 0xc0 && marker <= 0xc3) ||
        (marker >= 0xc5 && marker <= 0xc7) ||
        (marker >= 0xc9 && marker <= 0xcb) ||
        (marker >= 0xcd && marker <= 0xcf)
      ) {
        if (offset + 9 >= buf.length) return null;
        const height = buf.readUInt16BE(offset + 5);
        const width = buf.readUInt16BE(offset + 7);
        return width > 0 && height > 0 ? { width, height } : null;
      }
      offset += 2 + length;
    }
  }

  return null;
}

async function probeSingleImageSize(rawUrl: string): Promise<{ dim: ImageDimensions | null; blocked: boolean }> {
  if (!isAllowedProbeUrl(rawUrl)) {
    return { dim: null, blocked: false };
  }

  const res = await fetch(rawUrl, {
    headers: {
      Range: 'bytes=0-63',
      'User-Agent': BROWSER_UA,
      Referer: `${MANGAKAKALOT_BASE}/`,
    },
    redirect: 'manual',
    signal: AbortSignal.timeout(PROBE_TIMEOUT_MS),
  });

  if (res.status === 403 || res.status === 405 || res.status === 429 || res.status === 503) {
    void res.body?.cancel().catch(() => {});
    return { dim: null, blocked: true };
  }
  if (!res.ok) {
    void res.body?.cancel().catch(() => {});
    return { dim: null, blocked: false };
  }

  const reader = res.body?.getReader();
  if (!reader) return { dim: null, blocked: false };

  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (total < MAX_HEADER_BYTES) {
      const { value, done } = await reader.read();
      if (done || !value) break;
      chunks.push(value);
      total += value.byteLength;
      const merged = Buffer.concat(chunks, total);
      const parsed = parseImageHeaderSize(merged);
      if (parsed) {
        return { dim: parsed, blocked: false };
      }
      // WebP/PNG headers always fit in the first 32 bytes; don't read further if already past 64 bytes for non-JPEG
      if (total >= 64 && !(merged[0] === 0xff && merged[1] === 0xd8)) {
        return { dim: null, blocked: false };
      }
    }
  } finally {
    void reader.cancel().catch(() => {});
  }

  return { dim: parseImageHeaderSize(Buffer.concat(chunks, total)), blocked: false };
}

/**
 * Group consecutive vertical slices produced by 2xstorage (exact 1500px chunks
 * followed by a same-width remainder chunk < 1500px) into logical page numbers.
 * Runs of 1500px chunks without a terminating remainder are left ungrouped so
 * natural 1500px-tall manga pages are never collapsed together.
 */
export function assignLogicalPages(
  images: ChapterImageItem[],
  dims: Array<ImageDimensions | null>
): { images: ChapterImageItem[]; totalPages: number } {
  const pageNumbers = new Array<number>(images.length);
  let pageNum = 0;
  let i = 0;

  while (i < images.length) {
    const first = dims[i];

    if (first && first.height === SLICE_HEIGHT) {
      let j = i;
      while (
        j + 1 < images.length &&
        dims[j]?.height === SLICE_HEIGHT &&
        dims[j + 1]?.width === first.width
      ) {
        j += 1;
        if ((dims[j]?.height ?? 0) < SLICE_HEIGHT) break;
      }

      const runLen = j - i + 1;
      const tail = dims[j];
      const isTerminated = Boolean(tail && tail.height > 0 && tail.height < SLICE_HEIGHT);

      if (j > i && isTerminated && runLen <= MAX_SLICES_PER_PAGE) {
        pageNum += 1;
        for (let k = i; k <= j; k++) {
          pageNumbers[k] = pageNum;
        }
        i = j + 1;
        continue;
      }

      // Over-long or unterminated run of exact 1500px chunks: leave every item 1:1
      if (j > i) {
        for (let k = i; k <= j; k++) {
          pageNum += 1;
          pageNumbers[k] = pageNum;
        }
        i = j + 1;
        continue;
      }
    }

    pageNum += 1;
    pageNumbers[i] = pageNum;
    i += 1;
  }

  const annotated = images.map((img, idx) => {
    const dim = dims[idx];
    return dim
      ? { ...img, width: dim.width, height: dim.height, page: pageNumbers[idx] }
      : { ...img, page: pageNumbers[idx] };
  });

  return {
    images: annotated,
    totalPages: pageNum,
  };
}

export async function annotateChapterPages(
  rawUrls: string[],
  images: ChapterImageItem[]
): Promise<{ images: ChapterImageItem[]; totalPages: number }> {
  if (images.length === 0 || rawUrls.length !== images.length) {
    return {
      images: images.map((img, idx) => ({ ...img, page: idx + 1 })),
      totalPages: images.length,
    };
  }

  const dims = new Array<ImageDimensions | null>(images.length).fill(null);
  const deadline = Date.now() + PROBE_DEADLINE_MS;
  let cursor = 0;
  let consecutiveBlocks = 0;
  let abortProbing = false;

  const workers = Array.from({ length: Math.min(PROBE_CONCURRENCY, rawUrls.length) }, async () => {
    while (!abortProbing && cursor < rawUrls.length && Date.now() < deadline) {
      const idx = cursor++;
      try {
        const result = await probeSingleImageSize(rawUrls[idx]);
        if (result.blocked) {
          consecutiveBlocks += 1;
          if (consecutiveBlocks >= 3) {
            abortProbing = true;
          }
          continue;
        }
        consecutiveBlocks = 0;
        dims[idx] = result.dim;
      } catch {
        // Ignore probe failures and keep 1:1 numbering for this image
      }
    }
  });

  await Promise.all(workers);
  return assignLogicalPages(images, dims);
}
