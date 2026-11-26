import { CalendarPlus, Lock, Users } from 'lucide-react';
import { useState } from 'react';
import { actions } from '../../actions';
import { EVENT_KINDS } from '../../constants';
import { minutesToTime, todayISO } from '../../lib/dates';
import { canEdit, canEditEvent } from '../../store/permissions';
import { membersOf } from '../../store/selectors';
import { isMe, meId } from '../../store/session';
import type { AppState, CalendarEvent } from '../../types';
import { LabelInput } from '../blocks/LabelInput';
import { SlotPicker } from '../blocks/SlotPicker';
import { ColorDot } from '../ui/primitives';
import { DrawerTitle, type FieldError, FormFooter, SelectField, errorFor, handleSubmit } from './FormParts';

/**
 * Asistentes del evento (p. ej. una reunión): casillas con la gente de la carpeta, «Toda la carpeta» y un campo para
 * invitar por email a quien no esté en ella. Todos lo verán en su calendario. El creador va siempre.
 */
function AttendeesField({ state, projectId, selected, error }: { state: AppState; projectId: string; selected: string[]; error?: string }) {
  const people = membersOf(state, projectId).filter((m) => !isMe(m.id));
  const inProject = new Set(people.map((m) => m.id));
  const [checked, setChecked] = useState(() => new Set(selected.filter((id) => inProject.has(id))));
  const guests = selected.filter((id) => !inProject.has(id) && !isMe(id));
  const toggle = (id: string) => setChecked((prev) => {
    const next = new Set(prev);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    return next;
  });

  return (
    <fieldset className="flex flex-col gap-1.5">
      <div className="flex items-center justify-between gap-2">
        <legend className="field-label flex items-center gap-1.5">
          <Users size={14} aria-hidden="true" />
          Asistentes ({checked.size + guests.length + 1})
        </legend>
        {people.length > 0 && (
          <button type="button" className="text-label-sm text-primary hover:underline" onClick={() => setChecked(checked.size === people.length ? new Set() : new Set(people.map((m) => m.id)))}>
            {checked.size === people.length ? 'Quitar a todos' : 'Toda la gente de la carpeta'}
          </button>
        )}
      </div>
      {/* siempre se envía el campo, aunque no haya nadie marcado, para que desmarcar a todos se guarde */}
      <input type="hidden" name="attendees" value="" />
      <div className="scroll-contain flex max-h-40 flex-col gap-0.5 overflow-y-auto rounded-xl border border-outline-variant p-1">
        <p className="px-2 py-1.5 text-body-sm text-outline">Tú (organizas)</p>
        {people.length === 0 && <p className="px-2 pb-1.5 text-label-sm text-outline">Nadie más en esta carpeta. Invita por email abajo.</p>}
        {people.map((m) => (
          <label key={m.id} className="flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 text-body-sm hover:bg-surface-container">
            <input type="checkbox" name="attendees" value={m.id} checked={checked.has(m.id)} onChange={() => toggle(m.id)} className="size-4 shrink-0 accent-primary" />
            <ColorDot color={m.color} />
            <span className="min-w-0 flex-1 truncate">{m.name}</span>
            {m.email && <span className="truncate text-label-sm text-outline">{m.email}</span>}
          </label>
        ))}
      </div>
      <LabelInput label="Invitar por email (separa con comas)" name="guests" type="text" inputMode="email" autoCapitalize="none" defaultValue={guests.join(', ')} error={error} />
    </fieldset>
  );
}

export function EventForm({
  state,
  event,
  defaults = {},
  fieldError = null,
}: {
  state: AppState;
  event?: CalendarEvent;
  defaults?: { date?: string; start?: string; end?: string; projectId?: string };
  fieldError?: FieldError;
}) {
  const nextHour = Math.min(22, new Date().getHours() + 1);
  const projects = state.projects.filter((p) => canEdit(state, p.id) || p.id === event?.projectId);
  const [projectId, setProjectId] = useState(event?.projectId ?? defaults.projectId ?? projects[0]?.id ?? '');
  if (event && !canEditEvent(event)) {
    const owner = membersOf(state, event.projectId).find((m) => m.id === event.ownerId)?.name ?? event.ownerId;
    return (
      <div className="flex flex-col gap-space-md">
        <DrawerTitle Icon={CalendarPlus}>{event.title}</DrawerTitle>
        <p className="text-body-md text-on-surface-variant">
          {EVENT_KINDS[event.kind].label} · {event.date} · {event.start}–{event.end}
        </p>
        <p className="text-body-sm text-on-surface-variant">Asistentes: {(event.attendees ?? []).map((id) => (isMe(id) ? 'tú' : membersOf(state, event.projectId).find((m) => m.id === id)?.name ?? id)).join(', ')}</p>
        <p className="flex items-center gap-space-xs text-label-sm text-outline">
          <Lock size={14} aria-hidden="true" />
          Te invitó {owner}. Solo quien lo creó puede cambiarlo.
        </p>
        <div className="flex justify-end">
          <button type="button" onClick={actions.closeDrawer} className="btn btn-ghost">
            Cerrar
          </button>
        </div>
      </div>
    );
  }

  return (
    <form
      onSubmit={handleSubmit(actions.saveEvent)}
      onChange={(e) => {
        const target = e.target;
        if (target instanceof HTMLSelectElement && target.name === 'projectId') setProjectId(target.value);
      }}
      className="flex flex-col gap-space-lg"
    >
      <input type="hidden" name="id" value={event?.id ?? ''} />
      <DrawerTitle Icon={CalendarPlus}>{event ? 'Editar evento' : 'Nuevo evento'}</DrawerTitle>
      <LabelInput label="Título" name="title" required maxLength={120} autoFocus defaultValue={event?.title} error={errorFor(fieldError, 'title')} />
      <div className="grid grid-cols-2 gap-space-sm">
        <SelectField label="Carpeta" name="projectId" defaultValue={projectId}>
          {projects.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </SelectField>
        <SelectField label="Tipo" name="kind" defaultValue={event?.kind ?? 'reunion'}>
          {Object.entries(EVENT_KINDS).map(([key, k]) => (
            <option key={key} value={key}>
              {k.label}
            </option>
          ))}
        </SelectField>
      </div>
      <SlotPicker
        state={state}
        eventId={event?.id}
        date={event?.date ?? defaults.date ?? todayISO()}
        start={event?.start ?? defaults.start ?? minutesToTime(nextHour * 60)}
        end={event?.end ?? defaults.end ?? minutesToTime((nextHour + 1) * 60)}
        error={errorFor(fieldError, 'date') ?? errorFor(fieldError, 'start') ?? errorFor(fieldError, 'end')}
      />
      <AttendeesField key={projectId} state={state} projectId={projectId} selected={event?.attendees ?? [meId()]} error={errorFor(fieldError, 'guests')} />
      <FormFooter onDelete={event ? () => actions.deleteEvent(event.id) : undefined} />
    </form>
  );
}
