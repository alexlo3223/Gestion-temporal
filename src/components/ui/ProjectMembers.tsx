import { Check, Copy, Link2, Mail, UserPlus, X } from 'lucide-react';
import { useState } from 'react';
import { actions } from '../../actions';
import { appUrl } from '../../lib/cloudConfig';
import { joinUrl, mailtoLink } from '../../lib/invite';
import { ParticipantForm, type CreatedInvite } from '../forms/ParticipantForm';
import { ROLES, canManage } from '../../store/permissions';
import { membersOf } from '../../store/selectors';
import { type Invite, invitesStore, useInvites } from '../../store/invites';
import { isMe } from '../../store/session';
import { notify } from '../../store/toasts';
import type { AppState, Project, Role } from '../../types';
import { ColorDot } from './primitives';

/** Copia un texto y confirma con un icono un par de segundos. */
function CopyButton({ text, label = 'Copiar enlace', className = 'btn btn-ghost' }: { text: string; label?: string; className?: string }) {
  const [copied, setCopied] = useState(false);
  const copy = () => {
    void navigator.clipboard?.writeText(text).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    });
  };
  return (
    <button type="button" onClick={copy} className={className}>
      {copied ? <Check size={16} aria-hidden="true" /> : <Copy size={16} aria-hidden="true" />}
      {copied ? 'Copiado' : label}
    </button>
  );
}

/** Tras crear un enlace: copiarlo o, si se indicó un correo, abrir el mensaje ya escrito. */
function NewInviteCard({ invite, inviter, projectName, onClose }: { invite: CreatedInvite; inviter: string; projectName: string; onClose: () => void }) {
  const link = joinUrl(appUrl, invite.token);
  const parts = { projectName, inviterName: inviter, url: link };
  return (
    <div className="flex flex-col gap-space-sm rounded-xl border border-primary/40 bg-primary-container/20 p-space-md">
      <p className="text-body-sm">
        Enlace creado para <b>{ROLES[invite.role].label}</b>. Quien lo abra elige su nombre y entra en la carpeta.
      </p>
      <code className="break-all rounded-lg bg-surface-container px-space-sm py-1.5 text-label-sm">{link}</code>
      <div className="flex flex-wrap gap-space-sm">
        <CopyButton text={link} className="btn btn-primary" />
        {invite.email && (
          <a href={mailtoLink(invite.email, parts)} target="_blank" rel="noreferrer" className="btn btn-ghost">
            <Mail size={16} aria-hidden="true" />
            Escribir a {invite.email}
          </a>
        )}
        <button type="button" onClick={onClose} className="btn btn-ghost">
          Cerrar
        </button>
      </div>
      {!appUrl && <p className="text-label-sm text-error">No hay dirección de la web configurada: el enlace no funcionará fuera de este equipo.</p>}
    </div>
  );
}

/** Un enlace activo de la carpeta: su rol, copiarlo y desactivarlo. */
function ActiveInvite({ invite, onRevoke }: { invite: Invite; onRevoke: () => void }) {
  const link = joinUrl(appUrl, invite.token);
  return (
    <li className="flex flex-wrap items-center gap-space-sm rounded-lg bg-surface-container px-space-sm py-1.5 text-label-sm">
      <Link2 size={14} className="shrink-0 text-outline" aria-hidden="true" />
      <span className="text-on-surface-variant">{ROLES[invite.role].label}</span>
      {invite.email && <span className="truncate text-outline">· {invite.email}</span>}
      <span className="flex-1" />
      <CopyButton text={link} label="Copiar" className="btn btn-ghost !h-8" />
      <button type="button" className="btn btn-ghost !h-8" onClick={onRevoke} aria-label="Desactivar este enlace">
        <X size={14} aria-hidden="true" />
        Desactivar
      </button>
    </li>
  );
}

/** Miembros de la carpeta con su rol. El líder crea enlaces de invitación, los ve y los desactiva; el resto solo mira. */
export function ProjectMembers({ state, project }: { state: AppState; project: Project }) {
  const members = membersOf(state, project.id);
  const manage = canManage(state, project.id);
  const invites = useInvites(project.id);
  const [adding, setAdding] = useState(false);
  const [created, setCreated] = useState<CreatedInvite | null>(null);
  const inviter = state.settings.name;

  const revoke = async (token: string) => {
    try {
      await invitesStore.api?.revoke(token);
      notify({ kind: 'success', title: 'Enlace desactivado', body: 'Ya no sirve para entrar.' });
    } catch (error) {
      notify({ kind: 'error', title: 'No se pudo desactivar', body: (error as Error).message });
    }
  };

  return (
    <div className="flex flex-col gap-space-sm">
      <div className="flex flex-wrap items-center justify-between gap-space-sm">
        <h3 className="caps">Miembros ({members.length})</h3>
        {manage && (
          <button
            type="button"
            className="btn btn-ghost"
            onClick={() => {
              setAdding(!adding);
              setCreated(null);
            }}
            aria-expanded={adding}
          >
            <UserPlus size={16} aria-hidden="true" />
            Invitar
          </button>
        )}
      </div>
      <ul className="flex flex-wrap gap-1.5" aria-label="Miembros">
        {members.map((m) => (
          <li key={m.id} className="inline-flex items-center gap-1.5 rounded-full bg-surface-container px-space-sm py-1 text-label-sm" title={m.email || undefined}>
            <ColorDot color={m.color} />
            <span>
              {m.name}
              {isMe(m.id) && <span className="text-outline"> (yo)</span>}
            </span>
            {m.pending && <span className="rounded bg-surface-container-high px-1 text-[10px] text-outline" title="Aún no ha entrado en la carpeta">pendiente</span>}
            {manage ? (
              <select
                value={m.role}
                onChange={(e) => actions.setMemberRole(project.id, m.id, e.target.value as Role)}
                className="cursor-pointer rounded bg-transparent text-label-sm text-on-surface-variant outline-none hover:text-on-surface"
                aria-label={`Rol de ${m.name}`}
              >
                {(Object.keys(ROLES) as Role[]).map((r) => (
                  <option key={r} value={r}>
                    {ROLES[r].label}
                  </option>
                ))}
              </select>
            ) : (
              <span className="text-outline">· {ROLES[m.role ?? 'editor'].label}</span>
            )}
            {manage && !isMe(m.id) && (
              <button type="button" className="icon-btn !p-0.5" onClick={() => actions.removeMember(project.id, m.id)} aria-label={`Quitar a ${m.name}`} title="Quitar de la carpeta">
                <X size={12} />
              </button>
            )}
          </li>
        ))}
      </ul>
      {adding && (
        <ParticipantForm
          projectId={project.id}
          onDone={(invite) => {
            setAdding(false);
            if (invite) setCreated(invite);
          }}
        />
      )}
      {created && <NewInviteCard invite={created} inviter={inviter} projectName={project.name} onClose={() => setCreated(null)} />}
      {manage && invites.length > 0 && (
        <div className="flex flex-col gap-space-xs">
          <p className="text-label-sm text-outline">Enlaces activos</p>
          <ul className="flex flex-col gap-1.5" aria-label="Enlaces de invitación activos">
            {invites.map((i) => (
              <ActiveInvite key={i.token} invite={i} onRevoke={() => void revoke(i.token)} />
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
