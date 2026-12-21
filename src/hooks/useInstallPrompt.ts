import { useSyncExternalStore } from 'react';

export type BeforeInstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
};

function isStandaloneNow(): boolean {
  if (typeof window === 'undefined') return false;
  const navigatorWithStandalone = navigator as Navigator & { standalone?: boolean };
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    navigatorWithStandalone.standalone === true
  );
}

// The install prompt is a single browser-level event. Keeping it in a module
// store means the header button, settings card, and install dialog all share
// the same deferred prompt instead of racing over one-shot events.
let deferred: BeforeInstallPromptEvent | null = null;
let standalone = typeof window === 'undefined' ? false : isStandaloneNow();
let initialized = false;
const listeners = new Set<() => void>();

function emit(): void {
  for (const listener of listeners) listener();
}

function setDeferred(next: BeforeInstallPromptEvent | null): void {
  if (deferred === next) return;
  deferred = next;
  emit();
}

function setStandalone(next: boolean): void {
  if (standalone === next) return;
  standalone = next;
  emit();
}

function initInstallPrompt(): void {
  if (initialized || typeof window === 'undefined') return;
  initialized = true;
  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault();
    setDeferred(event as BeforeInstallPromptEvent);
  });
  window.addEventListener('appinstalled', () => {
    setDeferred(null);
    setStandalone(true);
  });
  const media = window.matchMedia('(display-mode: standalone)');
  media.addEventListener('change', () => setStandalone(isStandaloneNow()));
}

function subscribe(listener: () => void): () => void {
  initInstallPrompt();
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function getCanInstall(): boolean {
  return deferred !== null;
}

function getIsStandalone(): boolean {
  return standalone;
}

const install = async (): Promise<'accepted' | 'dismissed' | 'unavailable'> => {
  const event = deferred;
  if (!event) return 'unavailable';
  try {
    await event.prompt();
    const choice = await event.userChoice;
    if (deferred === event) setDeferred(null);
    return choice.outcome;
  } catch {
    if (deferred === event) setDeferred(null);
    return 'unavailable';
  }
};

export function useInstallPrompt() {
  const canInstall = useSyncExternalStore(subscribe, getCanInstall, () => false);
  const isStandalone = useSyncExternalStore(subscribe, getIsStandalone, () => false);
  return { canInstall, isStandalone, install };
}

initInstallPrompt();
