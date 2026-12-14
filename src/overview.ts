import { db, type Row } from './db.ts';
import { selectLead } from './crm.ts';
import { financeMonth } from './finance.ts';

/** Números do Painel: o mês atual, o que precisa de ação hoje e o que vem pela frente. */
export async function getOverview(today: string) {
  const month = today.slice(0, 7);
  const start = month + '-01';
  const [counts, previous, followUps, nextEvents, latest, stagesRow, finance] = await Promise.all([
    db.get(`SELECT
        count(*) FILTER (WHERE (created_at AT TIME ZONE 'America/Sao_Paulo')::date >= ?::date) AS leads,
        count(*) FILTER (WHERE stage = 'confirmed' AND event_date >= ?::date AND event_date < (?::date + interval '1 month')) AS events,
        coalesce(sum(proposal_cents) FILTER (WHERE stage = 'confirmed' AND event_date >= ?::date AND event_date < (?::date + interval '1 month')), 0) AS booked,
        count(*) FILTER (WHERE follow_up < ?::date AND stage NOT IN ('confirmed','lost')) AS late,
        count(*) FILTER (WHERE follow_up = ?::date AND stage NOT IN ('confirmed','lost')) AS today,
        count(*) FILTER (WHERE owner_id IS NULL AND stage NOT IN ('confirmed','lost')) AS unassigned
      FROM opportunities`, start, start, start, start, start, today, today),
    db.get(`SELECT count(*) AS leads FROM opportunities
      WHERE (created_at AT TIME ZONE 'America/Sao_Paulo')::date >= (?::date - interval '1 month') AND (created_at AT TIME ZONE 'America/Sao_Paulo')::date < ?::date`, start, start),
    db.all(selectLead + ` WHERE o.follow_up <= ?::date AND o.stage NOT IN ('confirmed','lost') ORDER BY o.follow_up, o.id LIMIT 6`, today),
    db.all(selectLead + ` WHERE o.stage IN ('confirmed','proposal','negotiation') AND o.event_date >= ?::date ORDER BY o.event_date, o.stage = 'confirmed' DESC, o.id LIMIT 6`, today),
    db.all(selectLead + ' ORDER BY o.created_at DESC, o.id DESC LIMIT 6'),
    db.all(`SELECT stage, count(*) AS total, coalesce(sum(proposal_cents), 0) AS value FROM opportunities GROUP BY stage`),
    financeMonth(month)
  ]);
  const byStage: Record<string, { total: number; value: number }> = {};
  for (const row of stagesRow as Row[]) byStage[String(row.stage)] = { total: Number(row.total), value: Number(row.value) };
  return {
    month,
    leads: Number(counts?.leads ?? 0),
    leadsBefore: Number(previous?.leads ?? 0),
    events: Number(counts?.events ?? 0),
    booked: Number(counts?.booked ?? 0),
    late: Number(counts?.late ?? 0),
    today: Number(counts?.today ?? 0),
    unassigned: Number(counts?.unassigned ?? 0),
    income: finance.income,
    expense: finance.expense,
    due: finance.due,
    followUps, nextEvents, latest, byStage
  };
}
export type Overview = Awaited<ReturnType<typeof getOverview>>;
