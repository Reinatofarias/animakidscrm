import { randomBytes } from 'node:crypto';
import { db, json } from './db.ts';
import type { User } from './auth.ts';

export const questionTypes = {
  text: 'Resposta curta',
  textarea: 'Resposta longa',
  radio: 'Escolha única (botões)',
  select: 'Escolha única (lista)',
  checkboxes: 'Múltipla escolha',
  date: 'Data',
  number: 'Número'
} as const;
export type QuestionType = keyof typeof questionTypes;
export type Question = { id: string; label: string; type: QuestionType; options: string[]; required: boolean; help: string };
export type FormConfig = {
  labels: { name: string; phone: string };
  city: { enabled: boolean; required: boolean; label: string };
  date: { enabled: boolean; required: boolean; label: string };
  type: { enabled: boolean; required: boolean; label: string; options: string[] };
  notes: { enabled: boolean; label: string };
  birthday?: { enabled: boolean; label: string };
  questions: Question[];
};
export type CaptureForm = {
  id: number; slug: string; name: string; headline: string; intro: string; submit_label: string;
  success_message: string; theme: Theme; config: FormConfig; active: boolean; updated_at: string; leads?: number;
};
export const themes = { pink: 'Pink festa', sky: 'Azul céu', sun: 'Amarelo sol', purple: 'Roxo' } as const;
export type Theme = keyof typeof themes;
export const defaultSlug = 'orcamento';
/** Páginas usadas pelo próprio site: o endereço não muda e elas não podem ser pausadas. */
export const fixedSlugs = ['orcamento', 'whatsapp'];
export const birthdayLabel = 'Quer um lembrete no próximo aniversário?';
export const choiceTypes: QuestionType[] = ['radio', 'select', 'checkboxes'];

export class FormError extends Error {
  status = 422;
  field?: string;
  constructor(message: string, field?: string) {
    super(message);
    this.field = field;
  }
}

function parse(row: Record<string, unknown> | undefined): CaptureForm | undefined {
  if (!row) return;
  return { ...row, id: Number(row.id), leads: Number(row.leads ?? 0), config: json(row.config, {}), active: row.active === true || row.active === 1 } as unknown as CaptureForm;
}
export const getForm = async (id: number) => parse(await db.get('SELECT * FROM forms WHERE id=?', id));
export const getFormBySlug = async (slug: string) => parse(await db.get('SELECT * FROM forms WHERE slug=?', slug));
export const listForms = async () => (await db.all(`SELECT f.*, (SELECT count(*) FROM opportunities o WHERE o.form_id=f.id) AS leads
  FROM forms f ORDER BY f.slug<>'${defaultSlug}', f.created_at DESC`)).map(row => parse(row)!);
export const formOptions = () => db.all('SELECT id,name FROM forms ORDER BY name');
export const pagePath = (slug: string) => '/' + slug;
/** Endereços que não podem virar página nem link, porque o site já usa. */
export const reservedSlugs = new Set(['crm', 'r', 'p', 'media', 'fonts', 'icons', 'api', 'admin', 'app', 'entrar', 'sair', 'login', 'static', 'assets']);
export const toSlug = (value: string) => value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60);
export const slugPattern = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
/** Páginas e links dividem o mesmo espaço de endereços (animakidsfesta.com.br/<endereço>). */
export async function slugTaken(slug: string, except: { form?: number; link?: number } = {}) {
  if (reservedSlugs.has(slug)) return true;
  const form = await db.get('SELECT id FROM forms WHERE slug=?', slug);
  if (form && Number(form.id) !== except.form) return true;
  const link = await db.get('SELECT id FROM links WHERE slug=?', slug);
  return Boolean(link && Number(link.id) !== except.link);
}

const lines = (value = '') => [...new Set(value.split(/\r?\n/).map(line => line.trim()).filter(Boolean))];
const text = (fields: Record<string, string>, key: string, label: string, min: number, max: number) => {
  const value = (fields[key] || '').trim();
  if (value.length < min || value.length > max) {
    throw new FormError(min ? `Preencha “${label}” com ${min} a ${max} caracteres.` : `Use até ${max} caracteres em “${label}”.`, key);
  }
  return value;
};

/** Lê os campos do editor de páginas do CRM e devolve uma configuração validada. */
export async function formFromFields(fields: Record<string, string>, current?: CaptureForm) {
  const isDefault = current ? fixedSlugs.includes(current.slug) : false;
  const typed = (fields.slug || '').trim().toLowerCase();
  const slug = isDefault ? current!.slug : typed || toSlug(fields.name || '');
  if (!isDefault && !slugPattern.test(slug)) {
    throw new FormError('Use no endereço apenas letras minúsculas sem acento, números e hífens. Exemplo: festa-escola.', 'slug');
  }
  if (slug.length > 60) throw new FormError('Use até 60 caracteres no endereço.', 'slug');
  if (await slugTaken(slug, { form: current?.id })) throw new FormError('Esse endereço já está em uso. Escolha outro.', 'slug');
  const theme = fields.theme as Theme;
  if (!Object.hasOwn(themes, theme)) throw new FormError('Escolha uma cor para a página.', 'theme');
  const typeOptions = lines(fields.type_options);
  const config: FormConfig = {
    labels: {
      name: text(fields, 'label_name', 'Pergunta do nome', 2, 120),
      phone: text(fields, 'label_phone', 'Pergunta do WhatsApp', 2, 120)
    },
    city: { enabled: fields.city_enabled === '1', required: fields.city_required === '1', label: text(fields, 'city_label', 'Pergunta da cidade', 2, 120) },
    date: { enabled: fields.date_enabled === '1', required: fields.date_required === '1', label: text(fields, 'date_label', 'Pergunta da data', 2, 120) },
    type: { enabled: fields.type_enabled === '1', required: fields.type_required === '1', label: text(fields, 'type_label', 'Pergunta do tipo de evento', 2, 120), options: typeOptions },
    notes: { enabled: fields.notes_enabled === '1', label: text(fields, 'notes_label', 'Pergunta das observações', 2, 120) },
    birthday: { enabled: fields.birthday_enabled === '1', label: (fields.birthday_label || '').trim().slice(0, 120) || birthdayLabel },
    questions: []
  };
  if (config.type.enabled && (typeOptions.length < 2 || typeOptions.length > 20 || typeOptions.some(item => item.length > 80))) {
    throw new FormError('Informe de 2 a 20 tipos de evento, um por linha, com até 80 caracteres cada.', 'type_options');
  }
  const count = Math.min(Number(fields.q_count) || 0, 40);
  const questions: (Question & { order: number })[] = [];
  for (let index = 0; index < count; index++) {
    const key = (name: string) => `q${index}_${name}`;
    const label = (fields[key('label')] || '').trim();
    if (fields[key('remove')] === '1' || !label) continue;
    if (label.length > 160) throw new FormError('Use até 160 caracteres em cada pergunta.', key('label'));
    const type = fields[key('type')] as QuestionType;
    if (!Object.hasOwn(questionTypes, type)) throw new FormError('Escolha o tipo de resposta da pergunta “' + label + '”.', key('type'));
    const options = choiceTypes.includes(type) ? lines(fields[key('options')]) : [];
    if (choiceTypes.includes(type) && (options.length < 2 || options.length > 20 || options.some(item => item.length > 80))) {
      throw new FormError('A pergunta “' + label + '” precisa de 2 a 20 opções, uma por linha.', key('options'));
    }
    const help = (fields[key('help')] || '').trim();
    if (help.length > 200) throw new FormError('Use até 200 caracteres na explicação da pergunta “' + label + '”.', key('help'));
    const id = /^[a-z0-9]{8}$/.test(fields[key('id')] || '') ? fields[key('id')] : randomBytes(4).toString('hex');
    const order = Number(fields[key('order')]);
    questions.push({ id, label, type, options, required: fields[key('required')] === '1', help, order: Number.isFinite(order) ? order : 999 + index });
  }
  if (questions.length > 30) throw new FormError('Use até 30 perguntas extras por página.');
  config.questions = questions.sort((a, b) => a.order - b.order).map(({ order: _order, ...question }) => question);
  return {
    slug,
    name: text(fields, 'name', 'Nome interno', 2, 80),
    headline: text(fields, 'headline', 'Título da página', 2, 90),
    intro: text(fields, 'intro', 'Texto de apoio', 0, 400),
    submit_label: text(fields, 'submit_label', 'Texto do botão', 2, 60),
    success_message: text(fields, 'success_message', 'Mensagem após o envio', 2, 300),
    theme,
    config,
    active: isDefault || fields.active === '1'
  };
}

export async function saveForm(id: number | null, data: Awaited<ReturnType<typeof formFromFields>>, user: User) {
  const values = [data.slug, data.name, data.headline, data.intro, data.submit_label, data.success_message, data.theme, JSON.stringify(data.config), data.active, user.id];
  if (id === null) {
    return Number((await db.get('INSERT INTO forms (slug,name,headline,intro,submit_label,success_message,theme,config,active,updated_by) VALUES (?,?,?,?,?,?,?,?::jsonb,?,?) RETURNING id', ...values))!.id);
  }
  await db.run('UPDATE forms SET slug=?,name=?,headline=?,intro=?,submit_label=?,success_message=?,theme=?,config=?::jsonb,active=?,updated_by=?,updated_at=now() WHERE id=?', ...values, id);
  return id;
}

/** Valida as respostas enviadas por um visitante para as perguntas da página. */
export function readAnswers(form: CaptureForm, fields: Record<string, string>) {
  const answers: { label: string; value: string }[] = [];
  for (const question of form.config.questions) {
    const key = 'qa_' + question.id;
    let value = '';
    if (question.type === 'checkboxes') {
      const chosen = question.options.filter((_, index) => fields[key + '_' + index] === '1');
      value = chosen.join(', ');
    } else {
      value = (fields[key] || '').trim();
      if (value && ['radio', 'select'].includes(question.type) && !question.options.includes(value)) {
        throw new FormError('Escolha uma das opções em “' + question.label + '”.', key);
      }
      if (value && question.type === 'date' && !/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new FormError('Informe uma data válida em “' + question.label + '”.', key);
      if (value && question.type === 'number' && !/^\d{1,7}(?:[.,]\d{1,2})?$/.test(value)) throw new FormError('Informe só números em “' + question.label + '”.', key);
      const max = question.type === 'textarea' ? 1500 : 300;
      if (value.length > max) throw new FormError(`Use até ${max} caracteres em “${question.label}”.`, key);
    }
    if (question.required && !value) throw new FormError('Responda “' + question.label + '”.', key);
    if (value) answers.push({ label: question.label, value: question.type === 'date' ? value.split('-').reverse().join('/') : value });
  }
  return answers;
}
