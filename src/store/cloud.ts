// Nube con Firebase: inicio de sesión (Google o email + contraseña) y datos compartidos en Firestore.
// Se carga solo si hay configuración (ver lib/cloudConfig). Lee con listeners en tiempo real, monta un AppState
// y lo publica en el store; al cambiar algo, escribe solo los documentos que cambiaron (ver cloudModel).
import { initializeApp } from 'firebase/app';
import {
  GoogleAuthProvider,
  connectAuthEmulator,
  createUserWithEmailAndPassword,
  getAuth,
  onAuthStateChanged,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut as firebaseSignOut,
  updateProfile,
  type User,
} from 'firebase/auth';
import {
  FieldPath,
  arrayUnion,
  collection,
  connectFirestoreEmulator,
  doc,
  getDoc,
  initializeFirestore,
  limitToLast,
  onSnapshot,
  orderBy,
  persistentLocalCache,
  persistentMultipleTabManager,
  query,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type DocumentData,
  type Firestore,
  type QuerySnapshot,
  type Unsubscribe,
} from 'firebase/firestore';
import { ME_ID } from '../constants';
import { firebaseConfig } from '../lib/cloudConfig';
import { createId } from '../lib/id';
import type { AppState, CalendarEvent, ChatMessage, Project, ProjectDoc, Role, Settings, Task } from '../types';
import { authStore } from './authState';
import { type InviteApi, invitesStore } from './invites';
import { type CloudWrite, type Data, type PrivateData, type Profile, createdAtOf, diffWrites, docToProject, emptyState, paths, stripMeta } from './cloudModel';
import { createSampleData } from './sample';
import { setSessionUser, type SessionUser } from './session';
import { store } from './store';
import { createIdleTimer } from './timer';
import { notify } from './toasts';

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
auth.languageCode = 'es';
const db: Firestore = initializeFirestore(app, { localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }) });
// desarrollo: VITE_FIREBASE_EMULATORS=1 usa los emuladores locales (npx firebase-tools emulators:start --only auth,firestore)
if (import.meta.env.VITE_FIREBASE_EMULATORS === '1') {
  connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
  connectFirestoreEmulator(db, '127.0.0.1', 8200);
}

const MESSAGES_PER_PROJECT = 300;
const BATCH_LIMIT = 400;
const UPLOAD_DISMISSED_KEY = 'gestor-tiempo:subida-descartada';

const defaultSettings = (name: string): Settings => ({ ...createSampleData({ createId }).settings, name });

// ---------- lo que llega de Firestore ----------

interface ProjectFeed {
  data: Data;
  tasks: Task[];
  messages: ChatMessage[];
  docs: ProjectDoc[];
  stop: Unsubscribe[];
}

let user: SessionUser | null = null;
let privateData: PrivateData | null = null;
let projectsLoaded = false;
let eventsLoaded = false;
const feeds = new Map<string, ProjectFeed>();
let events: CalendarEvent[] = [];
/** Perfil de cada email (null = aún no ha entrado nunca: invitación pendiente). */
const profiles = new Map<string, Profile | null>();
const inFlight = new Set<string>();
/** createdAt y createdBy ya guardados, por ruta: se conservan al reescribir un documento. */
const created = new Map<string, number>();
const creators = new Map<string, string>();
let stopAll: Unsubscribe[] = [];

function remember(path: string, data: Data) {
  const at = createdAtOf(data);
  if (at) created.set(path, at);
  if (typeof data.createdBy === 'string') creators.set(path, data.createdBy);
}

const rows = <T>(snap: QuerySnapshot<DocumentData>, base: string) =>
  snap.docs
    .map((d) => {
      const data = d.data() as Data;
      remember(`${base}/${d.id}`, data);
      return { createdAt: createdAtOf(data), item: { ...stripMeta<T>(data), id: d.id } as T };
    })
    .sort((a, b) => a.createdAt - b.createdAt)
    .map((r) => r.item);

/**
 * Lee el perfil (nombre) de cada miembro que aún no tenemos. Quien no tiene perfil todavía (no ha entrado) se vuelve
 * a pedir con cada cambio de las carpetas: así su nombre aparece en cuanto se une, sin recargar.
 */
function loadProfiles() {
  for (const feed of feeds.values()) {
    for (const email of Object.keys((feed.data.roles ?? {}) as Data)) {
      if (profiles.get(email) || inFlight.has(email)) continue;
      inFlight.add(email);
      getDoc(doc(db, paths.profile(email)))
        .then((snap) => profiles.set(email, snap.exists() ? (snap.data() as Profile) : null))
        .catch(() => undefined)
        .finally(() => {
          inFlight.delete(email);
          schedule();
        });
    }
  }
}

let scheduled = false;
/** Junta varias llegadas seguidas de Firestore en un solo repintado. */
function schedule() {
  if (scheduled) return;
  scheduled = true;
  queueMicrotask(() => {
    scheduled = false;
    publish();
  });
}

function assemble(): AppState {
  const priv = privateData ?? { settings: defaultSettings(user?.name ?? ''), logs: [], timer: createIdleTimer() };
  const list = [...feeds.entries()].sort(([, a], [, b]) => createdAtOf(a.data) - createdAtOf(b.data));
  const projects: Project[] = list.map(([id, f]) => docToProject(id, f.data, profiles));
  return {
    ...emptyState(priv.settings),
    settings: priv.settings,
    logs: priv.logs ?? [],
    timer: priv.timer ?? createIdleTimer(),
    projects,
    tasks: list.flatMap(([, f]) => f.tasks),
    messages: list.flatMap(([, f]) => f.messages),
    docs: list.flatMap(([, f]) => f.docs),
    events,
  };
}

function publish() {
  if (!user) return;
  store.receive(assemble());
  const status = authStore.get().status;
  if (status === 'syncing' && privateData && projectsLoaded && eventsLoaded) {
    let dismissed = false;
    try {
      dismissed = localStorage.getItem(UPLOAD_DISMISSED_KEY) === user.uid;
    } catch {
      /* sin almacenamiento: se ofrece igual */
    }
    const local = store.localData();
    authStore.set({ status: 'ready', offerUpload: !dismissed && feeds.size === 0 && !!local && local.projects.length > 0 });
  }
}

const listenError = (what: string, onFail?: () => void) => (error: Error) => {
  console.warn(`Firestore: no se pudo leer ${what}`, error);
  if (onFail) {
    // sin esto la app se quedaría cargando para siempre: se sigue con lo que haya y se avisa
    onFail();
    notify({ kind: 'error', title: `No se pudo leer ${what}`, body: (error as { code?: string }).code ?? error.message });
    schedule();
  }
};

function watchProject(id: string, data: Data) {
  const existing = feeds.get(id);
  if (existing) {
    existing.data = data;
    return;
  }
  const feed: ProjectFeed = { data, tasks: [], messages: [], docs: [], stop: [] };
  feeds.set(id, feed);
  const base = paths.project(id);
  // los enlaces de invitación solo los puede listar un líder
  if (user && (data.roles as Data | undefined)?.[user.email] === 'lider') {
    feed.stop.push(
      onSnapshot(
        query(collection(db, 'invites'), where('projectId', '==', id), where('active', '==', true)),
        (snap) =>
          invitesStore.setProject(
            id,
            snap.docs.map((d) => {
              const v = d.data();
              return { token: d.id, projectId: id, projectName: str(v.projectName, ''), role: (v.role as Role) ?? 'lectura', email: str(v.email, ''), createdBy: str(v.createdBy, '') };
            }),
          ),
        listenError('los enlaces de invitación'),
      ),
    );
  }
  feed.stop.push(
    onSnapshot(collection(db, base, 'tasks'), (snap) => ((feed.tasks = rows<Task>(snap, `${base}/tasks`)), schedule()), listenError('las tareas')),
    onSnapshot(
      query(collection(db, base, 'messages'), orderBy('at'), limitToLast(MESSAGES_PER_PROJECT)),
      (snap) => ((feed.messages = rows<ChatMessage>(snap, `${base}/messages`).sort((a, b) => a.at - b.at)), schedule()),
      listenError('el chat'),
    ),
    onSnapshot(collection(db, base, 'docs'), (snap) => ((feed.docs = rows<ProjectDoc>(snap, `${base}/docs`)), schedule()), listenError('los documentos')),
  );
}

function unwatchProject(id: string) {
  feeds.get(id)?.stop.forEach((stop) => stop());
  feeds.delete(id);
  invitesStore.setProject(id, []);
}

const str = (v: unknown, fallback: string) => (typeof v === 'string' ? v : fallback);

// ---------- enlaces de invitación ----------

const MEMBER_COLORS = ['#3b82f6', '#10b981', '#f59e0b', '#f43f5e', '#8b5cf6'];

const invitesApi: InviteApi = {
  async create(projectId, role, email) {
    const u = user;
    if (!u) throw new Error('Inicia sesión para invitar.');
    const project = store.getSnapshot().state.projects.find((p) => p.id === projectId);
    if (!project) throw new Error('La carpeta ya no existe.');
    const token = createId();
    await setDoc(doc(db, 'invites', token), {
      projectId,
      projectName: project.name,
      role,
      email: email.trim().toLowerCase(),
      createdBy: u.email,
      createdAt: Date.now(),
      active: true,
    });
    return token;
  },
  async revoke(token) {
    await updateDoc(doc(db, 'invites', token), { active: false });
  },
  async preview(token) {
    const snap = await getDoc(doc(db, 'invites', token));
    const v = snap.data();
    if (!snap.exists() || v?.active !== true) throw new Error('Esta invitación ya no existe o se ha desactivado.');
    return { projectId: str(v.projectId, ''), projectName: str(v.projectName, 'Carpeta'), role: (v.role as Role) ?? 'lectura' };
  },
  async join(token, name) {
    const u = user;
    if (!u) throw new Error('Inicia sesión para unirte.');
    const invite = await invitesApi.preview(token);
    const displayName = name.trim() || u.name;
    // el nombre va primero a su perfil: así los demás miembros lo ven en cuanto se une
    await setDoc(doc(db, paths.profile(u.email)), { name: displayName, photoURL: u.photoURL }, { merge: true });
    profiles.set(u.email, { name: displayName, photoURL: u.photoURL });
    // las reglas exigen que el cambio añada solo a quien entra, con el rol de la invitación, y que la invitación sea de esta carpeta
    await updateDoc(
      doc(db, paths.project(invite.projectId)),
      new FieldPath('roles', u.email),
      invite.role,
      'memberEmails',
      arrayUnion(u.email),
      'members',
      arrayUnion({ id: u.email, email: u.email, name: displayName, color: MEMBER_COLORS[u.email.length % MEMBER_COLORS.length], role: invite.role }),
      'joinedVia',
      token,
    );
    return invite.projectId;
  },
};
invitesStore.api = invitesApi;

function startListening(u: SessionUser) {
  stopAll.push(
    onSnapshot(
      doc(db, paths.private(u.uid)),
      (snap) => {
        const first = !privateData;
        if (snap.exists()) {
          privateData = snap.data() as PrivateData;
        } else {
          // cuenta nueva: ajustes de serie con su nombre
          privateData = { settings: defaultSettings(u.name), logs: [], timer: createIdleTimer() };
          void setDoc(doc(db, paths.private(u.uid)), JSON.parse(JSON.stringify(privateData)));
        }
        if (first) {
          // perfil público con el nombre de sus ajustes: así los demás miembros lo ven (y deja de salir «pendiente»)
          const profile = { name: privateData.settings.name || u.name, photoURL: u.photoURL };
          profiles.set(u.email, profile);
          void setDoc(doc(db, paths.profile(u.email)), profile, { merge: true }).catch(listenError('tu perfil'));
        }
        schedule();
      },
      listenError('tus ajustes', () => (privateData ??= { settings: defaultSettings(u.name), logs: [], timer: createIdleTimer() })),
    ),
    onSnapshot(
      query(collection(db, 'projects'), where('memberEmails', 'array-contains', u.email)),
      (snap) => {
        const ids = new Set(snap.docs.map((d) => d.id));
        for (const id of [...feeds.keys()]) if (!ids.has(id)) unwatchProject(id);
        for (const d of snap.docs) {
          remember(paths.project(d.id), d.data());
          watchProject(d.id, d.data());
        }
        projectsLoaded = true;
        loadProfiles();
        schedule();
      },
      listenError('tus carpetas', () => (projectsLoaded = true)),
    ),
    onSnapshot(
      query(collection(db, 'events'), where('attendees', 'array-contains', u.email)),
      (snap) => {
        events = rows<CalendarEvent>(snap, 'events').sort((a, b) => a.date.localeCompare(b.date) || a.start.localeCompare(b.start));
        eventsLoaded = true;
        schedule();
      },
      listenError('tus eventos', () => (eventsLoaded = true)),
    ),
  );
}

function stopListening() {
  stopAll.forEach((stop) => stop());
  stopAll = [];
  for (const id of [...feeds.keys()]) unwatchProject(id);
  events = [];
  privateData = null;
  projectsLoaded = false;
  eventsLoaded = false;
}

// ---------- lo que se escribe ----------

const ERRORS: Record<string, string> = {
  'permission-denied': 'No tienes permiso para este cambio (puede que tu rol en la carpeta haya cambiado).',
  unavailable: 'Sin conexión: se guardará al volver a tener red.',
};

/** Aplica las escrituras por fases (carpetas primero, borrado de carpetas al final) y en lotes. */
async function apply(writes: CloudWrite[]) {
  for (const phase of [0, 1, 2] as const) {
    const group = writes.filter((w) => w.phase === phase);
    for (let i = 0; i < group.length; i += BATCH_LIMIT) {
      const batch = writeBatch(db);
      for (const w of group.slice(i, i + BATCH_LIMIT)) {
        if (w.data === null) batch.delete(doc(db, w.path));
        else if (w.merge) batch.set(doc(db, w.path), w.data, { merge: true });
        else batch.set(doc(db, w.path), w.data);
      }
      await batch.commit();
    }
  }
}

function push(prev: AppState, next: AppState) {
  if (!user) return;
  const u = user;
  const writes = diffWrites(prev, next, { uid: u.uid, me: u.email, now: Date.now(), createdAt: (p) => created.get(p), createdBy: (p) => creators.get(p) });
  for (const w of writes) if (w.data && !created.has(w.path) && typeof w.data.createdAt === 'number') created.set(w.path, w.data.createdAt);
  if (!writes.length) return;
  if (prev.settings.name !== next.settings.name) profiles.set(u.email, { name: next.settings.name, photoURL: u.photoURL });
  apply(writes).catch((error: { code?: string; message?: string }) => {
    console.warn('No se pudo guardar en la nube', error);
    const code = (error.code ?? '').replace(/^firestore\//, '');
    notify({ kind: 'error', title: 'No se guardó el cambio', body: ERRORS[code] ?? error.message ?? 'Error desconocido' });
    schedule(); // vuelve a mostrar lo que de verdad hay en la nube
  });
}

// ---------- subir los datos de este navegador ----------

/** Copia a la cuenta las carpetas, tareas, eventos, documentos, horas y ajustes que había en local. El usuario queda de líder. */
function uploadLocalData() {
  const local = store.localData();
  const u = user;
  if (!local || !u) return;
  const mine = (id: string) => (id === ME_ID ? u.email : id);
  // ids nuevos para carpetas y eventos: son globales en Firestore y los de muestra («app», «web»…) chocarían entre cuentas
  const projectIds = new Map(local.projects.map((p) => [p.id, createId()]));
  const projectOf = (id: string) => projectIds.get(id) ?? id;
  store.update((draft) => {
    draft.projects.push(
      ...local.projects.map((p) => ({
        ...p,
        id: projectOf(p.id),
        members: [
          { id: u.email, email: u.email, name: draft.settings.name, color: '#a5b4fc', role: 'lider' as const },
          ...p.members.filter((m) => m.email && m.email !== u.email).map((m) => ({ ...m, id: m.email! })),
        ],
      })),
    );
    draft.tasks.push(...local.tasks.filter((t) => projectIds.has(t.projectId)).map((t) => ({ ...t, projectId: projectOf(t.projectId) })));
    draft.docs.push(...local.docs.filter((d) => projectIds.has(d.projectId)).map((d) => ({ ...d, projectId: projectOf(d.projectId), authorId: u.email })));
    // los mensajes solo pueden firmarse por quien los escribe: se suben los propios
    draft.messages.push(
      ...local.messages.filter((m) => projectIds.has(m.projectId) && m.authorId === ME_ID).map((m) => ({ ...m, projectId: projectOf(m.projectId), authorId: u.email })),
    );
    draft.events.push(
      ...local.events.map((e) => ({
        ...e,
        id: createId(),
        projectId: projectOf(e.projectId),
        ownerId: u.email,
        attendees: [u.email, ...(e.attendees ?? []).map(mine).filter((a) => a.includes('@') && a !== u.email)],
      })),
    );
    draft.logs.push(...local.logs.map((l) => ({ ...l, projectId: projectOf(l.projectId) })));
    draft.settings = { ...local.settings, name: draft.settings.name, homeLayout: undefined };
  });
  dismissUpload();
  notify({ kind: 'success', title: 'Datos subidos a tu cuenta', body: 'Tus carpetas ya están en la nube y eres su líder.' });
}

function dismissUpload() {
  try {
    if (user) localStorage.setItem(UPLOAD_DISMISSED_KEY, user.uid);
  } catch {
    /* sin almacenamiento */
  }
  authStore.set({ offerUpload: false });
}

// ---------- sesión ----------

const AUTH_ERRORS: Record<string, string> = {
  'auth/invalid-credential': 'Email o contraseña incorrectos.',
  'auth/invalid-email': 'El email no es válido.',
  'auth/user-not-found': 'No hay ninguna cuenta con ese email.',
  'auth/wrong-password': 'Email o contraseña incorrectos.',
  'auth/email-already-in-use': 'Ya hay una cuenta con ese email. Entra con ella (o con Google si es un Gmail).',
  'auth/weak-password': 'La contraseña debe tener al menos 6 caracteres.',
  'auth/popup-closed-by-user': 'Se cerró la ventana de Google antes de terminar.',
  'auth/popup-blocked': 'El navegador bloqueó la ventana de Google. Permite las ventanas emergentes e inténtalo de nuevo.',
  'auth/unauthorized-domain': 'Este dominio no está autorizado en Firebase (Authentication → Settings → Authorized domains).',
  'auth/too-many-requests': 'Demasiados intentos. Espera un momento y vuelve a probar.',
  'auth/network-request-failed': 'Sin conexión con Firebase.',
};

/** Ejecuta una acción de acceso mostrando «ocupado» y traduciendo el error. */
async function attempt(action: () => Promise<unknown>) {
  authStore.set({ busy: true, error: null });
  try {
    await action();
  } catch (error) {
    const code = (error as { code?: string }).code ?? '';
    authStore.set({ error: AUTH_ERRORS[code] ?? (error as Error).message ?? 'No se pudo completar' });
  } finally {
    authStore.set({ busy: false });
  }
}

function toSessionUser(u: User): SessionUser {
  const email = (u.email ?? '').toLowerCase();
  return { uid: u.uid, email, name: u.displayName || email.split('@')[0], photoURL: u.photoURL ?? '' };
}

function begin(u: User) {
  user = toSessionUser(u);
  setSessionUser(user);
  store.attachCloud(push);
  store.receive(emptyState(defaultSettings(user.name)));
  authStore.set({ status: 'syncing', user, error: null });
  profiles.set(user.email, { name: user.name, photoURL: user.photoURL });
  startListening(user);
}

function end() {
  stopListening();
  user = null;
  setSessionUser(null);
  store.attachCloud(null);
  store.receive(emptyState(defaultSettings('')));
}

onAuthStateChanged(auth, (u) => {
  end();
  if (!u) return authStore.set({ status: 'signedOut', user: null, offerUpload: false });
  if (!u.emailVerified) return authStore.set({ status: 'unverified', user: toSessionUser(u) });
  begin(u);
});

authStore.register({
  signInWithGoogle: () => attempt(() => signInWithPopup(auth, new GoogleAuthProvider())),
  signInWithEmail: (email, password) => attempt(() => signInWithEmailAndPassword(auth, email.trim(), password)),
  signUpWithEmail: (name, email, password) =>
    attempt(async () => {
      const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
      if (name.trim()) await updateProfile(cred.user, { displayName: name.trim() });
      await sendEmailVerification(cred.user);
      authStore.set({ status: 'unverified', user: toSessionUser(cred.user) });
    }),
  resetPassword: (email) =>
    attempt(async () => {
      await sendPasswordResetEmail(auth, email.trim());
      notify({ kind: 'success', title: 'Correo enviado', body: 'Sigue el enlace para elegir otra contraseña.' });
    }),
  resendVerification: () =>
    attempt(async () => {
      if (auth.currentUser) await sendEmailVerification(auth.currentUser);
      notify({ kind: 'success', title: 'Correo de verificación enviado' });
    }),
  checkVerified: () =>
    attempt(async () => {
      const current = auth.currentUser;
      if (!current) return;
      await current.reload();
      // el token debe renovarse para que las reglas vean email_verified
      await current.getIdToken(true);
      if (current.emailVerified) {
        end();
        begin(current);
      } else authStore.set({ error: 'Aún no consta la verificación. Abre el enlace del correo y vuelve a pulsar.' });
    }),
  signOut: () => attempt(() => firebaseSignOut(auth)),
  uploadLocalData,
  dismissUpload,
});
