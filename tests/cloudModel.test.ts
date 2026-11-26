import { describe, expect, it } from 'vitest';
import { diffWrites, docToProject, eventToDoc, projectToDoc, type DiffContext } from '../src/store/cloudModel';
import type { AppState } from '../src/types';
import { NOW, TODAY, createState } from './fixtures';

const ME = 'ana@gmail.com';
const diffCtx = (known: Record<string, number> = {}): DiffContext => ({ uid: 'uid-ana', me: ME, now: NOW, createdAt: (p) => known[p], createdBy: () => undefined });

/** Estado de una cuenta en la nube: la carpeta p1 con Ana de líder y Bea de editora. */
function cloudState(): AppState {
  const state = createState();
  state.projects[0].members = [
    { id: ME, email: ME, name: 'Ana', color: '#3b82f6', role: 'lider' },
    { id: 'bea@gmail.com', email: 'bea@gmail.com', name: 'Bea', color: '#10b981', role: 'editor' },
  ];
  return state;
}

describe('modelo de la nube', () => {
  it('una carpeta guarda roles por email y la lista de emails (lo que leen las reglas)', () => {
    const data = projectToDoc(cloudState().projects[0], { createdAt: 5, createdBy: ME });
    expect(data.roles).toEqual({ [ME]: 'lider', 'bea@gmail.com': 'editor' });
    expect(data.memberEmails).toEqual([ME, 'bea@gmail.com']);
    expect(data).toMatchObject({ name: 'Proyecto', createdAt: 5, createdBy: ME });
  });

  it('al leer, mandan los roles; el nombre sale del perfil y sin perfil es una invitación pendiente', () => {
    const data = projectToDoc(cloudState().projects[0], { createdAt: 5, createdBy: ME });
    data.roles = { [ME]: 'lider', 'bea@gmail.com': 'lectura' };
    const project = docToProject('p1', data, new Map([[ME, { name: 'Ana G.' }], ['bea@gmail.com', null]]));
    expect(project.members).toEqual([
      expect.objectContaining({ id: ME, name: 'Ana G.', role: 'lider' }),
      expect.objectContaining({ id: 'bea@gmail.com', name: 'Bea', role: 'lectura', pending: true }),
    ]);
  });

  it('un evento lleva siempre a su creador entre los asistentes', () => {
    const data = eventToDoc({ id: 'e1', title: 'R', projectId: 'p1', kind: 'reunion', date: TODAY, start: '10:00', end: '11:00', attendees: ['bea@gmail.com'] }, ME, 1);
    expect(data).toMatchObject({ ownerId: ME, attendees: [ME, 'bea@gmail.com'] });
  });

  it('solo escribe lo que cambió, en la ruta de su carpeta', () => {
    const prev = cloudState();
    const next = structuredClone(prev);
    next.tasks[0].title = 'Cambiada';
    expect(diffWrites(prev, next, diffCtx({ 'projects/p1/tasks/t1': 7 }))).toEqual([
      { path: 'projects/p1/tasks/t1', data: expect.objectContaining({ title: 'Cambiada', createdAt: 7 }), phase: 1 },
    ]);
    expect(diffWrites(prev, structuredClone(prev), diffCtx())).toEqual([]);
  });

  it('mover una tarea de carpeta la borra de la antigua; las carpetas se crean antes y se borran al final', () => {
    const prev = cloudState();
    const next = structuredClone(prev);
    next.projects.push({ ...structuredClone(prev.projects[0]), id: 'p2', name: 'Otra' });
    next.tasks[0].projectId = 'p2';
    next.messages.push({ id: 'm1', projectId: 'p2', authorId: ME, text: 'hola', at: NOW });
    const writes = diffWrites(prev, next, diffCtx());
    expect(writes.map((w) => [w.path, w.data === null ? 'borrar' : 'escribir', w.phase])).toEqual([
      ['projects/p2', 'escribir', 0],
      ['projects/p1/tasks/t1', 'borrar', 1],
      ['projects/p2/tasks/t1', 'escribir', 1],
      ['projects/p2/messages/m1', 'escribir', 1],
    ]);
    const gone = diffWrites(next, { ...next, projects: next.projects.slice(0, 1), tasks: [], messages: [] }, diffCtx());
    expect(gone.at(-1)).toEqual({ path: 'projects/p2', data: null, phase: 2 });
  });

  it('los ajustes, horas y temporizador van al documento privado; el nombre, también al perfil', () => {
    const prev = cloudState();
    const next = structuredClone(prev);
    next.settings.name = 'Ana García';
    const writes = diffWrites(prev, next, diffCtx());
    expect(writes.map((w) => w.path)).toEqual(['users/uid-ana/private/state', `profiles/${ME}`]);
    expect(writes[1]).toMatchObject({ data: { name: 'Ana García' }, merge: true });
  });
});
