import { useEffect, useRef, useState } from 'react';
import { Download, X } from 'lucide-react';
import { useInstallPrompt } from '../hooks/useInstallPrompt';
import { useToast } from '../hooks/toast';

const DISMISS_KEY = 'stashbook.install-dismissed';
const OPEN_DELAY_MS = 1000;
const RETRY_DELAY_MS = 1200;
const MAX_RETRIES = 30;

function isIOSDevice(): boolean {
  if (typeof navigator === 'undefined') return false;
  return (
    /iPad|iPhone|iPod/.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
  );
}

function wasDismissed(): boolean {
  try {
    return window.sessionStorage.getItem(DISMISS_KEY) === '1';
  } catch {
    return false;
  }
}

function markDismissed(): void {
  try {
    window.sessionStorage.setItem(DISMISS_KEY, '1');
  } catch {
    // Session storage can be blocked; dismissing still works for this page view.
  }
}

function hasOpenOverlay(): boolean {
  return document.querySelector('dialog[open], [role="dialog"][aria-modal="true"]') !== null;
}

type InstallDialogProps = {
  suppressed?: boolean;
};

export function InstallDialog({ suppressed = false }: InstallDialogProps) {
  const { canInstall, isStandalone, install } = useInstallPrompt();
  const toast = useToast();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  const [installing, setInstalling] = useState(false);
  const visible = open && !isStandalone && !suppressed;

  useEffect(() => {
    if (isStandalone || suppressed || wasDismissed()) return;
    let cancelled = false;
    let retries = 0;
    let timer = 0;

    const attempt = () => {
      if (cancelled) return;
      // Don't interrupt the scanner, a confirm dialog, or another modal.
      if (hasOpenOverlay()) {
        if (retries < MAX_RETRIES) {
          retries += 1;
          timer = window.setTimeout(attempt, RETRY_DELAY_MS);
        }
        return;
      }
      setOpen(true);
    };

    timer = window.setTimeout(attempt, OPEN_DELAY_MS);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [isStandalone, suppressed]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (visible && !dialog.open) dialog.showModal();
    if (!visible && dialog.open) dialog.close();
  }, [visible]);

  const dismiss = () => {
    markDismissed();
    setOpen(false);
  };

  const handleInstall = async () => {
    if (installing) return;
    setInstalling(true);
    const outcome = await install();
    setInstalling(false);
    if (outcome === 'accepted') {
      markDismissed();
      setOpen(false);
      toast('Stashbook is installed on this device.', 'success');
    } else if (outcome === 'dismissed') {
      markDismissed();
      setOpen(false);
    } else {
      toast('Use your browser menu → Install app to add Stashbook.', 'info');
    }
  };

  const ios = isIOSDevice();

  return (
    <dialog
      ref={dialogRef}
      className="install-dialog"
      aria-labelledby="install-title"
      aria-describedby="install-desc"
      onCancel={(event) => {
        event.preventDefault();
        dismiss();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) dismiss();
      }}
      onClose={() => setOpen(false)}
    >
      {visible && (
        <div className="install-card">
          <button type="button" className="install-close" onClick={dismiss} aria-label="Dismiss install prompt">
            <X size={17} aria-hidden="true" />
          </button>

          <div className="install-head">
            <img src={`${import.meta.env.BASE_URL}favicon.svg`} alt="" width={54} height={54} />
            <div>
              <p className="install-eyebrow">Install Stashbook</p>
              <h2 id="install-title">Keep it one tap away</h2>
            </div>
          </div>

          {canInstall ? (
            <>
              <p id="install-desc" className="install-copy">
                Add Stashbook to your home screen for a full-screen journal that works offline — no account,
                no app store.
              </p>
              <div className="install-actions">
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={handleInstall}
                  disabled={installing}
                  autoFocus
                >
                  <Download size={17} aria-hidden="true" />
                  {installing ? 'Opening…' : 'Install app'}
                </button>
                <button type="button" className="btn btn-secondary" onClick={dismiss}>
                  Not now
                </button>
              </div>
            </>
          ) : (
            <>
              <p id="install-desc" className="install-copy">
                This browser doesn’t offer a one-tap install, but you can still add Stashbook to your device.
              </p>
              {ios ? (
                <ol className="install-steps">
                  <li>Tap the Share button in Safari.</li>
                  <li>
                    Scroll down and tap <strong>Add to Home Screen</strong>.
                  </li>
                  <li>
                    Tap <strong>Add</strong>.
                  </li>
                </ol>
              ) : (
                <ol className="install-steps">
                  <li>
                    Open your browser menu and choose <strong>Install app</strong>,{' '}
                    <strong>Add to Home screen</strong>, or <strong>Add to Dock</strong>.
                  </li>
                  <li>Confirm to add Stashbook to your device.</li>
                </ol>
              )}
              <div className="install-actions">
                <button type="button" className="btn btn-primary" onClick={dismiss} autoFocus>
                  Got it
                </button>
              </div>
            </>
          )}
        </div>
      )}
    </dialog>
  );
}
