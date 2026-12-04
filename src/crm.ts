import { db, transaction } from './db.ts';
import type { User } from './auth.ts';

export const stages = {
  new: 'Novo lead',
  service: 'Em atendimento',
  proposal: 'Proposta enviada',
  negotiation: 'Em negociação',
  confirmed: 'Evento confirmado',
  lost: 'Perdido'
};
export const eventTypes = ['Festa infantil', 'Evento escolar', 'Evento corporativo', 'Outro'];
export const utms = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content', 'utm_id', 'utm_source_platform', 'utm_creative_format', 'utm_marketing_tactic'];
export const attributionKeys = [...utms, 'origem'];
export type Fields = Record<string, string>;
export class InputError extends Error {
  status = 422;
}
export function validDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value);
  return Number.isFinite(+date) && date.toISOString().slice(0, 10) === value;
}
export function phoneNumber(value: string) {
  const digits = value.replace(/\D/g, '');
  const national = digits.length > 11 && digits.startsWith('55') ? digits.slice(2) : digits;
  return /^[1-9][0-9](?:9[0-9]{8}|[2-5][0-9]{7})$/.test(national) ? '55' + national : '';
}
export function capture(fields: Fields) {
  const { name, phone, city, date, unknown, type, notes = '', request_id } = fields;
  const normalized = phoneNumber(phone || '');
  if (!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(request_id || '')) throw new InputError('Recarregue a página para iniciar um novo pedido.');
  if (!name || name.length < 2 || name.length > 120) throw new InputError('Informe o nome do responsável, com 2 a 120 caracteres.');
  if (!normalized) throw new InputError('Informe um WhatsApp válido com DDD.');
  if (!city || city.length < 2 || city.length > 100) throw new InputError('Informe a cidade do evento, com 2 a 100 caracteres.');
  if (unknown !== '1' && !validDate(date || '')) throw new InputError('Informe uma data válida ou marque que ainda não definiu a data.');
  if (!eventTypes.includes(type)) throw new InputError('Selecione o tipo de evento.');
  if (notes.length > 1500) throw new InputError('Use até 1.500 caracteres nas observações.');
  const origin = fields.origin === '/' ? '/' : '/orcamento';
  const campaign = JSON.stringify(Object.fromEntries(attributionKeys.filter(key => fields[key]).map(key => [key, fields[key].slice(0, 250)])));
  transaction(() => {
    if (db.prepare('SELECT 1 FROM opportunities WHERE request_id=?').get(request_id)) return;
    const contact = db.prepare('INSERT INTO contacts(name,phone) VALUES (?,?) ON CONFLICT(phone) DO UPDATE SET name=excluded.name RETURNING id')
      .get(name, normalized)!;
    const now = new Date().toISOString();
    const result = db.prepare('INSERT INTO opportunities (request_id,contact_id,contact_name,city,event_date,event_type,notes,origin,campaign,created_at) VALUES (?,?,?,?,?,?,?,?,?,?)')
      .run(request_id, contact.id, name, city, unknown === '1' ? null : date, type, notes, origin, campaign, now);
    db.prepare('INSERT INTO history (opportunity_id,kind,detail,created_at) VALUES (?,?,?,?)')
      .run(result.lastInsertRowid, 'stage:new', stages.new, now);
  });
}

export const selectLead = 'SELECT o.*, c.phone, u.name AS owner FROM opportunities o JOIN contacts c ON c.id=o.contact_id LEFT JOIN users u ON u.id=o.owner_id';
export const getLead = (id: number) => db.prepare(selectLead + ' WHERE o.id=?').get(id);
export const owners = () => db.prepare('SELECT id,name FROM users ORDER BY name').all();
export const canEdit = (user: User, lead: NonNullable<ReturnType<typeof getLead>>) =>
  user.role === 'admin' || lead.owner_id === null || lead.owner_id === user.id;

export function updateLead(id: number, fields: Fields, user: User) {
  transaction(() => {
    const lead = getLead(id);
    if (!lead) throw Object.assign(new Error('Oportunidade não encontrada.'), { status: 404 });
    if (!canEdit(user, lead)) throw Object.assign(new Error('Somente o responsável ou um administrador pode editar esta oportunidade.'), { status: 403 });
    if (String(lead.version) !== fields.version) throw Object.assign(new Error('A oportunidade foi atualizada. Confira os dados atuais antes de salvar.'), { status: 409 });
    const { stage, event_date, follow_up, lost_reason, annotation = '', proposal = '' } = fields;
    if (!Object.hasOwn(stages, stage)) throw new InputError('Selecione uma etapa válida.');
    if (event_date && !validDate(event_date) || follow_up && !validDate(follow_up)) throw new InputError('Informe datas válidas.');
    const needsAvailabilityCheck = lead.stage !== 'confirmed' || lead.event_date !== event_date;
    if (stage === 'confirmed' && (!event_date || needsAvailabilityCheck && fields.availability !== '1')) {
      throw new InputError('Informe a data e confirme que a disponibilidade foi verificada.');
    }
    if (stage === 'lost' && (!lost_reason || lost_reason.length > 500)) throw new InputError('Informe o motivo da perda com até 500 caracteres.');
    if (annotation.length > 1500) throw new InputError('Use até 1.500 caracteres na anotação.');
    if (proposal && !/^\d{1,9}(?:[,.]\d{1,2})?$/.test(proposal)) throw new InputError('Informe um valor em reais, como 1200,50.');
    const [whole, decimals = ''] = proposal.split(/[,.]/);
    const cents = proposal ? Number(whole) * 100 + Number(decimals.padEnd(2, '0')) : null;
    let owner = lead.owner_id;
    if (user.role === 'admin') {
      owner = fields.owner ? Number(fields.owner) : null;
      if (owner !== null && (!Number.isSafeInteger(owner) || !db.prepare('SELECT 1 FROM users WHERE id=?').get(owner))) {
        throw new InputError('Selecione um responsável válido.');
      }
    } else if (owner === null) {
      owner = user.id;
    }
    db.prepare('UPDATE opportunities SET stage=?, event_date=?, follow_up=?, lost_reason=?, proposal_cents=?, owner_id=?, version=version+1 WHERE id=?')
      .run(stage, event_date || null, follow_up || null, stage === 'lost' ? lost_reason : null, cents, owner, id);
    const insert = db.prepare('INSERT INTO history (opportunity_id,user_id,kind,detail,created_at) VALUES (?,?,?,?,?)');
    const now = new Date().toISOString();
    if (stage !== lead.stage) {
      const prior = stages[lead.stage as keyof typeof stages];
      const next = stages[stage as keyof typeof stages];
      insert.run(id, user.id, 'stage:' + stage, prior + ' → ' + next + (stage === 'lost' ? ' · ' + lost_reason : ''), now);
    }
    if (owner !== lead.owner_id) {
      const person = owner === null ? null : db.prepare('SELECT name FROM users WHERE id=?').get(owner);
      insert.run(id, user.id, 'owner', 'Responsável: ' + (person?.name || 'Sem responsável'), now);
    }
    if (annotation) insert.run(id, user.id, 'note', annotation, now);
  });
}
