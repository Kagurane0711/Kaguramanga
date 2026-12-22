import type { MetaOption } from '../../types.ts';

export const MANGAKAKALOT_BASE = (
  process.env.MANGAKAKALOT_BASE_URL?.trim() || 'https://www.mangakakalove.com'
).replace(/\/+$/, '');

export const BROWSER_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';

export const MANGADEX_API_BASE = 'https://api.mangadex.org';
export const MANGADEX_MAX_WINDOW = 10_000;
export const DEMOGRAPHIC_SLUGS = new Set(['shounen', 'seinen', 'shoujo', 'josei']);
export const DEMOGRAPHIC_BUCKETS = ['shounen', 'seinen', 'shoujo', 'josei', 'none'] as const;

export const GENRE_OPTIONS: MetaOption[] = [
  { id: 'all', type: 'All', name: 'All', group: 'all' },
  // Core Genres (27)
  { id: 'action', type: 'Action', name: 'Action', group: 'genre' },
  { id: 'adventure', type: 'Adventure', name: 'Adventure', group: 'genre' },
  { id: 'boys-love', type: "Boys' Love", name: "Boys' Love", group: 'genre' },
  { id: 'comedy', type: 'Comedy', name: 'Comedy', group: 'genre' },
  { id: 'crime', type: 'Crime', name: 'Crime', group: 'genre' },
  { id: 'drama', type: 'Drama', name: 'Drama', group: 'genre' },
  { id: 'ecchi', type: 'Ecchi', name: 'Ecchi', group: 'genre' },
  { id: 'fantasy', type: 'Fantasy', name: 'Fantasy', group: 'genre' },
  { id: 'girls-love', type: "Girls' Love", name: "Girls' Love", group: 'genre' },
  { id: 'historical', type: 'Historical', name: 'Historical', group: 'genre' },
  { id: 'horror', type: 'Horror', name: 'Horror', group: 'genre' },
  { id: 'isekai', type: 'Isekai', name: 'Isekai', group: 'genre' },
  { id: 'magical-girls', type: 'Magical Girls', name: 'Magical Girls', group: 'genre' },
  { id: 'mature', type: 'Mature', name: 'Mature', group: 'genre' },
  { id: 'mecha', type: 'Mecha', name: 'Mecha', group: 'genre' },
  { id: 'medical', type: 'Medical', name: 'Medical', group: 'genre' },
  { id: 'mystery', type: 'Mystery', name: 'Mystery', group: 'genre' },
  { id: 'philosophical', type: 'Philosophical', name: 'Philosophical', group: 'genre' },
  { id: 'psychological', type: 'Psychological', name: 'Psychological', group: 'genre' },
  { id: 'romance', type: 'Romance', name: 'Romance', group: 'genre' },
  { id: 'sci-fi', type: 'Sci-Fi', name: 'Sci-Fi', group: 'genre' },
  { id: 'slice-of-life', type: 'Slice of Life', name: 'Slice of Life', group: 'genre' },
  { id: 'sports', type: 'Sports', name: 'Sports', group: 'genre' },
  { id: 'superhero', type: 'Superhero', name: 'Superhero', group: 'genre' },
  { id: 'thriller', type: 'Thriller', name: 'Thriller', group: 'genre' },
  { id: 'tragedy', type: 'Tragedy', name: 'Tragedy', group: 'genre' },
  { id: 'wuxia', type: 'Wuxia', name: 'Wuxia', group: 'genre' },
  // Demographics (4)
  { id: 'shounen', type: 'Shounen', name: 'Shounen', group: 'demographic' },
  { id: 'seinen', type: 'Seinen', name: 'Seinen', group: 'demographic' },
  { id: 'shoujo', type: 'Shoujo', name: 'Shoujo', group: 'demographic' },
  { id: 'josei', type: 'Josei', name: 'Josei', group: 'demographic' },
  // Themes (36)
  { id: 'aliens', type: 'Aliens', name: 'Aliens', group: 'theme' },
  { id: 'animals', type: 'Animals', name: 'Animals', group: 'theme' },
  { id: 'cooking', type: 'Cooking', name: 'Cooking', group: 'theme' },
  { id: 'crossdressing', type: 'Crossdressing', name: 'Crossdressing', group: 'theme' },
  { id: 'delinquents', type: 'Delinquents', name: 'Delinquents', group: 'theme' },
  { id: 'demons', type: 'Demons', name: 'Demons', group: 'theme' },
  { id: 'genderswap', type: 'Genderswap', name: 'Genderswap', group: 'theme' },
  { id: 'ghosts', type: 'Ghosts', name: 'Ghosts', group: 'theme' },
  { id: 'gore', type: 'Gore', name: 'Gore', group: 'theme' },
  { id: 'gyaru', type: 'Gyaru', name: 'Gyaru', group: 'theme' },
  { id: 'harem', type: 'Harem', name: 'Harem', group: 'theme' },
  { id: 'mafia', type: 'Mafia', name: 'Mafia', group: 'theme' },
  { id: 'magic', type: 'Magic', name: 'Magic', group: 'theme' },
  { id: 'mahjong', type: 'Mahjong', name: 'Mahjong', group: 'theme' },
  { id: 'martial-arts', type: 'Martial Arts', name: 'Martial Arts', group: 'theme' },
  { id: 'military', type: 'Military', name: 'Military', group: 'theme' },
  { id: 'monster-girls', type: 'Monster Girls', name: 'Monster Girls', group: 'theme' },
  { id: 'monsters', type: 'Monsters', name: 'Monsters', group: 'theme' },
  { id: 'music', type: 'Music', name: 'Music', group: 'theme' },
  { id: 'ninja', type: 'Ninja', name: 'Ninja', group: 'theme' },
  { id: 'office-workers', type: 'Office Workers', name: 'Office Workers', group: 'theme' },
  { id: 'police', type: 'Police', name: 'Police', group: 'theme' },
  { id: 'post-apocalyptic', type: 'Post-Apocalyptic', name: 'Post-Apocalyptic', group: 'theme' },
  { id: 'reincarnation', type: 'Reincarnation', name: 'Reincarnation', group: 'theme' },
  { id: 'reverse-harem', type: 'Reverse Harem', name: 'Reverse Harem', group: 'theme' },
  { id: 'samurai', type: 'Samurai', name: 'Samurai', group: 'theme' },
  { id: 'school-life', type: 'School Life', name: 'School Life', group: 'theme' },
  { id: 'supernatural', type: 'Supernatural', name: 'Supernatural', group: 'theme' },
  { id: 'survival', type: 'Survival', name: 'Survival', group: 'theme' },
  { id: 'time-travel', type: 'Time Travel', name: 'Time Travel', group: 'theme' },
  { id: 'traditional-games', type: 'Traditional Games', name: 'Traditional Games', group: 'theme' },
  { id: 'vampires', type: 'Vampires', name: 'Vampires', group: 'theme' },
  { id: 'video-games', type: 'Video Games', name: 'Video Games', group: 'theme' },
  { id: 'villainess', type: 'Villainess', name: 'Villainess', group: 'theme' },
  { id: 'virtual-reality', type: 'Virtual Reality', name: 'Virtual Reality', group: 'theme' },
  { id: 'zombies', type: 'Zombies', name: 'Zombies', group: 'theme' },
  // Formats (12)
  { id: '4-koma', type: '4-Koma', name: '4-Koma', group: 'format' },
  { id: 'adaptation', type: 'Adaptation', name: 'Adaptation', group: 'format' },
  { id: 'anthology', type: 'Anthology', name: 'Anthology', group: 'format' },
  { id: 'award-winning', type: 'Award Winning', name: 'Award Winning', group: 'format' },
  { id: 'doujinshi', type: 'Doujinshi', name: 'Doujinshi', group: 'format' },
  { id: 'fan-colored', type: 'Fan Colored', name: 'Fan Colored', group: 'format' },
  { id: 'full-color', type: 'Full Color', name: 'Full Color', group: 'format' },
  { id: 'long-strip', type: 'Long Strip', name: 'Long Strip', group: 'format' },
  { id: 'official-colored', type: 'Official Colored', name: 'Official Colored', group: 'format' },
  { id: 'oneshot', type: 'Oneshot', name: 'Oneshot', group: 'format' },
  { id: 'self-published', type: 'Self-Published', name: 'Self-Published', group: 'format' },
  { id: 'web-comic', type: 'Web Comic', name: 'Web Comic', group: 'format' },
];

export const CATEGORY_ALIASES: Record<string, string> = {
  'one-shot': 'oneshot',
  'gender-bender': 'genderswap',
  'sci fi': 'sci-fi',
  'shounen-ai': 'boys-love',
  'shoujo-ai': 'girls-love',
  'yaoi': 'boys-love',
  'bl': 'boys-love',
  'yuri': 'girls-love',
  'gl': 'girls-love',
  'webtoons': 'long-strip',
};

export function resolveCategorySlug(category: string): string {
  const clean = category.trim().toLowerCase();
  if (!clean || clean === 'all' || clean === 'none') return 'all';
  const normalized = clean
    .replace(/['’`]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
  if (CATEGORY_ALIASES[clean]) return CATEGORY_ALIASES[clean];
  if (CATEGORY_ALIASES[normalized]) return CATEGORY_ALIASES[normalized];
  const match = GENRE_OPTIONS.find(
    (g) => g.id.toLowerCase() === normalized || (g.name || '').toLowerCase() === clean
  );
  if (match) return match.id;
  return normalized;
}
