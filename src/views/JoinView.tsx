import { UserPlus } from 'lucide-react';
import { type FormEvent, useEffect, useState } from 'react';
import { LabelInput } from '../components/blocks/LabelInput';
import { navigate } from '../hooks/useHashRoute';
import { ROLES } from '../store/permissions';
import { type InvitePreview, invitesStore } from '../store/invites';
import { useAuth } from '../store/authState';

/** Pantalla de un enlace de invitación: confirma la carpeta y el rol, pide el nombre con el que te verán y te une. */
export function JoinView({ token }: { token: string }) {
  const { user } = useAuth();
  const api = invitesStore.api;
  const [preview, setPreview] = useState<InvitePreview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let alive = true;
    api
      ?.preview(token)
      .then((p) => alive && setPreview(p))
      .catch((e: Error) => alive && setError(e.message));
    return () => {
      alive = false;
    };
  }, [api, token]);

  const join = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!api) return;
    const name = String(new FormData(e.currentTarget).get('name') ?? '');
    setBusy(true);
    setError(null);
    try {
      const projectId = await api.join(token, name);
      // la carpeta aparece en la app cuando llega de Firestore; mientras, se va a su página
      navigate(`projects/${encodeURIComponent(projectId)}`);
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  };

  return (
    <main className="flex min-h-screen items-center justify-center bg-surface px-space-md py-space-lg">
      <div className="card flex w-full max-w-sm flex-col gap-space-md p-space-lg">
        <h1 className="text-headline-md font-semibold">Te invitan a una carpeta</h1>
        {!preview && !error && <p className="text-body-sm text-on-surface-variant">Comprobando la invitación…</p>}
        {error && (
          <p role="alert" className="text-body-sm text-error">
            {error}
          </p>
        )}
        {preview && (
          <form onSubmit={join} className="flex flex-col gap-space-md">
            <p className="text-body-md">
              Vas a entrar en <b>{preview.projectName}</b> como <b>{ROLES[preview.role].label}</b>.
            </p>
            <p className="text-label-sm text-outline">{ROLES[preview.role].hint}</p>
            <LabelInput label="Tu nombre en la carpeta" name="name" maxLength={30} defaultValue={user?.name ?? ''} autoComplete="name" />
            <button type="submit" className="btn btn-primary w-full justify-center" disabled={busy}>
              <UserPlus size={16} aria-hidden="true" />
              Unirme a la carpeta
            </button>
          </form>
        )}
        <a href="#" className="text-center text-label-sm text-outline hover:text-on-surface hover:underline">
          Ir a mi espacio
        </a>
      </div>
    </main>
  );
}
