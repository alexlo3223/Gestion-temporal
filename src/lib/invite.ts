// Texto de la invitación y enlace mailto:. La app no envía correos: el enlace abre el cliente de correo del usuario
// con el mensaje ya escrito. El enlace lleva dentro la carpeta y el rol; quien lo abre elige su nombre.

export interface InviteParts {
  projectName: string;
  inviterName: string;
  /** Enlace completo de la invitación (con el token). */
  url: string;
}

export function inviteMessage({ projectName, inviterName, url }: InviteParts) {
  const subject = `${inviterName} te ha invitado a «${projectName}» en Gestor tiempo`;
  const body = [
    `Hola,`,
    ``,
    `${inviterName} te invita a la carpeta «${projectName}» en Gestor tiempo: tareas, chat y documentos compartidos.`,
    ``,
    `Abre este enlace, entra con tu cuenta de Google (o con email y contraseña) y elige el nombre con el que te verá el grupo:`,
    url,
  ].join('\n');
  return { subject, body };
}

/** Enlace mailto: con asunto y cuerpo codificados (saltos de línea, tildes y espacios incluidos). */
export function mailtoLink(to: string, parts: InviteParts) {
  const { subject, body } = inviteMessage(parts);
  return `mailto:${encodeURIComponent(to)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}

/** Enlace para unirse a una carpeta: `<web>/#unirse/<token>`. */
export function joinUrl(base: string, token: string) {
  return `${base.replace(/\/$/, '')}/#unirse/${encodeURIComponent(token)}`;
}
