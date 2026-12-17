// Brincômetro: tempo de cada criança na carretinha, com aviso de fim de tempo.
// Serve para festa fechada (só controla o tempo) e para praça ou shopping (cobra por tempo e lança no Financeiro).
import { db, transaction } from './db.ts';
import type { User } from './auth.ts';
import { FormError } from './forms.ts';
import { phoneNumber } from './crm.ts';
import { pairsOf } from './settings.ts';
import type { Settings } from './settings.ts';

const zone = 'America/Sao_Paulo';
export const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: zone }).format(new Date());

/** Pacotes de tempo das Configurações: "15 | 10,00" = 15 minutos por R$ 10,00 (sem preço = só controla o tempo). */
export const packagesOf = (settings: Settings) => pairsOf(settings.play_packages).map(([minutes, price]) => {
  const clean = price.replace(/^R\$\s*/, '').trim();
  const [whole, decimals = ''] = clean.split(/[,.]/);
  return { minutes: Number(minutes), cents: /^\d{1,6}(?:[,.]\d{1,2})?$/.test(clean) ? Number(whole) * 100 + Number(decimals.padEnd(2, '0')) : 0 };
}).filter(item => Number.isInteger(item.minutes) && item.minutes >= 1 && item.minutes <= 600).slice(0, 8);

const cents = (text: string) => {
  const clean = text.trim().replace(/^R\$\s*/, '');
  if (!clean) return 0;
  if (!/^\d{1,6}(?:[,.]\d{1,2})?$/.test(clean)) throw new FormError('Informe o valor em reais, como 10 ou 12,50.', 'price');
  const [whole, decimals = ''] = clean.split(/[,.]/);
  return Number(whole) * 100 + Number(decimals.padEnd(2, '0'));
};

/** Eventos confirmados de hoje, para escolher onde a carretinha está. */
export const eventsToday = () => db.all(`SELECT id, contact_name, event_type, city FROM opportunities WHERE stage='confirmed' AND event_date=?::date ORDER BY start_time NULLS LAST, id`, today());

/** Valores de acréscimo quando não há pacotes nas Configurações. */
export const defaultExtras = [2, 5, 10, 15, 20];
/** Botões de "+ tempo": os mesmos minutos dos pacotes das Configurações. */
export const extrasOf = (settings: Settings) => {
  const minutes = [...new Set(packagesOf(settings).map(item => item.minutes))].filter(value => value <= 120);
  return minutes.length ? minutes : defaultExtras;
};

/** Dados da criança e do responsável. Tudo pode ficar em branco no começo e ser completado com o tempo correndo. */
function peopleOf(fields: Record<string, string>) {
  const child = (fields.child_name || '').trim().replace(/\s+/g, ' ');
  if (child.length === 1 || child.length > 80) throw new FormError('Informe o nome da criança (de 2 a 80 letras), ou deixe em branco para completar depois.', 'child_name');
  const guardian = (fields.guardian_name || '').trim().slice(0, 80);
  const phoneText = (fields.guardian_phone || '').trim();
  const phone = phoneText ? phoneNumber(phoneText) : '';
  if (phoneText && !phone) throw new FormError('Informe o WhatsApp do responsável com DDD, ou deixe em branco.', 'guardian_phone');
  const band = (fields.band || '').trim().slice(0, 20);
  return { child, guardian, phone, band };
}

export async function startSession(fields: Record<string, string>, user: User, settings: Settings) {
  const { child, guardian, phone, band } = peopleOf(fields);
  const packages = packagesOf(settings);
  const chosen = fields.package && fields.package !== 'custom' ? packages[Number(fields.package)] : undefined;
  const minutes = chosen ? chosen.minutes : Number(fields.minutes);
  if (!Number.isInteger(minutes) || minutes < 1 || minutes > 600) throw new FormError('Escolha o tempo (de 1 a 600 minutos).', 'minutes');
  const price = chosen ? chosen.cents : cents(fields.price || '');
  const eventId = /^[1-9]\d{0,14}$/.test(fields.event || '') ? Number(fields.event) : null;
  if (eventId && !await db.get("SELECT 1 FROM opportunities WHERE id=? AND stage='confirmed'", eventId)) throw new FormError('Escolha um evento confirmado.', 'event');
  const place = eventId ? '' : (fields.place || '').trim().slice(0, 80);
  const row = await db.get(`INSERT INTO play_sessions (opportunity_id, place, child_name, guardian_name, guardian_phone, band, minutes, price_cents, ends_at, user_id)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, now() + make_interval(mins => ?), ?) RETURNING id`, eventId, place, child, guardian, phone, band, minutes, price, minutes, user.id);
  return Number(row!.id);
}

/** Completa ou corrige os dados com o cronômetro correndo. Não toca em nenhuma coluna de tempo. */
export async function updatePeople(id: number, fields: Record<string, string>) {
  const { child, guardian, phone, band } = peopleOf(fields);
  const changed = await db.run('UPDATE play_sessions SET child_name=?, guardian_name=?, guardian_phone=?, band=? WHERE id=?', child, guardian, phone, band, id);
  if (!changed) throw Object.assign(new Error('Sessão não encontrada.'), { status: 404 });
}

/** Tempo pausado agora, para somar ao retomar ou encerrar. */
const pausedNow = 'coalesce(now() - paused_at, interval \'0\')';

/**
 * Encerra (a criança saiu), dá mais tempo (um dos pacotes), pausa ou retoma.
 * O cronômetro é sempre calculado pelo horário de término (ends_at): pausar guarda quando parou
 * e retomar empurra o término pelo tempo parado. Cada ação é um UPDATE só, seguro com dois celulares ao mesmo tempo.
 */
export async function changeSession(id: number, action: 'encerrar' | 'mais' | 'pausar' | 'retomar', fields: Record<string, string>, settings: Settings) {
  const session = await db.get('SELECT * FROM play_sessions WHERE id=?', id);
  if (!session) throw Object.assign(new Error('Sessão não encontrada.'), { status: 404 });
  if (session.stopped_at) return;
  if (action === 'encerrar') {
    await db.run(`UPDATE play_sessions SET stopped_at=now(), ends_at=ends_at + ${pausedNow},
      paused_seconds=paused_seconds + round(extract(epoch FROM ${pausedNow}))::int, paused_at=NULL WHERE id=? AND stopped_at IS NULL`, id);
    return;
  }
  if (action === 'pausar') {
    await db.run('UPDATE play_sessions SET paused_at=now() WHERE id=? AND stopped_at IS NULL AND paused_at IS NULL', id);
    return;
  }
  if (action === 'retomar') {
    await db.run(`UPDATE play_sessions SET ends_at=ends_at + ${pausedNow},
      paused_seconds=paused_seconds + round(extract(epoch FROM ${pausedNow}))::int, paused_at=NULL WHERE id=? AND stopped_at IS NULL AND paused_at IS NOT NULL`, id);
    return;
  }
  const extra = Number(fields.extra);
  if (!extrasOf(settings).includes(extra)) throw new FormError('Escolha um dos tempos de acréscimo.', 'extra');
  const packages = packagesOf(settings);
  const unit = Number(session.minutes) ? Number(session.price_cents) / Number(session.minutes) : 0;
  const match = packages.find(item => item.minutes === extra);
  const added = Number(session.price_cents) ? (match ? match.cents : Math.round(unit * extra)) : 0;
  // Correndo: soma a partir do término (ou de agora, se já passou). Pausado: soma ao tempo que estava faltando quando parou.
  await db.run(`UPDATE play_sessions SET minutes=least(minutes+?, 600), price_cents=price_cents+?,
    ends_at=greatest(ends_at, coalesce(paused_at, now())) + make_interval(mins => ?) WHERE id=? AND stopped_at IS NULL`, extra, added, extra, id);
}

/** Sessões do dia (abertas primeiro), com o nome do evento. */
export const sessionsOf = (day: string) => db.all(`SELECT p.*, o.contact_name AS event_name, u.name AS user_name,
    extract(epoch FROM p.ends_at) * 1000 AS ends_ms,
    round(extract(epoch FROM p.ends_at - p.paused_at)) AS paused_left,
    (extract(epoch FROM coalesce(p.stopped_at, now()) - p.started_at) - p.paused_seconds
      - CASE WHEN p.stopped_at IS NULL THEN coalesce(extract(epoch FROM now() - p.paused_at), 0) ELSE 0 END) / 60 AS played
  FROM play_sessions p LEFT JOIN opportunities o ON o.id=p.opportunity_id LEFT JOIN users u ON u.id=p.user_id
  WHERE (p.started_at AT TIME ZONE '${zone}')::date = ?::date ORDER BY (p.stopped_at IS NULL) DESC, p.ends_at, p.id`, day);

/** Cobrado e ainda não lançado no Financeiro, por evento (ou avulso), no dia. */
export const unlaunched = (day: string) => db.all(`SELECT p.opportunity_id, o.contact_name AS event_name, max(p.place) AS place, count(*) AS children, sum(p.price_cents) AS total
  FROM play_sessions p LEFT JOIN opportunities o ON o.id=p.opportunity_id
  WHERE (p.started_at AT TIME ZONE '${zone}')::date = ?::date AND p.price_cents > 0 AND p.finance_entry_id IS NULL AND p.stopped_at IS NOT NULL
  GROUP BY p.opportunity_id, o.contact_name ORDER BY total DESC`, day);

/** Lança no Financeiro o total cobrado no dia (de um evento ou avulso), uma vez só. */
export async function launchDay(day: string, eventId: number | null, user: User) {
  return transaction(async tx => {
    const rows = await tx.all(`SELECT id, price_cents FROM play_sessions WHERE (started_at AT TIME ZONE '${zone}')::date = ?::date AND price_cents > 0 AND finance_entry_id IS NULL
      AND stopped_at IS NOT NULL AND opportunity_id IS NOT DISTINCT FROM ? FOR UPDATE`, day, eventId);
    if (!rows.length) return 0;
    const total = rows.reduce((sum, row) => sum + Number(row.price_cents), 0);
    const label = `Brincômetro ${day.split('-').reverse().join('/')} · ${rows.length} ${rows.length === 1 ? 'criança' : 'crianças'}`;
    const entry = await tx.get(`INSERT INTO finance_entries (opportunity_id, kind, amount_cents, paid_on, method, category, description, user_id)
      VALUES (?, 'in', ?, ?, '', 'Outro recebimento', ?, ?) RETURNING id`, eventId, total, day, label, user.id);
    await tx.run(`UPDATE play_sessions SET finance_entry_id=? WHERE id = ANY(?::bigint[])`, entry!.id, rows.map(row => Number(row.id)));
    if (eventId) await tx.run('INSERT INTO history (opportunity_id,user_id,kind,detail) VALUES (?,?,?,?)', eventId, user.id, 'finance',
      `${label}: ${new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(total / 100)} lançados no Financeiro`);
    return total;
  });
}
