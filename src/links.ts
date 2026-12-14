import { randomBytes } from 'node:crypto';
import { db } from './db.ts';
import { FormError, getForm, pagePath, slugPattern, slugTaken, toSlug } from './forms.ts';

/**
 * Onde o link será divulgado. Cada canal já define as UTMs (fonte e mídia),
 * então quem usa o CRM só escolhe o canal e a página.
 */
export const channels = {
  instagram_bio: { label: 'Instagram · link da bio', short: 'instagram', source: 'instagram', medium: 'bio' },
  instagram_stories: { label: 'Instagram · stories', short: 'stories', source: 'instagram', medium: 'stories' },
  instagram_ads: { label: 'Anúncio no Instagram ou Facebook', short: 'anuncio', source: 'meta', medium: 'paid_social' },
  facebook: { label: 'Facebook · publicação', short: 'facebook', source: 'facebook', medium: 'social' },
  whatsapp: { label: 'WhatsApp · status ou mensagem', short: 'whatsapp', source: 'whatsapp', medium: 'mensagem' },
  cartao: { label: 'Cartão de visita (QR Code)', short: 'cartao', source: 'cartao', medium: 'qrcode' },
  panfleto: { label: 'Panfleto, banner ou adesivo (QR Code)', short: 'panfleto', source: 'impresso', medium: 'qrcode' },
  google: { label: 'Google · anúncio ou perfil', short: 'google', source: 'google', medium: 'cpc' },
  indicacao: { label: 'Indicação ou parceiro', short: 'indicacao', source: 'indicacao', medium: 'referral' },
  outro: { label: 'Outro lugar', short: 'link', source: '', medium: 'outro' }
} as const;
export type Channel = keyof typeof channels;
export type TrackedLink = {
  id: number; code: string; slug: string; form_id: number | null; name: string; channel: Channel; utm_source: string; utm_medium: string;
  utm_campaign: string; utm_content: string; created_at: string; cost_cents?: number; form_name?: string; form_slug?: string; leads?: number; confirmed?: number;
};

const code = (value = '') => value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 60);
const select = `SELECT l.*, coalesce(l.slug, l.code) AS slug, f.name AS form_name, f.slug AS form_slug,
  (SELECT count(*) FROM opportunities o WHERE o.link_id=l.id) AS leads,
  (SELECT count(*) FROM opportunities o WHERE o.link_id=l.id AND o.stage='confirmed') AS confirmed
  FROM links l LEFT JOIN forms f ON f.id=l.form_id`;
const typed = (row?: Record<string, unknown>) => row && { ...row, id: Number(row.id), form_id: row.form_id == null ? null : Number(row.form_id), leads: Number(row.leads ?? 0), confirmed: Number(row.confirmed ?? 0), cost_cents: Number(row.cost_cents ?? 0) } as unknown as TrackedLink;
export const listLinks = async (formId?: number) => (formId
  ? await db.all(select + ' WHERE l.form_id=? ORDER BY l.created_at DESC', formId)
  : await db.all(select + ' ORDER BY l.created_at DESC')).map(row => typed(row)!);
export const getLink = async (id: number) => typed(await db.get(select + ' WHERE l.id=?', id));
export const linkByCode = async (value: string) => /^[a-z0-9]{6}$/.test(value) ? typed(await db.get(select + ' WHERE l.code=?', value)) : undefined;
export const linkBySlug = async (value: string) => slugPattern.test(value) ? typed(await db.get(select + ' WHERE l.slug=?', value)) : undefined;
export const linkPath = (link: Pick<TrackedLink, 'slug'>) => '/' + link.slug;

/** Endereço final com as UTMs, para onde o link redireciona. */
export function destination(link: TrackedLink) {
  const params = new URLSearchParams({ l: link.code, utm_source: link.utm_source, utm_medium: link.utm_medium, utm_campaign: link.utm_campaign });
  if (link.utm_content) params.set('utm_content', link.utm_content);
  return (link.form_slug ? pagePath(link.form_slug) : '/') + '?' + params;
}

/** Sugere um endereço livre, como orcamento-instagram ou orcamento-instagram-2. */
export async function suggestSlug(base: string, except?: number) {
  const root = toSlug(base).slice(0, 54) || 'link';
  for (let index = 1; index < 50; index++) {
    const candidate = index === 1 ? root : root + '-' + index;
    if (!await slugTaken(candidate, { link: except })) return candidate;
  }
  return root + '-' + randomBytes(2).toString('hex');
}

export async function linkFromFields(fields: Record<string, string>, current?: TrackedLink) {
  const channel = fields.channel as Channel;
  if (!Object.hasOwn(channels, channel)) throw new FormError('Escolha onde você vai divulgar o link.', 'channel');
  const formId = fields.target === 'landing' ? null : Number(fields.target);
  const form = formId === null ? undefined : Number.isSafeInteger(formId) ? await getForm(formId) : undefined;
  if (formId !== null && !form) throw new FormError('Escolha a página para onde o link leva.', 'target');
  const preset = channels[channel];
  const name = (fields.name || '').trim() || (channel === 'outro' ? (fields.utm_source || '').trim() || preset.label : preset.label);
  if (name.length < 2 || name.length > 80) throw new FormError('Use de 2 a 80 caracteres no nome do link.', 'name');
  const source = channel === 'outro' ? code(fields.utm_source) : preset.source;
  if (!source) throw new FormError('Escreva onde o link será usado. Exemplo: rádio local.', 'utm_source');
  const medium = channel === 'outro' ? code(fields.utm_medium) || preset.medium : preset.medium;
  const campaign = code(fields.utm_campaign) || (form ? code(form.slug) : 'site');
  let slug = (fields.slug || '').trim().toLowerCase();
  if (slug) {
    if (!slugPattern.test(slug) || slug.length > 60) throw new FormError('Use no endereço apenas letras minúsculas sem acento, números e hífens. Exemplo: cartao-dulce.', 'slug');
    if (await slugTaken(slug, { link: current?.id })) throw new FormError('Esse endereço já está em uso. Escolha outro.', 'slug');
  } else {
    slug = current?.slug || await suggestSlug(`${form ? form.slug : 'site'}-${channel === 'outro' ? source : preset.short}`, current?.id);
  }
  // Quanto foi investido neste canal (impressão do cartão, anúncio, parceiro). Vazio = mantém o valor atual.
  let cost = current?.cost_cents ?? 0;
  if (fields.cost !== undefined) {
    const text = fields.cost.trim().replace(/^R\$\s*/, '').replace(/\.(?=\d{3}(\D|$))/g, '');
    if (text && !/^\d{1,7}(?:[,.]\d{1,2})?$/.test(text)) throw new FormError('Informe o investimento em reais, como 150 ou 1.200,50.', 'cost');
    const [whole, decimals = ''] = text.split(/[,.]/);
    cost = text ? Number(whole) * 100 + Number(decimals.padEnd(2, '0')) : 0;
  }
  return { name, slug, channel, form_id: formId, utm_source: source, utm_medium: medium, utm_campaign: campaign, utm_content: code(fields.utm_content), cost_cents: cost };
}

export async function saveLink(id: number | null, data: Awaited<ReturnType<typeof linkFromFields>>) {
  const values = [data.name, data.slug, data.channel, data.form_id, data.utm_source, data.utm_medium, data.utm_campaign, data.utm_content, data.cost_cents];
  if (id !== null) {
    await db.run('UPDATE links SET name=?,slug=?,channel=?,form_id=?,utm_source=?,utm_medium=?,utm_campaign=?,utm_content=?,cost_cents=?,updated_at=now() WHERE id=?', ...values, id);
    return id;
  }
  for (let attempt = 0; attempt < 5; attempt++) {
    const short = randomBytes(6).toString('base64url').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 6);
    if (short.length < 6) continue;
    const row = await db.get('INSERT INTO links (code,name,slug,channel,form_id,utm_source,utm_medium,utm_campaign,utm_content,cost_cents) VALUES (?,?,?,?,?,?,?,?,?,?) ON CONFLICT (code) DO NOTHING RETURNING id', short, ...values);
    if (row) return Number(row.id);
  }
  throw new Error('Não foi possível gerar o código do link.');
}

/** Leads por canal, considerando também UTMs de links externos. */
export const sourceReport = () => db.all(`SELECT coalesce(nullif(campaign->>'utm_source',''), CASE origin WHEN '/' THEN 'direto (site)' ELSE 'direto' END) AS source,
  count(*) AS leads, count(*) FILTER (WHERE stage='confirmed') AS confirmed FROM opportunities GROUP BY 1 ORDER BY leads DESC LIMIT 20`);
