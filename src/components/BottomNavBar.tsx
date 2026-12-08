import { ClipboardList, Network, Package, Terminal } from 'lucide-react';
import type { ComponentType } from 'react';
import type { TabId } from '../domain/models';

interface BottomNavBarProps {
  activeTab: TabId;
  onSelectTab: (tab: TabId) => void;
}

interface NavDestination {
  id: TabId;
  label: string;
  icon: ComponentType<{ className?: string; 'aria-hidden'?: boolean }>;
}

const NAV_DESTINATIONS: readonly NavDestination[] = [
  { id: 'survey', label: 'Survey', icon: ClipboardList },
  { id: 'vlsm', label: 'VLSM', icon: Network },
  { id: 'cli', label: 'IOS CLI', icon: Terminal },
  { id: 'bom', label: 'BOM', icon: Package },
] as const;

export function BottomNavBar({ activeTab, onSelectTab }: BottomNavBarProps) {
  return (
    <nav
      aria-label="Primary sections"
      className="fixed bottom-0 left-0 right-0 z-40 border-t border-slate-200 dark:border-slate-800/90 bg-white/95 dark:bg-[#0F172A]/95 backdrop-blur-md pb-[env(safe-area-inset-bottom)]"
    >
      <div className="mx-auto grid h-[62px] max-w-2xl grid-cols-4 items-center px-2">
        {NAV_DESTINATIONS.map(({ id, label, icon: Icon }) => {
          const isActive = activeTab === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => onSelectTab(id)}
              aria-current={isActive ? 'page' : undefined}
              className={`group flex min-h-[48px] flex-col items-center justify-center gap-0.5 rounded-xl px-2 py-1 transition-colors whitespace-nowrap touch-manipulation ${
                isActive
                  ? 'text-sky-600 dark:text-sky-400'
                  : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              <span
                className={`flex h-7 w-14 items-center justify-center rounded-full transition-colors ${
                  isActive
                    ? 'bg-sky-500/15 dark:bg-sky-400/15'
                    : 'group-hover:bg-slate-100 dark:group-hover:bg-slate-800/70'
                }`}
              >
                <Icon className="h-[18px] w-[18px]" aria-hidden={true} />
              </span>
              <span className="text-[11px] font-semibold tracking-tight leading-none whitespace-nowrap">
                {label}
              </span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}
