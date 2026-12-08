import { ChevronDown, Compass, FolderKanban, Moon, Sun, Wifi, WifiOff } from 'lucide-react';
import type { NetworkBadgeFormatting } from '../domain/fieldToolsEngine';
import type { ProjectEntity, ThemeMode } from '../domain/models';

interface TopAppBarProps {
  activeProject: ProjectEntity | null;
  projectCount: number;
  themeMode: ThemeMode;
  isOnline: boolean;
  networkDisplay: NetworkBadgeFormatting;
  wakeLockEnabled: boolean;
  onOpenProjectSwitcher: () => void;
  onOpenFieldTools: () => void;
  onToggleTheme: () => void;
}

export function TopAppBar({
  activeProject,
  projectCount,
  themeMode,
  isOnline,
  networkDisplay,
  wakeLockEnabled,
  onOpenProjectSwitcher,
  onOpenFieldTools,
  onToggleTheme,
}: TopAppBarProps) {
  return (
    <header className="sticky top-0 z-30 border-b border-slate-200 dark:border-slate-800/90 bg-white/90 dark:bg-[#0F172A]/90 backdrop-blur-md pt-[env(safe-area-inset-top)]">
      <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-2 sm:gap-5 px-2.5 sm:px-6">
        {/* Zone 1: Single-line Brand Title */}
        <span className="text-sm sm:text-lg font-bold tracking-tight text-slate-900 dark:text-slate-50 whitespace-nowrap shrink-0">
          NetDesign<span className="hidden sm:inline"> Companion</span>
        </span>

        {/* Zone 2: Active Project Switcher */}
        <div className="min-w-0 flex-1 flex justify-center">
          <button
            type="button"
            onClick={onOpenProjectSwitcher}
            aria-label="Switch or manage projects"
            className="inline-flex max-w-full min-h-[40px] items-center gap-1.5 sm:gap-2 rounded-lg border border-slate-200 dark:border-slate-700/80 bg-slate-50 dark:bg-slate-800/70 px-2 sm:px-3 py-1.5 text-xs sm:text-sm font-medium text-slate-800 dark:text-slate-100 hover:border-sky-500/50 dark:hover:border-sky-400/50 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
          >
            <FolderKanban className="h-4 w-4 shrink-0 text-sky-600 dark:text-sky-400" aria-hidden="true" />
            <span className="truncate max-w-[100px] sm:max-w-[230px]">
              {activeProject ? activeProject.organizationName || 'Untitled Project' : 'No Project Selected'}
            </span>
            {projectCount > 1 && (
              <span className="hidden md:inline text-xs text-slate-500 dark:text-slate-400 tabular-nums shrink-0">
                ({projectCount})
              </span>
            )}
            <ChevronDown className="h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
          </button>
        </div>

        {/* Zone 3: Connectivity Diagnostic Pill, Field Tools Drawer & Theme Toggle */}
        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          <button
            type="button"
            data-testid="network-diagnostic-pill"
            onClick={onOpenFieldTools}
            title={networkDisplay.detailLabel}
            aria-label={`Connectivity status: ${networkDisplay.shortLabel}. Open Field Engineer Hardware Tools`}
            className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] sm:text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
              isOnline
                ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/20'
                : 'border-amber-500/35 bg-amber-500/10 text-amber-800 dark:text-amber-300 hover:bg-amber-500/20'
            }`}
          >
            {isOnline ? (
              <Wifi className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            ) : (
              <WifiOff className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            )}
            <span className="hidden sm:inline">{networkDisplay.shortLabel}</span>
            <span className="sm:hidden">{networkDisplay.compactLabel}</span>
          </button>

          <button
            type="button"
            data-testid="field-tools-button"
            onClick={onOpenFieldTools}
            aria-label="Open Field Engineer Hardware Tools"
            title="Field Engineer Hardware Tools (Compass, Wake Lock, Closet Light)"
            className={`inline-flex h-10 items-center justify-center gap-1.5 rounded-lg border px-2.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
              wakeLockEnabled
                ? 'border-sky-500/60 bg-sky-500/15 text-sky-700 dark:text-sky-300'
                : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:border-slate-300 dark:hover:border-slate-700'
            }`}
          >
            <Compass className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span className="hidden md:inline">Field Tools</span>
          </button>

          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={themeMode === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
            title={themeMode === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
            className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:border-slate-300 dark:hover:border-slate-700 transition-colors shrink-0"
          >
            {themeMode === 'dark' ? (
              <Sun className="h-4 w-4" aria-hidden="true" />
            ) : (
              <Moon className="h-4 w-4" aria-hidden="true" />
            )}
          </button>
        </div>
      </div>
    </header>
  );
}
