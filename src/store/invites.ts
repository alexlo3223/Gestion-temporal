// Enlaces de invitación de cada carpeta. Los escribe y lee cloud.ts (Firebase); aquí solo está el estado para la interfaz.
import { useSyncExternalStore } from 'react';
import type { Role } from '../types';

export interface Invite {
  token: string;
  projectId: string;
  projectName: string;
  role: Role;
  /** Correo al que se quiso mandar (solo para escribirle; no restringe quién entra). */
  email: string;
  createdBy: string;
}

/** Lo que se ve al abrir un enlace antes de unirse. */
export interface InvitePreview {
  projectId: string;
  projectName: string;
  role: Role;
}

export interface InviteApi {
  /** Crea un enlace de invitación para la carpeta y devuelve su token. */
  create(projectId: string, role: Role, email: string): Promise<string>;
  /** Desactiva un enlace: ya no sirve para entrar. */
  revoke(token: string): Promise<void>;
  /** Datos de un enlace; lanza si no existe o está desactivado. */
  preview(token: string): Promise<InvitePreview>;
  /** Añade al usuario actual a la carpeta con su nombre y el rol de la invitación. Devuelve el id de la carpeta. */
  join(token: string, name: string): Promise<string>;
}

let byProject = new Map<string, Invite[]>();
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

export const invitesStore = {
  get: () => byProject,
  subscribe(listener: () => void) {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  },
  /** Reemplaza los enlaces activos de una carpeta (los llega a escribir el listener de Firestore). */
  setProject(projectId: string, list: Invite[]) {
    byProject = new Map(byProject).set(projectId, list);
    emit();
  },
  clear() {
    byProject = new Map();
    emit();
  },
  api: null as InviteApi | null,
};

/** Enlaces activos de la carpeta (solo los ve un líder). */
export function useInvites(projectId: string): Invite[] {
  const map = useSyncExternalStore(invitesStore.subscribe, invitesStore.get, invitesStore.get);
  return map.get(projectId) ?? [];
}
