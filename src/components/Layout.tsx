import { useEffect, useRef, useState } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';
import { BookOpen, Bookmark, Download, Search, Settings, TriangleAlert, X } from 'lucide-react';
import { useInstallPrompt } from '../hooks/useInstallPrompt';
import { InstallDialog } from './InstallDialog';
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

function isStaleIOSInstall(): boolean {
  const isIOS =
    /iPad|iPhone|iPod/.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  if (!isIOS) return false;
  const probe = document.createElement('div');
  probe.style.cssText =
    'position:fixed;top:0;left:0;width:0;height:0;visibility:hidden;pointer-events:none;padding-top:env(safe-area-inset-top,0px);';
  document.body.appendChild(probe);
  const topInset = Number.parseFloat(getComputedStyle(probe).paddingTop) || 0;
  probe.remove();
  return topInset > 10;
}

function shouldShowReinstallNotice(isStandalone: boolean): boolean {
  if (!isStandalone || !isStaleIOSInstall()) return false;
  try {
    return window.sessionStorage.getItem('stashbook.ios-reinstall-dismissed') !== '1';
  } catch {
    // Session storage can be blocked; showing the notice is still safe.
    return true;
  }
}

export function Layout() {
  const { saved } = useStash();
  const online = useOnlineStatus();
  const { canInstall, isStandalone, install } = useInstallPrompt();
  const toast = useToast();
  const location = useLocation();
  const mainRef = useRef<HTMLElement>(null);
  const [showReinstallNotice, setShowReinstallNotice] = useState(() =>
    shouldShowReinstallNotice(isStandalone),
  );

  // The main column is its own scroll container, so route changes have to reset it
  // rather than the window.
  useEffect(() => {
    mainRef.current?.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
  }, [location.pathname]);

  // iOS keeps the status-bar style that was present when the app was added to
  // the Home Screen. A stale install still reports the status-bar height as a
  // top safe-area inset even with the corrected meta tag, so surface the fix.
  const dismissReinstallNotice = () => {
    setShowReinstallNotice(false);
    try {
      window.sessionStorage.setItem('stashbook.ios-reinstall-dismissed', '1');
    } catch {
      // Nothing to persist if storage is unavailable.
    }
  };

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
    <div className={`app-shell${isLogging ? ' is-logging' : ''}${showReinstallNotice ? ' has-reinstall-banner' : ''}`}>
      <header className="site-header">
        <div className="header-inner">
          <Link to="/" className="brand" aria-label="Stashbook home">
            <img src={`${import.meta.env.BASE_URL}favicon.svg`} alt="" width={30} height={30} />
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

      {showReinstallNotice && (
        <div className="reinstall-banner" role="status">
          <TriangleAlert size={17} aria-hidden="true" />
          <p>
            iOS kept Stashbook’s old status-bar setting. Remove the app from your Home Screen, then add it
            again from Safari to bring the bottom bar down.
          </p>
          <button
            type="button"
            className="reinstall-dismiss"
            onClick={dismissReinstallNotice}
            aria-label="Dismiss notice"
          >
            <X size={16} aria-hidden="true" />
          </button>
        </div>
      )}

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

      <InstallDialog suppressed={isLogging} />
    </div>
  );
}
