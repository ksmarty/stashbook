import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { registerSW } from 'virtual:pwa-register';
import '@fontsource-variable/fraunces';
import '@fontsource-variable/dm-sans';
import './styles.css';
import { App } from './App';
import { ToastProvider } from './hooks/useToast';
import { installPageZoomLock } from './lib/zoomLock';

registerSW({
  immediate: true,
  onRegisteredSW(_url, registration) {
    if (!registration) return;
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState !== 'visible') return;
      registration.update().catch((error: unknown) => {
        console.warn('Stashbook update check failed.', error);
      });
    });
  },
});

installPageZoomLock();

const rootElement = document.getElementById('root');
if (!rootElement) throw new Error('Root element #root is missing from index.html.');

const basename = import.meta.env.BASE_URL.replace(/\/$/, '') || '/';

createRoot(rootElement).render(
  <StrictMode>
    <ToastProvider>
      <BrowserRouter basename={basename}>
        <App />
      </BrowserRouter>
    </ToastProvider>
  </StrictMode>,
);
