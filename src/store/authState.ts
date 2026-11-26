// Estado de la sesión para la interfaz (pantalla de acceso, cabecera). No depende de Firebase: el módulo
// de la nube (store/cloud.ts, que se carga aparte) lo actualiza y registra aquí las acciones de acceso.
import { useSyncExternalStore } from 'react';
import { cloudEnabled } from '../lib/cloudConfig';
import type { SessionUser } from './session';

export type AuthStatus =
  /** Sin nube: la app funciona en local, sin cuentas. */
  | 'local'
  /** Comprobando si hay una sesión guardada. */
  | 'loading'
  | 'signedOut'
  /** Cuenta con email y contraseña que aún no ha confirmado su correo. */
  | 'unverified'
  /** Sesión abierta, esperando los primeros datos de Firestore. */
  | 'syncing'
  | 'ready';

export interface AuthSnapshot {
  status: AuthStatus;
  user: SessionUser | null;
  /** Hay datos en este navegador y la cuenta está vacía: se ofrece subirlos. */
  offerUpload: boolean;
  /** Último error de acceso, ya en castellano. */
  error: string | null;
  /** Hay una operación de acceso en curso (para desactivar botones). */
  busy: boolean;
}

export interface AuthApi {
  signInWithGoogle(): Promise<void>;
  signInWithEmail(email: string, password: string): Promise<void>;
  signUpWithEmail(name: string, email: string, password: string): Promise<void>;
  resetPassword(email: string): Promise<void>;
  resendVerification(): Promise<void>;
  /** Vuelve a leer la cuenta tras confirmar el correo. */
  checkVerified(): Promise<void>;
  signOut(): Promise<void>;
  uploadLocalData(): void;
  dismissUpload(): void;
}

let snapshot: AuthSnapshot = { status: cloudEnabled ? 'loading' : 'local', user: null, offerUpload: false, error: null, busy: false };
let api: AuthApi | null = null;
const listeners = new Set<() => void>();

export const authStore = {
  get: () => snapshot,
  set(patch: Partial<AuthSnapshot>) {
    snapshot = { ...snapshot, ...patch };
    listeners.forEach((l) => l());
  },
  subscribe(listener: () => void) {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  },
  register(next: AuthApi) {
    api = next;
  },
  /** Acciones de acceso; null mientras el módulo de la nube no ha cargado (o sin nube). */
  api: () => api,
};

export const useAuth = () => useSyncExternalStore(authStore.subscribe, authStore.get, authStore.get);
