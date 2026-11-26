// Quién está usando la app. En local (sin Firebase) no hay sesión y el usuario es siempre `ME_ID`;
// en la nube es la cuenta con la que se ha entrado, identificada por su email.
import { ME_ID } from '../constants';

export interface SessionUser {
  uid: string;
  /** En minúsculas: es el id de miembro y la clave de los roles. */
  email: string;
  name: string;
  photoURL: string;
}

let user: SessionUser | null = null;

export const sessionUser = () => user;
/** Id del usuario actual como miembro, autor y asistente. */
export const meId = () => user?.email ?? ME_ID;
export const isMe = (id: string | undefined) => id === meId();

export function setSessionUser(next: SessionUser | null) {
  user = next;
}
