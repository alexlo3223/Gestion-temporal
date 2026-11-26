import { ChevronLeft, ChevronRight, X } from 'lucide-react';
import { useState } from 'react';
import { monthGridDays, parseISODate, startOfMonth, todayISO, toISODate } from '../../lib/dates';
import { formatDate } from '../../lib/format';

/* ══ Calendar picker ══════════════════════════════════════
   Mini calendario para elegir un día (el mismo que el del formulario de eventos).
   Envía el día como campo del formulario (`name`); vacío = sin fecha si `allowEmpty`. */

export function CalendarPicker({ name, legend, value, allowEmpty = false, error }: { name: string; legend: string; value: string; allowEmpty?: boolean; error?: string }) {
  const [date, setDate] = useState(value);
  const [month, setMonth] = useState(0);
  const base = parseISODate(date || todayISO());
  const days = monthGridDays(base, month);
  const shownMonth = startOfMonth(base, month);
  const today = todayISO();

  return (
    <fieldset className="flex flex-col gap-space-sm">
      <legend className="field-label flex w-full items-center justify-between">
        <span>{legend}</span>
        {allowEmpty && date && (
          <button type="button" onClick={() => setDate('')} className="flex items-center gap-0.5 text-label-sm font-normal text-primary hover:underline">
            <X size={12} aria-hidden="true" />
            Sin fecha
          </button>
        )}
      </legend>
      <input type="hidden" name={name} value={date} />

      <div className="rounded-xl bg-surface-container p-space-sm">
        <div className="mb-1 flex items-center justify-between">
          <button type="button" onClick={() => setMonth((m) => m - 1)} className="icon-btn" aria-label="Mes anterior">
            <ChevronLeft size={16} aria-hidden="true" />
          </button>
          <span className="text-label-md font-semibold first-letter:uppercase" aria-live="polite">
            {formatDate(toISODate(shownMonth), { month: 'long', year: 'numeric' })}
          </span>
          <button type="button" onClick={() => setMonth((m) => m + 1)} className="icon-btn" aria-label="Mes siguiente">
            <ChevronRight size={16} aria-hidden="true" />
          </button>
        </div>
        <div className="grid grid-cols-7 gap-0.5 text-center" role="group" aria-label={legend}>
          {days.slice(0, 7).map((d) => (
            <span key={d} className="py-1 text-label-caps text-outline uppercase" aria-hidden="true">
              {formatDate(d, { weekday: 'narrow' })}
            </span>
          ))}
          {days.map((d) => {
            const selected = d === date;
            const outside = parseISODate(d).getMonth() !== shownMonth.getMonth();
            return (
              <button
                key={d}
                type="button"
                onClick={() => setDate(d)}
                aria-pressed={selected}
                aria-label={formatDate(d, { weekday: 'long', day: 'numeric', month: 'long' })}
                className={`rounded-md py-1 text-label-md tabular-nums transition-colors ${
                  selected ? 'bg-primary font-semibold text-on-primary' : d === today ? 'text-primary hover:bg-surface-container-high' : 'hover:bg-surface-container-high'
                } ${outside && !selected ? 'text-outline/60' : ''}`}
              >
                {formatDate(d, { day: 'numeric' })}
              </button>
            );
          })}
        </div>
      </div>
      {error && <p className="text-label-sm text-error">{error}</p>}
    </fieldset>
  );
}
