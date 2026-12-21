import { useEffect, useRef, useState } from 'react';
import type { ChangeEvent } from 'react';
import {
  Database,
  Download,
  FileUp,
  HardDrive,
  RefreshCw,
  Share2,
  Smartphone,
  Trash2,
} from 'lucide-react';
import { useCatalog } from '../hooks/useCatalog';
import { useInstallPrompt } from '../hooks/useInstallPrompt';
import { useStash } from '../hooks/useStash';
import { useToast } from '../hooks/toast';
import { todayIso } from '../lib/entries';
import {
  buildExport,
  clearAll,
  importData,
  parseImport,
} from '../lib/storage';
import { ConfirmDialog } from '../components/ConfirmDialog';

const numberFormat = new Intl.NumberFormat('en-CA');

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 KB';
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function detectShareMime(): 'application/json' | 'text/plain' | null {
  if (
    typeof navigator === 'undefined' ||
    typeof navigator.share !== 'function' ||
    typeof navigator.canShare !== 'function'
  ) {
    return null;
  }
  for (const mime of ['application/json', 'text/plain'] as const) {
    try {
      const probe = new File(['{}'], 'stashbook-export.json', { type: mime });
      if (navigator.canShare({ files: [probe] })) return mime;
    } catch {
      // Try the next MIME type; some browsers reject the File constructor probe.
    }
  }
  return null;
}

export function SettingsPage() {
  const { entries, saved } = useStash();
  const { catalog } = useCatalog();
  const { canInstall, isStandalone, install } = useInstallPrompt();
  const toast = useToast();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [confirmingClear, setConfirmingClear] = useState(false);
  const [shareMime] = useState(detectShareMime);
  const [storage, setStorage] = useState<{ usage: number; quota: number } | null>(null);

  useEffect(() => {
    let alive = true;
    if (typeof navigator.storage?.estimate !== 'function') return;
    navigator.storage
      .estimate()
      .then((estimate) => {
        if (alive) setStorage({ usage: estimate.usage ?? 0, quota: estimate.quota ?? 0 });
      })
      .catch(() => {
        if (alive) setStorage(null);
      });
    return () => {
      alive = false;
    };
  }, [entries.length, saved.length]);

  const handleInstall = async () => {
    const outcome = await install();
    if (outcome === 'accepted') toast('Stashbook is installed on this device.', 'success');
  };

  const handleExport = () => {
    try {
      const payload = buildExport();
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = `stashbook-export-${todayIso()}.json`;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      toast(`Exported ${payload.entries.length} ${payload.entries.length === 1 ? 'entry' : 'entries'}.`, 'success');
    } catch {
      toast('Could not create the export file in this browser.', 'error');
    }
  };

  const handleShareBackup = async () => {
    if (!shareMime) return;
    try {
      const payload = buildExport();
      const file = new File(
        [JSON.stringify(payload, null, 2)],
        `stashbook-export-${todayIso()}.json`,
        { type: shareMime },
      );
      await navigator.share({ files: [file], title: 'Stashbook backup' });
      toast('Backup shared.', 'success');
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') return;
      toast('Could not open the share sheet. Use Export JSON instead.', 'error');
    }
  };

  const handleImportFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    if (file.size > 5_000_000) {
      toast('That file is too large to be a Stashbook export.', 'error');
      return;
    }
    let text: string;
    try {
      text = await file.text();
    } catch {
      toast('Could not read that file.', 'error');
      return;
    }
    const parsed = parseImport(text);
    if (!parsed.ok) {
      toast(parsed.error, 'error');
      return;
    }
    const outcome = importData(parsed.value.entries, parsed.value.saved);
    if (!outcome.ok) {
      toast(outcome.error, 'error');
      return;
    }
    const { added, updated } = outcome.value;
    toast(
      `Import complete: ${added} new ${added === 1 ? 'entry' : 'entries'}, ${updated} updated.`,
      'success',
    );
  };

  const handleClearAll = () => {
    setConfirmingClear(false);
    const outcome = clearAll();
    if (!outcome.ok) {
      toast(outcome.error, 'error');
      return;
    }
    toast('All Stashbook data cleared from this device.', 'success');
  };

  const hasData = entries.length > 0 || saved.length > 0;
  const fetchedLabel = catalog
    ? new Intl.DateTimeFormat('en-CA', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(catalog.meta.fetchedAt))
    : null;

  return (
    <div className="page settings-page">
      <header className="page-header">
        <div>
          <h1>Settings</h1>
        </div>
      </header>

      <div className="settings-grid">
        <section className="settings-card">
          <div className="settings-card-head">
            <Smartphone size={20} aria-hidden="true" />
            <h2>Install as an app</h2>
          </div>
          {isStandalone ? (
            <p>Installed on this device.</p>
          ) : canInstall ? (
            <>
              <button type="button" className="btn btn-primary" onClick={handleInstall}>
                <Download size={18} aria-hidden="true" />
                Install Stashbook
              </button>
            </>
          ) : (
            <ul className="tip-list">
                <li>
                  <strong>iPhone / iPad (Safari):</strong> Share → Add to Home Screen.
                </li>
                <li>
                  <strong>Android (Chrome):</strong> Menu → Install app (or Add to Home screen).
                </li>
                <li>
                  <strong>Desktop (Chrome / Edge):</strong> the install icon in the address bar, or Menu → Install
                  Stashbook.
                </li>
              </ul>
          )}
        </section>

        <section className="settings-card">
          <div className="settings-card-head">
            <HardDrive size={20} aria-hidden="true" />
            <h2>On-device storage</h2>
          </div>
          <dl className="settings-facts">
            <div>
              <dt>Journal entries</dt>
              <dd>{numberFormat.format(entries.length)}</dd>
            </div>
            <div>
              <dt>Try list products</dt>
              <dd>{numberFormat.format(saved.length)}</dd>
            </div>
            <div>
              <dt>Browser storage used</dt>
              <dd>
                {storage
                  ? `${formatBytes(storage.usage)}${storage.quota > 0 ? ` of ${formatBytes(storage.quota)} available` : ''}`
                  : 'Not reported by this browser'}
              </dd>
            </div>
          </dl>
          <p className="field-hint">
            Clearing site data or switching browsers loses this data. Export a backup first.
          </p>
        </section>

        <section className="settings-card">
          <div className="settings-card-head">
            <Database size={20} aria-hidden="true" />
            <h2>Backup &amp; restore</h2>
          </div>
          <div className="settings-actions">
            <button type="button" className="btn btn-secondary" onClick={handleExport} disabled={!hasData}>
              <Download size={18} aria-hidden="true" />
              Export JSON
            </button>
            {shareMime && (
              <button type="button" className="btn btn-secondary" onClick={handleShareBackup} disabled={!hasData}>
                <Share2 size={18} aria-hidden="true" />
                Save to Files
              </button>
            )}
            <button type="button" className="btn btn-secondary" onClick={() => fileInputRef.current?.click()}>
              <FileUp size={18} aria-hidden="true" />
              Import JSON
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept="application/json,.json"
              className="sr-only"
              onChange={handleImportFile}
              aria-label="Import a Stashbook JSON export"
            />
          </div>
          <p className="field-hint">
            Imports merge into existing data. On iPhone, use Save to Files → iCloud Drive for a manual iCloud
            backup. Automatic sync needs an account and a server.
          </p>
        </section>

        <section className="settings-card">
          <div className="settings-card-head">
            <RefreshCw size={20} aria-hidden="true" />
            <h2>OCS catalog snapshot</h2>
          </div>
          {catalog ? (
            <dl className="settings-facts">
              <div>
                <dt>Products</dt>
                <dd>{numberFormat.format(catalog.meta.productCount)}</dd>
              </div>
              <div>
                <dt>In stock at snapshot</dt>
                <dd>{numberFormat.format(catalog.meta.availableCount)}</dd>
              </div>
              <div>
                <dt>Brands</dt>
                <dd>{numberFormat.format(catalog.meta.brandCount)}</dd>
              </div>
              <div>
                <dt>Fetched from OCS.ca</dt>
                <dd>{fetchedLabel}</dd>
              </div>
            </dl>
          ) : (
            <p className="field-hint">The catalog snapshot hasn’t loaded yet.</p>
          )}
          <p className="field-hint">
            Snapshot from{' '}
            <a href="https://ocs.ca/collections/all" target="_blank" rel="noreferrer" className="text-link inline-link">
              OCS.ca
            </a>
            . Prices and stock reflect that snapshot.
          </p>
        </section>

        <section className="settings-card settings-card-danger">
          <div className="settings-card-head">
            <Trash2 size={20} aria-hidden="true" />
            <h2>Clear everything</h2>
          </div>
          <button
            type="button"
            className="btn btn-danger"
            onClick={() => setConfirmingClear(true)}
            disabled={!hasData}
          >
            <Trash2 size={18} aria-hidden="true" />
            Clear all data
          </button>
        </section>
      </div>

      <ConfirmDialog
        open={confirmingClear}
        title="Clear all Stashbook data?"
        message={`This permanently deletes ${entries.length} journal ${entries.length === 1 ? 'entry' : 'entries'} and ${saved.length} saved ${saved.length === 1 ? 'product' : 'products'} from this browser. This can’t be undone.`}
        confirmLabel="Delete everything"
        cancelLabel="Cancel"
        danger
        onConfirm={handleClearAll}
        onCancel={() => setConfirmingClear(false)}
      />
    </div>
  );
}
