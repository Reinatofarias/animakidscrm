import { sendNotification, setVapidDetails } from 'web-push';
import { db } from './db.ts';

/** Chaves VAPID (geradas uma vez e guardadas na Vercel). Sem elas, os avisos ficam desligados. */
export const vapidPublicKey = process.env.VAPID_PUBLIC_KEY || '';
const vapidPrivateKey = process.env.VAPID_PRIVATE_KEY || '';
export const pushEnabled = () => Boolean(vapidPublicKey && vapidPrivateKey);
let ready = false;

export type PushMessage = { title: string; body: string; url: string; tag?: string };

const validKey = (value: string) => /^[A-Za-z0-9_-]{16,200}={0,2}$/.test(value);

/** Guarda o aparelho do usuário. Só aceita endereços https de serviços de push. */
export async function subscribe(userId: number, endpoint: string, p256dh: string, auth: string) {
  let url: URL;
  try { url = new URL(endpoint); } catch { return false; }
  if (url.protocol !== 'https:' || endpoint.length > 1000 || !validKey(p256dh) || !validKey(auth)) return false;
  await db.run(`INSERT INTO push_subscriptions (user_id, endpoint, p256dh, auth) VALUES (?, ?, ?, ?)
    ON CONFLICT (endpoint) DO UPDATE SET user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth`, userId, endpoint, p256dh, auth);
  return true;
}

export const unsubscribe = (userId: number, endpoint: string) => db.run('DELETE FROM push_subscriptions WHERE user_id = ? AND endpoint = ?', userId, endpoint);
export const devicesOf = async (userId: number) => Number((await db.get('SELECT count(*) AS total FROM push_subscriptions WHERE user_id = ?', userId))?.total ?? 0);

/** Envia para os aparelhos dos usuários indicados (ou de toda a equipe ativa). Aparelhos que saíram são apagados. */
export async function sendPush(message: PushMessage, userIds?: number[]) {
  if (!pushEnabled()) return 0;
  if (!ready) {
    setVapidDetails(process.env.VAPID_SUBJECT || 'mailto:contato@animakidsfesta.com.br', vapidPublicKey, vapidPrivateKey);
    ready = true;
  }
  const rows = userIds
    ? userIds.length ? await db.all(`SELECT s.* FROM push_subscriptions s JOIN users u ON u.id = s.user_id WHERE u.active AND s.user_id = ANY(?::bigint[])`, userIds) : []
    : await db.all('SELECT s.* FROM push_subscriptions s JOIN users u ON u.id = s.user_id WHERE u.active');
  const payload = JSON.stringify(message);
  let sent = 0;
  await Promise.all(rows.map(async row => {
    try {
      await sendNotification({ endpoint: row.endpoint, keys: { p256dh: row.p256dh, auth: row.auth } }, payload, { TTL: 60 * 60 * 12, timeout: 8000 });
      sent++;
    } catch (error) {
      const status = (error as { statusCode?: number }).statusCode;
      if (status === 404 || status === 410) await db.run('DELETE FROM push_subscriptions WHERE id = ?', row.id);
      else console.error('Aviso não enviado:', status || (error as Error).message);
    }
  }));
  return sent;
}
