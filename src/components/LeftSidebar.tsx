import { useEffect, useRef, useState } from 'react';
import {
  ChevronDown,
  Clock,
  Compass,
  Home,
  LayoutGrid,
  Library,
  MoreHorizontal,
  PanelLeftClose,
  Sparkles,
  Upload,
} from 'lucide-react';
import type { ViewRoute } from '../types';
import { BrownAndPinkPigs } from './PigDecorations';

interface LeftSidebarProps {
  open: boolean;
  route: ViewRoute;
  onNavigate: (route: ViewRoute) => void;
  onClose: () => void;
}

export function LeftSidebar({
  open,
  route,
  onNavigate,
  onClose,
}: LeftSidebarProps) {
  const [moreOpen, setMoreOpen] = useState(false);
  const moreRef = useRef<HTMLDivElement | null>(null);

  const isNavActive = (type: ViewRoute['type']) => route.type === type;
  const isLibraryActive =
    isNavActive('library') ||
    isNavActive('liked') ||
    isNavActive('saved-albums') ||
    isNavActive('album') ||
    isNavActive('playlist');
  const isHistoryActive = isNavActive('history');
  const isGenresActive = isNavActive('genres') || isNavActive('genre');
  const isChartsActive = isNavActive('charts') || isNavActive('chart');
  const isMoreActive = isNavActive('finder') || isNavActive('import');

  // Close the grouped "More" popover when clicking outside or pressing Escape
  useEffect(() => {
    if (!moreOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      if (moreRef.current && !moreRef.current.contains(e.target as Node)) {
        setMoreOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMoreOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [moreOpen]);

  // Keep desktop sidebar open when navigating; auto-close slide-over drawer on mobile phones
  const handleSelectRoute = (next: ViewRoute) => {
    setMoreOpen(false);
    onNavigate(next);
    if (typeof window !== 'undefined' && window.innerWidth < 768) {
      onClose();
    }
  };

  const navItemClass = (active: boolean) =>
    `flex w-full items-center rounded-xl text-[13px] font-semibold tracking-tight transition-all duration-150 ${
      open ? 'gap-3 px-3 py-2.5' : 'justify-center p-2.5'
    } ${
      active
        ? 'soundline-active-row text-[#F9B4CB]'
        : 'text-[#C8AEB2] hover:bg-[#F28FB0]/[0.08] hover:text-[#FBF0F2]'
    }`;

  const iconClass = (active: boolean) => (active ? 'text-[#F28FB0]' : 'text-[#B09499]');

  const moreItems: Array<{
    label: string;
    route: ViewRoute;
    active: boolean;
    icon: typeof Compass;
  }> = [
    {
      label: 'Finder',
      route: { type: 'finder' },
      active: isNavActive('finder'),
      icon: Sparkles,
    },
    {
      label: 'Import',
      route: { type: 'import' },
      active: isNavActive('import'),
      icon: Upload,
    },
  ];

  return (
    <>
      {open && (
        <button
          type="button"
          aria-label="Close navigation menu"
          onClick={onClose}
          className="fixed inset-0 z-40 bg-black/60 backdrop-blur-[2px] md:hidden"
        />
      )}
      <aside
        aria-label="Primary navigation"
        className={`glass-sidebar-left flex h-full shrink-0 flex-col border-r text-[#FBF0F2] transition-[width] duration-200 ease-out md:relative md:z-20 ${
          open
            ? 'fixed inset-y-0 left-0 z-50 w-[256px] max-w-[82vw] md:static md:w-[228px]'
            : 'hidden md:flex md:w-[62px]'
        }`}
      >
      {open ? (
        <div className="flex items-center justify-between px-3 pt-3 pb-2">
          <span className="px-2 text-[10px] font-bold tracking-[0.18em] text-[#B09499] uppercase">
            Menu
          </span>
          <button
            type="button"
            onClick={onClose}
            aria-label="Minimize sidebar"
            title="Minimize sidebar"
            className="flex h-7 w-7 items-center justify-center rounded-lg text-[#B09499] transition-colors hover:bg-[#F28FB0]/12 hover:text-[#F9B4CB]"
          >
            <PanelLeftClose size={15} />
          </button>
        </div>
      ) : (
        <div className="h-3" />
      )}

      <nav className={`space-y-1 ${open ? 'px-2.5' : 'px-2'}`} aria-label="Primary">
        {/* 1. Home */}
        <button
          type="button"
          onClick={() => handleSelectRoute({ type: 'home' })}
          title="Home"
          aria-label="Home"
          className={navItemClass(isNavActive('home'))}
        >
          <Home size={17} className={iconClass(isNavActive('home'))} />
          {open && <span>Home</span>}
        </button>

        {/* 2. Library (Liked Songs, Saved Albums, Created Playlists & Tracks) */}
        <button
          type="button"
          onClick={() => handleSelectRoute({ type: 'library' })}
          title="Library"
          aria-label="Library"
          className={navItemClass(isLibraryActive)}
        >
          <Library size={17} className={iconClass(isLibraryActive)} />
          {open && <span>Library</span>}
        </button>

        {/* 3. History (directly below Library) */}
        <button
          type="button"
          onClick={() => handleSelectRoute({ type: 'history' })}
          title="History"
          aria-label="History"
          className={navItemClass(isHistoryActive)}
        >
          <Clock size={17} className={iconClass(isHistoryActive)} />
          {open && <span>History</span>}
        </button>

        {/* 4. Browse by genre */}
        <button
          type="button"
          onClick={() => handleSelectRoute({ type: 'genres' })}
          title="Browse by genre"
          aria-label="Browse by genre"
          className={navItemClass(isGenresActive)}
        >
          <LayoutGrid size={17} className={iconClass(isGenresActive)} />
          {open && <span>Browse by genre</span>}
        </button>

        {/* 5. Charts */}
        <button
          type="button"
          onClick={() => handleSelectRoute({ type: 'charts' })}
          title="Charts"
          aria-label="Charts"
          className={navItemClass(isChartsActive)}
        >
          <Compass size={17} className={iconClass(isChartsActive)} />
          {open && <span>Charts</span>}
        </button>

        <div className="my-2 border-t border-[#F28FB0]/14" />

        {/* 6. Grouped icon: Finder & Import */}
        <div ref={moreRef} className="relative">
          <button
            type="button"
            onClick={() => setMoreOpen((v) => !v)}
            title="More (Finder & Import)"
            aria-label="More options"
            aria-expanded={moreOpen}
            className={navItemClass(isMoreActive || moreOpen)}
          >
            <MoreHorizontal size={17} className={iconClass(isMoreActive || moreOpen)} />
            {open && (
              <>
                <span className="flex-1 text-left">More</span>
                <ChevronDown
                  size={14}
                  className={`text-[#B09499] transition-transform duration-150 ${
                    moreOpen ? 'rotate-180 text-[#F28FB0]' : ''
                  }`}
                />
              </>
            )}
          </button>

          {moreOpen && (
            <div
              role="menu"
              aria-label="More navigation"
              className={
                open
                  ? 'mt-1 space-y-0.5 border-l border-[#F28FB0]/20 pl-2.5'
                  : 'glass-drawer absolute top-0 left-full z-50 ml-2 w-44 rounded-xl border p-1.5'
              }
            >
              {moreItems.map(({ label, route: itemRoute, active, icon: Icon }) => (
                <button
                  key={label}
                  type="button"
                  role="menuitem"
                  onClick={() => handleSelectRoute(itemRoute)}
                  className={`flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-[13px] font-semibold transition-colors ${
                    active
                      ? 'soundline-active-row text-[#F9B4CB]'
                      : 'text-[#DEC7CA] hover:bg-[#F28FB0]/10 hover:text-[#FBF0F2]'
                  }`}
                >
                  <Icon size={15} className={active ? 'text-[#F28FB0]' : 'text-[#B09499]'} />
                  <span>{label}</span>
                </button>
              ))}
            </div>
          )}
        </div>
      </nav>

      {/* Cozy brown and pink pigs nestled at the bottom of the sidebar */}
      <div className={`mt-auto flex flex-col items-center pb-4 pt-6 ${open ? 'px-3.5' : 'px-1'}`}>
        {open ? (
          <div className="flex w-full flex-col items-center gap-1.5 rounded-2xl border border-[#F28FB0]/16 bg-[#2A1B16]/70 px-3 py-3">
            <BrownAndPinkPigs width={132} />
            <p className="font-display text-[11px] font-semibold tracking-wide text-[#F9C4D6]">
              Piggy Lounge
            </p>
          </div>
        ) : (
          <BrownAndPinkPigs width={48} />
        )}
      </div>
      </aside>
    </>
  );
}
