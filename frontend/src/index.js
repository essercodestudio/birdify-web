import React from 'react';
import ReactDOM from 'react-dom/client';
// Fonte única do sistema (self-hosted, sem request externo). Só o alfabeto
// latino (português): o app instala mais leve no celular (2026-12-15).
import '@fontsource/inter/latin-400.css';
import '@fontsource/inter/latin-600.css';
import '@fontsource/inter/latin-700.css';
import '@fontsource/inter/latin-800.css';
import './index.css';
import App from './App';
import UpdatePrompt from './components/UpdatePrompt';
import ErrorBoundary from './components/ErrorBoundary';
import * as serviceWorkerRegistration from './serviceWorkerRegistration';
import reportWebVitals from './reportWebVitals';

const root = ReactDOM.createRoot(document.getElementById('root'));
root.render(
  <React.StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
    <UpdatePrompt />
  </React.StrictMode>
);

// Versão nova (2026-12-15): o SW avisa, o UpdatePrompt mostra "Atualizar" e,
// quando a versão nova assume, a página recarrega uma única vez. Na primeira
// instalação (sem SW controlando a página) não recarrega.
if ('serviceWorker' in navigator) {
  const hadController = !!navigator.serviceWorker.controller;
  let reloading = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!hadController || reloading) return;
    reloading = true;
    window.location.reload();
  });
}
serviceWorkerRegistration.register({
  onUpdate: (registration) => {
    window.dispatchEvent(new CustomEvent('birdify:update-available', { detail: registration }));
  },
});

reportWebVitals();