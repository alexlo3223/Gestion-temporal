// Qué puede hacer el usuario actual en cada carpeta según su rol. La interfaz lo usa para ocultar
// botones y las mutaciones para rechazar cambios; en la nube, las reglas de Firestore lo vuelven a exigir.
import type { AppState, CalendarEvent, Role } from '../types';
import { membersOf } from './selectors';
import { isMe } from './session';

export const ROLES: Record<Role, { label: string; hint: string }> = {
  lider: { label: 'Líder', hint: 'Todo: invitar, cambiar roles, editar y borrar la carpeta' },
  editor: { label: 'Editor', hint: 'Crear y editar tareas, eventos, chat y documentos' },
  lectura: { label: 'Solo lectura', hint: 'Ver tareas, chat y documentos, sin cambiar nada' },
};

/** Rol del usuario en la carpeta. Una carpeta que no existe (p. ej. «Sin carpeta») no restringe nada. */
export function roleIn(state: AppState, projectId: string): Role {
  if (!state.projects.some((p) => p.id === projectId)) return 'lider';
  return membersOf(state, projectId)[0].role ?? 'lider';
}

export const canEdit = (state: AppState, projectId: string) => roleIn(state, projectId) !== 'lectura';
export const canManage = (state: AppState, projectId: string) => roleIn(state, projectId) === 'lider';

/** Un evento solo lo cambia quien lo creó (los antiguos, sin creador, son del usuario). */
export const canEditEvent = (event: CalendarEvent) => !event.ownerId || isMe(event.ownerId);
