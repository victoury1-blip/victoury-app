import React from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import App from './App';
import './index.css';
import { memoriserSource } from './lib/source';
import { memoriserFbclid } from './lib/pixel';

// Dès l'arrivée : l'annonce (fbclid, utm…) n'est plus dans l'adresse au moment de commander.
memoriserSource(window.location.search, document.referrer, navigator.userAgent);
memoriserFbclid();

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <BrowserRouter>
      <App />
    </BrowserRouter>
  </React.StrictMode>
);

// Change le nom des fichiers JS à chaque besoin de contourner un cache CDN empoisonné.
window.__VICTOURY_BUILD = '2026-11-30b';
