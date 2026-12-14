// Ficha da equipe: horário de chegada e de início, monitores, checklist e mapa do endereço.
import { db, transaction } from './db.ts';
import type { User } from './auth.ts';
import { brand } from './config.ts';
import { InputError, canEdit, getLead } from './crm.ts';
import type { Settings } from './settings.ts';

/** Itens do checklist, um por linha em Configurações > Ficha da equipe. */
export const checklistItems = (settings: Settings) =>
  settings.checklist_items.split('\n').map(item => item.trim()).filter(Boolean).slice(0, 30);

/** Marcados no checklist do evento (JSONB { "item": true }). */
export const checkedItems = (value: unknown): Record<string, boolean> => {
  if (!value) return {};
  if (typeof value === 'string') { try { return JSON.parse(value); } catch { return {}; } }
  return value as Record<string, boolean>;
};

/** Link do Google Maps com o endereço da festa (sempre em Rolim de Moura). */
export const mapUrl = (address: unknown) =>
  address ? 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(String(address) + ', ' + brand.serviceArea) : '';

const time = (value: string | undefined, label: string) => {
  const text = (value || '').trim();
  if (text && !/^([01]\d|2[0-3]):[0-5]\d$/.test(text)) throw new InputError(`Informe ${label} no formato 14:30.`);
  return text || null;
};

export async function saveSheet(id: number, fields: Record<string, string>, user: User, settings: Settings) {
  await transaction(async tx => {
    const lead = await getLead(id, tx, true);
    if (!lead) throw Object.assign(new Error('Oportunidade não encontrada.'), { status: 404 });
    if (!canEdit(user, lead)) throw Object.assign(new Error('Somente o responsável ou um administrador pode editar a ficha.'), { status: 403 });
    const setup = time(fields.setup_time, 'a hora de chegada');
    const start = time(fields.start_time, 'a hora de início');
    const crew = (fields.crew || '').trim();
    if (crew.length > 200) throw new InputError('Use até 200 caracteres nos monitores.');
    const items = checklistItems(settings);
    const checklist = Object.fromEntries(items.map((item, index) => [item, fields['check_' + index] === '1']).filter(([, on]) => on));
    const done = Object.keys(checklist).length;
    await tx.run('UPDATE opportunities SET setup_time=?, start_time=?, crew=?, checklist=?::jsonb, version=version+1 WHERE id=?',
      setup, start, crew || null, JSON.stringify(checklist), id);
    const before = Object.keys(checkedItems(lead.checklist)).length;
    if (setup !== (lead.setup_time || null) || start !== (lead.start_time || null) || crew !== String(lead.crew || '') || done !== before) {
      await tx.run('INSERT INTO history (opportunity_id,user_id,kind,detail) VALUES (?,?,?,?)', id, user.id, 'sheet',
        `Ficha da equipe: ${[setup && 'chegada ' + setup, start && 'início ' + start, crew && 'monitores ' + crew].filter(Boolean).join(' · ') || 'sem horário'} · checklist ${done}/${items.length}`);
    }
  });
}

/** Eventos confirmados de um dia, com tudo o que a equipe precisa levar. */
export const daySheets = (day: string) => db.all(`SELECT o.*, c.phone, u.name AS owner FROM opportunities o JOIN contacts c ON c.id=o.contact_id
  LEFT JOIN users u ON u.id=o.owner_id WHERE o.stage='confirmed' AND o.event_date=? ORDER BY o.setup_time NULLS LAST, o.start_time NULLS LAST, o.id`, day);
