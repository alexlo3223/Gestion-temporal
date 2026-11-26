// Configuración de Firebase desde el .env (ver .env.example). Sin ella la app funciona como antes: en local, sin cuentas.
const env = import.meta.env ?? {};

export const firebaseConfig = {
  apiKey: env.VITE_FIREBASE_API_KEY as string | undefined,
  authDomain: env.VITE_FIREBASE_AUTH_DOMAIN as string | undefined,
  projectId: env.VITE_FIREBASE_PROJECT_ID as string | undefined,
  storageBucket: env.VITE_FIREBASE_STORAGE_BUCKET as string | undefined,
  messagingSenderId: env.VITE_FIREBASE_MESSAGING_SENDER_ID as string | undefined,
  appId: env.VITE_FIREBASE_APP_ID as string | undefined,
};

/** ¿Hay nube configurada? Entonces hace falta iniciar sesión y los datos van a Firestore. */
export const cloudEnabled = Boolean(firebaseConfig.apiKey && firebaseConfig.projectId && firebaseConfig.authDomain);

/**
 * Dirección que se manda en las invitaciones. Por defecto la web publicada en Firebase Hosting (la de la app de escritorio
 * es 127.0.0.1, que tu compañero no puede abrir). `VITE_APP_URL` la cambia si la sirves en otro sitio.
 */
export const appUrl = (env.VITE_APP_URL as string | undefined) || (firebaseConfig.projectId ? `https://${firebaseConfig.projectId}.web.app` : '');
