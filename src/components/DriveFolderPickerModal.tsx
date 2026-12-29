import { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowLeft, Check, Folder, FolderPlus, RefreshCw, X } from 'lucide-react';
import { createDriveFolder, listDriveFolder } from '../lib/drive';
import { useGamepadNavigation } from '../hooks/useGamepadNavigation';
import type { DriveBreadcrumb, DriveFileItem } from '../types';

interface DriveFolderPickerModalProps {
  open: boolean;
  accessToken: string;
  title: string;
  description: string;
  initialFolder?: DriveBreadcrumb | null;
  onCancel: () => void;
  onSelect: (folder: DriveBreadcrumb) => void;
  onAuthExpired: () => void;
}

export function DriveFolderPickerModal({
  open,
  accessToken,
  title,
  description,
  initialFolder,
  onCancel,
  onSelect,
  onAuthExpired,
}: DriveFolderPickerModalProps) {
  const [breadcrumbs, setBreadcrumbs] = useState<DriveBreadcrumb[]>([
    { id: 'root', name: 'My Drive' },
  ]);
  const [folders, setFolders] = useState<DriveFileItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [newFolderName, setNewFolderName] = useState('');
  const [creating, setCreating] = useState(false);

  const closeBtnRef = useRef<HTMLButtonElement | null>(null);
  const currentFolder = breadcrumbs[breadcrumbs.length - 1];

  useGamepadNavigation({
    enabled: open,
    scopeSelector: '#folder-picker-panel',
    onBack: () => {
      if (breadcrumbs.length > 1) {
        setBreadcrumbs((prev) => prev.slice(0, -1));
      } else {
        onCancel();
      }
    },
  });

  useEffect(() => {
    if (!open) return;
    const id = setTimeout(() => {
      if (closeBtnRef.current) {
        closeBtnRef.current.setAttribute('data-gp-focus', 'true');
        closeBtnRef.current.focus();
      }
    }, 30);
    return () => clearTimeout(id);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    setError(null);
    setNewFolderName('');
    setBreadcrumbs(
      initialFolder && initialFolder.id !== 'root'
        ? [{ id: 'root', name: 'My Drive' }, initialFolder]
        : [{ id: 'root', name: 'My Drive' }]
    );
  }, [open, initialFolder]);

  const loadFolders = useCallback(async () => {
    if (!open) return;
    setLoading(true);
    setError(null);
    try {
      const res = await listDriveFolder(accessToken, currentFolder.id);
      setFolders(res.files.filter((f) => f.isFolder));
    } catch (err: any) {
      if (err?.name === 'DriveAuthError') {
        onCancel();
        onAuthExpired();
        return;
      }
      setError(err?.message || 'Unable to list Google Drive folders.');
    } finally {
      setLoading(false);
    }
  }, [accessToken, currentFolder.id, onAuthExpired, onCancel, open]);

  useEffect(() => {
    void loadFolders();
  }, [loadFolders]);

  const handleCreateFolder = async () => {
    const trimmed = newFolderName.trim();
    if (!trimmed) return;
    setCreating(true);
    setError(null);
    try {
      const created = await createDriveFolder(accessToken, trimmed, currentFolder.id);
      setNewFolderName('');
      setBreadcrumbs((prev) => [...prev, { id: created.id, name: created.name }]);
    } catch (err: any) {
      if (err?.name === 'DriveAuthError') {
        onCancel();
        onAuthExpired();
        return;
      }
      setError(err?.message || 'Could not create folder in Google Drive.');
    } finally {
      setCreating(false);
    }
  };

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="folder-picker-title"
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.stopPropagation();
          onCancel();
        }
      }}
    >
      <div
        id="folder-picker-panel"
        className="w-full max-w-lg rounded-xl border border-white/20 bg-[#171C24] overflow-hidden flex flex-col max-h-[85vh]"
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-4 border-b border-white/10 px-5 py-4">
          <div>
            <h2 id="folder-picker-title" className="font-display text-lg font-bold text-white">
              {title}
            </h2>
            <p className="mt-1 text-xs text-slate-400">{description}</p>
          </div>
          <button
            ref={closeBtnRef}
            type="button"
            data-focusable="true"
            onClick={onCancel}
            aria-label="Close folder picker"
            className="rounded-lg border border-white/10 bg-[#1D232E] p-1.5 text-slate-400 hover:text-white shrink-0"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Breadcrumb bar */}
        <div className="flex items-center justify-between gap-2 border-b border-white/10 bg-[#11151B] px-5 py-2.5">
          <div className="flex flex-wrap items-center gap-1.5 text-xs min-w-0">
            {breadcrumbs.length > 1 && (
              <button
                type="button"
                data-focusable="true"
                onClick={() => setBreadcrumbs((prev) => prev.slice(0, -1))}
                className="mr-1 rounded border border-white/15 bg-[#1D232E] p-1 text-slate-300 hover:text-white"
                aria-label="Go up one folder"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
              </button>
            )}
            {breadcrumbs.map((bc, idx) => (
              <div key={bc.id} className="flex items-center gap-1.5">
                {idx > 0 && <span className="text-slate-600">/</span>}
                <button
                  type="button"
                  data-focusable="true"
                  onClick={() => setBreadcrumbs((prev) => prev.slice(0, idx + 1))}
                  className={`rounded px-1 py-0.5 font-medium ${
                    idx === breadcrumbs.length - 1
                      ? 'text-white'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {bc.name}
                </button>
              </div>
            ))}
          </div>

          <button
            type="button"
            data-focusable="true"
            onClick={() => void loadFolders()}
            aria-label="Refresh folder list"
            className="rounded border border-white/10 bg-[#1D232E] p-1.5 text-slate-300 hover:text-white shrink-0"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>

        {/* Folder List */}
        <div className="flex-1 overflow-y-auto divide-y divide-white/10 min-h-[200px]">
          {error && (
            <div className="m-4 rounded-lg border border-red-500/30 bg-red-500/10 px-3.5 py-2.5 text-xs text-red-300">
              {error}
            </div>
          )}

          {loading ? (
            <div className="p-8 text-center text-xs text-slate-400">
              Loading Google Drive folders...
            </div>
          ) : folders.length === 0 ? (
            <div className="p-8 text-center">
              <p className="text-sm text-slate-300">No subfolders inside &ldquo;{currentFolder.name}&rdquo;</p>
              <p className="mt-1 text-xs text-slate-500">
                You can select this folder below or create a new subfolder.
              </p>
            </div>
          ) : (
            folders.map((folder) => (
              <button
                key={folder.id}
                type="button"
                data-focusable="true"
                onClick={() => setBreadcrumbs((prev) => [...prev, { id: folder.id, name: folder.name }])}
                className="flex w-full items-center gap-3 px-5 py-3 text-left hover:bg-white/[0.04] transition-colors"
              >
                <Folder className="h-4 w-4 text-amber-400 shrink-0" />
                <span className="text-sm font-medium text-white truncate">{folder.name}</span>
              </button>
            ))
          )}
        </div>

        {/* Create new folder inside current directory */}
        <div className="border-t border-white/10 bg-[#141921] px-5 py-3 flex items-center gap-2">
          <input
            type="text"
            data-focusable="true"
            value={newFolderName}
            onChange={(e) => setNewFolderName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') void handleCreateFolder();
            }}
            placeholder="New subfolder name..."
            className="flex-1 rounded-lg border border-white/15 bg-[#11151B] px-3 py-1.5 text-xs text-white placeholder:text-slate-500"
          />
          <button
            type="button"
            data-focusable="true"
            disabled={creating || !newFolderName.trim()}
            onClick={() => void handleCreateFolder()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-[#1D232E] px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-[#252D3B] disabled:opacity-50 whitespace-nowrap"
          >
            <FolderPlus className="h-3.5 w-3.5" />
            {creating ? 'Creating...' : 'Create'}
          </button>
        </div>

        {/* Footer Actions */}
        <div className="flex items-center justify-end gap-2.5 border-t border-white/10 px-5 py-3.5">
          <button
            type="button"
            data-focusable="true"
            onClick={onCancel}
            className="rounded-lg border border-white/15 bg-[#1D232E] px-4 py-2 text-xs font-medium text-slate-300 hover:bg-[#252D3B]"
          >
            Cancel
          </button>
          <button
            type="button"
            data-focusable="true"
            disabled={currentFolder.id === 'root'}
            onClick={() => onSelect(currentFolder)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#107C10] px-4 py-2 text-xs font-semibold text-white hover:bg-[#169C16] disabled:opacity-40"
          >
            <Check className="h-3.5 w-3.5" />
            {currentFolder.id === 'root'
              ? 'Open a Folder First'
              : `Use "${currentFolder.name}"`}
          </button>
        </div>
      </div>
    </div>
  );
}
