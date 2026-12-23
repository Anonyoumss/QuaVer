import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource-variable/roboto-flex';
import '@fontsource-variable/plus-jakarta-sans';
import './index.css';
import App from './App.tsx';

if (location.protocol !== 'file:' && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    const appBaseUrl = new URL('./', document.baseURI);
    navigator.serviceWorker
      .register(new URL('sw.js', appBaseUrl), { scope: appBaseUrl.pathname })
      .catch((error: unknown) => {
        console.error('QuaVer could not enable offline support.', error);
      });
  });
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>
);
