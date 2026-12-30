import { Cloud, CloudOff } from 'lucide-react';
import type { AppTab } from '../types';

interface TopBarProps {
  activeTab: AppTab;
  isDriveConnected: boolean;
  isReconnecting?: boolean;
  conflictCount?: number;
  onSelectTab: (tab: AppTab) => void;
  onReconnectDrive: () => void;
  onSignOut: () => void;
}

const NAV_ITEMS: { id: AppTab; label: string }[] = [
  { id: 'library', label: 'Library' },
  { id: 'drive', label: 'Drive' },
  { id: 'saves', label: 'Saves' },
  { id: 'achievements', label: 'Achievements' },
  { id: 'settings', label: 'Settings' },
];

export function TopBar({
  activeTab,
  isDriveConnected,
  isReconnecting = false,
  conflictCount = 0,
  onSelectTab,
  onReconnectDrive,
  onSignOut,
}: TopBarProps) {
  return (
    <header className="sticky top-0 z-30 border-b border-white/10 bg-[#0D1014]">
      <div className="mx-auto flex max-w-[1440px] items-center justify-between gap-4 lg:gap-6 px-6 lg:px-10 py-3.5">
        <a
          href="#library"
          onClick={(e) => {
            e.preventDefault();
            onSelectTab('library');
          }}
          className="font-display text-lg font-bold tracking-tight text-white whitespace-nowrap shrink-0"
        >
          XRetroDeck
        </a>

        <nav
          aria-label="Primary"
          className="no-scrollbar flex items-center gap-5 lg:gap-7 overflow-x-auto"
        >
          {NAV_ITEMS.map((item) => {
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                data-focusable="true"
                onClick={() => onSelectTab(item.id)}
                className={`relative py-1.5 text-sm font-medium transition-colors whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 ${
                  active ? 'text-white' : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {item.label}
                {item.id === 'saves' && conflictCount > 0 && (
                  <span className="h-2 w-2 rounded-full bg-amber-400" aria-label="Save conflict" />
                )}
                {active && (
                  <span
                    aria-hidden="true"
                    className="absolute inset-x-0 -bottom-[15px] h-0.5 bg-emerald-500"
                  />
                )}
              </button>
            );
          })}
        </nav>

        <div className="flex items-center gap-2 shrink-0">
          {isDriveConnected ? (
            <button
              type="button"
              data-focusable="true"
              onClick={onSignOut}
              className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-[#171C24] px-3.5 py-2 text-xs font-medium text-slate-200 transition-colors hover:bg-[#1E2530] whitespace-nowrap shrink-0"
            >
              <Cloud className="h-3.5 w-3.5 text-emerald-400" />
              Sign Out
            </button>
          ) : (
            <button
              type="button"
              data-focusable="true"
              disabled={isReconnecting}
              onClick={onReconnectDrive}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#107C10] px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#169C16] disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              <CloudOff className="h-3.5 w-3.5" />
              {isReconnecting ? 'Connecting...' : 'Reconnect Drive'}
            </button>
          )}
        </div>
      </div>
    </header>
  );
}
