import React from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource-variable/readex-pro';
import 'leaflet/dist/leaflet.css';

try { const ref = new URLSearchParams(window.location.search).get('ref'); if (ref && /^[A-Z0-9]{4,12}$/i.test(ref)) localStorage.setItem('lamma_ref', ref.toUpperCase()); } catch { /* storage blocked */ }
import './styles/global.css';
import App from './App';

createRoot(document.getElementById('root')).render(<React.StrictMode><App /></React.StrictMode>);

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => navigator.serviceWorker.register('/sw.js').catch(() => {}));
}
