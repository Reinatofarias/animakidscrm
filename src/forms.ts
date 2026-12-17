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
/** after_consent: a pergunta aparece logo abaixo da autorização (ex.: pesquisa da página de aniversários). */
export type Question = { id: string; label: string; type: QuestionType; options: string[]; required: boolean; help: string; after_consent?: boolean };
export type FormConfig = {
  labels: { name: string; phone: string };
  city: { enabled: boolean; required: boolean; label: string };
  date: { enabled: boolean; required: boolean; label: string };
  type: { enabled: boolean; required: boolean; label: string; options: string[] };
  notes: { enabled: boolean; label: string };
  birthday?: { enabled: boolean; label: string };
  /** Só nas páginas de cadastro promocional. */
  signup?: { email: { enabled: boolean; label: string }; guardian_birth: { enabled: boolean; label: string }; children_label?: string };
  /** Textos editáveis da página (selo, cartão, passos, vídeo, agradecimento). */
  texts?: Partial<PageTexts>;
  questions: Question[];
};
export type PageTexts = {
  sticker: string; card_title: string; card_subtitle: string; steps_enabled: boolean; steps: string[];
  video_enabled: boolean; thanks_title: string; thanks_button: string;
  service_note: string; video_caption: string; unknown_date: string; image_consent: string; privacy_note: string;
  birthday_hint: string; child_name: string; child_date: string; add_child: string; marketing_consent: string;
};
export const formKinds = { quote: 'Orçamento (vai para o funil de vendas)', signup: 'Cadastro promocional (responsável e crianças)' } as const;
export type FormKind = keyof typeof formKinds;
const sharedTexts = {
  service_note: 'Atendemos somente em Rolim de Moura (RO).',
  video_caption: 'Veja como é a carretinha (37 s, com som)',
  unknown_date: 'Ainda não defini a data',
  image_consent: 'Autorizo a Anima Kids Festa a publicar fotos e vídeos da festa em que as crianças apareçam.',
  birthday_hint: 'A gente avisa você antes do próximo aniversário, para dar tempo de planejar a festa.',
  child_name: 'Nome completo da criança', child_date: 'Data de nascimento', add_child: 'Adicionar outra criança',
  marketing_consent: 'Autorizo a Anima Kids Festa a usar meus dados e os das crianças cadastradas para me enviar ofertas, novidades e comunicações promocionais pelo WhatsApp, inclusive lembretes de aniversário. Posso cancelar quando quiser.'
};
export const textDefaults: Record<FormKind, PageTexts> = {
  quote: {
    ...sharedTexts,
    sticker: 'A diversão vai até você!', card_title: 'Peça seu orçamento', card_subtitle: 'Sem compromisso. A resposta chega pelo WhatsApp.',
    // Os passos 1, 2 e 3 ficam desligados por padrão (pedido da Dulce em 14/12); dá para ligar no editor.
    steps_enabled: false, steps: ['Você envia os dados da festa', 'A equipe consulta a disponibilidade', 'Você recebe a proposta pelo WhatsApp'],
    video_enabled: true, thanks_title: 'Pedido recebido!', thanks_button: 'Falar agora no WhatsApp',
    privacy_note: 'Usamos seus dados só para responder a este pedido e, se você autorizar, para lembrar o próximo aniversário.'
  },
  signup: {
    ...sharedTexts,
    sticker: 'Cadastro Anima Kids', card_title: 'Faça seu cadastro', card_subtitle: 'Leva menos de 2 minutos.',
    steps_enabled: false, steps: ['Você faz o cadastro', 'Confirma seu WhatsApp', 'Recebe as ofertas e o benefício'],
    video_enabled: false, thanks_title: 'Cadastro feito!', thanks_button: 'Confirmar meu WhatsApp',
    privacy_note: 'Seus dados ficam só com a Anima Kids Festa e você pode pedir para sair da lista a qualquer momento pelo WhatsApp.'
  }
};
/** Textos da página com os padrões do tipo preenchendo o que não foi editado. */
export const textsOf = (form: Pick<CaptureForm, 'kind' | 'config'> | undefined, kind: FormKind = form?.kind ?? 'quote'): PageTexts => {
  const base = textDefaults[kind];
  const saved = form?.config?.texts ?? {};
  return { ...base, ...saved, steps: base.steps.map((step, index) => saved.steps?.[index] || step) };
};
export const signupDefaults = { email: { enabled: true, label: 'E-mail' }, guardian_birth: { enabled: true, label: 'Sua data de nascimento' }, children_label: 'Crianças' };
export type CaptureForm = {
  id: number; slug: string; kind: FormKind; name: string; headline: string; intro: string; submit_label: string;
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
  return { ...row, kind: row.kind === 'signup' ? 'signup' : 'quote', id: Number(row.id), leads: Number(row.leads ?? 0), config: json(row.config, {}), active: row.active === true || row.active === 1 } as unknown as CaptureForm;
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
  const kind: FormKind = isDefault ? 'quote' : current && !fields.kind ? current.kind : fields.kind === 'signup' ? 'signup' : 'quote';
  const typeOptions = lines(fields.type_options);
  const config: FormConfig = {
    labels: {
      name: text(fields, 'label_name', 'Pergunta do nome', 2, 120),
      phone: text(fields, 'label_phone', 'Pergunta do WhatsApp', 2, 120)
    },
    // A carretinha atende só em Rolim de Moura: a página não pergunta a cidade.
    city: { enabled: false, required: false, label: 'Cidade do evento' },
    date: { enabled: fields.date_enabled === '1', required: fields.date_required === '1', label: text(fields, 'date_label', 'Pergunta da data', 2, 120) },
    type: { enabled: fields.type_enabled === '1', required: fields.type_required === '1', label: text(fields, 'type_label', 'Pergunta do tipo de evento', 2, 120), options: typeOptions },
    notes: { enabled: fields.notes_enabled === '1', label: text(fields, 'notes_label', 'Pergunta das observações', 2, 120) },
    birthday: { enabled: fields.birthday_enabled === '1', label: (fields.birthday_label || '').trim().slice(0, 120) || birthdayLabel },
    texts: {
      sticker: text(fields, 'text_sticker', 'Selo acima do título', 0, 60),
      card_title: text(fields, 'text_card_title', 'Título do formulário', 0, 80),
      card_subtitle: text(fields, 'text_card_subtitle', 'Frase abaixo do título do formulário', 0, 140),
      steps_enabled: fields.steps_enabled === '1',
      steps: [0, 1, 2].map(index => text(fields, `text_step_${index}`, `Passo ${index + 1}`, 0, 80)),
      video_enabled: fields.video_enabled === '1',
      thanks_title: text(fields, 'text_thanks_title', 'Título após o envio', 0, 60),
      thanks_button: text(fields, 'text_thanks_button', 'Botão após o envio', 0, 60),
      service_note: text(fields, 'text_service_note', 'Aviso de onde atendemos', 0, 140),
      video_caption: text(fields, 'text_video_caption', 'Legenda do vídeo', 0, 80),
      unknown_date: text(fields, 'text_unknown_date', 'Opção sem data definida', 0, 60),
      image_consent: text(fields, 'text_image_consent', 'Autorização de imagem', 0, 300),
      privacy_note: text(fields, 'text_privacy_note', 'Aviso de privacidade', 0, 300),
      birthday_hint: text(fields, 'text_birthday_hint', 'Explicação do lembrete de aniversário', 0, 200),
      child_name: text(fields, 'text_child_name', 'Pergunta do nome da criança', 0, 80),
      child_date: text(fields, 'text_child_date', 'Pergunta da data de nascimento', 0, 80),
      add_child: text(fields, 'text_add_child', 'Botão de adicionar criança', 0, 60),
      marketing_consent: text(fields, 'text_marketing_consent', 'Autorização para ofertas', 0, 500)
    },
    questions: []
  };
  // Campos vazios ou iguais a um texto padrão não são guardados: a página usa o padrão do seu tipo.
  const isDefaultText = (key: string, value: unknown) => (['quote', 'signup'] as FormKind[]).some(type => (textDefaults[type] as Record<string, unknown>)[key] === value);
  const saved = config.texts as Record<string, unknown>;
  // Selo, título e frase da caixa, aviso de atendimento e legenda do vídeo podem ser apagados: vazio esconde o texto.
  const hideable = ['sticker', 'card_title', 'card_subtitle', 'service_note', 'video_caption'];
  for (const [key, value] of Object.entries(saved)) {
    if (typeof value !== 'string') continue;
    if (value === '' && hideable.includes(key) && Object.hasOwn(fields, 'text_' + key)) continue;
    if (value === '' || isDefaultText(key, value)) delete saved[key];
  }
  const steps = (saved.steps as string[]).map((step, index) => step && !(['quote', 'signup'] as FormKind[]).some(type => textDefaults[type].steps[index] === step) ? step : '');
  if (steps.some(Boolean)) saved.steps = steps; else delete saved.steps;
  if (kind === 'signup') {
    config.signup = {
      email: { enabled: fields.signup_email_enabled === '1', label: (fields.signup_email_label || '').trim().slice(0, 120) || signupDefaults.email.label },
      guardian_birth: { enabled: fields.signup_birth_enabled === '1', label: (fields.signup_birth_label || '').trim().slice(0, 120) || signupDefaults.guardian_birth.label },
      children_label: (fields.signup_children_label || '').trim().slice(0, 80) || signupDefaults.children_label
    };
    config.city.enabled = false; config.date.enabled = false; config.type.enabled = false; config.notes.enabled = false; config.birthday!.enabled = false;
  }
  if (kind === 'quote' && config.type.enabled && (typeOptions.length < 2 || typeOptions.length > 20 || typeOptions.some(item => item.length > 80))) {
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
    const placement = fields[key('after_consent')] === '1' ? { after_consent: true } : {};
    questions.push({ id, label, type, options, required: fields[key('required')] === '1', help, ...placement, order: Number.isFinite(order) ? order : 999 + index });
  }
  if (questions.length > 30) throw new FormError('Use até 30 perguntas extras por página.');
  config.questions = questions.sort((a, b) => a.order - b.order).map(({ order: _order, ...question }) => question);
  return {
    slug,
    kind,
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
  const values = [data.slug, data.kind, data.name, data.headline, data.intro, data.submit_label, data.success_message, data.theme, JSON.stringify(data.config), data.active, user.id];
  if (id === null) {
    return Number((await db.get('INSERT INTO forms (slug,kind,name,headline,intro,submit_label,success_message,theme,config,active,updated_by) VALUES (?,?,?,?,?,?,?,?,?::jsonb,?,?) RETURNING id', ...values))!.id);
  }
  await db.run('UPDATE forms SET slug=?,kind=?,name=?,headline=?,intro=?,submit_label=?,success_message=?,theme=?,config=?::jsonb,active=?,updated_by=?,updated_at=now() WHERE id=?', ...values, id);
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
