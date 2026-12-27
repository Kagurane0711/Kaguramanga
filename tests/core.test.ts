import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  cachedFetch,
  getCached,
  getCachedSlugMatch,
  setCached,
  setCachedSlugMatch,
} from '../server/services/mangahook/cache.ts';
import {
  assignLogicalPages,
  parseImageHeaderSize,
} from '../server/services/mangahook/imageMeta.ts';
import {
  UpstreamHttpError,
  cleanSynopsis,
  dedupeById,
  extractSlugFromHref,
  mergeChapterSources,
  normalizeTitle,
  parseChapterNumber,
  scoreTitleMatch,
  sortChaptersDesc,
  splitMisnumberedChapters,
  toProxyImageUrl,
} from '../server/services/mangahook/utils.ts';
import {
  sanitizeBlueprintImage,
  sanitizeBlueprintText,
  toSafeFirestoreId,
} from '../src/store/firebaseHelpers.ts';

const mkImg = (i: number) => ({ title: `Img ${i}`, image: `/img/${i}.webp` });

describe('imageMeta.assignLogicalPages', () => {
  it('keeps standard pages 1:1', () => {
    const res = assignLogicalPages(
      [mkImg(1), mkImg(2), mkImg(3)],
      [
        { width: 800, height: 1200 },
        { width: 800, height: 1200 },
        { width: 800, height: 1200 },
      ]
    );
    assert.equal(res.totalPages, 3);
    assert.deepEqual(
      res.images.map((i) => i.page),
      [1, 2, 3]
    );
  });

  it('groups exact 1500px slices with a same-width remainder into one logical page', () => {
    const res = assignLogicalPages(
      [mkImg(1), mkImg(2), mkImg(3), mkImg(4), mkImg(5)],
      [
        { width: 720, height: 1500 },
        { width: 720, height: 1500 },
        { width: 720, height: 600 },
        { width: 720, height: 1500 },
        { width: 720, height: 320 },
      ]
    );
    assert.equal(res.totalPages, 2);
    assert.deepEqual(
      res.images.map((i) => i.page),
      [1, 1, 1, 2, 2]
    );
  });

  it('leaves unterminated 1500px runs ungrouped', () => {
    const res = assignLogicalPages(
      [mkImg(1), mkImg(2), mkImg(3)],
      [
        { width: 800, height: 1500 },
        { width: 800, height: 1500 },
        { width: 800, height: 1500 },
      ]
    );
    assert.equal(res.totalPages, 3);
    assert.deepEqual(
      res.images.map((i) => i.page),
      [1, 2, 3]
    );
  });

  it('leaves over-long (> 12 slices) runs ungrouped even when terminated', () => {
    const imgs = Array.from({ length: 13 }, (_, idx) => mkImg(idx));
    const dims = Array.from({ length: 13 }, (_, idx) => ({
      width: 720,
      height: idx === 12 ? 400 : 1500,
    }));
    const res = assignLogicalPages(imgs, dims);
    assert.equal(res.totalPages, 13);
    assert.deepEqual(
      res.images.map((i) => i.page),
      Array.from({ length: 13 }, (_, idx) => idx + 1)
    );
  });

  it('parses PNG dimensions from header buffer', () => {
    const buf = Buffer.alloc(24);
    buf.write('\x89PNG\r\n\x1a\n', 0, 'binary');
    buf.writeUInt32BE(1080, 16);
    buf.writeUInt32BE(1500, 20);
    assert.deepEqual(parseImageHeaderSize(buf), { width: 1080, height: 1500 });
  });
});

describe('mangahook.cache LRU and deduplication', () => {
  it('promotes recently accessed keys so they survive eviction', () => {
    setCached('lru-test-0', 'keep-me', 60_000);
    setCached('lru-test-1', 'evict-me', 60_000);
    for (let i = 2; i < 300; i++) {
      setCached(`lru-test-${i}`, `val-${i}`, 60_000);
    }
    // Promote entry 0 to MRU before overflowing capacity (300)
    assert.equal(getCached('lru-test-0'), 'keep-me');
    setCached('lru-test-300', 'val-300', 60_000);
    assert.equal(getCached('lru-test-1'), null);
    assert.equal(getCached('lru-test-0'), 'keep-me');
    assert.equal(getCached('lru-test-300'), 'val-300');
  });

  it('deduplicates concurrent cachedFetch calls for the same key', async () => {
    let calls = 0;
    const loader = async () => {
      calls += 1;
      await new Promise((r) => setTimeout(r, 15));
      return { ok: true, n: calls };
    };
    const [a, b, c] = await Promise.all([
      cachedFetch('inflight-test-key', 10_000, 20_000, loader),
      cachedFetch('inflight-test-key', 10_000, 20_000, loader),
      cachedFetch('inflight-test-key', 10_000, 20_000, loader),
    ]);
    assert.equal(calls, 1);
    assert.deepEqual(a, b);
    assert.deepEqual(b, c);
  });

  it('caches null slug matches as cache hits', () => {
    setCachedSlugMatch('slug-miss-test', null);
    const result = getCachedSlugMatch('slug-miss-test');
    assert.equal(result.hit, true);
    assert.equal(result.value, null);
  });
});

describe('mangahook.utils chapter and title helpers', () => {
  it('parses decimal and integer chapter numbers', () => {
    assert.equal(parseChapterNumber('Chapter 12.5: Extra'), 12.5);
    assert.equal(parseChapterNumber('Ch. 4'), 4);
    assert.equal(parseChapterNumber('Oneshot'), null);
  });

  it('sorts chapters descending by numeric value', () => {
    const sorted = sortChaptersDesc([
      { id: 'c2', path: '/c2', name: 'Chapter 2', view: '—', createdAt: '—' },
      { id: 'c10', path: '/c10', name: 'Chapter 10', view: '—', createdAt: '—' },
      { id: 'c2.5', path: '/c2.5', name: 'Chapter 2.5', view: '—', createdAt: '—' },
    ]);
    assert.deepEqual(
      sorted.map((c) => c.id),
      ['c10', 'c2.5', 'c2']
    );
  });

  it('merges primary and fallback chapters without duplicating matching chapter numbers', () => {
    const merged = mergeChapterSources(
      [
        { id: 'ch-1', path: '/ch-1', name: 'Chapter 1', view: '10', createdAt: 'Jan 1' },
        { id: 'ch-2', path: '/ch-2', name: 'Chapter 2', view: '20', createdAt: 'Jan 2' },
      ],
      [
        { id: 'md-2', path: '/md-2', name: 'Chapter 2', view: '18p', createdAt: 'Jan 2' },
        { id: 'md-3', path: '/md-3', name: 'Chapter 3', view: '22p', createdAt: 'Jan 3' },
      ]
    );
    assert.deepEqual(
      merged.map((c) => c.id),
      ['md-3', 'ch-2', 'ch-1']
    );
  });

  it('dedupes by id, extracts slugs, scores titles, and proxies image URLs', () => {
    assert.deepEqual(
      dedupeById([{ id: 'a' }, { id: 'b' }, { id: 'a' }]),
      [{ id: 'a' }, { id: 'b' }]
    );
    assert.equal(extractSlugFromHref('https://example.com/manga/one-piece/'), 'one-piece');
    assert.equal(normalizeTitle('One Piece! (Colored)'), 'one piece colored');
    assert.ok(scoreTitleMatch('One Piece', ['One Piece']) >= 0.99);
    assert.equal(
      toProxyImageUrl('https://imgs-2.2xstorage.com/a/b.webp'),
      '/api/proxy/image?url=https%3A%2F%2Fimgs-2.2xstorage.com%2Fa%2Fb.webp'
    );
    assert.equal(
      toProxyImageUrl('/api/proxy/image?url=already'),
      '/api/proxy/image?url=already'
    );
  });

  it('preserves HTTP status on UpstreamHttpError', () => {
    const err = new UpstreamHttpError('Not found', 404);
    assert.ok(err instanceof Error);
    assert.equal(err.name, 'UpstreamHttpError');
    assert.equal(err.status, 404);
    assert.equal(err.message, 'Not found');
  });
});

describe('mangahook.utils splitMisnumberedChapters', () => {
  const mkCh = (id: string, name: string, createdAt: string) => ({
    id,
    path: `/ch/${id}`,
    name,
    view: '—',
    createdAt,
  });

  it('separates stale outlier chapters above MangaDex max chapter', () => {
    const chapters = [
      mkCh('c62', 'Chapter 62', 'May 12, 2026'),
      mkCh('c42', 'Chapter 42', 'May 12, 2026'),
      mkCh('c41', 'Chapter 41', 'May 12, 2026'),
      mkCh('c40', 'Chapter 40', 'Dec 26, 2026'),
      mkCh('c39', 'Chapter 39', 'Nov 26, 2026'),
    ];
    const res = splitMisnumberedChapters(chapters, 40);
    assert.deepEqual(res.chapterList.map((c) => c.id), ['c40', 'c39']);
    assert.deepEqual(res.misnumberedChapters.map((c) => c.id), ['c62', 'c42', 'c41']);
  });

  it('keeps genuinely newer chapters ahead of MangaDex', () => {
    const chapters = [
      mkCh('c41', 'Chapter 41', 'Dec 28, 2026'),
      mkCh('c40', 'Chapter 40', 'Dec 26, 2026'),
      mkCh('c39', 'Chapter 39', 'Nov 26, 2026'),
    ];
    const res = splitMisnumberedChapters(chapters, 40);
    assert.deepEqual(res.chapterList.map((c) => c.id), ['c41', 'c40', 'c39']);
    assert.deepEqual(res.misnumberedChapters, []);
  });

  it('separates stale outlier chapters on slug-only routes using lower integer anchors', () => {
    const chapters = [
      mkCh('c62', 'Chapter 62', 'May 12, 2026'),
      mkCh('c42', 'Chapter 42', 'May 12, 2026'),
      mkCh('c41', 'Chapter 41', 'May 12, 2026'),
      mkCh('c40', 'Chapter 40', 'Dec 26, 2026'),
      mkCh('c39', 'Chapter 39', 'Nov 26, 2026'),
      mkCh('c34', 'Chapter 34', 'May 12, 2026'),
    ];
    const res = splitMisnumberedChapters(chapters);
    assert.deepEqual(res.chapterList.map((c) => c.id), ['c40', 'c39', 'c34']);
    assert.deepEqual(res.misnumberedChapters.map((c) => c.id), ['c62', 'c42', 'c41']);
  });

  it('never flags decimal extras or mid-series re-uploads', () => {
    const chapters = [
      mkCh('c31-3', 'Chapter 31.3', 'Dec 21, 2026'),
      mkCh('c31-2', 'Chapter 31.2', 'Dec 15, 2026'),
      mkCh('c30-1', 'Chapter 30.1', 'Jul 14, 2026'),
      mkCh('c30', 'Chapter 30', 'Dec 5, 2026'),
      mkCh('c29', 'Chapter 29', 'Dec 5, 2026'),
    ];
    const res = splitMisnumberedChapters(chapters);
    assert.deepEqual(res.chapterList.map((c) => c.id), ['c31-3', 'c31-2', 'c30-1', 'c30', 'c29']);
    assert.deepEqual(res.misnumberedChapters, []);
  });
});

describe('mangahook.utils cleanSynopsis', () => {
  it('decodes HTML entities, strips tags, dividers, and empty Markdown links', () => {
    const raw =
      'Yukihira Souma&#039;s dream in his father&amp;#039;s restaurant. Can Souma survive? <br> ___<br> <b>Collaborator:</b> [Morisaki Yuki]()';
    assert.equal(
      cleanSynopsis(raw, { preserveNewlines: true }),
      "Yukihira Souma's dream in his father's restaurant. Can Souma survive?\n\nCollaborator: Morisaki Yuki"
    );
    assert.equal(
      cleanSynopsis(raw),
      "Yukihira Souma's dream in his father's restaurant. Can Souma survive? Collaborator: Morisaki Yuki"
    );
  });

  it('cleans MangaDex Markdown links, bold text, and inline divider rules', () => {
    const raw = 'Great series!  \n___\n**Collaborator:** [Morisaki Yuki](https://example.com)';
    assert.equal(
      cleanSynopsis(raw, { preserveNewlines: true }),
      'Great series!\n\nCollaborator: Morisaki Yuki'
    );
  });

  it('preserves literal < comparisons and hearts while stripping HTML tags', () => {
    assert.equal(cleanSynopsis('Rated <3 and < 10 <i>today</i>!'), 'Rated <3 and < 10 today!');
  });
});

describe('firebaseHelpers sanitizers', () => {
  it('sanitizes Firestore IDs and falls back when empty', () => {
    assert.equal(toSafeFirestoreId('manga/id:with spaces'), 'manga-id-with-spaces');
    assert.equal(toSafeFirestoreId('   '), 'item');
  });

  it('trims and truncates Blueprint text with fallback', () => {
    assert.equal(sanitizeBlueprintText('  hello  ', 4, 'fallback'), 'hell');
    assert.equal(sanitizeBlueprintText('   ', 10, 'Untitled'), 'Untitled');
  });

  it('allows only https URLs and /api/proxy/image paths for Blueprint images', () => {
    assert.equal(
      sanitizeBlueprintImage('https://example.com/cover.jpg'),
      'https://example.com/cover.jpg'
    );
    assert.equal(
      sanitizeBlueprintImage('/api/proxy/image?url=https%3A%2F%2Fexample.com%2Fa.png'),
      '/api/proxy/image?url=https%3A%2F%2Fexample.com%2Fa.png'
    );
    assert.equal(sanitizeBlueprintImage('javascript:alert(1)'), '');
    assert.equal(sanitizeBlueprintImage('http://insecure.example/a.png'), '');
    assert.equal(sanitizeBlueprintImage('https://example.com/' + 'a'.repeat(1100)), '');
  });
});
