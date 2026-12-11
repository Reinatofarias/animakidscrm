import { randomBytes } from 'node:crypto';
import { db } from './db.ts';
import { FormError, getForm, pagePath } from './forms.ts';

/** Canais prontos: cada um define utm_source e utm_medium padronizados. */
export const channels = {
  instagram_bio: { label: 'Instagram (link da bio)', source: 'instagram', medium: 'bio' },
  instagram_stories: { label: 'Instagram (stories)', source: 'instagram', medium: 'stories' },
  instagram_ads: { label: 'Instagram ou Facebook (anúncio pago)', source: 'meta', medium: 'paid_social' },
  facebook: { label: 'Facebook (publicação)', source: 'facebook', medium: 'social' },
  whatsapp: { label: 'WhatsApp (status ou mensagem)', source: 'whatsapp', medium: 'mensagem' },
  cartao: { label: 'Cartão de visita (QR Code)', source: 'cartao', medium: 'qrcode' },
  panfleto: { label: 'Panfleto ou banner (QR Code)', source: 'impresso', medium: 'qrcode' },
  google: { label: 'Google (anúncio)', source: 'google', medium: 'cpc' },
  indicacao: { label: 'Indicação ou parceiro', source: 'indicacao', medium: 'referral' },
  outro: { label: 'Outro (definir fonte e mídia)', source: '', medium: '' }
} as const;
export type Channel = keyof typeof channels;
export type TrackedLink = {
  id: number; code: string; form_id: number | null; name: string; channel: Channel; utm_source: string; utm_medium: string;
  utm_campaign: string; utm_content: string; created_at: string; form_name?: string; form_slug?: string; leads?: number; confirmed?: number;
};

const slugify = (value = '') => value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 60);
const select = `SELECT l.*, f.name AS form_name, f.slug AS form_slug,
  (SELECT count(*) FROM opportunities o WHERE o.link_id=l.id) AS leads,
  (SELECT count(*) FROM opportunities o WHERE o.link_id=l.id AND o.stage='confirmed') AS confirmed
  FROM links l LEFT JOIN forms f ON f.id=l.form_id`;
const typed = (row?: Record<string, unknown>) => row && { ...row, id: Number(row.id), form_id: row.form_id == null ? null : Number(row.form_id) } as unknown as TrackedLink;
export const listLinks = async (formId?: number) => (formId
  ? await db.all(select + ' WHERE l.form_id=? ORDER BY l.created_at DESC', formId)
  : await db.all(select + ' ORDER BY l.created_at DESC')).map(row => typed(row)!);
export const getLink = async (id: number) => typed(await db.get(select + ' WHERE l.id=?', id));
export const linkByCode = async (code: string) => /^[a-z0-9]{6}$/.test(code) ? typed(await db.get(select + ' WHERE l.code=?', code)) : undefined;

/** Endereço final com as UTMs, para onde o link curto redireciona. */
export function destination(link: TrackedLink) {
  const params = new URLSearchParams({ l: link.code, utm_source: link.utm_source, utm_medium: link.utm_medium, utm_campaign: link.utm_campaign });
  if (link.utm_content) params.set('utm_content', link.utm_content);
  return (link.form_slug ? pagePath(link.form_slug) : '/') + '?' + params;
}

export async function linkFromFields(fields: Record<string, string>) {
  const name = (fields.name || '').trim();
  if (name.length < 2 || name.length > 80) throw new FormError('Dê um nome ao link, com 2 a 80 caracteres. Exemplo: Cartão de visita 2027.', 'name');
  const channel = fields.channel as Channel;
  if (!Object.hasOwn(channels, channel)) throw new FormError('Escolha o canal onde o link será usado.', 'channel');
  const formId = fields.target === 'landing' ? null : Number(fields.target);
  if (formId !== null && (!Number.isSafeInteger(formId) || !await getForm(formId))) throw new FormError('Escolha a página de destino.', 'target');
  const source = channel === 'outro' ? slugify(fields.utm_source) : channels[channel].source;
  const medium = channel === 'outro' ? slugify(fields.utm_medium) : channels[channel].medium;
  if (!source) throw new FormError('Informe a fonte (utm_source). Exemplo: radio_local.', 'utm_source');
  if (!medium) throw new FormError('Informe a mídia (utm_medium). Exemplo: anuncio.', 'utm_medium');
  const campaign = slugify(fields.utm_campaign);
  if (!campaign) throw new FormError('Informe o nome da campanha. Exemplo: ferias_2027.', 'utm_campaign');
  return { name, channel, form_id: formId, utm_source: source, utm_medium: medium, utm_campaign: campaign, utm_content: slugify(fields.utm_content) };
}

export async function saveLink(id: number | null, data: Awaited<ReturnType<typeof linkFromFields>>) {
  const values = [data.name, data.channel, data.form_id, data.utm_source, data.utm_medium, data.utm_campaign, data.utm_content];
  if (id !== null) {
    await db.run('UPDATE links SET name=?,channel=?,form_id=?,utm_source=?,utm_medium=?,utm_campaign=?,utm_content=?,updated_at=now() WHERE id=?', ...values, id);
    return id;
  }
  for (let attempt = 0; attempt < 5; attempt++) {
    const code = randomBytes(6).toString('base64url').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 6);
    if (code.length < 6) continue;
    const row = await db.get('INSERT INTO links (code,name,channel,form_id,utm_source,utm_medium,utm_campaign,utm_content) VALUES (?,?,?,?,?,?,?,?) ON CONFLICT (code) DO NOTHING RETURNING id', code, ...values);
    if (row) return Number(row.id);
  }
  throw new Error('Não foi possível gerar o código do link.');
}

/** Leads por fonte, considerando também UTMs de links externos. */
export const sourceReport = () => db.all(`SELECT coalesce(nullif(campaign->>'utm_source',''), CASE origin WHEN '/' THEN 'direto (landing)' ELSE 'direto' END) AS source,
  count(*) AS leads, count(*) FILTER (WHERE stage='confirmed') AS confirmed FROM opportunities GROUP BY 1 ORDER BY leads DESC LIMIT 20`);
