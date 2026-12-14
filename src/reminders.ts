import { db } from './db.ts';
import { pushEnabled, sendPush } from './push.ts';
import { nextBirthday, upcomingBirthdays } from './clients.ts';

const zone = 'America/Sao_Paulo';
const isoDay = (date: Date) => new Intl.DateTimeFormat('en-CA', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(date);
const addDays = (day: string, days: number) => new Date(Date.parse(day + 'T12:00:00Z') + days * 86_400_000).toISOString().slice(0, 10);
const brDate = (day: string) => day.split('-').reverse().join('/');

/**
 * Lembretes da agenda: eventos confirmados de hoje, de amanhã e de daqui a 7 dias.
 * Roda uma vez por dia (8h). Cada aviso fica registrado em push_log para não repetir.
 */
export async function runReminders(now = new Date()) {
  const today = isoDay(now);
  // Os avisos do painel são criados mesmo sem celular cadastrado para push.
  await syncBirthdayAlerts(today);
  if (!pushEnabled()) return { sent: 0, events: 0 };
  const windows = [[0, 'Hoje'], [1, 'Amanhã'], [7, 'Em 7 dias']] as const;
  let sent = 0;
  let events = 0;
  for (const [offset, label] of windows) {
    const day = addDays(today, offset);
    const rows = await db.all(`SELECT id, contact_name, event_type, city FROM opportunities WHERE stage = 'confirmed' AND event_date = ? ORDER BY id`, day);
    for (const row of rows) {
      const key = `agenda:${row.id}:${day}:${offset}`;
      const fresh = await db.run('INSERT INTO push_log (key) VALUES (?) ON CONFLICT DO NOTHING', key);
      if (!fresh) continue;
      events++;
      const details = [row.event_type || 'Evento', row.city].filter(Boolean).join(' · ');
      sent += await sendPush({
        title: `${label}: ${row.contact_name}`,
        body: `${details} · ${brDate(day)}`,
        url: `/crm/oportunidades/${row.id}`,
        tag: key
      });
    }
  }
  // Avisos antecipados de aniversário (60/40/30 dias das crianças, 30 dias do responsável): um push por aviso novo.
  for (const alert of await db.all('SELECT a.*, c.name AS contact_name FROM birthday_alerts a JOIN contacts c ON c.id = a.contact_id WHERE a.pushed_at IS NULL AND a.done_at IS NULL AND a.birthday_on >= ? ORDER BY a.birthday_on', today)) {
    if (!await db.run('UPDATE birthday_alerts SET pushed_at = now() WHERE id = ? AND pushed_at IS NULL', alert.id)) continue;
    events++;
    const days = daysBetween(today, String(alert.birthday_on).slice(0, 10));
    const who = alert.kind === 'child' ? `${alert.person_name} (responsável: ${alert.contact_name})` : `${alert.person_name} (responsável)`;
    sent += await sendPush({
      title: `🎂 Aniversário em ${days} dias: ${alert.person_name}`,
      body: `${who} · ${brDate(String(alert.birthday_on).slice(0, 10))} · aviso de ${alert.lead_days} dias. Bom momento para oferecer a festa.`,
      url: '/crm#aniversarios',
      tag: alert.key
    });
  }
  // Crianças: lembrete também 7 dias antes e no dia.
  for (const item of await upcomingBirthdays(7, today)) {
    if (![7, 0].includes(item.days)) continue;
    const key = `birthday:${item.id}:${item.next}:${item.days}`;
    if (!await db.run('INSERT INTO push_log (key) VALUES (?) ON CONFLICT DO NOTHING', key)) continue;
    events++;
    const when = item.days === 0 ? 'Hoje é' : `Em ${item.days} dias é`;
    sent += await sendPush({
      title: `🎂 ${when} aniversário de ${item.name}`,
      body: `${item.contact_name} · ${brDate(item.next)}. Toque para mandar uma mensagem.`,
      url: `/crm/clientes/${item.contact_id}`,
      tag: key
    });
  }
  await db.run("DELETE FROM push_log WHERE sent_at < now() - interval '60 days'");
  return { sent, events };
}

const daysBetween = (from: string, to: string) => Math.round((Date.parse(to + 'T12:00:00Z') - Date.parse(from + 'T12:00:00Z')) / 86_400_000);

/** Antecedências dos avisos de aniversário, da maior para a menor. */
export const childLeads = [60, 40, 30];
export const guardianLeads = [30];

/**
 * Qual aviso vale para quem faz aniversário daqui a `days` dias.
 * Ex.: com [60, 40, 30], 45 dias -> aviso de 60; 35 -> 40; de 0 a 30 -> 30. Acima de 60 -> nenhum.
 * Assim um aviso perdido (sistema fora do ar, cadastro feito em cima da hora) ainda aparece.
 */
export function leadFor(days: number, leads: number[]) {
  if (days < 0) return null;
  const sorted = [...leads].sort((a, b) => b - a);
  for (let index = 0; index < sorted.length; index++) {
    const next = sorted[index + 1] ?? -1;
    if (days <= sorted[index] && days > next) return sorted[index];
  }
  return null;
}

/**
 * Cria os avisos de aniversário que faltam. A chave (pessoa + data do aniversário + antecedência)
 * é única no banco, então rodar várias vezes no mesmo dia nunca duplica um aviso.
 */
export async function syncBirthdayAlerts(today: string) {
  let created = 0;
  const add = async (key: string, kind: 'child' | 'guardian', contactId: unknown, birthdayId: unknown, name: unknown, on: string, lead: number) => {
    created += await db.run(`INSERT INTO birthday_alerts (key, kind, contact_id, birthday_id, person_name, birthday_on, lead_days) VALUES (?, ?, ?, ?, ?, ?, ?) ON CONFLICT (key) DO NOTHING`,
      key, kind, contactId, birthdayId, String(name), on, lead);
  };
  for (const row of await db.all('SELECT id, contact_id, name, birth_date FROM birthdays')) {
    const next = nextBirthday(String(row.birth_date).slice(0, 10), today);
    const lead = leadFor(next.days, childLeads);
    if (lead) await add(`child:${row.id}:${next.date}:${lead}`, 'child', row.contact_id, row.id, row.name, next.date, lead);
  }
  for (const row of await db.all('SELECT id, name, birth_date FROM contacts WHERE birth_date IS NOT NULL')) {
    const next = nextBirthday(String(row.birth_date).slice(0, 10), today);
    const lead = leadFor(next.days, guardianLeads);
    if (lead) await add(`guardian:${row.id}:${next.date}:${lead}`, 'guardian', row.id, null, row.name, next.date, lead);
  }
  return created;
}

/** Avisos abertos para o painel: aniversários de hoje em diante que a equipe ainda não marcou como feitos. */
export async function openBirthdayAlerts(today: string) {
  const rows = await db.all(`SELECT a.*, c.name AS contact_name, c.phone FROM birthday_alerts a JOIN contacts c ON c.id = a.contact_id
    WHERE a.done_at IS NULL AND a.birthday_on >= ? ORDER BY a.birthday_on, a.person_name`, today);
  // Se a mesma pessoa tem mais de um aviso aberto (60 e depois 40), mostra só o mais recente.
  const latest = new Map<string, typeof rows[number]>();
  for (const row of rows) {
    const who = `${row.kind}:${row.birthday_id ?? row.contact_id}:${String(row.birthday_on).slice(0, 10)}`;
    const seen = latest.get(who);
    if (!seen || Number(row.lead_days) < Number(seen.lead_days)) latest.set(who, row);
  }
  return [...latest.values()].map(row => ({ ...row, birthday_on: String(row.birthday_on).slice(0, 10), days: daysBetween(today, String(row.birthday_on).slice(0, 10)) }));
}

/** "Feito": fecha o aviso e os avisos anteriores da mesma pessoa para o mesmo aniversário. */
export async function closeBirthdayAlert(id: number, userId: number) {
  const alert = await db.get('SELECT kind, contact_id, birthday_id, birthday_on FROM birthday_alerts WHERE id = ?', id);
  if (!alert) return 0;
  return db.run(`UPDATE birthday_alerts SET done_at = now(), done_by = ? WHERE done_at IS NULL AND kind = ? AND contact_id = ? AND birthday_on = ? AND coalesce(birthday_id, 0) = coalesce(?::bigint, 0)`,
    userId, alert.kind, alert.contact_id, alert.birthday_on, alert.birthday_id);
}
