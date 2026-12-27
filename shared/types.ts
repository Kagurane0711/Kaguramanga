export interface MangaListItem {
  id: string;
  image: string;
  title: string;
  chapter: string;
  view: string;
  description: string;
}

export interface MetaOption {
  id: string;
  type: string;
  name?: string;
  group?: 'all' | 'genre' | 'demographic' | 'theme' | 'format';
}

export interface MangaListMetaData {
  totalStories: number;
  totalPages: number;
  type: MetaOption[];
  state: MetaOption[];
  category: MetaOption[];
}

export interface MangaListResponse {
  mangaList: MangaListItem[];
  metaData: MangaListMetaData;
}

export interface MangaChapterItem {
  id: string;
  path: string;
  name: string;
  view: string;
  createdAt: string;
}

export interface AuthorOption {
  id?: string;
  name: string;
}

export interface MangaDetailResponse {
  id: string;
  imageUrl: string;
  name: string;
  author: string;
  authors?: AuthorOption[];
  status: string;
  updated: string;
  view: string;
  description: string;
  genres: string[];
  chapterList: MangaChapterItem[];
  misnumberedChapters?: MangaChapterItem[];
}

export interface ChapterIdOption {
  id: string;
  name: string;
}

export interface ChapterImageItem {
  title: string;
  image: string;
  width?: number;
  height?: number;
  page?: number;
}

export interface ChapterDetailResponse {
  title: string;
  currentChapter: string;
  mangaImage?: string;
  chapterListIds: ChapterIdOption[];
  images: ChapterImageItem[];
  totalPages?: number;
}

export interface SearchResponse {
  mangaList: MangaListItem[];
  metaData: {
    totalPages: number;
  };
}

export interface AuthorWorksResponse {
  author: AuthorOption;
  mangaList: MangaListItem[];
  metaData: {
    totalStories: number;
    totalPages: number;
  };
}

export interface AuthorSearchItem {
  id: string;
  name: string;
  worksCount?: number;
}

export interface AuthorSearchResponse {
  authors: AuthorSearchItem[];
  metaData: {
    total: number;
    totalPages: number;
  };
}
