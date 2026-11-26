# Gestor tiempo

Aplicación para gestionar el tiempo personal: tareas en tablero, calendario, carpetas de proyectos, temporizador
pomodoro que registra horas y analíticas de productividad. Modo oscuro, en español.

Funciona en el navegador, como web con datos en la nube o como app de escritorio para Windows (con instalador).

**Stack:** React 19 · TypeScript · Vite · Tailwind CSS v4 · framer-motion · lucide-react · Electron · Vitest · ESLint

## Funciones

- **Inicio** personalizable: los bloques (indicadores, agenda, prioridades, proyectos…) se colocan libremente en una
  cuadrícula de 12 columnas. Pulsa *Personalizar*, arrastra cada bloque a la celda que quieras y cambia su ancho.
- **Tareas** en tablero con filtros por carpeta, prioridad y búsqueda.
- **Calendario** por día, semana, mes o carpeta.
- **Proyectos**: cada carpeta lleva a sus tareas o se abre en su sitio con sus tareas y su cronograma.
- **Trabajo en equipo** (con Firebase): cuentas con Google o email, carpetas compartidas por Gmail con roles
  (líder, editor, solo lectura), chat en directo, documentos para todo el grupo y reuniones con varios asistentes.
- **Tiempo estimado** por tarea, que usan el gantt y el calendario.
- **Analíticas**: foco por carpeta (barras sobre la línea) y tareas completadas (barras bajo la línea), por días o
  semanas, y exportación a CSV/JSON.

## Empezar

Requiere Node.js 20.19 o superior.

```bash
npm install
npm run dev        # http://localhost:5173
```

| Comando             | Qué hace                                                        |
| ------------------- | --------------------------------------------------------------- |
| `npm run dev`       | Servidor de desarrollo                                          |
| `npm run build`     | Comprueba tipos y compila la web en `dist/`                     |
| `npm start`         | Sirve `dist/` con la API de datos (`server.cjs`) en el puerto 3000 |
| `npm run desktop`   | Abre la app de escritorio sin empaquetar                        |
| `npm run installer` | Genera el instalador `release/GestorTiempo-Setup-<versión>.exe` |
| `npm test`          | Tests (Vitest)                                                  |
| `npm run test:rules`| Tests de las reglas de Firestore en el emulador (necesita Java) |
| `npm run deploy:rules` | Publica `firestore.rules` en tu proyecto de Firebase         |
| `npm run deploy:web`   | Compila y publica la web en `https://<proyecto>.web.app` (Firebase Hosting) |
| `npm run lint`      | ESLint                                                          |
| `npm run typecheck` | TypeScript                                                      |

## Dónde se guardan los datos

La app siempre guarda en el `localStorage` del navegador. Si la sirve `server.cjs`, además sincroniza con la API
`/api/state`, que guarda todo en un archivo JSON. Así los datos son los mismos en cualquier dispositivo.

Variables de `server.cjs`:

| Variable       | Por defecto         | Para qué                                                     |
| -------------- | ------------------- | ------------------------------------------------------------ |
| `PORT`         | `3000`              | Puerto                                                       |
| `DATA_FILE`    | `gestor-datos.json` | Archivo donde se guardan los datos                           |
| `APP_PASSWORD` | —                   | Si se define, el navegador pide usuario y contraseña         |

Si dos dispositivos editan a la vez, gana el último que guarda.

## Varias personas: cuentas y carpetas compartidas (Firebase)

Con un `.env` de Firebase la app pide iniciar sesión y guarda los datos en Firestore en lugar de `localStorage` y
`/api/state`. Sin él, todo funciona como arriba, en local y sin cuentas.

**Qué hay:**

- **Acceso** con Google o con email y contraseña. Las cuentas con email deben confirmar el correo antes de ver nada.
- **Carpetas compartidas.** El líder crea un **enlace de invitación** (Miembros → *Invitar*) con un rol:

  | Rol          | Puede                                                               |
  | ------------ | ------------------------------------------------------------------- |
  | Líder        | Todo: invitar, cambiar roles, quitar gente, editar y borrar la carpeta |
  | Editor       | Crear y editar tareas, eventos, escribir en el chat y en documentos |
  | Solo lectura | Ver tareas, gantt, chat y documentos, sin cambiar nada              |

  Quien abre el enlace entra con su cuenta, elige el nombre con el que le verá el grupo y se une con el rol del enlace.
  No hace falta su correo: el campo de correo es opcional y solo sirve para abrir tu cliente de correo con el mensaje y
  el enlace ya escritos. Desde *Enlaces activos* puedes copiar o desactivar cada enlace. Siempre queda al menos un líder.
- **Chat** y cambios en tiempo real: lo que escribe otro aparece sin recargar.
- **Documentos y notas**: todos los miembros los leen; líderes y editores los escriben.
- **Eventos con asistentes** (p. ej. reuniones): se marcan miembros de la carpeta o se invita por email, y el evento
  sale en el calendario de todos. Solo quien lo creó lo cambia.
- La primera vez, si la cuenta está vacía y el navegador tiene datos, la app ofrece subirlos (quedas de líder).

**Configurar (una vez):**

1. Crea un proyecto en [console.firebase.google.com](https://console.firebase.google.com).
2. *Authentication → Sign-in method*: activa **Google** y **Correo electrónico/contraseña**.
3. *Firestore Database → Crear base de datos* (modo producción).
4. *Configuración del proyecto → Tus apps → Web*: registra una app y copia su `firebaseConfig` en un `.env`
   (plantilla en `.env.example`).
5. Publica las reglas: `npm run deploy:rules` (la primera vez pide `npx firebase-tools login` y elegir el proyecto
   con `npx firebase-tools use --add`).
6. *Authentication → Settings → Authorized domains*: añade el dominio donde sirves la web y, para la app de
   escritorio, `127.0.0.1`.

Después `npm run build` (o `npm run installer`): la configuración queda dentro de la compilación. Las claves web de
Firebase no son secretas; lo que protege los datos son las reglas de `firestore.rules`, probadas con
`npm run installer`.

**Desarrollo con emuladores** (sin tocar el proyecto real): `npx firebase-tools emulators:start --only auth,firestore
--project demo-gestor` y en `.env` `VITE_FIREBASE_EMULATORS=1` con `VITE_FIREBASE_PROJECT_ID=demo-gestor` (el resto de
valores puede ser cualquiera).

## Desplegar

**Web con datos en la nube.** En un hosting que ejecute Node (Render, Railway, Fly…):

- Compilación: `npm install && npm run build`
- Arranque: `npm start`
- Define `APP_PASSWORD` (sin ella, cualquiera con el enlace ve y cambia los datos).
- Monta un disco persistente y apunta `DATA_FILE` a él, o los datos se pierden al reiniciar.

**Solo estático** (Netlify, GitHub Pages…): sube `dist/`. Funciona, pero cada navegador guarda sus propios datos.

**Escritorio (Windows).** `npm run installer` crea `release/GestorTiempo-Setup-<versión>.exe`: un asistente que deja
elegir la carpeta, crea accesos directos en el escritorio y el menú Inicio, y añade un desinstalador en *Aplicaciones
instaladas*. No pide permisos de administrador (se instala para el usuario actual). La app arranca el servidor por
dentro y guarda en `%APPDATA%\gestor-tiempo\gestor-datos.json`; desinstalarla no borra esos datos. Para que use la web
en la nube, crea en esa carpeta un `config.json` con `{"url": "https://tu-web"}`. El instalador no está firmado, así
que Windows SmartScreen puede avisar al abrirlo («Más información» → «Ejecutar de todas formas»).

## Estructura

```
index.html              Página de entrada de Vite
server.cjs              Servidor sin dependencias: sirve dist/ y la API /api/state
electron/main.cjs       App de escritorio: arranca server.cjs y lo muestra en una ventana
public/                 Archivos estáticos (favicon.svg = logo)
build/                  Icono de la app de escritorio (icon.svg → icon.png de 512 px)
src/
  main.tsx              Punto de entrada
  App.tsx               Layout: menú, cabecera, vista actual, panel de formularios, avisos, dock móvil
  routes.ts             Rutas (hash) → vista, con carga diferida
  actions.ts            Qué hace cada acción del usuario (mutación + aviso)
  types.ts, constants.ts
  store/
    store.ts            Estado inmutable, persistencia (localStorage + API, o la nube) y suscripción
    mutations.ts        Cambios de estado con validación (ValidationError), permisos y "deshacer"
    permissions.ts      Qué puede hacer el usuario en cada carpeta según su rol
    session.ts          Quién es el usuario (email en la nube, 'me' en local)
    cloud.ts            Firebase: acceso, listeners en tiempo real y escrituras (se carga aparte)
    cloudModel.ts       Forma de los datos en Firestore y cálculo de qué escribir (puro, con tests)
    authState.ts        Estado de la sesión para la interfaz
    selectors.ts        Consultas puras sobre el estado
    layout.ts           Colocación de los bloques de Inicio en la cuadrícula
    timer.ts            Temporizador de foco
    task.ts, toasts.ts, sample.ts
  hooks/                useStore, useHashRoute, useNow/useMinute, useElementWidth
  components/
    blocks/             Componentes de interacción, cada uno con su .css
    layout/             Sidebar, Header, Drawer
    forms/              Formularios de tarea, evento y carpeta
    ui/                 Piezas de la app: tarjetas, pomodoro, carpetas, cuadrícula de Inicio, primitivas
  views/                Una vista por página
  lib/                  Utilidades sin dependencias de la app (fechas, formato, CSV…)
  data/releases.ts      Historial de versiones (página Releases)
  styles/main.css       Tailwind + tokens del design system
tests/                  Lógica, mutaciones, distribución de Inicio y renderizado de todas las vistas
```

## Decisiones

- **Estado inmutable**: `store.update(fn)` aplica la mutación sobre una copia; si lanza (p. ej. validación) no cambia
  nada. Las mutaciones son funciones puras y están cubiertas por tests.
- **Sin compactar la cuadrícula**: los huecos que deja el usuario en Inicio se respetan; si un bloque cae sobre otro,
  el de debajo baja de fila.
- **Tailwind v4** con los tokens en `@theme` (`src/styles/main.css`). Las clases se escriben completas en el código
  para que Tailwind las detecte.
- **Fuentes autoalojadas** (Geist vía Fontsource): la app no hace peticiones a terceros.
- **Datos versionados** (`SCHEMA_VERSION`): si cambia su forma, se sube la versión.
