import { db } from './db.ts';
import type { User } from './auth.ts';
import { FormError } from './forms.ts';
import { validDate } from './crm.ts';

export const methods = ['Pix', 'Dinheiro', 'Cartão', 'Transferência', 'Boleto'];
export const incomeCategories = ['Sinal', 'Parcela', 'Pagamento final', 'Outro recebimento'];
export const expenseCategories = ['Combustível', 'Alimentação', 'Equipe/monitores', 'Manutenção', 'Marketing', 'Taxas', 'Outra despesa'];

/** "1.200,50" ou "1200.50" → centavos. */
export function toCents(text: string) {
  const clean = text.trim().replace(/^R\$\s*/, '').replace(/\.(?=\d{3}(\D|$))/g, '');
  if (!/^\d{1,9}(?:[,.]\d{1,2})?$/.test(clean)) return null;
  const [whole, decimals = ''] = clean.split(/[,.]/);
  const cents = Number(whole) * 100 + Number(decimals.padEnd(2, '0'));
  return cents > 0 ? cents : null;
}

/** Novo lançamento. Sem oportunidade, é uma despesa ou receita geral (só administradores). */
export async function addEntry(fields: Record<string, string>, user: User, opportunityId: number | null) {
  const kind = fields.kind === 'out' ? 'out' : fields.kind === 'in' ? 'in' : '';
  if (!kind) throw new FormError('Escolha se é recebimento ou despesa.', 'kind');
  const cents = toCents(fields.amount || '');
  if (!cents) throw new FormError('Informe o valor em reais, como 300 ou 1.200,50.', 'amount');
  if (!validDate(fields.paid_on || '')) throw new FormError('Informe a data do pagamento.', 'paid_on');
  const categories = kind === 'in' ? incomeCategories : expenseCategories;
  const category = categories.includes(fields.category || '') ? fields.category : categories.at(-1)!;
  const method = methods.includes(fields.method || '') ? fields.method : '';
  const description = (fields.description || '').trim();
  if (description.length > 300) throw new FormError('Use até 300 caracteres na descrição.', 'description');
  const row = await db.get(`INSERT INTO finance_entries (opportunity_id, kind, amount_cents, paid_on, method, category, description, user_id)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?) RETURNING id`, opportunityId, kind, cents, fields.paid_on, method, category, description, user.id);
  if (opportunityId) {
    const label = (kind === 'in' ? 'Recebido ' : 'Despesa ') + new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(cents / 100);
    await db.run('INSERT INTO history (opportunity_id,user_id,kind,detail) VALUES (?,?,?,?)', opportunityId, user.id, 'finance', `${label} · ${category}${method ? ' · ' + method : ''}${description ? ' · ' + description : ''}`);
  }
  return Number(row!.id);
}

export async function removeEntry(id: number, user: User) {
  const row = await db.get('SELECT * FROM finance_entries WHERE id = ?', id);
  if (!row) return null;
  if (user.role !== 'admin' && Number(row.user_id) !== user.id) throw Object.assign(new Error('Só quem lançou ou um administrador pode apagar.'), { status: 403 });
  await db.run('DELETE FROM finance_entries WHERE id = ?', id);
  if (row.opportunity_id) {
    await db.run('INSERT INTO history (opportunity_id,user_id,kind,detail) VALUES (?,?,?,?)', row.opportunity_id, user.id, 'finance',
      `Lançamento apagado: ${row.kind === 'in' ? 'recebimento' : 'despesa'} de ${new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(Number(row.amount_cents) / 100)}`);
  }
  return row;
}

export const entriesOf = (opportunityId: number) =>
  db.all('SELECT f.*, u.name AS user_name FROM finance_entries f LEFT JOIN users u ON u.id = f.user_id WHERE f.opportunity_id = ? ORDER BY f.paid_on, f.id', opportunityId);

/** Resumo financeiro do mês (AAAA-MM) e o que falta receber dos eventos confirmados. */
export async function financeMonth(month: string) {
  const start = month + '-01';
  const [totals, entries, receivable, byCategory] = await Promise.all([
    db.get(`SELECT coalesce(sum(amount_cents) FILTER (WHERE kind='in'),0) AS income, coalesce(sum(amount_cents) FILTER (WHERE kind='out'),0) AS expense
      FROM finance_entries WHERE paid_on >= ?::date AND paid_on < (?::date + interval '1 month')`, start, start),
    db.all(`SELECT f.*, o.contact_name, o.event_date FROM finance_entries f LEFT JOIN opportunities o ON o.id = f.opportunity_id
      WHERE f.paid_on >= ?::date AND f.paid_on < (?::date + interval '1 month') ORDER BY f.paid_on DESC, f.id DESC`, start, start),
    db.all(`SELECT o.id, o.contact_name, o.event_date, o.event_type, o.city, o.proposal_cents,
      coalesce((SELECT sum(amount_cents) FROM finance_entries f WHERE f.opportunity_id = o.id AND f.kind = 'in'), 0) AS received
      FROM opportunities o WHERE o.stage = 'confirmed' AND o.proposal_cents > 0 ORDER BY o.event_date, o.id`),
    db.all(`SELECT kind, category, sum(amount_cents) AS total FROM finance_entries
      WHERE paid_on >= ?::date AND paid_on < (?::date + interval '1 month') GROUP BY kind, category ORDER BY kind, total DESC`, start, start)
  ]);
  const open = receivable.map(row => ({ ...row, due: Number(row.proposal_cents) - Number(row.received) })).filter(row => row.due > 0);
  const eventsInMonth = receivable.filter(row => String(row.event_date).startsWith(month));
  return {
    income: Number(totals?.income ?? 0),
    expense: Number(totals?.expense ?? 0),
    entries,
    open,
    due: open.reduce((sum, row) => sum + row.due, 0),
    booked: eventsInMonth.reduce((sum, row) => sum + Number(row.proposal_cents), 0),
    byCategory
  };
}
