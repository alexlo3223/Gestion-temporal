// Reglas de Firestore contra el emulador. Solo corre con él en marcha: `npm run test:rules`
// (arranca el emulador, pasa estos tests y lo apaga). Sin emulador se salta.
import { readFileSync } from 'node:fs';
import { assertFails, assertSucceeds, initializeTestEnvironment, type RulesTestEnvironment } from '@firebase/rules-unit-testing';
import { collection, deleteDoc, doc, getDoc, getDocs, query, setDoc, updateDoc, where } from 'firebase/firestore';
import { afterAll, beforeAll, beforeEach, describe, it } from 'vitest';
import { diffWrites, emptyState } from '../src/store/cloudModel';
import { createSampleData } from '../src/store/sample';

const host = process.env.FIRESTORE_EMULATOR_HOST;
const ANA = 'ana@gmail.com'; // líder
const BEA = 'bea@gmail.com'; // editora
const CARLOS = 'carlos@gmail.com'; // solo lectura
const DANI = 'dani@gmail.com'; // no es miembro

const project = {
  name: 'Proyecto',
  color: '#3b82f6',
  description: '',
  phases: [],
  members: [],
  roles: { [ANA]: 'lider', [BEA]: 'editor', [CARLOS]: 'lectura' },
  memberEmails: [ANA, BEA, CARLOS],
  createdAt: 1,
  createdBy: ANA,
};
const task = { id: 't1', title: 'Tarea', projectId: 'p1', status: 'todo' };

describe.skipIf(!host)('reglas de Firestore', () => {
  let env: RulesTestEnvironment;
  const as = (email: string, verified = true) => env.authenticatedContext(email.split('@')[0], { email, email_verified: verified }).firestore();

  beforeAll(async () => {
    const [hostname, port] = host!.split(':');
    env = await initializeTestEnvironment({ projectId: 'demo-gestor', firestore: { host: hostname, port: Number(port), rules: readFileSync('firestore.rules', 'utf8') } });
  });
  afterAll(() => env?.cleanup());
  beforeEach(async () => {
    await env.clearFirestore();
    await env.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await setDoc(doc(db, 'projects/p1'), project);
      await setDoc(doc(db, 'projects/p1/tasks/t1'), task);
      await setDoc(doc(db, 'projects/p1/docs/d1'), { id: 'd1', projectId: 'p1', title: 'Doc', body: '', authorId: ANA });
      await setDoc(doc(db, 'projects/p1/messages/m1'), { id: 'm1', projectId: 'p1', authorId: ANA, text: 'hola', at: 1 });
      await setDoc(doc(db, 'events/e1'), { id: 'e1', title: 'Reunión', ownerId: ANA, attendees: [ANA, DANI] });
    });
  });

  it('quien no es miembro no ve la carpeta ni sus tareas', async () => {
    await assertFails(getDoc(doc(as(DANI), 'projects/p1')));
    await assertFails(getDoc(doc(as(DANI), 'projects/p1/tasks/t1')));
  });

  it('sin correo verificado no se ve nada, aunque el email esté invitado', async () => {
    await assertFails(getDoc(doc(as(CARLOS, false), 'projects/p1')));
  });

  it('solo lectura ve tareas, chat y documentos pero no escribe', async () => {
    const db = as(CARLOS);
    await assertSucceeds(getDoc(doc(db, 'projects/p1/tasks/t1')));
    await assertSucceeds(getDoc(doc(db, 'projects/p1/docs/d1')));
    await assertSucceeds(getDoc(doc(db, 'projects/p1/messages/m1')));
    await assertFails(setDoc(doc(db, 'projects/p1/tasks/t1'), { ...task, title: 'x' }));
    await assertFails(setDoc(doc(db, 'projects/p1/messages/m2'), { id: 'm2', projectId: 'p1', authorId: CARLOS, text: 'hola', at: 2 }));
    await assertFails(setDoc(doc(db, 'projects/p1/docs/d2'), { id: 'd2', projectId: 'p1', title: 'x', body: '', authorId: CARLOS }));
  });

  it('el editor escribe tareas, chat y documentos, pero no cambia roles', async () => {
    const db = as(BEA);
    await assertSucceeds(setDoc(doc(db, 'projects/p1/tasks/t2'), { ...task, id: 't2' }));
    await assertSucceeds(setDoc(doc(db, 'projects/p1/messages/m2'), { id: 'm2', projectId: 'p1', authorId: BEA, text: 'hola', at: 2 }));
    await assertSucceeds(setDoc(doc(db, 'projects/p1/docs/d1'), { id: 'd1', projectId: 'p1', title: 'Editado', body: 'x', authorId: ANA }));
    await assertFails(setDoc(doc(db, 'projects/p1'), { ...project, roles: { ...project.roles, [CARLOS]: 'editor' } }));
    await assertFails(deleteDoc(doc(db, 'projects/p1')));
  });

  it('nadie firma mensajes en nombre de otro, y solo el autor o el líder los borran', async () => {
    await assertFails(setDoc(doc(as(BEA), 'projects/p1/messages/m3'), { id: 'm3', projectId: 'p1', authorId: ANA, text: 'falso', at: 3 }));
    await assertFails(deleteDoc(doc(as(BEA), 'projects/p1/messages/m1')));
    await assertSucceeds(deleteDoc(doc(as(ANA), 'projects/p1/messages/m1')));
  });

  it('el líder invita y cambia roles, pero la carpeta no puede quedarse sin líder', async () => {
    const db = as(ANA);
    await assertSucceeds(setDoc(doc(db, 'projects/p1'), { ...project, roles: { ...project.roles, [DANI]: 'lectura' }, memberEmails: [...project.memberEmails, DANI] }));
    await assertFails(setDoc(doc(db, 'projects/p1'), { ...project, roles: { [ANA]: 'editor', [BEA]: 'editor', [CARLOS]: 'lectura' } }));
    // roles y memberEmails deben coincidir
    await assertFails(setDoc(doc(db, 'projects/p1'), { ...project, memberEmails: [ANA] }));
  });

  it('al crear una carpeta, su creador debe ser líder', async () => {
    const mine = { ...project, roles: { [DANI]: 'lider' }, memberEmails: [DANI], createdBy: DANI };
    await assertSucceeds(setDoc(doc(as(DANI), 'projects/p2'), mine));
    await assertFails(setDoc(doc(as(DANI), 'projects/p3'), { ...mine, roles: { [DANI]: 'editor', [ANA]: 'lider' }, memberEmails: [DANI, ANA] }));
  });

  it('un asistente ve el evento; solo quien lo creó lo cambia', async () => {
    await assertSucceeds(getDoc(doc(as(DANI), 'events/e1')));
    await assertFails(getDoc(doc(as(BEA), 'events/e1')));
    await assertFails(setDoc(doc(as(DANI), 'events/e1'), { id: 'e1', title: 'Cambiada', ownerId: ANA, attendees: [ANA, DANI] }));
    await assertSucceeds(setDoc(doc(as(ANA), 'events/e1'), { id: 'e1', title: 'Cambiada', ownerId: ANA, attendees: [ANA, DANI, BEA] }));
    await assertFails(setDoc(doc(as(BEA), 'events/e2'), { id: 'e2', title: 'Falsa', ownerId: ANA, attendees: [ANA, BEA] }));
  });

  it('las consultas y escrituras que hace la app pasan las reglas', async () => {
    const db = as(DANI);
    // lo que escribe la app al crear una carpeta con una tarea, un mensaje, un documento y una reunión
    const prev = emptyState(createSampleData({ createId: () => 'x' }).settings);
    const next = structuredClone(prev);
    next.projects.push({ id: 'p9', name: 'Mía', color: '#10b981', description: '', phases: [], members: [{ id: DANI, email: DANI, name: 'Dani', color: '#fff', role: 'lider' }] });
    next.tasks.push({ id: 't9', title: 'T', description: '', projectId: 'p9', phaseId: '', priority: 'normal', status: 'todo', estimateMin: 30, spentMin: 0, start: '', dependsOn: [], due: '', doneAt: '' });
    next.messages.push({ id: 'm9', projectId: 'p9', authorId: DANI, text: 'hola', at: 1 });
    next.docs.push({ id: 'd9', projectId: 'p9', kind: 'nota', title: 'N', body: '', updatedAt: 1, authorId: DANI });
    next.events.push({ id: 'e9', title: 'R', projectId: 'p9', kind: 'reunion', date: '2026-11-20', start: '10:00', end: '11:00', attendees: [ANA] });
    const writes = diffWrites(prev, next, { uid: 'dani', me: DANI, now: 1, createdAt: () => undefined, createdBy: () => undefined });
    for (const phase of [0, 1, 2]) {
      for (const w of writes.filter((x) => x.phase === phase)) await assertSucceeds(w.data ? setDoc(doc(db, w.path), w.data, { merge: !!w.merge }) : deleteDoc(doc(db, w.path)));
    }
    // y las consultas con las que la app escucha
    await assertSucceeds(getDocs(query(collection(db, 'projects'), where('memberEmails', 'array-contains', DANI))));
    await assertSucceeds(getDocs(query(collection(db, 'events'), where('attendees', 'array-contains', DANI))));
    await assertSucceeds(getDocs(collection(db, 'projects/p9/tasks')));
    await assertSucceeds(getDoc(doc(as(ANA), 'events/e9'))); // la invitada ve la reunión
    // una consulta de carpetas sin el filtro de miembro se rechaza
    await assertFails(getDocs(collection(db, 'projects')));
  });

  describe('enlaces de invitación', () => {
    const invite = (over: Record<string, unknown> = {}) => ({ projectId: 'p1', projectName: 'Proyecto', role: 'editor', email: '', createdBy: ANA, createdAt: 1, active: true, ...over });
    beforeEach(async () => {
      await env.withSecurityRulesDisabled(async (ctx) => {
        const db = ctx.firestore();
        await setDoc(doc(db, 'invites/tok-editor'), invite());
        await setDoc(doc(db, 'invites/tok-off'), invite({ active: false }));
        await setDoc(doc(db, 'invites/tok-lider'), invite({ role: 'lider' }));
        await setDoc(doc(db, 'invites/tok-other'), invite({ projectId: 'p9' }));
      });
    });
    /** Entrar en p1 con el token dado, añadiéndose como `role` y sin tocar nada más. */
    const joinDoc = (token: string, role = 'editor', extra: Record<string, unknown> = {}) => ({
      ...project,
      roles: { ...project.roles, [DANI]: role },
      memberEmails: [...project.memberEmails, DANI],
      joinedVia: token,
      ...extra,
    });

    it('quien tiene un enlace activo entra en la carpeta con el rol del enlace', async () => {
      await assertSucceeds(setDoc(doc(as(DANI), 'projects/p1'), joinDoc('tok-editor')));
    });

    it('cualquiera con sesión puede leer un enlace por su token, pero no listarlos', async () => {
      await assertSucceeds(getDoc(doc(as(DANI), 'invites/tok-editor')));
      await assertFails(getDocs(collection(as(DANI), 'invites')));
    });

    it('un enlace desactivado, de otra carpeta, o sin enlace no sirve para entrar', async () => {
      await assertFails(setDoc(doc(as(DANI), 'projects/p1'), joinDoc('tok-off')));
      await assertFails(setDoc(doc(as(DANI), 'projects/p1'), joinDoc('tok-other')));
      await assertFails(setDoc(doc(as(DANI), 'projects/p1'), joinDoc('no-existe')));
      await assertFails(setDoc(doc(as(DANI), 'projects/p1'), joinDoc('')));
    });

    it('el rol que se asigna tiene que ser el del enlace', async () => {
      await assertFails(setDoc(doc(as(DANI), 'projects/p1'), joinDoc('tok-editor', 'lider')));
      await assertFails(setDoc(doc(as(DANI), 'projects/p1'), joinDoc('tok-lider', 'editor')));
      await assertSucceeds(setDoc(doc(as(DANI), 'projects/p1'), joinDoc('tok-lider', 'lider')));
    });

    it('al unirse no se puede cambiar nada más de la carpeta, ni añadir a otra persona', async () => {
      await assertFails(setDoc(doc(as(DANI), 'projects/p1'), joinDoc('tok-editor', 'editor', { name: 'Robada' })));
      await assertFails(setDoc(doc(as(DANI), 'projects/p1'), { ...joinDoc('tok-editor'), roles: { ...project.roles, [DANI]: 'editor', [CARLOS]: 'lider' } }));
    });

    it('quien ya es miembro no se vuelve a añadir con el enlace', async () => {
      await assertFails(setDoc(doc(as(BEA), 'projects/p1'), { ...project, joinedVia: 'tok-editor' }));
    });

    it('solo un líder crea enlaces, los lista y los desactiva', async () => {
      const fresh = { projectId: 'p1', projectName: 'Proyecto', role: 'lectura', createdBy: ANA, createdAt: 2, active: true, email: '' };
      await assertSucceeds(setDoc(doc(as(ANA), 'invites/tok-nuevo'), fresh));
      await assertFails(setDoc(doc(as(BEA), 'invites/tok-bea'), { ...fresh, createdBy: BEA }));
      await assertFails(setDoc(doc(as(ANA), 'invites/tok-falso'), { ...fresh, createdBy: BEA }));
      await assertFails(setDoc(doc(as(ANA), 'invites/tok-admin'), { ...fresh, role: 'admin' }));
      await assertSucceeds(getDocs(query(collection(as(ANA), 'invites'), where('projectId', '==', 'p1'), where('active', '==', true))));
      await assertFails(getDocs(query(collection(as(BEA), 'invites'), where('projectId', '==', 'p1'), where('active', '==', true))));
      await assertSucceeds(updateDoc(doc(as(ANA), 'invites/tok-editor'), { active: false }));
      await assertFails(updateDoc(doc(as(BEA), 'invites/tok-off'), { active: true }));
      await assertFails(updateDoc(doc(as(ANA), 'invites/tok-editor'), { role: 'lider' })); // solo se puede desactivar
    });
  });

  it('los datos privados son solo de su dueño', async () => {
    await assertSucceeds(setDoc(doc(as(ANA), 'users/ana/private/state'), { settings: {} }));
    await assertFails(getDoc(doc(as(BEA), 'users/ana/private/state')));
  });
});
