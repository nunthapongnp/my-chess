import React from 'react';
import { Upload } from 'lucide-react';

export type ActiveRoute = 'play' | 'analyze' | 'history';

interface NavbarProps {
  activeRoute: ActiveRoute;
  onNavigate: (route: ActiveRoute) => void;
  onOpenImport: () => void;
}

const NAV_ITEMS: { id: ActiveRoute; label: string }[] = [
  { id: 'play', label: 'Play' },
  { id: 'analyze', label: 'Analyze' },
  { id: 'history', label: 'History' },
];

export const Navbar: React.FC<NavbarProps> = ({
  activeRoute,
  onNavigate,
  onOpenImport,
}) => {
  return (
    <header className="sticky top-0 z-30 h-14 bg-[#161512]/95 border-b border-white/[0.08]">
      <div className="max-w-[1440px] mx-auto h-full px-3 sm:px-6 flex items-center justify-between gap-2 sm:gap-8">
        {/* Zone 1: Single-line Brand Wordmark */}
        <button
          type="button"
          onClick={() => onNavigate('play')}
          className="font-display text-base sm:text-xl font-semibold tracking-tight text-[#F4F1EA] hover:text-[#E2B75B] transition-colors whitespace-nowrap shrink-0"
        >
          My Chess
        </button>

        {/* Zone 2: Clean single-line text navigation links */}
        <nav
          aria-label="Primary navigation"
          className="flex items-center gap-3 sm:gap-7"
        >
          {NAV_ITEMS.map((item) => {
            const isActive = activeRoute === item.id;
            return (
              <button
                key={item.id}
                type="button"
                aria-current={isActive ? 'page' : undefined}
                onClick={() => onNavigate(item.id)}
                className={`relative py-1.5 text-xs sm:text-sm font-medium transition-colors whitespace-nowrap shrink-0 ${
                  isActive
                    ? 'text-[#F4F1EA]'
                    : 'text-[#A8A298] hover:text-[#F4F1EA]'
                }`}
              >
                {item.label}
                {isActive && (
                  <span
                    aria-hidden="true"
                    className="absolute left-0 right-0 -bottom-[17px] h-[2px] bg-[#C89B3C]"
                  />
                )}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: Single Primary Action */}
        <div className="shrink-0">
          <button
            type="button"
            aria-label="Import Game"
            onClick={onOpenImport}
            className="inline-flex items-center gap-1.5 sm:gap-2 px-2.5 sm:px-4 py-1.5 sm:py-2 text-xs sm:text-sm font-semibold text-[#161512] bg-[#C89B3C] hover:bg-[#D9AC4C] rounded-md transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F4F1EA]"
          >
            <Upload className="w-3.5 h-3.5" aria-hidden="true" />
            <span>
              Import<span className="hidden sm:inline"> Game</span>
            </span>
          </button>
        </div>
      </div>
    </header>
  );
};
