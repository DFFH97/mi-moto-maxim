import { registerSW } from 'virtual:pwa-register';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { confirmarViajesGuardados, pedirAlmacenamientoPersistente } from './db';
import { App } from './ui/App';
import './styles.css';

// Funciona sin internet y se actualiza sola cuando hay una versión nueva.
registerSW({ immediate: true });
void pedirAlmacenamientoPersistente();
void confirmarViajesGuardados();

const raiz = document.getElementById('root');
if (raiz) {
  createRoot(raiz).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
}
