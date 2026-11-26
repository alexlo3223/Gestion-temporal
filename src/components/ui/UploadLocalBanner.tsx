import { CloudUpload, X } from 'lucide-react';
import { authStore, useAuth } from '../../store/authState';

/** Primera vez en la nube con datos en este navegador: se ofrece (una vez) copiarlos a la cuenta. */
export function UploadLocalBanner() {
  const { offerUpload } = useAuth();
  const api = authStore.api();
  if (!offerUpload || !api) return null;
  return (
    <section className="card mb-space-md flex flex-wrap items-center gap-space-sm" aria-label="Subir datos locales">
      <CloudUpload size={20} className="shrink-0 text-primary" aria-hidden="true" />
      <p className="min-w-48 flex-1 text-body-sm">Tu cuenta está vacía y este navegador tiene carpetas y tareas guardadas. ¿Las subes a tu cuenta? Quedarás como líder de cada carpeta.</p>
      <button type="button" className="btn btn-primary" onClick={api.uploadLocalData}>
        Subir mis datos
      </button>
      <button type="button" className="icon-btn" onClick={api.dismissUpload} aria-label="No, empezar de cero" title="No, empezar de cero">
        <X size={16} aria-hidden="true" />
      </button>
    </section>
  );
}
