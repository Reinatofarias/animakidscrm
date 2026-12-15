// Marca configurável (white-label): nome, logo, cores, cidade e contatos vêm das Configurações.
import { brand } from './config.ts';
import { db } from './db.ts';
import { getSettings } from './settings.ts';

/** Aplica a marca salva nas Configurações. Chamado no começo de cada acesso (as configurações ficam em cache por alguns segundos). */
export async function applyBrand() {
  const s = await getSettings();
  brand.name = s.company_name || brand.name;
  brand.short = s.brand_short || s.company_name || brand.short;
  brand.tagline = s.brand_tagline;
  brand.color = s.brand_color;
  brand.ink = s.brand_ink;
  brand.serviceArea = s.service_area || brand.serviceArea;
  brand.whatsapp = /^55[1-9]\d{9,10}$/.test(s.business_whatsapp) ? s.business_whatsapp : '';
  brand.instagramHandle = s.instagram_handle;
  brand.instagram = s.instagram_handle ? `https://www.instagram.com/${s.instagram_handle}/` : '';
  const id = s.brand_logo_id;
  if (!id) {
    brand.customLogo = null;
    brand.logo = brand.defaultLogo;
  } else if (brand.customLogo?.id !== id) {
    const row = await db.get("SELECT mime, data FROM site_photos WHERE id=? AND kind='logo'", Number(id));
    brand.customLogo = row ? { mime: String(row.mime), data: row.data as Buffer, id } : null;
    brand.logo = row ? `/marca/logo?v=${id}` : brand.defaultLogo;
  }
}

const hex = (value: string) => [1, 3, 5].map(at => parseInt(value.slice(at, at + 2), 16));
const mix = (color: string, base: string, amount: number) => {
  const a = hex(color), b = hex(base);
  return '#' + a.map((part, index) => Math.round(part * (1 - amount) + b[index] * amount).toString(16).padStart(2, '0')).join('');
};
/** Contraste: texto branco ou escuro sobre a cor. */
const readable = (color: string) => {
  const [r, g, b] = hex(color).map(part => { const c = part / 255; return c <= .03928 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4; });
  return .2126 * r + .7152 * g + .0722 * b > .45 ? '#111827' : '#FFFFFF';
};

/** CSS com as cores da empresa (servido em /tema.css, sem estilo embutido na página). */
export const themeCss = () => {
  const color = /^#[0-9a-f]{6}$/i.test(brand.color) ? brand.color : '#EC035B';
  const ink = /^#[0-9a-f]{6}$/i.test(brand.ink) ? brand.ink : '#152169';
  return `:root{--brand:${color};--brand-hover:${mix(color, '#000000', .12)};--brand-soft:${mix(color, '#FFFFFF', .9)};--brand-tint:${mix(color, '#FFFFFF', .8)};--brand-on:${readable(color)};` +
    `--b-ink:${ink};--b-ink-hover:${mix(ink, '#000000', .2)};--b-ink-soft:${mix(ink, '#FFFFFF', .92)};--b-ink-line:${mix(ink, '#FFFFFF', .86)};--b-ink-on:${readable(ink)};--b-ink-2:${mix(ink, '#000000', .18)};}\n`;
};
export const themeVersion = () => (brand.color + brand.ink).replace(/#/g, '');
