import { randomUUID } from 'node:crypto';
import { db, transaction } from './db.ts';
import type { Db, Row } from './db.ts';
import type { User } from './auth.ts';
import { FormError, pagePath, readAnswers } from './forms.ts';
import type { CaptureForm } from './forms.ts';
import { linkByCode } from './links.ts';

export const stages = {
  new: 'Novo lead',
  service: 'Em atendimento',
  proposal: 'Proposta enviada',
  negotiation: 'Em negociação',
  confirmed: 'Evento confirmado',
  lost: 'Perdido'
};
export const utms = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content', 'utm_id', 'utm_source_platform', 'utm_creative_format', 'utm_marketing_tactic'];
export const attributionKeys = [...utms, 'origem', 'l', 'indicacao'];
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
export async function capture(fields: Fields, form: CaptureForm) {
  const { name, phone, city = '', date = '', unknown, type = '', notes = '', request_id } = fields;
  const { config } = form;
  const normalized = phoneNumber(phone || '');
  if (!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(request_id || '')) throw new FormError('Recarregue a página para iniciar um novo pedido.');
  if (!name || name.length < 2 || name.length > 120) throw new FormError('Informe o nome do responsável, com 2 a 120 caracteres.', 'name');
  if (!normalized) throw new FormError('Informe um WhatsApp válido com DDD. Exemplo: (69) 99999-0000.', 'phone');
  if (config.city.enabled && (config.city.required || city) && (city.length < 2 || city.length > 100)) throw new FormError('Informe a cidade do evento, com 2 a 100 caracteres.', 'city');
  const undecided = unknown === '1';
  if (config.date.enabled && !undecided && (date || config.date.required) && !validDate(date)) {
    throw new FormError('Informe uma data válida ou marque “Ainda não defini a data”.', 'date');
  }
  if (config.type.enabled && (type || config.type.required) && !config.type.options.includes(type)) throw new FormError('Selecione o tipo de evento.', 'type');
  if (notes.length > 1500) throw new FormError('Use até 1.500 caracteres nas observações.', 'notes');
  const answers = readAnswers(form, fields);
  const origin = fields.origin === '/' ? '/' : pagePath(form.slug);
  const link = fields.l ? await linkByCode(fields.l) : undefined;
  const campaign = JSON.stringify(Object.fromEntries(attributionKeys.filter(key => key !== 'l' && fields[key]).map(key => [key, fields[key].slice(0, 250)])));
  const consent = fields.image_consent === '1';
  const birthday = config.birthday?.enabled ? readBirthday(fields) : null;
  return await transaction(async tx => {
    // A mesma tentativa de envio (request_id) nunca cria duas oportunidades, mesmo com cliques simultâneos.
    if (await tx.get('SELECT 1 FROM opportunities WHERE request_id=?', request_id.toLowerCase())) return null;
    const contact = (await tx.get('INSERT INTO contacts (name,phone) VALUES (?,?) ON CONFLICT (phone) DO UPDATE SET name=excluded.name RETURNING id', name, normalized))!;
    const created = await tx.get(`INSERT INTO opportunities (request_id,contact_id,contact_name,city,event_date,event_type,notes,origin,campaign,form_id,answers,link_id,image_consent,image_consent_at)
      VALUES (?,?,?,?,?,?,?,?,?::jsonb,?,?::jsonb,?,?,${consent ? 'now()' : 'NULL'}) ON CONFLICT (request_id) DO NOTHING RETURNING id`,
      request_id.toLowerCase(), contact.id, name, config.city.enabled ? city : '', config.date.enabled && !undecided && date ? date : null,
      config.type.enabled ? type : '', config.notes.enabled ? notes : '', origin, campaign, form.id, JSON.stringify(answers), link?.id ?? null, consent);
    if (!created) return null;
    await tx.run('INSERT INTO history (opportunity_id,kind,detail) VALUES (?,?,?)', created.id, 'stage:new', stages.new + ' · ' + form.name);
    if (consent) await tx.run('INSERT INTO history (opportunity_id,kind,detail) VALUES (?,?,?)', created.id, 'consent', 'Autorizou o uso de imagem no formulário');
    // Veio pelo link de indicação de um cliente (/i/CODIGO): guarda quem indicou para o prêmio.
    const code = String(fields.indicacao || '').toUpperCase();
    const referrer = /^[A-Z2-9]{6}$/.test(code) ? await tx.get('SELECT id, name FROM contacts WHERE referral_code=?', code) : undefined;
    if (referrer && Number(referrer.id) !== Number(contact.id)) {
      await tx.run('UPDATE opportunities SET referred_by=? WHERE id=?', referrer.id, created.id);
      await tx.run('INSERT INTO history (opportunity_id,kind,detail) VALUES (?,?,?)', created.id, 'referral', `Indicado por ${referrer.name}`);
    }
    if (birthday) {
      await tx.run('INSERT INTO birthdays (contact_id,name,birth_date,opportunity_id,consent_at) VALUES (?,?,?,?,now()) ON CONFLICT DO NOTHING', contact.id, birthday.name, birthday.date, created.id);
      await tx.run('INSERT INTO history (opportunity_id,kind,detail) VALUES (?,?,?)', created.id, 'birthday', `Aniversário de ${birthday.name}: ${birthday.date.split('-').reverse().join('/')} (com autorização)`);
    }
    return { id: Number(created.id), name, phone: normalized, city, date: undecided ? '' : date, type, form: form.name, link: link?.name || '', source: fields.utm_source || '' };
  });
}

/** Aniversário opcional do formulário: só é guardado com nome, data válida e autorização. */
export function readBirthday(fields: Fields) {
  const name = (fields.birthday_name || '').trim().split(/\s+/)[0] || '';
  const date = fields.birthday_date || '';
  if (!name && !date) return null;
  if (!name || name.length > 40) throw new FormError('Informe o primeiro nome do aniversariante, ou deixe o aniversário em branco.', 'birthday_name');
  if (!validDate(date) || date < '1920-01-01' || date > new Date().toISOString().slice(0, 10)) throw new FormError('Informe a data de nascimento, ou deixe o aniversário em branco.', 'birthday_date');
  if (fields.birthday_consent !== '1') throw new FormError('Para guardar o aniversário, marque a autorização. Se preferir, deixe nome e data em branco.', 'birthday_consent');
  return { name: name.charAt(0).toUpperCase() + name.slice(1), date };
}

export const selectLead = 'SELECT o.*, c.phone, c.whatsapp_status, u.name AS owner, f.name AS form_name, f.slug AS form_slug, f.kind AS form_kind, lk.name AS link_name FROM opportunities o JOIN contacts c ON c.id=o.contact_id LEFT JOIN users u ON u.id=o.owner_id LEFT JOIN forms f ON f.id=o.form_id LEFT JOIN links lk ON lk.id=o.link_id';
export type Lead = Row;
export const getLead = (id: number, tx: Db = db, lock = false) => tx.get(selectLead + ' WHERE o.id=?' + (lock ? ' FOR UPDATE OF o' : ''), id);
export const owners = () => db.all('SELECT id,name FROM users WHERE active ORDER BY name');
export const canEdit = (user: User, lead: Lead) =>
  user.role === 'admin' || lead.owner_id === null || Number(lead.owner_id) === user.id;

export async function updateLead(id: number, fields: Fields, user: User) {
  await transaction(async tx => {
    const lead = await getLead(id, tx, true);
    if (!lead) throw Object.assign(new Error('Oportunidade não encontrada.'), { status: 404 });
    if (!canEdit(user, lead)) throw Object.assign(new Error('Somente o responsável ou um administrador pode editar esta oportunidade.'), { status: 403 });
    if (String(lead.version) !== fields.version) throw Object.assign(new Error('A oportunidade foi atualizada. Confira os dados atuais antes de salvar.'), { status: 409 });
    const { stage, event_date, follow_up, lost_reason, annotation = '', proposal = '', proposal_notes = '' } = fields;
    // Endereço da festa (a coluna se chama city por histórico). Sem o campo no envio, mantém o que já estava.
    const place = fields.city === undefined ? String(lead.city || '') : fields.city.trim();
    if (place.length > 100) throw new InputError('Use até 100 caracteres no endereço da festa.');
    if (proposal_notes.length > 2000) throw new InputError('Use até 2.000 caracteres nos itens da proposta.');
    const consent = fields.image_consent === '1';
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
    const previousOwner = lead.owner_id === null ? null : Number(lead.owner_id);
    let owner = previousOwner;
    if (user.role === 'admin') {
      owner = fields.owner ? Number(fields.owner) : null;
      if (owner !== null && (!Number.isSafeInteger(owner) || !await tx.get('SELECT 1 FROM users WHERE id=? AND active', owner))) {
        throw new InputError('Selecione um responsável válido.');
      }
    } else if (owner === null) {
      owner = user.id;
    }
    await tx.run(`UPDATE opportunities SET stage=?, event_date=?, follow_up=?, lost_reason=?, proposal_cents=?, owner_id=?, proposal_notes=?, image_consent=?,
      image_consent_at=CASE WHEN ? THEN coalesce(image_consent_at, now()) ELSE NULL END, city=?, version=version+1 WHERE id=?`,
      stage, event_date || null, follow_up !== String(lead.follow_up || '').slice(0, 10) && follow_up ? follow_up : await autoFollowUp(String(lead.stage), stage, follow_up), stage === 'lost' ? lost_reason : null, cents, owner, proposal_notes.trim() || null, consent, consent, place, id);
    const insert = (kind: string, detail: string) => tx.run('INSERT INTO history (opportunity_id,user_id,kind,detail) VALUES (?,?,?,?)', id, user.id, kind, detail);
    if (stage !== lead.stage) {
      const prior = stages[lead.stage as keyof typeof stages];
      const next = stages[stage as keyof typeof stages];
      await insert('stage:' + stage, prior + ' → ' + next + (stage === 'lost' ? ' · ' + lost_reason : ''));
    }
    if (owner !== previousOwner) {
      const person = owner === null ? null : await tx.get('SELECT name FROM users WHERE id=?', owner);
      await insert('owner', 'Responsável: ' + (person?.name || 'Sem responsável'));
    }
    if (consent !== Boolean(lead.image_consent)) await insert('consent', consent ? 'Autorização de uso de imagem registrada' : 'Autorização de uso de imagem revogada');
    if (annotation) await insert('note', annotation);
  });
}

/** Muda só a etapa (arrastar no funil). Confirmado e Perdido pedem dados, então vão para a ficha. */
/**
 * Retorno automático: ao entrar em Proposta enviada ou Em negociação sem retorno futuro marcado,
 * o próximo contato fica para daqui a N dias (Configurações > Retorno automático).
 */
async function autoFollowUp(from: string, to: string, current: unknown): Promise<string | null> {
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date());
  const day = current ? String(current).slice(0, 10) : '';
  if (from === to || !['proposal', 'negotiation'].includes(to) || day >= today) return day || null;
  const { getSettings } = await import('./settings.ts');
  const days = Number((await getSettings()).followup_days) || 2;
  return new Date(Date.parse(today + 'T12:00:00Z') + days * 86_400_000).toISOString().slice(0, 10);
}

export async function moveLead(id: number, stage: string, version: string, user: User) {
  return transaction(async tx => {
    const lead = await getLead(id, tx, true);
    if (!lead) throw Object.assign(new Error('Oportunidade não encontrada.'), { status: 404 });
    if (!canEdit(user, lead)) throw Object.assign(new Error('Somente o responsável ou um administrador pode mover esta oportunidade.'), { status: 403 });
    if (!Object.hasOwn(stages, stage)) throw new InputError('Etapa inválida.');
    if (String(lead.version) !== version) throw Object.assign(new Error('A oportunidade foi atualizada. Recarregue a página.'), { status: 409 });
    if (stage === lead.stage) return 'ok';
    if (stage === 'confirmed' || stage === 'lost') return 'details';
    const owner = lead.owner_id === null && user.role !== 'admin' ? user.id : lead.owner_id;
    const follow = await autoFollowUp(String(lead.stage), stage, lead.follow_up);
    await tx.run('UPDATE opportunities SET stage=?, owner_id=?, follow_up=?, version=version+1 WHERE id=?', stage, owner, follow, id);
    await tx.run('INSERT INTO history (opportunity_id,user_id,kind,detail) VALUES (?,?,?,?)', id, user.id, 'stage:' + stage,
      stages[lead.stage as keyof typeof stages] + ' → ' + stages[stage as keyof typeof stages]);
    return 'ok';
  });
}

export const eventTypes = ['Aniversário infantil', 'Evento escolar', 'Evento de empresa', 'Outro'];

/** Eventos confirmados (e os ainda em negociação) na mesma data, para avisar choque na agenda. */
export const sameDay = (date: string, except = 0) =>
  db.all("SELECT id, contact_name, stage FROM opportunities WHERE event_date = ? AND stage NOT IN ('lost') AND id <> ? ORDER BY stage = 'confirmed' DESC, id", date, except);

/**
 * Cadastro direto pela Agenda: cria o contato e a oportunidade já com data.
 * "Confirmado" entra na agenda; "Reservado" fica em Proposta, aparecendo como a confirmar.
 */
export async function createEvent(fields: Fields, user: User) {
  const { name = '', phone = '', city = '', event_date = '', type = '', notes = '', status = 'confirmed', proposal = '' } = fields;
  const normalized = phoneNumber(phone);
  if (name.length < 2 || name.length > 120) throw new FormError('Informe o nome do cliente, com 2 a 120 caracteres.', 'name');
  if (!normalized) throw new FormError('Informe um WhatsApp válido com DDD. Exemplo: (69) 99999-0000.', 'phone');
  if (!validDate(event_date)) throw new FormError('Informe a data do evento.', 'event_date');
  if (type && !eventTypes.includes(type)) throw new FormError('Selecione o tipo de evento.', 'type');
  if (city.length > 100) throw new FormError('Use até 100 caracteres no endereço da festa.', 'city');
  if (notes.length > 1500) throw new FormError('Use até 1.500 caracteres nas observações.', 'notes');
  if (!['confirmed', 'proposal'].includes(status)) throw new FormError('Escolha se o evento está confirmado ou reservado.', 'status');
  if (proposal && !/^\d{1,9}(?:[,.]\d{1,2})?$/.test(proposal)) throw new FormError('Informe um valor em reais, como 1200,50.', 'proposal');
  const [whole, decimals = ''] = proposal.split(/[,.]/);
  const cents = proposal ? Number(whole) * 100 + Number(decimals.padEnd(2, '0')) : null;
  let owner = user.id;
  if (user.role === 'admin' && fields.owner !== undefined) {
    owner = Number(fields.owner);
    if (!Number.isSafeInteger(owner) || !await db.get('SELECT 1 FROM users WHERE id=? AND active', owner)) throw new FormError('Selecione um responsável válido.', 'owner');
  }
  const clash = (await sameDay(event_date)).filter(row => row.stage === 'confirmed');
  if (clash.length && fields.clash_ok !== '1') {
    throw new FormError(`Já existe evento confirmado em ${event_date.split('-').reverse().join('/')}: ${clash.map(row => row.contact_name).join(', ')}. Se dá para atender os dois, marque “Agendar mesmo assim”.`, 'clash_ok');
  }
  return await transaction(async tx => {
    const contact = (await tx.get('INSERT INTO contacts (name,phone) VALUES (?,?) ON CONFLICT (phone) DO UPDATE SET name=excluded.name RETURNING id', name, normalized))!;
    const created = (await tx.get(`INSERT INTO opportunities (request_id,contact_id,contact_name,city,event_date,event_type,notes,origin,campaign,stage,owner_id,proposal_cents)
      VALUES (?,?,?,?,?,?,?,?,?::jsonb,?,?,?) RETURNING id`, randomUUID(), contact.id, name, city.trim(), event_date, type, notes.trim(), '/crm/agenda',
      JSON.stringify({ utm_source: 'cadastro no crm' }), status, owner, cents))!;
    await tx.run('INSERT INTO history (opportunity_id,user_id,kind,detail) VALUES (?,?,?,?)', created.id, user.id, 'stage:' + status,
      (status === 'confirmed' ? stages.confirmed : stages.proposal) + ' · cadastrado na agenda');
    return Number(created.id);
  });
}
