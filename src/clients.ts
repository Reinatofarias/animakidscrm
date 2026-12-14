import { ensureReferralCode, referralStats } from './posfesta.ts';
import { db } from './db.ts';
import type { Row } from './db.ts';
import type { User } from './auth.ts';
import { FormError } from './forms.ts';
import { phoneNumber, validDate } from './crm.ts';

const zone = 'America/Sao_Paulo';
export const todayIso = () => new Intl.DateTimeFormat('en-CA', { timeZone: zone }).format(new Date());

/** Próxima data de aniversário (29/02 vira 28/02 em anos comuns) e quantos dias faltam. */
export function nextBirthday(birth: string, today = todayIso()) {
  const [, month, day] = birth.split('-').map(Number);
  const year = Number(today.slice(0, 4));
  const at = (y: number) => {
    const leap = (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
    const d = month === 2 && day === 29 && !leap ? 28 : day;
    return `${y}-${String(month).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  };
  let date = at(year);
  if (date < today) date = at(year + 1);
  const days = Math.round((Date.parse(date + 'T12:00:00Z') - Date.parse(today + 'T12:00:00Z')) / 86_400_000);
  const age = Number(date.slice(0, 4)) - Number(birth.slice(0, 4));
  return { date, days, age };
}

export type UpcomingBirthday = Row & { next: string; days: number; age: number };

/** Aniversários dos próximos N dias, do mais próximo ao mais distante. */
export async function upcomingBirthdays(withinDays = 60, today = todayIso()): Promise<UpcomingBirthday[]> {
  const rows = await db.all(`SELECT b.*, c.name AS contact_name, c.phone FROM birthdays b JOIN contacts c ON c.id = b.contact_id`);
  return rows.map(row => ({ ...row, ...(({ date, days, age }) => ({ next: date, days, age }))(nextBirthday(String(row.birth_date), today)) }))
    .filter(row => row.days <= withinDays).sort((a, b) => a.days - b.days || String(a.name).localeCompare(String(b.name)));
}

export async function listClients(q = '') {
  const term = q.trim().slice(0, 80);
  const digits = term.replace(/\D/g, '');
  const filter = term ? `WHERE (c.name ILIKE ? OR (? <> '' AND c.phone LIKE ?) OR EXISTS (SELECT 1 FROM birthdays b WHERE b.contact_id = c.id AND b.name ILIKE ?))` : '';
  const binds = term ? ['%' + term + '%', digits, '%' + digits + '%', '%' + term + '%'] : [];
  return db.all(`SELECT c.*,
      (SELECT count(*) FROM opportunities o WHERE o.contact_id = c.id) AS leads,
      (SELECT count(*) FROM opportunities o WHERE o.contact_id = c.id AND o.stage = 'confirmed') AS events,
      (SELECT max(o.event_date) FROM opportunities o WHERE o.contact_id = c.id AND o.stage = 'confirmed') AS last_event,
      (SELECT coalesce(sum(f.amount_cents), 0) FROM finance_entries f JOIN opportunities o ON o.id = f.opportunity_id WHERE o.contact_id = c.id AND f.kind = 'in') AS paid,
      (SELECT string_agg(b.name || ' ' || to_char(b.birth_date, 'DD/MM'), ', ' ORDER BY b.name) FROM birthdays b WHERE b.contact_id = c.id) AS birthdays,
      EXISTS (SELECT 1 FROM consents k WHERE k.contact_id = c.id AND k.purpose = 'marketing_whatsapp' AND k.revoked_at IS NULL) AS marketing
    FROM contacts c ${filter} ORDER BY c.name LIMIT 500`, ...binds);
}

export async function getClient(id: number) {
  const contact = await db.get('SELECT * FROM contacts WHERE id = ?', id);
  if (!contact) return null;
  const [birthdays, leads, paid, consents] = await Promise.all([
    db.all('SELECT * FROM birthdays WHERE contact_id = ? ORDER BY name', id),
    db.all(`SELECT o.id, o.stage, o.event_date, o.event_type, o.city, o.proposal_cents, o.created_at FROM opportunities o WHERE o.contact_id = ? ORDER BY o.created_at DESC`, id),
    db.get(`SELECT coalesce(sum(f.amount_cents), 0) AS total FROM finance_entries f JOIN opportunities o ON o.id = f.opportunity_id WHERE o.contact_id = ? AND f.kind = 'in'`, id),
    db.all(`SELECT k.*, f.name AS form_name FROM consents k LEFT JOIN forms f ON f.id = k.form_id WHERE k.contact_id = ? ORDER BY k.created_at DESC`, id)
  ]);
  const referral = { code: await ensureReferralCode(id), ...await referralStats(id) };
  return { contact, birthdays: birthdays.map(row => ({ ...row, ...nextBirthday(String(row.birth_date)) })), leads, paid: Number(paid?.total ?? 0), consents, referral,
    guardian: contact.birth_date ? nextBirthday(String(contact.birth_date)) : null };
}

function readClient(fields: Record<string, string>) {
  const name = (fields.name || '').trim();
  if (name.length < 2 || name.length > 120) throw new FormError('Informe o nome do cliente, com 2 a 120 caracteres.', 'name');
  const email = (fields.email || '').trim();
  if (email && (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))) throw new FormError('Informe um e-mail válido, ou deixe em branco.', 'email');
  const notes = (fields.notes || '').trim();
  if (notes.length > 1500) throw new FormError('Use até 1.500 caracteres nas observações.', 'notes');
  const birth = (fields.birth_date || '').trim();
  if (birth && (!validDate(birth) || birth < '1920-01-01' || birth > todayIso())) throw new FormError('Informe uma data de nascimento válida, ou deixe em branco.', 'birth_date');
  return { name, email, notes, birth: birth || null };
}

export async function createClient(fields: Record<string, string>) {
  const data = readClient(fields);
  const phone = phoneNumber(fields.phone || '');
  if (!phone) throw new FormError('Informe um WhatsApp válido com DDD. Exemplo: (69) 99999-0000.', 'phone');
  const existing = await db.get('SELECT id FROM contacts WHERE phone = ?', phone);
  if (existing) throw new FormError('Já existe um cliente com esse WhatsApp.', 'phone');
  const row = await db.get('INSERT INTO contacts (name, phone, email, notes, birth_date) VALUES (?, ?, ?, ?, ?) RETURNING id', data.name, phone, data.email, data.notes, data.birth);
  return Number(row!.id);
}

export async function updateClient(id: number, fields: Record<string, string>) {
  const data = readClient(fields);
  const phone = phoneNumber(fields.phone || '');
  if (!phone) throw new FormError('Informe um WhatsApp válido com DDD. Exemplo: (69) 99999-0000.', 'phone');
  const clash = await db.get('SELECT id FROM contacts WHERE phone = ? AND id <> ?', phone, id);
  if (clash) throw new FormError('Outro cliente já usa esse WhatsApp.', 'phone');
  // Trocar o número desfaz a verificação do WhatsApp.
  await db.run(`UPDATE contacts SET name = ?, phone = ?, email = ?, notes = ?, birth_date = ?,
    whatsapp_status = CASE WHEN phone = ? THEN whatsapp_status ELSE 'unverified' END, whatsapp_code = CASE WHEN phone = ? THEN whatsapp_code ELSE NULL END WHERE id = ?`,
    data.name, phone, data.email, data.notes, data.birth, phone, phone, id);
}

/** Cadastro manual de aniversário: a equipe confirma que o responsável autorizou. */
export async function addBirthday(contactId: number, fields: Record<string, string>, _user: User) {
  const name = (fields.birthday_name || '').trim().replace(/\s+/g, ' ');
  if (name.length < 2 || name.length > 120) throw new FormError('Informe o nome da criança.', 'birthday_name');
  const date = fields.birthday_date || '';
  if (!validDate(date) || date < '1920-01-01' || date > todayIso()) throw new FormError('Informe a data de nascimento.', 'birthday_date');
  if (fields.birthday_consent !== '1') throw new FormError('Confirme que o responsável autorizou guardar o aniversário.', 'birthday_consent');
  await db.run('INSERT INTO birthdays (contact_id, name, birth_date, consent_at) VALUES (?, ?, ?, now()) ON CONFLICT DO NOTHING', contactId, name.charAt(0).toUpperCase() + name.slice(1), date);
}

export const removeBirthday = (contactId: number, id: number) => db.run('DELETE FROM birthdays WHERE id = ? AND contact_id = ?', id, contactId);

/** Mensagem pronta para o WhatsApp do responsável. */
export function birthdayMessage(contactName: string, childName: string, days: number, nextDate: string, age: number) {
  const first = contactName.trim().split(/\s+/)[0];
  const when = nextDate.slice(8, 10) + '/' + nextDate.slice(5, 7);
  if (days === 0) return `Oi, ${first}! Hoje é aniversário de ${childName} 🎉 A equipe da Anima Kids Festa deseja um dia muito feliz! Se quiserem comemorar, a carretinha está pronta para levar a diversão até vocês.`;
  return `Oi, ${first}! Aqui é da Anima Kids Festa. O aniversário de ${childName} está chegando (${when}${age > 0 && age < 18 ? `, ${age} ${age === 1 ? 'ano' : 'anos'}` : ''}) 🎈 Já pensou na festa? Posso verificar a data da carretinha e te mandar um orçamento?`;
}
