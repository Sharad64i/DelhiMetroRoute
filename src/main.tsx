import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App';
import './styles.css';

const rootElement = document.getElementById('root');
if (!rootElement) throw new Error('Missing #root element');

createRoot(rootElement).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

// Register after the first paint so the initial route calculation is never blocked.
// vite-plugin-pwa's autoUpdate mode activates new service workers as soon as they are ready.
if ('serviceWorker' in navigator) {
  window.addEventListener(
    'load',
    () => {
      registerSW({
        immediate: true,
        onOfflineReady() {
          window.dispatchEvent(new CustomEvent('metroroute:offline-ready'));
        },
        onRegisterError(error) {
          console.error('MetroRoute service worker registration failed:', error);
        },
      });
    },
    { once: true },
  );
}
