import React from 'react';
import { Calendar, LogIn, LogOut, RefreshCw } from 'lucide-react';
import { WachawiLogo } from './WachawiLogo';

export type WorkspaceTab = 'stream' | 'culture' | 'plan' | 'focus';

interface TopBarProps {
  isSignedIn: boolean;
  hasCalendarToken: boolean;
  userEmail?: string | null;
  activeTab: WorkspaceTab;
  onSelectTab: (tab: WorkspaceTab) => void;
  onLogoRefresh: () => void;
  onOpenSplash: () => void;
  onConnectCalendar: () => void;
  onSignOut: () => void;
  onRefresh: () => void;
  isSigningIn: boolean;
  isSyncing: boolean;
  isRefreshingApp?: boolean;
}

const NAV_ITEMS: { id: WorkspaceTab; label: string }[] = [
  { id: 'stream', label: 'WACHAWI Stream' },
  { id: 'culture', label: 'Tabloids & Media' },
  { id: 'plan', label: "Today's Plan" },
  { id: 'focus', label: 'Focus Blocks' },
];

export const TopBar: React.FC<TopBarProps> = ({
  isSignedIn,
  hasCalendarToken,
  userEmail,
  activeTab,
  onSelectTab,
  onLogoRefresh,
  onOpenSplash,
  onConnectCalendar,
  onSignOut,
  onRefresh,
  isSigningIn,
  isSyncing,
  isRefreshingApp = false,
}) => {
  return (
    <header className="sticky top-0 z-30 bg-[#0B0D19]/95 backdrop-blur-md border-b border-white/10">
      <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-8">
        {/* Zone 1: Official WACHAWI logo — pressing refreshes the page and live content */}
        <button
          type="button"
          onClick={onLogoRefresh}
          disabled={isRefreshingApp}
          aria-label="WACHAWI — Refresh page and content"
          title="Refresh WACHAWI page & content"
          className="inline-flex items-center shrink-0 py-1 rounded-md focus-visible:outline-2 focus-visible:outline-[#38F2FF] active:scale-95 transition-transform cursor-pointer disabled:cursor-wait"
        >
          <WachawiLogo
            className="h-12 w-auto"
            isRefreshing={isRefreshingApp}
          />
        </button>

        {/* Zone 2: Clean single-line navigation links */}
        <nav
          aria-label="Primary"
          className="flex items-center gap-5 sm:gap-7 overflow-x-auto"
        >
          {NAV_ITEMS.map((item) => {
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectTab(item.id)}
                className={`relative py-5 text-sm font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                  isActive ? 'text-[#38F2FF]' : 'text-zinc-400 hover:text-white'
                }`}
              >
                {item.label}
                {isActive && (
                  <span
                    aria-hidden="true"
                    className="absolute inset-x-0 bottom-0 h-0.5 bg-gradient-to-r from-[#38F2FF] to-[#FF4DA6]"
                  />
                )}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: Primary action */}
        <div className="flex items-center gap-3 shrink-0">
          {isSignedIn ? (
            <>
              {userEmail && (
                <span className="hidden lg:inline text-xs text-zinc-400 truncate max-w-[180px]">
                  {userEmail}
                </span>
              )}
              {hasCalendarToken ? (
                <button
                  type="button"
                  onClick={onRefresh}
                  disabled={isSyncing}
                  aria-label="Sync Google Calendar"
                  title="Sync Google Calendar"
                  className="inline-flex items-center gap-2 px-3 py-2 text-xs font-medium text-zinc-100 bg-[#151524] border border-white/15 rounded-md hover:border-[#C8FF00]/60 hover:text-[#C8FF00] transition-colors whitespace-nowrap shrink-0 disabled:opacity-50 cursor-pointer"
                >
                  <RefreshCw
                    className={`w-3.5 h-3.5 ${isSyncing ? 'animate-spin' : ''}`}
                  />
                  <span className="hidden sm:inline">
                    {isSyncing ? 'Syncing' : 'Sync'}
                  </span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={onConnectCalendar}
                  disabled={isSigningIn}
                  className="inline-flex items-center gap-2 px-3 py-2 text-xs font-semibold text-[#09090F] bg-[#C8FF00] hover:bg-[#d8ff48] rounded-md transition-colors whitespace-nowrap shrink-0 disabled:opacity-50 cursor-pointer"
                >
                  <Calendar className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">
                    {isSigningIn ? 'Connecting...' : 'Connect Calendar'}
                  </span>
                </button>
              )}
              <button
                type="button"
                onClick={onSignOut}
                aria-label="Sign out"
                title="Sign out"
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-zinc-400 hover:text-white hover:bg-white/5 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Sign out</span>
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={onOpenSplash}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-bold tracking-wide text-white bg-gradient-to-r from-[#FF3B9A] to-[#2CE6FF] hover:brightness-110 rounded-md transition-all whitespace-nowrap shrink-0 cursor-pointer"
            >
              <LogIn className="w-3.5 h-3.5" />
              <span>Sign In / Sign Up</span>
            </button>
          )}
        </div>
      </div>
    </header>
  );
};
