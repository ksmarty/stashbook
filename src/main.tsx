import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { registerSW } from 'virtual:pwa-register';
import '@fontsource-variable/fraunces';
import '@fontsource-variable/dm-sans';
import './styles.css';
import { App } from './App';
import { ToastProvider } from './hooks/useToast';

registerSW({ immediate: true });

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
