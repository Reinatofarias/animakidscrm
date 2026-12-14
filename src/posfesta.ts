// Pós-festa (pedido de avaliação no dia seguinte), programa de indicação e aniversários em lote.
import { randomInt } from 'node:crypto';
import { db, transaction } from './db.ts';
import type { User } from './auth.ts';
import { selectLead } from './crm.ts';

const letters = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

/** Código de indicação do cliente (6 letras, sem 0/O/1/I para não confundir). Criado na primeira vez. */
export async function ensureReferralCode(contactId: number) {
  const current = await db.get('SELECT referral_code FROM contacts WHERE id=?', contactId);
  if (!current) return '';
  if (current.referral_code) return String(current.referral_code);
  for (let attempt = 0; attempt < 5; attempt++) {
    const code = Array.from({ length: 6 }, () => letters[randomInt(letters.length)]).join('');
    try {
      const saved = await db.get('UPDATE contacts SET referral_code=coalesce(referral_code, ?) WHERE id=? RETURNING referral_code', code, contactId);
      return String(saved?.referral_code || code);
    } catch (error) {
      if ((error as { code?: string }).code !== '23505') throw error;
    }
  }
  throw new Error('Não foi possível gerar o código de indicação.');
}

export const contactByReferral = (code: string) =>
  /^[A-Z2-9]{6}$/.test(code) ? db.get('SELECT id, name FROM contacts WHERE referral_code=?', code) : Promise.resolve(undefined);

/** Festas que já aconteceram (até 30 dias) e ainda não receberam o pedido de avaliação. */
export const afterParties = (today: string) => db.all(selectLead + ` WHERE o.stage='confirmed' AND o.event_date < ?::date AND o.event_date >= (?::date - 30)
  AND o.after_done_at IS NULL ORDER BY o.event_date DESC, o.id LIMIT 12`, today, today);

/** Indicações que viraram festa confirmada e cujo prêmio ainda não foi entregue. */
export const pendingRewards = () => db.all(`SELECT o.id, o.contact_name, o.event_date, r.id AS referrer_id, r.name AS referrer_name, r.phone AS referrer_phone
  FROM opportunities o JOIN contacts r ON r.id=o.referred_by WHERE o.stage='confirmed' AND o.referral_rewarded_at IS NULL ORDER BY o.event_date, o.id LIMIT 12`);

/** Quantas pessoas este cliente indicou, e quantas fecharam. */
export const referralStats = async (contactId: number) => {
  const row = await db.get(`SELECT count(*) AS total, count(*) FILTER (WHERE stage='confirmed') AS closed,
    count(*) FILTER (WHERE referral_rewarded_at IS NOT NULL) AS rewarded FROM opportunities WHERE referred_by=?`, contactId);
  return { total: Number(row?.total ?? 0), closed: Number(row?.closed ?? 0), rewarded: Number(row?.rewarded ?? 0) };
};

export async function markAfterParty(id: number, user: User, skipped: boolean) {
  return transaction(async tx => {
    const done = await tx.get('UPDATE opportunities SET after_done_at=now() WHERE id=? AND after_done_at IS NULL RETURNING id', id);
    if (done) await tx.run('INSERT INTO history (opportunity_id,user_id,kind,detail) VALUES (?,?,?,?)', id, user.id, 'after',
      skipped ? 'Pós-festa: pedido de avaliação dispensado' : 'Pós-festa: pedido de avaliação enviado pelo WhatsApp');
    return Boolean(done);
  });
}

export async function markReward(id: number, user: User) {
  return transaction(async tx => {
    const done = await tx.get(`UPDATE opportunities o SET referral_rewarded_at=now() FROM contacts r WHERE o.id=? AND r.id=o.referred_by
      AND o.referral_rewarded_at IS NULL RETURNING r.name`, id);
    if (done) await tx.run('INSERT INTO history (opportunity_id,user_id,kind,detail) VALUES (?,?,?,?)', id, user.id, 'referral', `Prêmio de indicação entregue a ${done.name}`);
    return Boolean(done);
  });
}

/** Clientes que retiraram a autorização de ofertas (e não deram outra depois): ficam fora do envio em lote. */
export const revokedContacts = async () => new Set((await db.all(`SELECT DISTINCT k.contact_id FROM consents k WHERE k.purpose='marketing_whatsapp' AND k.revoked_at IS NOT NULL
  AND NOT EXISTS (SELECT 1 FROM consents k2 WHERE k2.contact_id=k.contact_id AND k2.purpose='marketing_whatsapp' AND k2.revoked_at IS NULL)`)).map(row => Number(row.contact_id)));
