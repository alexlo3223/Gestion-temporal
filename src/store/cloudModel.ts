// Cómo se guarda el estado de la app en Firestore. Funciones puras (sin Firebase) para poder probarlas:
// de documentos a AppState al leer, y de dos AppState (antes y después de un cambio) a la lista de escrituras.
//
//   profiles/{email}                 { name, photoURL }                    nombre visible de cada cuenta
//   users/{uid}/private/state        { settings, logs, timer }             lo personal
//   projects/{pid}                   carpeta + roles { email: rol } + memberEmails
//   projects/{pid}/tasks/{id}        Task
//   projects/{pid}/messages/{id}     ChatMessage
//   projects/{pid}/docs/{id}         ProjectDoc
//   events/{id}                      CalendarEvent con ownerId y attendees (emails)
import { SCHEMA_VERSION } from '../constants';
import type { AppState, CalendarEvent, ChatMessage, FocusLog, Member, Project, ProjectDoc, Role, Settings, Task, Timer } from '../types';
import { createIdleTimer } from './timer';

export type Data = Record<string, unknown>;

/** Una escritura: `data` null = borrar. Fase 0 crea/actualiza carpetas, 1 todo lo demás, 2 borra carpetas (las reglas leen la carpeta). */
export interface CloudWrite {
  path: string;
  data: Data | null;
  phase: 0 | 1 | 2;
  /** Mezclar con lo que ya hay en vez de reemplazar (el perfil conserva su foto). */
  merge?: boolean;
}

export interface PrivateData {
  settings: Settings;
  logs: FocusLog[];
  timer: Timer;
}

export interface Profile {
  name: string;
  photoURL?: string;
}

export const paths = {
  profile: (email: string) => `profiles/${email}`,
  private: (uid: string) => `users/${uid}/private/state`,
  project: (id: string) => `projects/${id}`,
  task: (t: Pick<Task, 'id' | 'projectId'>) => `projects/${t.projectId}/tasks/${t.id}`,
  message: (m: Pick<ChatMessage, 'id' | 'projectId'>) => `projects/${m.projectId}/messages/${m.id}`,
  doc: (d: Pick<ProjectDoc, 'id' | 'projectId'>) => `projects/${d.projectId}/docs/${d.id}`,
  event: (id: string) => `events/${id}`,
};

/** Firestore no admite `undefined`: se quitan los campos sin valor. */
const clean = <T>(value: T): Data => JSON.parse(JSON.stringify(value)) as Data;

const ROLE_SET = new Set<Role>(['lider', 'editor', 'lectura']);

// ---------- AppState → documentos ----------

export function projectToDoc(project: Project, meta: { createdAt: number; createdBy: string }): Data {
  const members = project.members
    .filter((m) => m.email)
    .map((m) => ({ id: m.email!, email: m.email!, name: m.name, color: m.color, role: m.role ?? 'editor' }));
  return clean({
    name: project.name,
    color: project.color,
    description: project.description,
    phases: project.phases,
    members,
    roles: Object.fromEntries(members.map((m) => [m.email, m.role])),
    memberEmails: members.map((m) => m.email),
    createdAt: meta.createdAt,
    createdBy: meta.createdBy,
  });
}

/** El creador va siempre entre los asistentes: así la consulta «eventos donde estoy» también le trae los suyos. */
export function eventToDoc(event: CalendarEvent, me: string, createdAt: number): Data {
  const ownerId = event.ownerId || me;
  return clean({ ...event, ownerId, attendees: [...new Set([ownerId, ...(event.attendees ?? [])])], createdAt });
}

// ---------- documentos → AppState ----------

const str = (v: unknown, fallback = '') => (typeof v === 'string' ? v : fallback);
const num = (v: unknown, fallback = 0) => (typeof v === 'number' && Number.isFinite(v) ? v : fallback);
const list = <T>(v: unknown): T[] => (Array.isArray(v) ? (v as T[]) : []);

/** Los roles del mapa `roles` mandan (es lo que leen las reglas); los nombres, el perfil de cada cuenta si existe. */
export function docToProject(id: string, data: Data, profiles: ReadonlyMap<string, Profile | null>): Project {
  const roles = (data.roles ?? {}) as Record<string, unknown>;
  const stored = new Map(list<Member>(data.members).map((m) => [m.email ?? m.id, m]));
  const members: Member[] = Object.keys(roles).map((email, i) => {
    const m = stored.get(email);
    const profile = profiles.get(email);
    const role = ROLE_SET.has(roles[email] as Role) ? (roles[email] as Role) : 'lectura';
    return {
      id: email,
      email,
      name: profile?.name || m?.name || email.split('@')[0],
      color: m?.color ?? ['#3b82f6', '#10b981', '#f59e0b', '#f43f5e', '#8b5cf6'][i % 5],
      role,
      // un perfil que aún no se ha leído (undefined) no se marca como pendiente
      ...(profile === null ? { pending: true } : {}),
    };
  });
  return { id, name: str(data.name, 'Carpeta'), color: str(data.color, '#a1a1aa'), description: str(data.description), phases: list(data.phases), members };
}

/** Quita los campos que solo existen en Firestore (createdAt…). */
export function stripMeta<T>(data: Data): T {
  const { createdAt: _createdAt, createdBy: _createdBy, ...rest } = data;
  return rest as T;
}

export const createdAtOf = (data: Data) => num(data.createdAt, 0);

/** Estado vacío de una cuenta recién creada (o mientras llegan sus datos). */
export function emptyState(settings: Settings): AppState {
  return { version: SCHEMA_VERSION, settings, projects: [], tasks: [], events: [], logs: [], messages: [], docs: [], timer: createIdleTimer() };
}

// ---------- diferencias ----------

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

function byId<T extends { id: string }>(items: T[]) {
  return new Map(items.map((item) => [item.id, item]));
}

/** Recorre una colección y emite set/delete para lo que cambió. `pathOf` puede cambiar si cambia la carpeta (tarea movida). */
function diffList<T extends { id: string }>(prev: T[], next: T[], pathOf: (item: T) => string, toData: (item: T, path: string) => Data, phase: 0 | 1, out: CloudWrite[]) {
  const before = byId(prev);
  const after = byId(next);
  for (const item of next) {
    const old = before.get(item.id);
    if (old && same(old, item)) continue;
    const path = pathOf(item);
    if (old && pathOf(old) !== path) out.push({ path: pathOf(old), data: null, phase: 1 });
    out.push({ path, data: toData(item, path), phase });
  }
  for (const item of prev) if (!after.has(item.id)) out.push({ path: pathOf(item), data: null, phase: phase === 0 ? 2 : 1 });
}

export interface DiffContext {
  uid: string;
  /** Email del usuario. */
  me: string;
  now: number;
  /** Fecha de creación ya guardada de un documento (para conservarla); undefined si es nuevo. */
  createdAt: (path: string) => number | undefined;
  /** Creador ya guardado de una carpeta. */
  createdBy: (path: string) => string | undefined;
}

/** Escrituras necesarias para pasar de `prev` a `next`. Solo se tocan los documentos que cambiaron. */
export function diffWrites(prev: AppState, next: AppState, ctx: DiffContext): CloudWrite[] {
  const out: CloudWrite[] = [];
  const created = (path: string) => ctx.createdAt(path) ?? ctx.now;

  diffList(prev.projects, next.projects, (p) => paths.project(p.id), (p, path) => projectToDoc(p, { createdAt: created(path), createdBy: ctx.createdBy(path) ?? ctx.me }), 0, out);
  diffList(prev.tasks, next.tasks, paths.task, (t, path) => clean({ ...t, createdAt: created(path) }), 1, out);
  diffList(prev.messages, next.messages, paths.message, (m) => clean(m), 1, out);
  diffList(prev.docs, next.docs, paths.doc, (d) => clean(d), 1, out);
  diffList(prev.events, next.events, (e) => paths.event(e.id), (e, path) => eventToDoc(e, ctx.me, created(path)), 1, out);

  if (!same(prev.settings, next.settings) || !same(prev.logs, next.logs) || !same(prev.timer, next.timer)) {
    out.push({ path: paths.private(ctx.uid), data: clean({ settings: next.settings, logs: next.logs, timer: next.timer }), phase: 1 });
  }
  if (prev.settings.name !== next.settings.name) out.push({ path: paths.profile(ctx.me), data: { name: next.settings.name }, phase: 1, merge: true });
  return out.sort((a, b) => a.phase - b.phase);
}
