// Estado de la app: inmutable hacia fuera, persistido en localStorage y observable con
// useSyncExternalStore (ver hooks/useStore). Las mutaciones trabajan sobre un borrador.
import { DEFAULT_UI, SCHEMA_VERSION, STORAGE_KEY } from '../constants';
import { createId } from '../lib/id';
import type { AppState, UiState } from '../types';
import { migrateState } from './migrate';
import { createSampleData } from './sample';

const COLLECTIONS = ['projects', 'tasks', 'events', 'logs', 'messages', 'docs'] as const;

function isValidState(value: unknown): value is AppState {
  if (value === null || typeof value !== 'object') return false;
  const v = value as Record<string, unknown>;
  return (
    v.version === SCHEMA_VERSION &&
    COLLECTIONS.every((key) => Array.isArray(v[key])) &&
    typeof v.settings === 'object' &&
    typeof v.timer === 'object'
  );
}

function readStorage(): unknown {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? migrateState(JSON.parse(raw)) : null;
  } catch {
    return null; // almacenamiento bloqueado, JSON corrupto o entorno sin localStorage: se empieza de cero
  }
}

// Nube: si la página la sirve server.mjs (o el .exe), los datos también se guardan en /api/state.
// shortcut: gana la última escritura entre dispositivos; añadir control de versiones si se editan a la vez.
const API = '/api/state';
let remoteReady = false; // no se sube nada hasta haber leído la nube, para no pisarla con datos locales
let pushTimer: ReturnType<typeof setTimeout> | undefined;
let lastSynced = ''; // lo último que la nube tiene (leído o subido): no se vuelve a subir lo mismo
function pushRemote(state: AppState) {
  if (!remoteReady) return;
  clearTimeout(pushTimer); // varios cambios seguidos se juntan en una sola subida
  pushTimer = setTimeout(() => {
    const body = JSON.stringify(state);
    if (body === lastSynced) return;
    fetch(API, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body, keepalive: true })
      .then((res) => {
        if (res.ok) lastSynced = body;
        else console.warn('La nube rechazó el guardado:', res.status);
      })
      .catch((error) => console.warn('No se pudo guardar en la nube; queda en este navegador.', error));
  }, 400);
}

let warnedStorage = false;
function writeStorage(state: AppState) {
  pushRemote(state);
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch (error) {
    if (!warnedStorage) console.warn('No se pudo guardar en localStorage; los cambios solo duran esta sesión.', error);
    warnedStorage = true;
  }
}

export interface Snapshot {
  state: AppState;
  ui: UiState;
}

/**
 * Con la nube de Firebase activa y una sesión abierta, los cambios no van a localStorage ni a /api/state:
 * se pasan a esta función con el estado de antes y el de después, y ella escribe solo lo que cambió.
 */
type CloudSync = (prev: AppState, next: AppState) => void;
let cloud: CloudSync | null = null;

const stored = readStorage();
let snapshot: Snapshot = {
  state: isValidState(stored) ? stored : createSampleData({ createId }),
  ui: { ...DEFAULT_UI },
};
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((listener) => listener());

export const store = {
  getSnapshot: () => snapshot,

  subscribe(listener: () => void) {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  },

  /**
   * Aplica una mutación sobre una copia del estado y la publica. Si la mutación lanza
   * (p. ej. ValidationError) el estado no cambia: o se aplica entera o nada.
   */
  update<T>(mutate: (draft: AppState) => T): T {
    const prev = snapshot.state;
    const draft = structuredClone(prev);
    const result = mutate(draft);
    snapshot = { ...snapshot, state: draft };
    if (cloud) cloud(prev, draft);
    else writeStorage(draft);
    emit();
    return result;
  },

  /** Conecta la nube: desde ahora los cambios se envían a `sync` en lugar de guardarse en este navegador. */
  attachCloud(sync: CloudSync | null) {
    cloud = sync;
  },

  /** Estado que llega de la nube (lo montan los listeners de Firestore). Se muestra tal cual y no se vuelve a subir. */
  receive(state: AppState) {
    snapshot = { ...snapshot, state };
    emit();
  },

  /** Lo que había en este navegador al abrir la app (para ofrecer subirlo a la cuenta), si era válido. */
  localData: (): AppState | null => (isValidState(stored) ? stored : null),

  setUi(patch: Partial<UiState>) {
    snapshot = { ...snapshot, ui: { ...snapshot.ui, ...patch } };
    emit();
  },

  reset() {
    if (cloud) return; // en la nube no se pisan los datos compartidos con datos de muestra
    snapshot = { state: createSampleData({ createId }), ui: { ...DEFAULT_UI } };
    writeStorage(snapshot.state);
    emit();
  },

  /** Guarda el estado inicial (la primera vez son los datos de muestra). */
  persist() {
    writeStorage(snapshot.state);
  },

  /** Carga los datos de la nube si hay API; si no la hay (hosting estático) sigue solo con localStorage. */
  loadRemote() {
    loading ??= loadFromRemote().finally(() => (loading = null)); // una sola lectura aunque se pida varias veces a la vez
    return loading;
  },
};

let loading: Promise<void> | null = null;

async function loadFromRemote() {
  try {
    const res = await fetch(API, { cache: 'no-store' });
    if (res.status === 404 && res.headers.get('x-gestor-api')) {
      remoteReady = true; // nube vacía: se sube lo local
      pushRemote(snapshot.state);
      return;
    }
    if (!res.ok) return;
    const text = await res.text();
    const remote = migrateState(JSON.parse(text));
    if (!isValidState(remote)) return;
    remoteReady = true;
    lastSynced = text; // lo que acaba de leer ya está en la nube: solo se vuelve a subir si la migración lo cambia
    snapshot = { ...snapshot, state: remote };
    writeStorage(remote);
    emit();
  } catch {
    // sin API o sin conexión: se trabaja en local
  }
}
