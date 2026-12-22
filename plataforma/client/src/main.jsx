import React, { Suspense, lazy } from 'react';
import { createRoot } from 'react-dom/client';
import './styles.css';

// Dos aplicaciones en un mismo sitio: el portal público y la plataforma interna.
// Cada visitante descarga solo la suya. Se pasa de una a otra recargando.
const Sitio = lazy(() => (/^\/portal(\/|$)/.test(window.location.pathname) ? import('./pages/Portal.jsx') : import('./App.jsx')));

createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <Suspense fallback={null}><Sitio /></Suspense>
  </React.StrictMode>
);
