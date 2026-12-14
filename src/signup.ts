// Cadastro promocional (ex.: praça): responsável + várias crianças + consentimento de marketing.
import { createHash, randomInt } from 'node:crypto';
import { transaction } from './db.ts';
import type { Db } from './db.ts';
import { FormError, pagePath, readAnswers, textsOf } from './forms.ts';
import type { CaptureForm } from './forms.ts';
import { attributionKeys, phoneNumber, stages, validDate } from './crm.ts';
import type { Fields } from './crm.ts';
import { linkByCode } from './links.ts';
import { todayIso } from './clients.ts';

/**
 * Texto do consentimento de marketing. Ao mudar o texto, mude também a versão:
 * cada cadastro guarda a versão e o texto exato que a pessoa aceitou.
 */
export const marketingConsent = {
  version: '2026-12-14',
  text: 'Autorizo a Anima Kids Festa a usar meus dados e os das crianças cadastradas para me enviar ofertas, novidades e comunicações promocionais pelo WhatsApp, inclusive lembretes de aniversário. Posso cancelar quando quiser.'
};

/** Texto que a página mostrou e a versão dele. Texto editado na página ganha uma versão própria, para saber o que a pessoa aceitou. */
export function consentOf(form: CaptureForm) {
  const text = textsOf(form, 'signup').marketing_consent;
  return text === marketingConsent.text ? marketingConsent : { version: `pagina-${form.id}-${createHash('sha256').update(text).digest('hex').slice(0, 8)}`, text };
}

export const maxChildren = 10;
export const whatsappStatus = {
  unverified: 'Não verificado',
  pending: 'Aguardando confirmação',
  verified: 'Verificado',
  failed: 'Falha na validação'
} as const;
export type WhatsappStatus = keyof typeof whatsappStatus;

const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const titleCase = (value: string) => value.trim().replace(/\s+/g, ' ');

/** Lê as crianças enviadas (child_name_N / child_date_N). Linhas totalmente vazias são ignoradas. */
export function readChildren(fields: Fields) {
  const today = todayIso();
  const children: { name: string; date: string }[] = [];
  for (let index = 0; index < 40; index++) {
    const name = titleCase(fields[`child_name_${index}`] || '');
    const date = (fields[`child_date_${index}`] || '').trim();
    if (!name && !date) continue;
    if (name.length < 2 || name.length > 120) throw new FormError('Informe o nome completo de cada criança.', `child_name_${index}`);
    if (!validDate(date) || date < '1990-01-01' || date > today) throw new FormError(`Informe a data de nascimento de ${name} (dia, mês e ano).`, `child_date_${index}`);
    children.push({ name, date });
  }
  if (!children.length) throw new FormError('Cadastre pelo menos uma criança, com nome e data de nascimento.', 'child_name_0');
  if (children.length > maxChildren) throw new FormError(`Cadastre até ${maxChildren} crianças por vez.`, 'child_name_0');
  return children;
}

/** Código curto que a pessoa manda pelo WhatsApp para confirmar que o número é dela. */
const newCode = () => String(randomInt(1000, 10000));

async function codeOf(tx: Db, contactId: number) {
  const row = await tx.get('SELECT whatsapp_status, whatsapp_code FROM contacts WHERE id=?', contactId);
  return { status: String(row?.whatsapp_status || 'unverified') as WhatsappStatus, code: row?.whatsapp_code ? String(row.whatsapp_code) : '' };
}

export async function signup(fields: Fields, form: CaptureForm) {
  const settings = form.config.signup ?? { email: { enabled: true, label: 'E-mail' }, guardian_birth: { enabled: true, label: 'Sua data de nascimento' } };
  const request = (fields.request_id || '').toLowerCase();
  if (!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(request)) throw new FormError('Recarregue a página para iniciar um novo cadastro.');
  const name = titleCase(fields.name || '');
  if (name.length < 2 || name.length > 120) throw new FormError('Informe seu nome completo, com 2 a 120 caracteres.', 'name');
  const phone = phoneNumber(fields.phone || '');
  if (!phone) throw new FormError('Informe um WhatsApp válido com DDD. Exemplo: (69) 99999-0000.', 'phone');
  const email = settings.email.enabled ? (fields.email || '').trim().toLowerCase() : '';
  if (email && (email.length > 254 || !emailPattern.test(email))) throw new FormError('Informe um e-mail válido, ou deixe em branco.', 'email');
  const birth = settings.guardian_birth.enabled ? (fields.guardian_birth || '').trim() : '';
  if (birth && (!validDate(birth) || birth < '1920-01-01' || birth > todayIso())) throw new FormError('Informe uma data de nascimento válida, ou deixe em branco.', 'guardian_birth');
  const children = readChildren(fields);
  const answers = readAnswers(form, fields);
  // Sem a autorização de marketing o cadastro promocional não é concluído (nada é gravado).
  if (fields.marketing_consent !== '1') throw new FormError('Para concluir o cadastro e receber o benefício, marque a autorização para receber ofertas pelo WhatsApp.', 'marketing_consent');
  const link = fields.l ? await linkByCode(fields.l) : undefined;
  const campaign = JSON.stringify(Object.fromEntries(attributionKeys.filter(key => key !== 'l' && fields[key]).map(key => [key, fields[key].slice(0, 250)])));
  const origin = fields.origin === '/' ? '/' : pagePath(form.slug);

  const consent = consentOf(form);
  return transaction(async tx => {
    // Reenvio da mesma tela (duplo clique, voltar e enviar): devolve o cadastro já feito.
    const previous = await tx.get('SELECT id, contact_id FROM opportunities WHERE request_id=?', request);
    if (previous) return { created: false, id: Number(previous.id), contactId: Number(previous.contact_id), name, phone, children, ...await codeOf(tx, Number(previous.contact_id)), form: form.name, link: link?.name || '', source: fields.utm_source || '' };
    const contact = (await tx.get(`INSERT INTO contacts (name, phone, email, birth_date) VALUES (?, ?, ?, ?)
      ON CONFLICT (phone) DO UPDATE SET name = excluded.name,
        email = CASE WHEN excluded.email <> '' THEN excluded.email ELSE contacts.email END,
        birth_date = coalesce(excluded.birth_date, contacts.birth_date)
      RETURNING id, whatsapp_status`, name, phone, email, birth || null))!;
    const contactId = Number(contact.id);
    // Número ainda não confirmado: gera um código novo e fica aguardando a confirmação.
    if (contact.whatsapp_status !== 'verified') {
      await tx.run("UPDATE contacts SET whatsapp_status='pending', whatsapp_code=coalesce(whatsapp_code, ?), whatsapp_checked_at=NULL WHERE id=?", newCode(), contactId);
    }
    const kids = children.map(child => `${child.name} (${child.date.split('-').reverse().join('/')})`).join(', ');
    const created = (await tx.get(`INSERT INTO opportunities (request_id, contact_id, contact_name, event_type, notes, origin, campaign, form_id, answers, link_id)
      VALUES (?, ?, ?, ?, ?, ?, ?::jsonb, ?, ?::jsonb, ?) RETURNING id`,
      request, contactId, name, 'Cadastro promocional', '', origin, campaign, form.id, JSON.stringify(answers), link?.id ?? null))!;
    const id = Number(created.id);
    for (const child of children) {
      await tx.run('INSERT INTO birthdays (contact_id, name, birth_date, opportunity_id, consent_at) VALUES (?, ?, ?, ?, now()) ON CONFLICT DO NOTHING',
        contactId, child.name, child.date, id);
    }
    await tx.run('INSERT INTO consents (contact_id, purpose, text_version, text, form_id, opportunity_id, origin, campaign) VALUES (?, ?, ?, ?, ?, ?, ?, ?::jsonb)',
      contactId, 'marketing_whatsapp', consent.version, consent.text, form.id, id, origin, campaign);
    const history = (kind: string, detail: string) => tx.run('INSERT INTO history (opportunity_id, kind, detail) VALUES (?, ?, ?)', id, kind, detail);
    await history('stage:new', stages.new + ' · ' + form.name);
    await history('signup', `Cadastro promocional com ${children.length} ${children.length === 1 ? 'criança' : 'crianças'}: ${kids}`);
    await history('consent', `Autorizou receber ofertas pelo WhatsApp (texto versão ${consent.version})`);
    return { created: true, id, contactId, name, phone, children, ...await codeOf(tx, contactId), form: form.name, link: link?.name || '', source: fields.utm_source || '' };
  });
}

/** A equipe confirma (ou marca falha) depois de receber a mensagem com o código pelo WhatsApp. */
export async function setWhatsappStatus(contactId: number, status: WhatsappStatus, userId: number) {
  if (!Object.hasOwn(whatsappStatus, status)) throw new FormError('Situação do WhatsApp inválida.');
  return transaction(async tx => {
    const code = status === 'pending' ? newCode() : null;
    const changed = await tx.run(`UPDATE contacts SET whatsapp_status=?, whatsapp_code=?, whatsapp_checked_at=${['verified', 'failed'].includes(status) ? 'now()' : 'NULL'} WHERE id=?`, status, code, contactId);
    if (!changed) throw Object.assign(new Error('Cliente não encontrado.'), { status: 404 });
    const last = await tx.get('SELECT id FROM opportunities WHERE contact_id=? ORDER BY created_at DESC LIMIT 1', contactId);
    if (last) await tx.run('INSERT INTO history (opportunity_id, user_id, kind, detail) VALUES (?, ?, ?, ?)', last.id, userId, 'whatsapp', 'WhatsApp: ' + whatsappStatus[status]);
  });
}

/** Retira o consentimento de marketing (pedido do responsável). */
export const revokeMarketing = (contactId: number) =>
  transaction(tx => tx.run("UPDATE consents SET revoked_at=now() WHERE contact_id=? AND purpose='marketing_whatsapp' AND revoked_at IS NULL", contactId));
