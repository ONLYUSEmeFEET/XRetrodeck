import type { AppTab } from '../types';

interface TopBarProps {
  activeTab: AppTab;
  onSelectTab: (tab: AppTab) => void;
  onSignOut: () => void;
}

const NAV_ITEMS: { id: AppTab; label: string }[] = [
  { id: 'library', label: 'Library' },
  { id: 'drive', label: 'Drive' },
  { id: 'saves', label: 'Saves' },
  { id: 'cores', label: 'Cores' },
  { id: 'video', label: 'Video' },
  { id: 'achievements', label: 'Achievements' },
  { id: 'controller', label: 'Settings' },
];

export function TopBar({ activeTab, onSelectTab, onSignOut }: TopBarProps) {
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

        <nav aria-label="Primary" className="no-scrollbar flex items-center gap-4 lg:gap-6 overflow-x-auto">
          {NAV_ITEMS.map((item) => {
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                data-focusable="true"
                onClick={() => onSelectTab(item.id)}
                className={`relative py-1.5 text-sm font-medium transition-colors whitespace-nowrap shrink-0 ${
                  active ? 'text-white' : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {item.label}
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

        <div className="shrink-0">
          <button
            type="button"
            data-focusable="true"
            onClick={onSignOut}
            className="rounded-lg border border-white/15 bg-[#171C24] px-4 py-2 text-xs font-medium text-slate-200 transition-colors hover:bg-[#1E2530] whitespace-nowrap shrink-0"
          >
            Sign Out
          </button>
        </div>
      </div>
    </header>
  );
}
