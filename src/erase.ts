// Exclusão definitiva de dados (somente administradores chamam estas funções).
import { transaction } from './db.ts';
import type { Db } from './db.ts';
import { fixedSlugs } from './forms.ts';

const httpError = (status: number, message: string) => Object.assign(new Error(message), { status });

/** Lançamentos de dinheiro continuam no caixa: só perdem o vínculo com a oportunidade. */
async function dropOpportunities(tx: Db, where: string, value: number) {
  await tx.run(`UPDATE finance_entries SET opportunity_id=NULL WHERE opportunity_id IN (SELECT id FROM opportunities WHERE ${where})`, value);
  return tx.run(`DELETE FROM opportunities WHERE ${where}`, value);
}

export const deleteLead = (id: number) => transaction(async tx => {
  if (!await dropOpportunities(tx, 'id=?', id)) throw httpError(404, 'Oportunidade não encontrada.');
});

export const deleteClient = (id: number) => transaction(async tx => {
  await dropOpportunities(tx, 'contact_id=?', id);
  if (!await tx.run('DELETE FROM contacts WHERE id=?', id)) throw httpError(404, 'Cliente não encontrado.');
});

export const deleteUser = (id: number, actorId: number) => transaction(async tx => {
  if (id === actorId) throw httpError(422, 'Você não pode excluir o próprio acesso.');
  const target = await tx.get('SELECT role FROM users WHERE id=? FOR UPDATE', id);
  if (!target) throw httpError(404, 'Pessoa não encontrada.');
  if (target.role === 'admin' && Number((await tx.get("SELECT count(*) AS total FROM users WHERE role='admin' AND active"))?.total) <= 1) {
    throw httpError(422, 'Mantenha pelo menos um administrador ativo.');
  }
  await tx.run('DELETE FROM users WHERE id=?', id);
});

export const deleteForm = (id: number) => transaction(async tx => {
  const form = await tx.get('SELECT slug FROM forms WHERE id=?', id);
  if (!form) throw httpError(404, 'Página não encontrada.');
  if (fixedSlugs.includes(String(form.slug))) throw httpError(422, 'Esta página é fixa do site e não pode ser excluída.');
  await tx.run('DELETE FROM forms WHERE id=?', id);
});

export const deleteLink = (id: number) => transaction(async tx => {
  if (!await tx.run('DELETE FROM links WHERE id=?', id)) throw httpError(404, 'Link não encontrado.');
});
