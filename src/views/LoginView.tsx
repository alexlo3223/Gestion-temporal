import { LogIn, MailCheck, RefreshCw, UserPlus } from 'lucide-react';
import { type FormEvent, type ReactNode, useState } from 'react';
import { LabelInput } from '../components/blocks/LabelInput';
import { authStore, useAuth } from '../store/authState';

/** Logo de Google (los colores son los oficiales del botón «Continuar con Google»). */
function GoogleMark() {
  return (
    <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true">
      <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34.1 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z" />
      <path fill="#FF3D00" d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34.1 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
      <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2c-2 1.5-4.5 2.4-7.2 2.4-5.2 0-9.6-3.3-11.3-7.9l-6.5 5C9.5 39.6 16.2 44 24 44z" />
      <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.3-2.3 4.3-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" />
    </svg>
  );
}

function Shell({ children }: { children: ReactNode }) {
  return (
    <main className="flex min-h-screen items-center justify-center bg-surface px-space-md py-space-lg">
      <div className="card flex w-full max-w-sm flex-col gap-space-md p-space-lg">
        <div className="flex flex-col items-center gap-space-xs text-center">
          <img src="/favicon.svg" alt="" width={40} height={40} className="rounded-lg" />
          <h1 className="text-headline-md font-semibold">Gestor tiempo</h1>
        </div>
        {children}
      </div>
    </main>
  );
}

function ErrorLine() {
  const { error } = useAuth();
  return error ? (
    <p role="alert" className="text-center text-label-sm text-error">
      {error}
    </p>
  ) : null;
}

/** Pantalla de acceso: Google o email y contraseña (entrar, crear cuenta o recuperar la contraseña). */
export function LoginView() {
  const { busy } = useAuth();
  const [mode, setMode] = useState<'login' | 'signup'>('login');
  const api = authStore.api();

  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    const email = String(data.get('email') ?? '');
    const password = String(data.get('password') ?? '');
    if (mode === 'signup') void api?.signUpWithEmail(String(data.get('name') ?? ''), email, password);
    else void api?.signInWithEmail(email, password);
  };
  const forgot = () => {
    const email = (document.querySelector<HTMLInputElement>('input[name="email"]')?.value ?? '').trim();
    if (!email) return authStore.set({ error: 'Escribe tu email arriba y vuelve a pulsar «¿Has olvidado la contraseña?».' });
    void api?.resetPassword(email);
  };

  return (
    <Shell>
      <p className="text-center text-body-sm text-on-surface-variant">
        {mode === 'login' ? 'Entra para ver tus carpetas y las que comparten contigo.' : 'Crea tu cuenta. Si te invitaron, usa el mismo email de la invitación.'}
      </p>
      <button type="button" className="btn btn-ghost w-full justify-center border border-outline-variant" onClick={() => void api?.signInWithGoogle()} disabled={busy || !api}>
        <GoogleMark />
        Continuar con Google
      </button>
      <div className="flex items-center gap-space-sm text-label-sm text-outline" aria-hidden="true">
        <span className="h-px flex-1 bg-outline-variant" />o con tu email<span className="h-px flex-1 bg-outline-variant" />
      </div>
      <form onSubmit={submit} className="flex flex-col gap-space-md">
        {mode === 'signup' && <LabelInput label="Nombre" name="name" autoComplete="name" maxLength={40} />}
        <LabelInput label="Email" name="email" type="email" required autoComplete="email" />
        <LabelInput label="Contraseña" name="password" type="password" required minLength={6} autoComplete={mode === 'signup' ? 'new-password' : 'current-password'} />
        <button type="submit" className="btn btn-primary w-full justify-center" disabled={busy || !api}>
          {mode === 'login' ? <LogIn size={16} aria-hidden="true" /> : <UserPlus size={16} aria-hidden="true" />}
          {mode === 'login' ? 'Entrar' : 'Crear cuenta'}
        </button>
      </form>
      <ErrorLine />
      <div className="flex flex-col items-center gap-1 text-label-sm">
        <button
          type="button"
          className="text-primary hover:underline"
          onClick={() => {
            setMode(mode === 'login' ? 'signup' : 'login');
            authStore.set({ error: null });
          }}
        >
          {mode === 'login' ? '¿No tienes cuenta? Créala' : '¿Ya tienes cuenta? Entra'}
        </button>
        {mode === 'login' && (
          <button type="button" className="text-outline hover:text-on-surface hover:underline" onClick={forgot}>
            ¿Has olvidado la contraseña?
          </button>
        )}
      </div>
    </Shell>
  );
}

/** Cuenta con email y contraseña sin confirmar: hasta que abra el enlace del correo no puede ver datos compartidos. */
export function VerifyEmailView() {
  const { user, busy } = useAuth();
  const api = authStore.api();
  return (
    <Shell>
      <div className="flex flex-col items-center gap-space-sm text-center">
        <MailCheck size={28} className="text-primary" aria-hidden="true" />
        <p className="text-body-md">
          Te hemos enviado un enlace a <b>{user?.email}</b>. Ábrelo para confirmar que el correo es tuyo y vuelve aquí.
        </p>
      </div>
      <button type="button" className="btn btn-primary w-full justify-center" onClick={() => void api?.checkVerified()} disabled={busy}>
        <RefreshCw size={16} aria-hidden="true" />
        Ya lo he confirmado
      </button>
      <ErrorLine />
      <div className="flex justify-center gap-space-md text-label-sm">
        <button type="button" className="text-primary hover:underline" onClick={() => void api?.resendVerification()} disabled={busy}>
          Reenviar correo
        </button>
        <button type="button" className="text-outline hover:text-on-surface hover:underline" onClick={() => void api?.signOut()}>
          Usar otra cuenta
        </button>
      </div>
    </Shell>
  );
}
