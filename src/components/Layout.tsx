import { useEffect, useRef, useState } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';
import { BookOpen, Bookmark, Download, Search, Settings } from 'lucide-react';
import { useInstallPrompt } from '../hooks/useInstallPrompt';
import { useStash } from '../hooks/useStash';
import { useToast } from '../hooks/toast';

function useOnlineStatus(): boolean {
  const [online, setOnline] = useState(() => (typeof navigator === 'undefined' ? true : navigator.onLine));
  useEffect(() => {
    const goOnline = () => setOnline(true);
    const goOffline = () => setOnline(false);
    window.addEventListener('online', goOnline);
    window.addEventListener('offline', goOffline);
    return () => {
      window.removeEventListener('online', goOnline);
      window.removeEventListener('offline', goOffline);
    };
  }, []);
  return online;
}

export function Layout() {
  const { saved } = useStash();
  const online = useOnlineStatus();
  const { canInstall, isStandalone, install } = useInstallPrompt();
  const toast = useToast();
  const location = useLocation();
  const mainRef = useRef<HTMLElement>(null);

  // The main column is its own scroll container, so route changes have to reset it
  // rather than the window.
  useEffect(() => {
    mainRef.current?.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
  }, [location.pathname]);

  const handleInstall = async () => {
    const outcome = await install();
    if (outcome === 'accepted') toast('Stashbook is installed on this device.', 'success');
    else if (outcome === 'unavailable') toast('Use your browser menu → Install app to add Stashbook.', 'info');
  };

  const navClass = ({ isActive }: { isActive: boolean }) => `nav-link${isActive ? ' active' : ''}`;
  // The log form carries its own fixed Save/Cancel bar; keeping the bottom nav
  // out of the way stops iOS from floating it above the keyboard.
  const isLogging = location.pathname.startsWith('/log/') || /^\/entries\/[^/]+\/edit\/?$/.test(location.pathname);

  return (
    <div className={`app-shell${isLogging ? ' is-logging' : ''}`}>
      <header className="site-header">
        <div className="header-inner">
          <Link to="/" className="brand" aria-label="Stashbook home">
            <img src={`${import.meta.env.BASE_URL}favicon.svg`} alt="" width={34} height={34} />
            <span className="brand-word">Stashbook</span>
          </Link>

          <nav className="desktop-nav" aria-label="Primary">
            <NavLink
              to="/"
              end
              className={({ isActive }) =>
                navClass({
                  isActive:
                    isActive ||
                    location.pathname.startsWith('/catalog') ||
                    location.pathname.startsWith('/log/'),
                })
              }
            >
              Search
            </NavLink>
            <NavLink
              to="/journal"
              className={({ isActive }) =>
                navClass({ isActive: isActive || location.pathname.startsWith('/entries') })
              }
            >
              Journal
            </NavLink>
            <NavLink to="/saved" className={navClass}>
              Try list
              {saved.length > 0 && <span className="nav-count">{saved.length}</span>}
            </NavLink>
          </nav>

          <div className="header-actions">
            {!online && (
              <span className="offline-pill" title="You are offline — Stashbook still works.">
                <span className="offline-dot" aria-hidden="true" />
                Offline
              </span>
            )}
            {canInstall && !isStandalone && (
              <button type="button" className="btn btn-secondary btn-sm install-btn" onClick={handleInstall}>
                <Download size={16} aria-hidden="true" />
                Install
              </button>
            )}
            <NavLink
              to="/settings"
              className={({ isActive }) => `icon-btn header-settings${isActive ? ' active' : ''}`}
              aria-label="Data and settings"
            >
              <Settings size={20} aria-hidden="true" />
            </NavLink>
          </div>
        </div>
      </header>

      <main className="app-main" ref={mainRef}>
        <Outlet />
      </main>

      {!isLogging && (
        <nav className="bottom-nav" aria-label="Primary mobile">
          <NavLink
            to="/"
            end
            className={({ isActive }) =>
              navClass({
                isActive:
                  isActive ||
                  location.pathname.startsWith('/catalog') ||
                  location.pathname.startsWith('/log/'),
              })
            }
          >
            <Search size={21} aria-hidden="true" />
            <span>Search</span>
          </NavLink>
          <NavLink
            to="/journal"
            className={({ isActive }) =>
              navClass({ isActive: isActive || location.pathname.startsWith('/entries') })
            }
          >
            <BookOpen size={21} aria-hidden="true" />
            <span>Journal</span>
          </NavLink>
          <NavLink to="/saved" className={navClass}>
            <span className="bottom-icon-wrap">
              <Bookmark size={21} aria-hidden="true" />
              {saved.length > 0 && <span className="nav-count bottom-count">{saved.length}</span>}
            </span>
            <span>Try list</span>
          </NavLink>
        </nav>
      )}
    </div>
  );
}
