export type {
  AuthorOption,
  AuthorSearchItem,
  AuthorSearchResponse,
  AuthorWorksResponse,
  ChapterDetailResponse,
  ChapterIdOption,
  ChapterImageItem,
  MangaChapterItem,
  MangaDetailResponse,
  MangaListItem,
  MangaListMetaData,
  MangaListResponse,
  MetaOption,
  SearchResponse,
} from '../../shared/types.ts';

export interface User {
  id: string;
  email: string;
  given_name: string;
  family_name: string;
  photoUrl?: string;
}

export interface MangaBookmark {
  user_id?: string;
  manga_id: string;
  title: string;
  image: string;
  latest_chapter: string;
  created_at: string;
}

export interface ReadingHistoryItem {
  user_id?: string;
  manga_id: string;
  manga_title: string;
  manga_image: string;
  chapter_id: string;
  chapter_name: string;
  page_index: number;
  updated_at: string;
}
