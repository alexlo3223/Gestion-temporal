import { Check } from 'lucide-react';
import { type SyntheticEvent, useRef, useState } from 'react';
import { shake } from '../../lib/shake';
import { ROLES } from '../../store/permissions';
import { invitesStore } from '../../store/invites';
import type { Role } from '../../types';
import { Button } from '@/components/shadcn/button';
import { Input } from '@/components/shadcn/input';
import { Label } from '@/components/shadcn/label';

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export interface CreatedInvite {
  token: string;
  role: Role;
  /** Correo al que se quiere mandar el enlace; vacío si no se indicó. */
  email: string;
}

/**
 * Crea un enlace de invitación para la carpeta. El correo es opcional: sirve solo para escribírselo con el botón de
 * enviar; el enlace funciona igual, y quien lo abre elige su nombre.
 */
export function ParticipantForm({ projectId, onDone }: { projectId: string; onDone: (invite?: CreatedInvite) => void }) {
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const field = useRef<HTMLInputElement | null>(null);

  const onSubmit = async (e: SyntheticEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = e.currentTarget;
    const data = Object.fromEntries(new FormData(form));
    const email = String(data.email ?? '').trim();
    if (email && !EMAIL.test(email)) {
      setError('Si lo escribes, el correo debe ser válido, p. ej. laura@gmail.com');
      shake(field.current);
      return;
    }
    const role = String(data.role ?? 'editor') as Role;
    const api = invitesStore.api;
    if (!api) return setError('Inicia sesión para invitar.');
    setBusy(true);
    setError(null);
    try {
      const token = await api.create(projectId, role, email);
      form.reset();
      onDone({ token, role, email });
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <form className="flex w-full max-w-md flex-col gap-4" onSubmit={onSubmit} noValidate>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor={`member-email-${projectId}`}>Correo para escribirle (opcional)</Label>
        <Input
          id={`member-email-${projectId}`}
          name="email"
          type="email"
          inputMode="email"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          placeholder="laura@gmail.com"
          ref={field}
          autoFocus
          aria-invalid={error ? true : undefined}
          aria-describedby={`member-hint-${projectId}`}
          onChange={() => error && setError(null)}
        />
        <p id={`member-hint-${projectId}`} className={error ? 'text-label-sm text-destructive' : 'text-label-sm text-muted-foreground'} role={error ? 'alert' : undefined}>
          {error ?? 'No hace falta. Con el correo, el botón de después abre tu correo con el enlace ya escrito.'}
        </p>
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor={`member-role-${projectId}`}>Rol de quien entre</Label>
        <select id={`member-role-${projectId}`} name="role" defaultValue="editor" className="input !h-9 cursor-pointer">
          {(Object.keys(ROLES) as Role[]).map((r) => (
            <option key={r} value={r} title={ROLES[r].hint}>
              {ROLES[r].label}
            </option>
          ))}
        </select>
      </div>
      <div className="flex gap-2">
        <Button type="submit" disabled={busy}>
          <Check />
          Crear enlace
        </Button>
        <Button type="button" variant="secondary" onClick={() => onDone()}>
          Cancelar
        </Button>
      </div>
    </form>
  );
}
