// Brincômetro: tempo de cada criança na carretinha, com aviso de fim de tempo.
// Serve para festa fechada (só controla o tempo) e para praça ou shopping (cobra por tempo e lança no Financeiro).
import { db, transaction } from './db.ts';
import type { Db } from './db.ts';
import type { User } from './auth.ts';
import { FormError } from './forms.ts';
import { pairsOf } from './settings.ts';
import type { Settings } from './settings.ts';
import { methods } from './finance.ts';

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

/**
 * Dados da criança e do responsável: só os nomes (WhatsApp, pulseira e local saíram depois dos testes de campo).
 * Tudo pode ficar em branco no começo e ser completado com o tempo correndo.
 */
function peopleOf(fields: Record<string, string>) {
  const child = (fields.child_name || '').trim().replace(/\s+/g, ' ');
  if (child.length === 1 || child.length > 80) throw new FormError('Informe o nome da criança (de 2 a 80 letras), ou deixe em branco para completar depois.', 'child_name');
  const guardian = (fields.guardian_name || '').trim().replace(/\s+/g, ' ').slice(0, 80);
  return { child, guardian };
}

/** Pago ou A pagar, com a forma de pagamento (as mesmas do Financeiro). */
function paymentOf(fields: Record<string, string>) {
  const paid = fields.paid === '1';
  const method = paid && methods.includes(fields.payment_method || '') ? fields.payment_method : '';
  return { paid, method };
}

/** Limite técnico do pacote "Em aberto": a contagem para cima não tem fim combinado, mas o banco guarda um término. */
const openLimit = 600;

/** Valor por minuto do pacote "Em aberto": o do primeiro pacote com preço das Configurações (sem preço = só controla o tempo). */
export const openRateOf = (settings: Settings) => {
  const priced = packagesOf(settings).find(item => item.cents > 0);
  return priced ? priced.cents / priced.minutes : 0;
};

export async function startSession(fields: Record<string, string>, user: User, settings: Settings) {
  const { child, guardian } = peopleOf(fields);
  const { paid, method } = paymentOf(fields);
  const eventId = /^[1-9]\d{0,14}$/.test(fields.event || '') ? Number(fields.event) : null;
  if (eventId && !await db.get("SELECT 1 FROM opportunities WHERE id=? AND stage='confirmed'", eventId)) throw new FormError('Escolha um evento confirmado.', 'event');
  if (fields.package === 'open') {
    // Em aberto: conta do zero até a criança sair. Minutos e valor são calculados no "Saiu".
    const row = await db.get(`INSERT INTO play_sessions (opportunity_id, child_name, guardian_name, minutes, price_cents, ends_at, open_ended, paid, payment_method, user_id)
      VALUES (?, ?, ?, 1, 0, now() + make_interval(mins => ?), true, ?, ?, ?) RETURNING id`, eventId, child, guardian, openLimit, paid, method, user.id);
    return Number(row!.id);
  }
  const packages = packagesOf(settings);
  const chosen = fields.package && fields.package !== 'custom' ? packages[Number(fields.package)] : undefined;
  const minutes = chosen ? chosen.minutes : Number(fields.minutes);
  if (!Number.isInteger(minutes) || minutes < 1 || minutes > 600) throw new FormError('Escolha o tempo (de 1 a 600 minutos).', 'minutes');
  const price = chosen ? chosen.cents : cents(fields.price || '');
  const row = await db.get(`INSERT INTO play_sessions (opportunity_id, child_name, guardian_name, minutes, price_cents, ends_at, paid, payment_method, user_id)
    VALUES (?, ?, ?, ?, ?, now() + make_interval(mins => ?), ?, ?, ?) RETURNING id`, eventId, child, guardian, minutes, price, minutes, paid, method, user.id);
  return Number(row!.id);
}

/** Completa ou corrige os dados com o cronômetro correndo. Não toca em nenhuma coluna de tempo. */
export async function updatePeople(id: number, fields: Record<string, string>) {
  const { child, guardian } = peopleOf(fields);
  const changed = await db.run('UPDATE play_sessions SET child_name=?, guardian_name=? WHERE id=?', child, guardian, id);
  if (!changed) throw Object.assign(new Error('Sessão não encontrada.'), { status: 404 });
}

/**
 * Está no Financeiro? Só vale se o lançamento ainda existe: apagou o lançamento, o registro volta a poder ser
 * corrigido, excluído e lançado de novo.
 */
const launchedSql = (alias: string) => `EXISTS (SELECT 1 FROM finance_entries f WHERE f.id=${alias}.finance_entry_id)`;

/** Trava o registro e só depois confere (em outra consulta) se foi lançado: assim, dois celulares ao mesmo tempo não se atropelam. */
async function lockLaunched(tx: Db, id: number) {
  if (!await tx.get('SELECT 1 FROM play_sessions WHERE id=? FOR UPDATE', id)) throw Object.assign(new Error('Registro não encontrado.'), { status: 404 });
  return Boolean((await tx.get(`SELECT ${launchedSql('p')} AS launched FROM play_sessions p WHERE id=?`, id))!.launched);
}

/** Marca como Pago (com a forma) ou volta para A pagar. Depois de lançado no Financeiro não muda mais. */
export async function updatePayment(id: number, fields: Record<string, string>) {
  const { paid, method } = paymentOf(fields);
  await transaction(async tx => {
    if (await lockLaunched(tx, id)) throw new FormError('Este registro já foi lançado no Financeiro. Para mudar o pagamento, apague o lançamento no Financeiro antes.', 'paid');
    await tx.run('UPDATE play_sessions SET paid=?, payment_method=? WHERE id=?', paid, method, id);
  });
}

/** Exclui um registro (teste ou erro). Só administradores chegam aqui; o que já foi lançado no Financeiro não sai. */
export async function deleteSession(id: number) {
  await transaction(async tx => {
    if (await lockLaunched(tx, id)) throw new FormError('Este registro já foi lançado no Financeiro. Exclua o lançamento no Financeiro antes.', 'delete');
    await tx.run('DELETE FROM play_sessions WHERE id=?', id);
  });
}

const brl = (value: number) => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(value / 100);

/**
 * Corrige um registro já finalizado (só administrador): tempo brincado, valor cobrado e pagamento.
 * Se já foi lançado no Financeiro, a diferença de valor entra no mesmo lançamento; o pagamento só muda apagando o lançamento.
 */
export async function correctSession(id: number, fields: Record<string, string>, user: User) {
  const minutes = /^\d{1,3}$/.test(fields.minutes || '') ? Number(fields.minutes) : -1;
  if (minutes < 0 || minutes > 600) throw new FormError('Informe o tempo brincado em minutos (de 0 a 600).', 'minutes');
  const price = cents(fields.price || '');
  const { paid, method } = paymentOf(fields);
  await transaction(async tx => {
    const session = await tx.get(`SELECT p.*, extract(epoch FROM stopped_at - started_at) - paused_seconds AS seconds FROM play_sessions p WHERE id=? FOR UPDATE`, id);
    if (!session) throw Object.assign(new Error('Registro não encontrado.'), { status: 404 });
    if (!session.stopped_at) throw new FormError('Finalize o tempo da criança antes de corrigir.', 'minutes');
    const entry = session.finance_entry_id ? await tx.get('SELECT id, amount_cents, opportunity_id FROM finance_entries WHERE id=? FOR UPDATE', session.finance_entry_id) : undefined;
    const before = Number(session.price_cents);
    if (entry) {
      if (paid !== session.paid || method !== session.payment_method) throw new FormError('Este registro já foi lançado no Financeiro. Para mudar o pagamento, apague o lançamento no Financeiro antes.', 'paid');
      const amount = Number(entry.amount_cents) + price - before;
      if (price <= 0 || amount <= 0) throw new FormError('Este registro já foi lançado no Financeiro. Para deixar sem valor, apague o lançamento no Financeiro antes.', 'price');
      if (price !== before) {
        await tx.run('UPDATE finance_entries SET amount_cents=? WHERE id=?', amount, entry.id);
        if (entry.opportunity_id) await tx.run('INSERT INTO history (opportunity_id,user_id,kind,detail) VALUES (?,?,?,?)', entry.opportunity_id, user.id, 'finance',
          `Brincômetro corrigido: ${session.child_name || 'criança sem nome'} de ${brl(before)} para ${brl(price)}. Lançamento ajustado para ${brl(amount)}`);
      }
    }
    // O tempo só é mexido se mudou: assim, corrigir o valor não perde os segundos brincados.
    const shown = session.open_ended ? Number(session.minutes) : billedMinutes(Number(session.seconds));
    const full = before + Number(session.refunded_cents);
    await tx.run(`UPDATE play_sessions SET price_cents=?, refunded_cents=?, paid=?, payment_method=?, finance_entry_id=? WHERE id=?`,
      price, Number(session.refunded_cents) ? Math.max(0, full - price) : 0, paid, method, entry ? entry.id : null, id);
    if (minutes !== shown) await tx.run(`UPDATE play_sessions SET stopped_at=started_at + make_interval(secs => paused_seconds + ?::int),
      minutes=CASE WHEN open_ended THEN greatest(1, ?::int) ELSE minutes END WHERE id=?`, minutes * 60, minutes, id);
  });
}

/**
 * Regra de cobrança: só passa para o próximo minuto a partir de 35 segundos (10m34s = 10 min; 10m35s = 11 min).
 * A mesma conta está em public/crm.js (billedMinutes), que mostra o valor com o tempo correndo.
 */
const roundUpFrom = 35;
export const billedMinutes = (seconds: number) => Math.floor((Math.max(0, seconds) + 60 - roundUpFrom) / 60);
const billedMinutesSql = (seconds: string) => `floor((greatest(${seconds}, 0) + ${60 - roundUpFrom}) / 60)`;

/** Tempo pausado agora, para somar ao retomar ou encerrar. */
const pausedNow = 'coalesce(now() - paused_at, interval \'0\')';

/**
 * Encerra (a criança saiu), dá mais tempo (um dos pacotes), pausa ou retoma.
 * O cronômetro é sempre calculado pelo horário de término (ends_at): pausar guarda quando parou
 * e retomar empurra o término pelo tempo parado. Cada ação é um UPDATE só, seguro com dois celulares ao mesmo tempo.
 */
export async function changeSession(id: number, action: 'encerrar' | 'mais' | 'pausar' | 'retomar', fields: Record<string, string>, settings: Settings) {
  const session = await db.get(`SELECT p.*, extract(epoch FROM coalesce(paused_at, now()) - started_at) - paused_seconds AS seconds FROM play_sessions p WHERE id=?`, id);
  if (!session) throw Object.assign(new Error('Sessão não encontrada.'), { status: 404 });
  if (session.stopped_at) return;
  if (action === 'encerrar') {
    // Em aberto: os minutos viram o tempo brincado (sem as pausas, pela regra dos 35 segundos, no mínimo 1) e o valor sai proporcional.
    // Saiu antes do tempo: quem finaliza escolhe entre só o tempo usado (mesma regra) e o pacote inteiro. Sem escolha, não finaliza.
    // refunded_cents guarda a diferença para o pacote inteiro. "refund" é o nome antigo da opção, de telas abertas antes da troca.
    const seconds = `(extract(epoch FROM now() - started_at) - paused_seconds - extract(epoch FROM ${pausedNow}))`;
    const played = `greatest(1, least(600, ${billedMinutesSql(seconds)}))::int`;
    const priced = !session.open_ended && Number(session.price_cents) > 0;
    const early = priced && billedMinutes(Number(session.seconds)) < Number(session.minutes);
    const refund = early && (fields.charge === 'proportional' || fields.refund === '1');
    if (early && !refund && fields.charge !== 'full') throw new FormError(`${session.child_name || 'A criança'} saiu antes do tempo. Toque em Finalizar de novo e escolha: cobrar só o tempo usado ou o pacote inteiro.`, 'charge');
    // Registro sem valor (tempo avulso sem preço): dá para informar aqui quanto foi cobrado.
    const rate = openRateOf(settings);
    const typed = !priced && !(session.open_ended && rate) ? cents(fields.price || '') : 0;
    const payment = fields.paid === undefined ? { paid: Boolean(session.paid), method: String(session.payment_method) } : paymentOf(fields);
    const keep = `least(price_cents, round(price_cents::numeric / minutes * ${billedMinutesSql(seconds)})::bigint)`;
    await db.run(`UPDATE play_sessions SET stopped_at=now(), ends_at=ends_at + ${pausedNow},
      minutes=CASE WHEN open_ended THEN ${played} ELSE minutes END,
      refunded_cents=CASE WHEN ? THEN price_cents - ${keep} ELSE 0 END,
      price_cents=CASE WHEN open_ended THEN round(${played} * ?::numeric)::bigint WHEN ? THEN ${keep} ELSE price_cents END + ?::bigint,
      paid=?, payment_method=?,
      paused_seconds=paused_seconds + round(extract(epoch FROM ${pausedNow}))::int, paused_at=NULL WHERE id=? AND stopped_at IS NULL`, refund, rate, refund, typed, payment.paid, payment.method, id);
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
  if (session.open_ended) throw new FormError('No pacote Em aberto o tempo já conta sem limite.', 'extra');
  const extra = Number(fields.extra);
  if (!extrasOf(settings).includes(extra)) throw new FormError('Escolha um dos tempos de acréscimo.', 'extra');
  const packages = packagesOf(settings);
  const unit = Number(session.minutes) ? Number(session.price_cents) / Number(session.minutes) : 0;
  const match = packages.find(item => item.minutes === extra);
  const added = Number(session.price_cents) ? (match ? match.cents : Math.round(unit * extra)) : 0;
  // Correndo: soma a partir do término. Se o tempo já tinha acabado, o que passou do limite entra no total
  // (contratou 5, brincou 7, +10 = 17 min) e os minutos novos contam a partir de agora. Pausado: soma ao que faltava quando parou.
  const reference = 'coalesce(paused_at, now())';
  const overtime = `${billedMinutesSql(`extract(epoch FROM ${reference} - ends_at)`)}::int`;
  await db.run(`UPDATE play_sessions SET minutes=least(minutes + ${overtime} + ?, 600), price_cents=price_cents+?,
    ends_at=greatest(ends_at, ${reference}) + make_interval(mins => ?) WHERE id=? AND stopped_at IS NULL`, extra, added, extra, id);
}

/** Sessões do dia (abertas primeiro), com o nome do evento. */
export const sessionsOf = (day: string) => db.all(`SELECT p.*, o.contact_name AS event_name, u.name AS user_name,
    extract(epoch FROM p.ends_at) * 1000 AS ends_ms,
    (extract(epoch FROM p.started_at) + p.paused_seconds) * 1000 AS counted_from_ms,
    CASE WHEN ${launchedSql('p')} THEN p.finance_entry_id END AS finance_entry_id,
    ceil(extract(epoch FROM p.ends_at - p.paused_at)) AS paused_left,
    (extract(epoch FROM coalesce(p.stopped_at, now()) - p.started_at) - p.paused_seconds
      - CASE WHEN p.stopped_at IS NULL THEN coalesce(extract(epoch FROM now() - p.paused_at), 0) ELSE 0 END) / 60 AS played
  FROM play_sessions p LEFT JOIN opportunities o ON o.id=p.opportunity_id LEFT JOIN users u ON u.id=p.user_id
  WHERE (p.started_at AT TIME ZONE '${zone}')::date = ?::date ORDER BY (p.stopped_at IS NULL) DESC, p.ends_at, p.id`, day);

/**
 * Pago e ainda não lançado no Financeiro, por evento (ou avulso), no dia. Quem está "A pagar" fica de fora até ser marcado como pago.
 * Registros de teste ou errados são excluídos antes (só administrador), cada um na lista "Finalizados".
 */
export const unlaunched = (day: string) => db.all(`SELECT p.opportunity_id, o.contact_name AS event_name, max(p.place) AS place,
    count(*) FILTER (WHERE p.paid) AS children, coalesce(sum(p.price_cents) FILTER (WHERE p.paid), 0) AS total,
    count(*) FILTER (WHERE NOT p.paid) AS unpaid, coalesce(sum(p.price_cents) FILTER (WHERE NOT p.paid), 0) AS unpaid_total
  FROM play_sessions p LEFT JOIN opportunities o ON o.id=p.opportunity_id
  WHERE (p.started_at AT TIME ZONE '${zone}')::date = ?::date AND p.price_cents > 0 AND NOT ${launchedSql('p')} AND p.stopped_at IS NOT NULL
  GROUP BY p.opportunity_id, o.contact_name ORDER BY total DESC`, day);

/** Lança no Financeiro o total cobrado no dia (de um evento ou avulso), uma vez só. */
export async function launchDay(day: string, eventId: number | null, user: User) {
  return transaction(async tx => {
    // Primeiro trava os registros do dia; a consulta seguinte já enxerga o que outro celular acabou de lançar.
    await tx.all(`SELECT id FROM play_sessions WHERE (started_at AT TIME ZONE '${zone}')::date = ?::date ORDER BY id FOR UPDATE`, day);
    const rows = await tx.all(`SELECT id, price_cents, payment_method FROM play_sessions p WHERE (started_at AT TIME ZONE '${zone}')::date = ?::date AND price_cents > 0 AND NOT ${launchedSql('p')}
      AND stopped_at IS NOT NULL AND paid AND opportunity_id IS NOT DISTINCT FROM ? FOR UPDATE`, day, eventId);
    if (!rows.length) return 0;
    // Um lançamento por forma de pagamento, para o caixa bater com o Pix, o dinheiro e o cartão.
    const byMethod = new Map<string, typeof rows>();
    for (const row of rows) byMethod.set(String(row.payment_method), [...(byMethod.get(String(row.payment_method)) || []), row]);
    let total = 0;
    for (const [method, group] of byMethod) {
      const amount = group.reduce((sum, row) => sum + Number(row.price_cents), 0);
      total += amount;
      const label = `Brincômetro ${day.split('-').reverse().join('/')} · ${group.length} ${group.length === 1 ? 'criança' : 'crianças'}`;
      const entry = await tx.get(`INSERT INTO finance_entries (opportunity_id, kind, amount_cents, paid_on, method, category, description, user_id)
        VALUES (?, 'in', ?, ?, ?, 'Outro recebimento', ?, ?) RETURNING id`, eventId, amount, day, method, label, user.id);
      await tx.run(`UPDATE play_sessions SET finance_entry_id=? WHERE id = ANY(?::bigint[])`, entry!.id, group.map(row => Number(row.id)));
      if (eventId) await tx.run('INSERT INTO history (opportunity_id,user_id,kind,detail) VALUES (?,?,?,?)', eventId, user.id, 'finance',
        `${label}: ${new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(amount / 100)}${method ? ' (' + method + ')' : ''} lançados no Financeiro`);
    }
    return total;
  });
}
