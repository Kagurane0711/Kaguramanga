import { create } from 'zustand';
import { readStorageString, writeStorageString } from '../lib/storage.ts';

export type CatalogBrand = 'manga' | 'manhwa';

interface CatalogBrandStore {
  brand: CatalogBrand;
  setBrand: (brand: CatalogBrand) => void;
}

const STORAGE_KEY = 'polin_catalog_brand';

function readInitialBrand(): CatalogBrand {
  if (typeof window === 'undefined') return 'manga';
  if (window.location.pathname.startsWith('/manhwa')) return 'manhwa';
  const saved = readStorageString(STORAGE_KEY);
  if (saved === 'manga' || saved === 'manhwa') return saved;
  return 'manga';
}

const useCatalogBrand = create<CatalogBrandStore>((set) => ({
  brand: readInitialBrand(),
  setBrand: (brand) => {
    writeStorageString(STORAGE_KEY, brand);
    set({ brand });
  },
}));

export default useCatalogBrand;
