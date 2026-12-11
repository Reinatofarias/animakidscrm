import { db } from './db.ts';
import { pushEnabled, sendPush } from './push.ts';

const zone = 'America/Sao_Paulo';
const isoDay = (date: Date) => new Intl.DateTimeFormat('en-CA', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(date);
const addDays = (day: string, days: number) => new Date(Date.parse(day + 'T12:00:00Z') + days * 86_400_000).toISOString().slice(0, 10);
const brDate = (day: string) => day.split('-').reverse().join('/');

/**
 * Lembretes da agenda: eventos confirmados de hoje, de amanhã e de daqui a 7 dias.
 * Roda uma vez por dia (8h). Cada aviso fica registrado em push_log para não repetir.
 */
export async function runReminders(now = new Date()) {
  if (!pushEnabled()) return { sent: 0, events: 0 };
  const today = isoDay(now);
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
  await db.run("DELETE FROM push_log WHERE sent_at < now() - interval '60 days'");
  return { sent, events };
}
