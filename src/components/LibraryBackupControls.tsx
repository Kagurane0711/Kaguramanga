import { useRef } from 'react';
import { Download, Upload } from 'lucide-react';
import { toast } from 'react-toastify';
import useReaderPrefs from '../store/readerPrefs.ts';
import useUsers from '../store/users.ts';

export default function LibraryBackupControls() {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const { bookmarks, history, importGuestLibrary } = useUsers();
  const { shelves, readChapters, importLibraryPrefs } = useReaderPrefs();

  const handleExportBackup = () => {
    const payload = {
      version: 1,
      exportedAt: new Date().toISOString(),
      bookmarks,
      history,
      shelves,
      readChapters,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `kagura-library-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    toast.success('Library backup downloaded.');
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) {
      toast.error('Backup file is too large (max 2 MB).');
      return;
    }
    try {
      const parsed: unknown = JSON.parse(await file.text());
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        toast.error('Invalid library backup format.');
        return;
      }
      const data = parsed as Record<string, unknown>;
      importLibraryPrefs({
        shelves:
          data.shelves && typeof data.shelves === 'object' && !Array.isArray(data.shelves)
            ? (data.shelves as Record<string, unknown>)
            : undefined,
        readChapters:
          data.readChapters &&
          typeof data.readChapters === 'object' &&
          !Array.isArray(data.readChapters)
            ? (data.readChapters as Record<string, unknown>)
            : undefined,
      });
      const result = importGuestLibrary({
        bookmarks: Array.isArray(data.bookmarks) ? data.bookmarks : undefined,
        history: Array.isArray(data.history) ? data.history : undefined,
      });
      if (result.skippedRemote) {
        toast.info('Imported local shelves and read chapters. Synced account items were kept.');
      } else {
        toast.success(
          `Imported ${result.bookmarksAdded} saved series and ${result.historyAdded} history entries.`
        );
      }
    } catch {
      toast.error('Could not read backup JSON file.');
    }
  };

  return (
    <>
      <input
        ref={fileInputRef}
        type="file"
        accept="application/json,.json"
        onChange={(e) => void handleImportFile(e)}
        className="hidden"
        aria-hidden="true"
      />
      <button
        type="button"
        onClick={handleExportBackup}
        className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-zinc-700 dark:text-zinc-200 bg-white dark:bg-zinc-900 amoled:bg-black border border-zinc-300 dark:border-zinc-700 amoled:border-zinc-800 hover:border-zinc-950 dark:hover:border-zinc-400 rounded-lg whitespace-nowrap transition-colors cursor-pointer"
      >
        <Download className="w-3.5 h-3.5" aria-hidden="true" />
        <span>Export</span>
      </button>
      <button
        type="button"
        onClick={() => fileInputRef.current?.click()}
        className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-zinc-700 dark:text-zinc-200 bg-white dark:bg-zinc-900 amoled:bg-black border border-zinc-300 dark:border-zinc-700 amoled:border-zinc-800 hover:border-zinc-950 dark:hover:border-zinc-400 rounded-lg whitespace-nowrap transition-colors cursor-pointer"
      >
        <Upload className="w-3.5 h-3.5" aria-hidden="true" />
        <span>Import</span>
      </button>
    </>
  );
}
