// Proposta com link de aceite (/p/<token>), Pix do sinal e datas livres para o site.
import { randomBytes } from 'node:crypto';
import { db, transaction } from './db.ts';
import type { Row } from './db.ts';
import { getLead, stages } from './crm.ts';
import { pixCode } from './pix.ts';
import type { Settings } from './settings.ts';

/** Garante o código secreto do link da proposta (criado na primeira vez que a ficha é aberta). */
export async function ensureProposalToken(id: number) {
  const current = await db.get('SELECT proposal_token FROM opportunities WHERE id=?', id);
  if (current?.proposal_token) return String(current.proposal_token);
  const token = randomBytes(12).toString('base64url');
  const saved = await db.get('UPDATE opportunities SET proposal_token=coalesce(proposal_token, ?) WHERE id=? RETURNING proposal_token', token, id);
  return String(saved?.proposal_token || token);
}

export const leadByToken = async (token: string) => {
  if (!/^[\w-]{10,40}$/.test(token)) return undefined;
  const row = await db.get('SELECT id FROM opportunities WHERE proposal_token=?', token);
  return row ? getLead(Number(row.id)) : undefined;
};

/** Valor do sinal em centavos, pelo percentual das Configurações. */
export const depositOf = (lead: Row, settings: Settings) =>
  lead.proposal_cents == null ? 0 : Math.round(Number(lead.proposal_cents) * Number(settings.deposit_percent || 0) / 100);

/** Pix copia e cola do sinal deste evento (vazio se a chave Pix não foi cadastrada). */
export const depositPix = (lead: Row, settings: Settings) =>
  pixCode({ key: settings.pix_key, name: settings.pix_name, city: settings.pix_city, cents: depositOf(lead, settings), txid: 'ANIMA' + lead.id });

/**
 * Cliente aceitou a proposta. Se a data está livre, o evento vai para Evento confirmado e entra na agenda;
 * se outra festa já ocupou a data, fica Em negociação para a equipe resolver.
 */
export async function acceptProposal(token: string, ip: string, agent: string) {
  return transaction(async tx => {
    const lead = await tx.get('SELECT * FROM opportunities WHERE proposal_token=? FOR UPDATE', token);
    if (!lead) return { status: 'missing' as const };
    if (lead.accepted_at) return { status: 'already' as const, id: Number(lead.id) };
    if (lead.stage === 'lost') return { status: 'closed' as const, id: Number(lead.id) };
    const clash = lead.event_date ? await tx.get("SELECT id FROM opportunities WHERE event_date=? AND stage='confirmed' AND id<>?", lead.event_date, lead.id) : null;
    const next = lead.event_date && !clash ? 'confirmed' : 'negotiation';
    await tx.run('UPDATE opportunities SET accepted_at=now(), accepted_ip=?, accepted_agent=?, stage=?, version=version+1 WHERE id=?', ip.slice(0, 80), agent.slice(0, 300), next, lead.id);
    const detail = `Cliente aceitou a proposta pelo link${next === 'confirmed' ? ' · data confirmada na agenda' : lead.event_date ? ' · a data já tem outra festa confirmada, combine outra data' : ' · falta definir a data'}`;
    await tx.run('INSERT INTO history (opportunity_id, kind, detail) VALUES (?,?,?)', lead.id, 'accepted', detail);
    if (next !== lead.stage) await tx.run('INSERT INTO history (opportunity_id, kind, detail) VALUES (?,?,?)', lead.id, 'stage:' + next, stages[lead.stage as keyof typeof stages] + ' → ' + stages[next]);
    return { status: next as 'confirmed' | 'negotiation', id: Number(lead.id), owner: lead.owner_id == null ? null : Number(lead.owner_id), name: String(lead.contact_name) };
  });
}

/** Datas já ocupadas (eventos confirmados) de hoje até 12 meses, para o formulário do site. Só as datas, sem nomes. */
export async function busyDates() {
  const rows = await db.all(`SELECT DISTINCT to_char(event_date, 'YYYY-MM-DD') AS day FROM opportunities
    WHERE stage='confirmed' AND event_date >= (now() AT TIME ZONE 'America/Sao_Paulo')::date AND event_date < (now() AT TIME ZONE 'America/Sao_Paulo')::date + 366 ORDER BY 1`);
  return rows.map(row => String(row.day));
}
