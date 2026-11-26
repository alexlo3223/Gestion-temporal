import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { cloudEnabled } from './lib/cloudConfig';
import { store } from './store/store';
import './styles/main.css';

const root = document.getElementById('root');
if (!root) throw new Error('Falta el elemento #root en index.html');

if (cloudEnabled) {
  // con Firebase configurado hay cuentas: la nube (que se carga aparte) se encarga de los datos
  void import('./store/cloud');
} else {
  store.persist(); // la primera vez guarda los datos de muestra
  void store.loadRemote();
}
createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
