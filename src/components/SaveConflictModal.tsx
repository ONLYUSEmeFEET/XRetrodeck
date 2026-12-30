import { useEffect, useRef } from 'react';
import { AlertTriangle, CloudDownload, CloudUpload, Download } from 'lucide-react';
import { formatBytes, formatDateTime, formatRelativeTime } from '../lib/cores';
import { useGamepadNavigation } from '../hooks/useGamepadNavigation';
import type { CachedSaveSummary } from '../types';
import type { SaveConflictResolution } from '../lib/profileSync';

interface SaveConflictModalProps {
  save: CachedSaveSummary | null;
  busy?: boolean;
  error?: string | null;
  onResolve: (resolution: SaveConflictResolution) => void;
  onCancel: () => void;
}

export function SaveConflictModal({
  save,
  busy = false,
  error = null,
  onResolve,
  onCancel,
}: SaveConflictModalProps) {
  const firstBtnRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (!save) return;
    firstBtnRef.current?.focus();
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy) {
        e.preventDefault();
        onCancel();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [busy, onCancel, save]);

  useGamepadNavigation({
    enabled: Boolean(save) && !busy,
    scopeSelector: '#xrd-save-conflict-modal',
    onBack: () => {
      if (!busy) onCancel();
    },
  });

  if (!save) return null;

  const cloudMs = save.remoteModifiedAt || save.syncedAt;

  return (
    <div
      id="xrd-save-conflict-modal"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby="save-conflict-title"
    >
      <div className="w-full max-w-xl rounded-xl border border-amber-400/35 bg-[#171C24] p-6 space-y-5">
        <div className="flex items-start gap-3">
          <AlertTriangle className="h-6 w-6 text-amber-400 shrink-0 mt-0.5" />
          <div>
            <h2 id="save-conflict-title" className="font-display text-lg font-bold text-white">
              Battery Save Conflict Detected
            </h2>
            <p className="mt-1 text-sm text-slate-300 leading-relaxed">
              Both this device and Google Drive have newer changes for{' '}
              <span className="font-semibold text-white">{save.romTitle}</span> ({save.name}).
              Choose which save to keep before continuing.
            </p>
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <div className="rounded-lg border border-white/10 bg-[#11151B] p-4 space-y-1">
            <div className="text-xs font-semibold text-amber-300">This Device (Local)</div>
            <div className="text-xs text-slate-200 font-mono-tabular">
              {formatRelativeTime(save.updatedAt)}
            </div>
            <div className="text-xs text-slate-400 font-mono-tabular">
              {formatDateTime(save.updatedAt)}
            </div>
            <div className="text-xs text-slate-400 font-mono-tabular">
              Size: {formatBytes(save.size)}
            </div>
          </div>

          <div className="rounded-lg border border-white/10 bg-[#11151B] p-4 space-y-1">
            <div className="text-xs font-semibold text-sky-300">Google Drive (Cloud)</div>
            <div className="text-xs text-slate-200 font-mono-tabular">
              {cloudMs ? formatRelativeTime(cloudMs) : 'Updated on another device'}
            </div>
            <div className="text-xs text-slate-400 font-mono-tabular">
              {cloudMs ? formatDateTime(cloudMs) : 'Timestamp pending'}
            </div>
            <div className="text-xs text-slate-400 font-mono-tabular">
              Size: {save.conflictRemoteSize ? formatBytes(save.conflictRemoteSize) : 'Stored in Drive'}
            </div>
          </div>
        </div>

        {error && (
          <div className="rounded-lg border border-red-500/30 bg-red-500/10 px-3.5 py-2.5 text-xs text-red-300">
            {error}
          </div>
        )}

        <div className="space-y-2.5">
          <button
            ref={firstBtnRef}
            type="button"
            data-focusable="true"
            disabled={busy}
            onClick={() => onResolve('use-cloud')}
            className="flex w-full items-center justify-center gap-2 rounded-lg bg-[#107C10] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#169C16] disabled:opacity-50"
          >
            <CloudDownload className="h-4 w-4" />
            {busy ? 'Resolving...' : 'Use Cloud Save (Replace Local)'}
          </button>

          <button
            type="button"
            data-focusable="true"
            disabled={busy}
            onClick={() => onResolve('keep-local')}
            className="flex w-full items-center justify-center gap-2 rounded-lg border border-amber-400/35 bg-amber-500/10 px-4 py-2.5 text-sm font-medium text-amber-200 hover:bg-amber-500/20 disabled:opacity-50"
          >
            <CloudUpload className="h-4 w-4" />
            Keep Local Save &amp; Upload to Drive
          </button>

          <button
            type="button"
            data-focusable="true"
            disabled={busy}
            onClick={() => onResolve('backup-and-use-cloud')}
            className="flex w-full items-center justify-center gap-2 rounded-lg border border-white/15 bg-[#1D232E] px-4 py-2.5 text-xs font-medium text-slate-200 hover:bg-[#252D3B] disabled:opacity-50"
          >
            <Download className="h-3.5 w-3.5" />
            Export Local Backup File, Then Use Cloud Save
          </button>

          <button
            type="button"
            data-focusable="true"
            disabled={busy}
            onClick={onCancel}
            className="w-full rounded-lg px-4 py-2 text-xs font-medium text-slate-400 hover:text-white disabled:opacity-50"
          >
            Cancel
          </button>
        </div>
      </div>
    </div>
  );
}
