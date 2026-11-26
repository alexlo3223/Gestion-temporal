import { describe, expect, it } from 'vitest';
import { inviteMessage, joinUrl, mailtoLink } from '../src/lib/invite';

const url = 'https://gestor-83850.web.app/#unirse/abc123';
const parts = { projectName: 'Web Corporativa', inviterName: 'Ana', url };

describe('invitaciones', () => {
  it('el mensaje dice quién invita, a qué carpeta y lleva el enlace; no pide un correo concreto', () => {
    const { subject, body } = inviteMessage(parts);
    expect(subject).toContain('Ana');
    expect(subject).toContain('Web Corporativa');
    expect(body).toContain(url);
    expect(body).toContain('elige el nombre');
    expect(body).not.toContain('ESTE');
  });

  it('el enlace mailto: va al destinatario y lleva asunto y cuerpo codificados', () => {
    const link = mailtoLink('laura@gmail.com', parts);
    expect(link.startsWith('mailto:laura%40gmail.com?subject=')).toBe(true);
    const query = new URLSearchParams(link.split('?')[1]);
    expect(query.get('subject')).toBe(inviteMessage(parts).subject);
    expect(query.get('body')).toBe(inviteMessage(parts).body); // saltos de línea y tildes sobreviven
    expect(link).not.toMatch(/\s/); // sin espacios sin codificar
  });

  it('el enlace de unirse lleva el token, sin barra final duplicada', () => {
    expect(joinUrl('https://gestor-83850.web.app/', 'abc123')).toBe('https://gestor-83850.web.app/#unirse/abc123');
    expect(joinUrl('https://gestor-83850.web.app', 'abc123')).toBe(url);
  });
});
