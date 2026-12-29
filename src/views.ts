import { randomUUID } from 'node:crypto';
import { brand, config } from './config.ts';
import { themeVersion } from './brand.ts';
import { attributionKeys, eventTypes, stages, owners, canEdit } from './crm.ts';
import type { Fields } from './crm.ts';
import type { User } from './auth.ts';
import { db, json } from './db.ts';
import type { Row } from './db.ts';
import { birthdayLabel, choiceTypes, defaultSlug, fixedSlugs, formKinds, textDefaults, formOptions, pagePath, questionTypes, signupDefaults, textsOf, themes } from './forms.ts';
import { billedMinutes } from './brincometro.ts';
import { maxChildren, whatsappStatus } from './signup.ts';
import type { CaptureForm, Question } from './forms.ts';
import { channels, linkPath, listLinks, sourceReport } from './links.ts';
import { entriesOf, expenseCategories, incomeCategories, methods } from './finance.ts';
import { birthdayMessage } from './clients.ts';
import type { getClient, UpcomingBirthday } from './clients.ts';
import type { financeMonth } from './finance.ts';
import { defaultFormConfig } from './defaults.ts';
import { fillMessage, getSettings, linesOf, pairsOf, settingDefaults as settingDefaultsView } from './settings.ts';
import { depositOf, depositPix, ensureProposalToken } from './proposal.ts';
import { checkedItems, checklistItems, mapUrl } from './ficha.ts';
import { ensureReferralCode } from './posfesta.ts';
import type { Settings } from './settings.ts';
import { barList, columnChart, monthShort } from './charts.ts';
import type { TrackedLink } from './links.ts';
import type { Overview } from './overview.ts';

export function h(value: unknown = '') {
  return String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]!);
}

const icons: Record<string, string> = {
  globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c2.5 2.6 3.8 5.6 3.8 9s-1.3 6.4-3.8 9c-2.5-2.6-3.8-5.6-3.8-9S9.5 5.6 12 3z"/>',
  chevron: '<path d="m7 10 5 5 5-5"/>',
  trash: '<path d="M4 7h16M10 11v6m4-6v6M6 7l1 13h10l1-13M9 7V4h6v3"/>',
  key: '<circle cx="8" cy="15" r="4"/><path d="m11 12 9-9m-4 4 3 3"/>',
  truck: '<path d="M2 6h12v10H2z"/><path d="M14 10h4l4 4v2h-8"/><circle cx="6.5" cy="17.5" r="2"/><circle cx="17.5" cy="17.5" r="2"/>',
  ruler: '<path d="M3 15 15 3l6 6L9 21z"/><path d="m7 11 2 2m1-5 2 2m1-5 2 2"/>',
  heart: '<path d="M12 20s-7.5-4.6-7.5-10.2A4.2 4.2 0 0 1 12 7.3a4.2 4.2 0 0 1 7.5 2.5C19.5 15.4 12 20 12 20z"/>',
  gift: '<rect x="3" y="9" width="18" height="12" rx="2"/><path d="M12 9v12M3 13h18M12 9S10.5 4 8 4.6 9 9 12 9zm0 0s1.5-5 4-4.4S15 9 12 9z"/>',
  calendar: '<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M3 10h18M8 3v4m8-4v4"/>',
  chat: '<path d="M20.5 11.5a8.5 8.5 0 0 1-12.4 7.6L3.5 20.5l1.4-4.4a8.5 8.5 0 1 1 15.6-4.6z"/>',
  check: '<path d="m5 12.5 4.5 4.5L19 7.5"/>',
  pin: '<path d="M12 21s7-6.1 7-12a7 7 0 0 0-14 0c0 5.9 7 12 7 12z"/><circle cx="12" cy="9" r="2.5"/>',
  lock: '<rect x="5" y="11" width="14" height="10" rx="2.5"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>',
  arrow: '<path d="M5 12h14m-6-6 6 6-6 6"/>',
  star: '<path d="m12 3 2.7 5.6 6.1.8-4.5 4.2 1.1 6-5.4-3-5.4 3 1.1-6-4.5-4.2 6.1-.8z"/>',
  users: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0M16 4.6a3.5 3.5 0 0 1 0 6.8M18 14a6.5 6.5 0 0 1 3.5 6"/>',
  send: '<path d="m21 3-9.5 18-2-8-8-2z"/><path d="m21 3-11.5 10"/>',
  party: '<path d="m3 21 5-14 9 9z"/><path d="M14 3c0 2 1 3 3 3M19 9c1.5 0 2 1 2 2M11 5c.5-1 .5-2 0-3"/>',
  layout: '<rect x="3" y="3" width="18" height="18" rx="3"/><path d="M3 9h18M9 21V9"/>',
  qr: '<path d="M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h3v3h-3zM18 18h3v3h-3zM14 20h2M20 14v2"/>',
  edit: '<path d="M4 20h4L19 9l-4-4L4 16z"/><path d="m13.5 6.5 4 4"/>',
  external: '<path d="M14 4h6v6m0-6-9 9"/><path d="M19 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1h5"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  trend: '<path d="m3 17 6-6 4 4 8-8"/><path d="M15 7h6v6"/>',
  instagram: '<rect x="3" y="3" width="18" height="18" rx="5"/><circle cx="12" cy="12" r="4"/><circle cx="17.5" cy="6.5" r=".6"/>',
  kanban: '<rect x="3" y="4" width="5" height="16" rx="1.5"/><rect x="10" y="4" width="5" height="11" rx="1.5"/><rect x="17" y="4" width="4" height="7" rx="1.5"/>',
  list: '<path d="M9 6h12M9 12h12M9 18h12"/><circle cx="4.5" cy="6" r="1"/><circle cx="4.5" cy="12" r="1"/><circle cx="4.5" cy="18" r="1"/>',
  link: '<path d="M10 14a4.5 4.5 0 0 0 6.4 0l3.2-3.2a4.5 4.5 0 0 0-6.4-6.4L12 5.6"/><path d="M14 10a4.5 4.5 0 0 0-6.4 0l-3.2 3.2a4.5 4.5 0 0 0 6.4 6.4l1.2-1.2"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  alert: '<path d="M12 3 2 20h20z"/><path d="M12 10v4m0 3v.01"/>',
  userx: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0M17 8l4 4m0-4-4 4"/>',
  download: '<path d="M12 4v11m-5-5 5 5 5-5"/><path d="M4 20h16"/>',
  phone: '<rect x="7" y="2.5" width="10" height="19" rx="2.5"/><path d="M11 18.5h2"/>',
  bell: '<path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15z"/><path d="M10 20.5a2 2 0 0 0 4 0"/>',
  wallet: '<path d="M3 7a2 2 0 0 1 2-2h13v4"/><rect x="3" y="7" width="18" height="13" rx="2"/><path d="M16 13.5h2"/>',
  menu: '<path d="M4 6h16M4 12h16M4 18h16"/>',
  home: '<rect x="3" y="3" width="7.5" height="9" rx="1.5"/><rect x="13.5" y="3" width="7.5" height="5" rx="1.5"/><rect x="13.5" y="11" width="7.5" height="10" rx="1.5"/><rect x="3" y="15" width="7.5" height="6" rx="1.5"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
  filter: '<path d="M4 6h16M7 12h10M10 18h4"/>',
  x: '<path d="M6 6l12 12M18 6 6 18"/>',
  gear: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>',
  timer: '<circle cx="12" cy="13" r="8"/><path d="M12 9v4l2.5 2M9 2h6M12 2v3"/>',
  logout: '<path d="M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3M10 16l-4-4 4-4M6 12h10"/>'
};
/** Área de exclusão: fechada por padrão e exige marcar a confirmação antes de excluir. */
export const dangerZone = (action: string, title: string, text: string, fields: Record<string, unknown> = {}) =>
  `<details class="danger-zone"><summary>${icon('trash')} ${title}</summary><form method="post" action="${action}">${Object.entries(fields).map(([name, value]) => `<input type="hidden" name="${name}" value="${h(value)}">`).join('')}<p>${text}</p><label class="check"><input type="checkbox" name="confirm" value="1" required> <span>Entendo que não dá para desfazer.</span></label><button class="button button-danger small">${icon('trash')} Excluir de vez</button></form></details>`;
/** Botão de lixeira nas listas: abre a janela de confirmação (crm.js). Sem JavaScript, leva à ficha, que tem a área de exclusão. */
const trashButton = (action: string, name: unknown, fallback: string, id: unknown = '') =>
  `<a class="icon-button small trash" href="${fallback}" data-delete="${h(action)}" data-delete-name="${h(name)}"${id ? ` data-delete-id="${h(id)}"` : ''} title="Excluir" aria-label="Excluir ${h(name)}">${icon('trash')}</a>`;
/** Janela única de confirmação de exclusão, preenchida pelo botão clicado. */
const deleteDialog = `<dialog class="modal danger-modal" id="confirmar-exclusao" aria-labelledby="confirmar-exclusao-titulo"><div class="modal-head"><h2 id="confirmar-exclusao-titulo">Excluir <span data-delete-target></span>?</h2><a class="icon-button small" href="#" data-close aria-label="Fechar">×</a></div>
  <form class="modal-body fields" method="post" data-delete-form><input type="hidden" name="action" value="delete" disabled data-delete-action><input type="hidden" name="id" disabled data-delete-id>
  <p class="muted">Isso apaga de vez e não dá para desfazer.</p><label class="check"><input type="checkbox" name="confirm" value="1" required> <span>Entendo que não dá para desfazer.</span></label>
  <div class="modal-actions"><a class="button button-ghost" href="#" data-close>Cancelar</a><button class="button button-danger">Excluir de vez</button></div></form></dialog>`;
export const icon = (name: string, className = 'icon') =>
  `<svg class="${className}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${icons[name] || ''}</svg>`;

const wordmark = `<span class="brand-lockup">${brand.logo ? `<img class="logo" src="${h(brand.logo)}" alt="" width="128" height="128">` : ''}<span class="wordmark"><span class="w-anima">Anima</span> <span class="w-kids">Kids</span> <span class="w-festa">Festa</span></span></span>`;
const option = (value: unknown, label: unknown, current: unknown) => `<option value="${h(value)}"${String(value) === String(current ?? '') ? ' selected' : ''}>${h(label)}</option>`;
const stageOptions = (value: unknown) => Object.entries(stages).map(([key, label]) => option(key, label, value)).join('');
type Named = { id: unknown; name: unknown };
const ownerOptions = (list: Named[], value: unknown) => list.map(row => option(row.id, row.name, value)).join('');
const date = (value: unknown) => value ? String(value).slice(0, 10).split('-').reverse().join('/') : 'A definir';
const timestamp = (value: unknown) => new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short', timeZone: 'America/Sao_Paulo' }).format(new Date(String(value)));
const money = (value: unknown) => value == null ? '—' : new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(Number(value) / 100);
const wa = (phone: unknown) => 'https://wa.me/' + h(phone);
const initials = (name: unknown) => String(name || '?').split(/\s+/).filter(Boolean).slice(0, 2).map(part => part[0]).join('').toUpperCase();
const phoneLabel = (value: unknown) => {
  const national = String(value ?? '').replace(/^55/, '');
  const match = national.match(/^(\d{2})(\d{4,5})(\d{4})$/);
  return match ? `(${match[1]}) ${match[2]}-${match[3]}` : String(value ?? '');
};
const campaignLabels: Record<string, string> = {
  utm_source: 'Fonte (utm_source)', utm_medium: 'Mídia (utm_medium)', utm_campaign: 'Campanha (utm_campaign)',
  utm_term: 'Termo (utm_term)', utm_content: 'Conteúdo (utm_content)', utm_id: 'ID da campanha (utm_id)', origem: 'Origem informada no link'
};
const checked = (value: unknown) => value ? ' checked' : '';
export const alert = (message?: string) => message ? `<p class="alert" role="alert">${h(message)}</p>` : '';
const fieldError = (error: { field?: string; message?: string } | undefined, key: string) =>
  error?.field === key ? `<span class="field-error" id="erro-${h(key)}">${h(error.message)}</span>` : '';
const invalid = (error: { field?: string } | undefined, key: string) =>
  error?.field === key ? ` aria-invalid="true" aria-describedby="erro-${h(key)}"` : '';

type NavItem = [href: string, label: string, iconName: string, adminOnly: boolean];
/** Menu principal, agrupado pelo trabalho do dia: vender, operar o evento, cuidar do dinheiro e do site. */
const navGroups: [string, NavItem[]][] = [
  ['Vendas', [['/crm', 'Painel', 'home', false], ['/crm/funil', 'Funil', 'kanban', false], ['/crm/agenda', 'Agenda', 'calendar', false], ['/crm/clientes', 'Clientes', 'users', false]]],
  ['Operação', [['/crm/brincometro', 'Brincômetro', 'timer', false], ['/crm/ficha', 'Ficha do dia', 'truck', false]]],
  ['Gestão', [['/crm/financeiro', 'Financeiro', 'wallet', false], ['/crm/relatorios', 'Relatórios', 'trend', false]]],
  ['Site e divulgação', [['/crm/site', 'Página inicial', 'globe', true], ['/crm/paginas', 'Páginas de captura', 'layout', true], ['/crm/links', 'Links e QR Code', 'qr', true]]]
];
/** Abas da área de Configurações (uma tela para cada assunto). */
const settingsTabs: NavItem[] = [
  ['/crm/configuracoes/marca', 'Empresa e marca', 'star', true], ['/crm/configuracoes', 'Mensagens, metas e Pix', 'chat', true], ['/crm/ajustes', 'Modelo de proposta', 'edit', true],
  ['/crm/equipe', 'Equipe', 'users', true], ['/crm/celular', 'Celular e avisos', 'phone', false], ['/crm/conta', 'Minha conta', 'lock', false]
];
const settingsOf: Record<string, string> = {
  'Empresa e marca': '/crm/configuracoes/marca', 'Configurações': '/crm/configuracoes', 'Modelo de proposta': '/crm/ajustes', 'Equipe': '/crm/equipe', 'Celular e avisos': '/crm/celular', 'Minha conta': '/crm/conta'
};
const sectionOf: Record<string, string> = {
  'Painel': '/crm', 'Funil': '/crm/funil', 'Oportunidade': '/crm/funil', 'Lista': '/crm/funil', 'Agenda': '/crm/agenda', 'Novo evento': '/crm/agenda', 'Relatórios': '/crm/relatorios', 'Financeiro': '/crm/financeiro', 'Clientes': '/crm/clientes', 'Cliente': '/crm/clientes', 'Novo cliente': '/crm/clientes', 'Páginas de captura': '/crm/paginas', 'Editar página': '/crm/paginas',
  'Nova página': '/crm/paginas', 'Links': '/crm/links', 'Link': '/crm/links', 'Novo link': '/crm/links', 'Menu': '/crm/menu', 'Página inicial': '/crm/site', 'Ficha do dia': '/crm/ficha', 'Aniversários em lote': '/crm', 'Brincômetro': '/crm/brincometro', 'Busca': '/crm/busca',
  ...Object.fromEntries(Object.keys(settingsOf).map(key => [key, '/crm/configuracoes']))
};
const tabItems: NavItem[] = [['/crm', 'Painel', 'home', false], ['/crm/funil', 'Funil', 'kanban', false], ['/crm/agenda', 'Agenda', 'calendar', false], ['/crm/clientes', 'Clientes', 'users', false], ['/crm/menu', 'Mais', 'menu', false]];
const navLink = ([href, label, name]: NavItem, cls: string, active: string) =>
  `<a class="${cls}" href="${href}"${href === active ? ' aria-current="page"' : ''}>${icon(name)}<span>${label}</span></a>`;
const visibleGroups = (user: User) => navGroups.map(([group, items]) => [group, items.filter(item => !item[3] || user.role === 'admin')] as const).filter(([, items]) => items.length);
const visibleSettings = (user: User) => settingsTabs.filter(item => !item[3] || user.role === 'admin');
/** Atalhos de criação (botão "Novo" no topo). */
const quickCreate = (user: User) => [
  ['/crm/agenda/novo', 'Evento', 'calendar'], ['/crm/clientes/novo', 'Cliente', 'users'], ['/crm/financeiro#lancar', 'Lançamento', 'wallet'], ['/crm/brincometro', 'Criança no brincômetro', 'timer'],
  ...(user.role === 'admin' ? [['/crm/links/novo', 'Link com QR Code', 'qr'], ['/crm/paginas/nova', 'Página de captura', 'layout']] : [])
];
const userMenu = (user: User, cls = '') => `<details class="user-menu ${cls}"><summary aria-label="Menu da conta"><span class="avatar" aria-hidden="true">${h(initials(user.name))}</span><span class="user-menu-name">${h(user.name)}<small>${user.role === 'admin' ? 'Administrador' : 'Atendente'}</small></span>${icon('chevron')}</summary>
  <div class="popover menu-list"><p class="menu-title">${h(user.name)}</p><a href="/crm/conta">${icon('lock')} Minha conta</a><a href="/crm/celular">${icon('phone')} Celular e avisos</a>${user.role === 'admin' ? `<a href="/crm/configuracoes/marca">${icon('gear')} Configurações</a>` : ''}
  <form method="post" action="/crm/sair"><button class="menu-button" type="submit">${icon('logout')} Sair</button></form></div></details>`;

/** Tela "Mais" do celular: tudo que não cabe na barra inferior. */
export function menu(user: User) {
  const tile = ([href, label, name]: NavItem) => `<a class="menu-tile" href="${href}">${icon(name)}<span>${label}</span></a>`;
  return layout('Menu', `<header class="page-head"><div class="page-head-row"><div class="page-title"><div><h1>Mais</h1><p class="muted">${h(brand.name)}</p></div></div></div></header>
  <form class="search-field menu-search" method="get" action="/crm/busca" role="search">${icon('search')}<input type="search" name="q" placeholder="Buscar cliente, telefone ou evento" aria-label="Buscar"></form>
  ${visibleGroups(user).map(([group, items]) => `<section class="menu-group"><h2>${group}</h2><div class="menu-tiles">${items.map(tile).join('')}</div></section>`).join('')}
  <section class="menu-group"><h2>Configurações</h2><div class="menu-list-card">${visibleSettings(user).map(item => navLink(item, 'menu-link', '')).join('')}</div></section>
  <form method="post" action="/crm/sair"><button class="button button-ghost button-block">${icon('logout')} Sair</button></form>`, user);
}
const appHead = `<link rel="manifest" href="/manifest.webmanifest"><link rel="apple-touch-icon" href="/icons/apple-touch-icon.png">
  <meta name="apple-mobile-web-app-capable" content="yes"><meta name="mobile-web-app-capable" content="yes"><meta name="apple-mobile-web-app-title" content="${h(brand.short)}"><meta name="apple-mobile-web-app-status-bar-style" content="default">`;

/** Muda a cada deploy, para o navegador baixar o CSS novo em vez de usar o guardado. */
const assetVersion = (process.env.VERCEL_GIT_COMMIT_SHA || process.env.VERCEL_DEPLOYMENT_ID || String(Date.now())).slice(0, 12);

const analytics = (process.env.VERCEL ? '<script defer src="/_vercel/insights/script.js"></script>' : '') + `<script defer src="/site.js?v=${assetVersion}"></script>`;
/** Vídeo mudo em loop que só toca quando aparece na tela (site.js). Sem JavaScript, mostra a capa. */
const clip = (name: string, label: string, cls = '') =>
  `<video class="${cls}" src="/media/${name}.mp4" poster="/media/${name}.webp" muted loop playsinline preload="none" data-auto aria-label="${h(label)}"></video>`;

export function layout(title: string, body: string, user?: User, page: 'home' | 'public' | 'crm' | 'auth' = user ? 'crm' : 'public', quoteLink = '/orcamento', theme = 'pink') {
  const image = config.publicUrl ? new URL(brand.shareImage, config.publicUrl).href : brand.shareImage;
  const app = page === 'crm' || page === 'auth';
  const head = `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><title>${h(title)} | ${h(app ? brand.short : brand.name)}</title>
  <meta name="theme-color" content="${app ? '#FFFFFF' : '#EC035B'}">${app ? '' : '<link rel="preload" href="/fonts/lilita-one.woff2" as="font" type="font/woff2" crossorigin>'}<link rel="preload" href="/fonts/poppins-400.woff2" as="font" type="font/woff2" crossorigin>
  ${page === 'home' ? `<meta name="description" content="${h(brand.description)}"><meta property="og:title" content="${h(brand.title)}"><meta property="og:description" content="${h(brand.description)}"><meta property="og:image" content="${h(image)}"><meta property="og:type" content="website"><meta property="og:locale" content="pt_BR">` : ''}
  ${app ? appHead : analytics}<link rel="icon" href="${h(brand.logo)}"><link rel="stylesheet" href="/styles.css?v=${assetVersion}">${app ? `<link rel="stylesheet" href="/tema.css?v=${themeVersion()}">` : ''}</head>`;
  if (page === 'auth') {
    return `${head}<body class="crm auth app-shell"><main id="conteudo" class="auth-main"><div class="auth-brand"><img src="${h(brand.logo)}" alt="" width="56" height="56"><div><strong>${h(brand.name)}</strong><span>${h(brand.tagline || 'Gestão de eventos')}</span></div></div>${body}
    <p class="auth-foot"><a href="/">Ir para o site</a></p></main></body></html>`;
  }
  if (user) {
    const active = sectionOf[title] || '';
    const item = navGroups.flatMap(([, items]) => items).find(([href]) => href === active);
    body = body.replace('<!--mod-->', item ? `<span class="mod-tile" aria-hidden="true">${icon(item[2])}</span>` : '');
    // Configurações: abas no topo de cada tela da área.
    const setting = settingsOf[title];
    if (setting) body = `<nav class="settings-tabs" aria-label="Configurações">${visibleSettings(user).map(tab => navLink(tab, 'settings-tab', setting)).join('')}</nav>` + body;
    const logo = `<img src="${h(brand.logo)}" alt="" width="36" height="36">`;
    const search = (cls: string) => `<form class="global-search ${cls}" method="get" action="/crm/busca" role="search">${icon('search')}<input type="search" name="q" placeholder="Buscar cliente, telefone ou evento" aria-label="Buscar no CRM" data-global-search><kbd>/</kbd></form>`;
    const create = `<details class="quick-create"><summary class="button button-primary">${icon('plus')} <span>Novo</span></summary><div class="popover menu-list"><p class="menu-title">Criar</p>${quickCreate(user).map(([href, label, name]) => `<a href="${href}">${icon(name)} ${label}</a>`).join('')}</div></details>`;
    return `${head}<body class="crm app-shell"><a href="#conteudo" class="skip">Ir para o conteúdo</a>
    <aside class="sidebar" aria-label="Menu do CRM"><a class="side-brand" href="/crm">${logo}<span><strong>${h(brand.short)}</strong><small>${h(brand.tagline || 'Gestão de eventos')}</small></span></a>
      <nav class="side-nav">${visibleGroups(user).map(([group, items]) => `<p class="side-label">${group}</p>${items.map(entry => navLink(entry, 'side-link', active)).join('')}`).join('')}</nav>
      <div class="side-foot">${user.role === 'admin' ? navLink(['/crm/configuracoes/marca', 'Configurações', 'gear', true], 'side-link', active === '/crm/configuracoes' ? '/crm/configuracoes/marca' : '') : ''}${userMenu(user, 'side-user')}</div></aside>
    <header class="topbar"><a class="side-brand" href="/crm">${logo}<span><strong>${h(brand.short)}</strong></span></a>
      <div class="topbar-actions"><a class="icon-button" href="/crm/busca" aria-label="Buscar">${icon('search')}</a>${create}</div></header>
    <div class="appbar">${search('')}<div class="appbar-actions">${create}</div></div>
    <main id="conteudo" class="crm-main">${body}${user.role === 'admin' ? deleteDialog : ''}</main>
    <nav class="tabbar" aria-label="Menu do CRM">${tabItems.map(entry => navLink(entry, 'tab', active === '/crm/configuracoes' || !tabItems.some(([href]) => href === active) ? (active ? '/crm/menu' : '') : active)).join('')}</nav><script src="/crm.js?v=${assetVersion}" defer></script></body></html>`;
  }
  const nav = page === 'home'
    ? '<nav aria-label="Navegação principal"><a href="#carretinha">A carretinha</a><a href="#como-funciona">Como reservar</a><a href="#duvidas">Dúvidas</a></nav>'
    : '';
  return `${head}<body class="${page} theme-${h(theme)}"><a href="#conteudo" class="skip">Ir para o conteúdo</a><header class="site-header"><div class="wrap nav"><a class="home-link" href="/" aria-label="Anima Kids Festa, página inicial">${wordmark}</a>${nav}
  ${page === 'home' ? `<a class="button button-pink small nav-cta" href="${h(quoteLink)}">Pedir orçamento</a>` : ''}</div></header>
  <main id="conteudo">${body}</main>
  <footer class="site-footer"><div class="wrap footer"><div class="footer-brand">${wordmark}<p>A diversão vai até você.</p></div>
  <nav aria-label="Canais oficiais"><a href="${h(brand.instagram)}">${icon('instagram')} @animakidsfestarm</a>${brand.whatsapp ? `<a href="/whatsapp">${icon('chat')} WhatsApp</a>` : ''}<a href="/privacidade">${icon('lock')} Política de privacidade</a></nav></div>
  <div class="rainbow" aria-hidden="true"></div></footer></body></html>`;
}

/** Cenário da capa da marca: céu, sol, nuvens, brinquedo colorido e grama. */
const scene = '<div class="scene-art" aria-hidden="true"><span class="sun"></span><span class="cloud c1"></span><span class="cloud c2"></span><span class="cloud c3"></span><span class="playground"></span><span class="grass"></span></div>';
const confetti = '<div class="confetti" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i></div>';

/** Página inicial do site. Textos, depoimentos, perguntas e fotos vêm de CRM > Página inicial. */
export function landing(params: URLSearchParams, site: Settings = settingDefaultsView, photos: Row[] = []) {
  const query = new URLSearchParams({ origin: '/' });
  for (const key of attributionKeys) if (params.get(key)) query.set(key, params.get(key)!.slice(0, 250));
  const link = '/orcamento?' + query;
  const cta = (extra = '') => `<a class="button button-sun ${extra}" href="${h(link)}">${h(site.home_cta || brand.cta)} ${icon('arrow')}</a>`;
  const gallery = photos.map(item => `<figure class="photo"><img loading="lazy" src="/fotos/${h(item.id)}" alt="${h(item.caption || 'Festa com a carretinha da Anima Kids Festa')}">${item.caption ? `<figcaption>${h(item.caption)}</figcaption>` : ''}</figure>`).join('');
  const testimonials = pairsOf(site.home_testimonials).map(([quote, who]) => `<blockquote class="quote-card">${icon('star')}<p>${h(quote)}</p>${who ? `<cite>${h(who)}</cite>` : ''}</blockquote>`).join('');
  const faq = pairsOf(site.home_faq).map(([question, answer]) => `<details><summary>${h(question)}</summary><p>${h(answer)}</p></details>`).join('');
  const looks = [['ruler', 'pink'], ['truck', 'sky'], ['heart', 'sun'], ['party', 'green']];
  const benefits = pairsOf(site.home_benefits).slice(0, 8).map(([title, text], index) => [...looks[index % 4], title, text]);
  const steps = pairsOf(site.home_steps).slice(0, 6);
  const ticker = linesOf(site.home_ticker).map(item => `<span>${h(item)}</span><span>✦</span>`).join('');
  return layout(brand.title, `<section class="hero">${confetti}<div class="wrap hero-grid">
    <div class="hero-copy">
      ${site.home_badge ? `<p class="badge">${icon('star')} ${h(site.home_badge)}</p>` : ''}
      <h1 class="display">${h(site.home_title)}${site.home_title_accent ? ` <span>${h(site.home_title_accent)}</span>` : ''}</h1>
      ${site.home_lead ? `<p class="lead">${h(site.home_lead)}</p>` : ''}
      <div class="hero-actions">${cta('button-lg')}</div>
      ${linesOf(site.home_points).length ? `<ul class="hero-points">${linesOf(site.home_points).map(item => `<li>${icon('check')} ${h(item)}</li>`).join('')}</ul>` : ''}
    </div>
    <div class="hero-art"><span class="balloon b1" aria-hidden="true"></span><span class="balloon b2" aria-hidden="true"></span><span class="balloon b3" aria-hidden="true"></span>
      <div class="hero-disc">${clip('hero-carretinha-noite-vertical', 'A carretinha da Anima Kids Festa iluminada à noite', 'hero-photo hero-video')}<img class="hero-mascot" src="${h(brand.mascot)}" alt="POF, o mascote da Anima Kids Festa" width="640" height="640"></div>
      <p class="bubble">Pensou em diversão?</p>
    </div></div><div class="scallop" aria-hidden="true"></div></section>
  ${ticker ? `<div class="ticker" aria-hidden="true"><div>${ticker}${ticker}</div></div>` : ''}
  <section class="section creme" id="carretinha"><div class="wrap">
    <div class="section-head"><p class="kicker">A carretinha parque</p><h2 class="title-outline">${h(site.home_about_title)}</h2>
    ${site.home_about_lead ? `<p class="lead dark">${h(site.home_about_lead)}</p>` : ''}</div>
    <ul class="benefits">${benefits.map(([name, color, title, text]) => `<li class="benefit tone-${color}"><span class="benefit-icon">${icon(name)}</span><h3>${h(title)}</h3><p>${h(text)}</p></li>`).join('')}</ul>
    <div class="showcase">
      <figure class="clip wide">${clip('hero-carretinha-noite-paisagem', 'A carretinha à noite, com as luzes de LED trocando de cor')}<figcaption>À noite, com luzes de LED</figcaption></figure>
      <figure class="clip tall">${clip('prova-carretinha-dia-vertical', 'A carretinha montada durante o dia')}<figcaption>Montada no local da festa</figcaption></figure>
    </div>
  </div></section>
  <section class="section action" id="em-acao"><div class="wrap">
    <div class="section-head center"><p class="kicker">Festas de verdade</p><h2 class="title-outline">Veja a carretinha em ação</h2>
    <p class="lead dark">Cenas reais de festas atendidas pela Anima Kids Festa.</p></div>
    <div class="reels">
      <figure class="clip reel">${clip('prova-luzes-noite-vertical', 'Luzes de LED da carretinha à noite')}<figcaption>Luzes que encantam</figcaption></figure>
      <figure class="clip reel">${clip('prova-bolinhas-noite-vertical', 'Crianças na piscina de bolinhas')}<figcaption>Piscina de bolinhas</figcaption></figure>
      <figure class="clip reel">${clip('prova-brincando-dia-vertical', 'Crianças brincando no escorregador e nas bolinhas')}<figcaption>Diversão de dia</figcaption></figure>
    </div>
    <div class="reels wide-row">
      <figure class="clip wide">${clip('prova-familias-paisagem', 'Famílias em volta da carretinha em um evento')}<figcaption>A festa em volta da carretinha</figcaption></figure>
      <figure class="clip wide">${clip('prova-escorregador-noite-paisagem', 'Crianças no escorregador à noite')}<figcaption>Escorregador à noite</figcaption></figure>
    </div>
    <div class="center-actions">${cta()}</div>
  </div></section>
  ${gallery || testimonials ? `<section class="section"><div class="wrap"><div class="section-head"><p class="kicker">Festas de verdade</p><h2 class="title-outline">${h(site.home_gallery_title)}</h2></div>${gallery ? `<div class="gallery">${gallery}</div>` : ''}${testimonials ? `<div class="gallery quotes">${testimonials}</div>` : ''}</div></section>` : ''}
  <section class="section sky" id="como-funciona"><div class="clouds" aria-hidden="true"></div><div class="wrap">
    <div class="section-head center"><p class="kicker">Como reservar</p><h2 class="title-outline">Garantir a data é simples</h2></div>
    <ol class="steps">${steps.map(([title, text], index) => `<li><span class="step-num">${index + 1}</span><h3>${h(title)}</h3>${text ? `<p>${h(text)}</p>` : ''}</li>`).join('')}</ol>
    <div class="center-actions">${cta()}</div>
  </div></section>
  <section class="section creme" id="duvidas"><div class="wrap faq">
    <div class="faq-side"><p class="kicker">Dúvidas</p><h2 class="title-outline">Perguntas frequentes</h2><img class="faq-mascot" src="/media/mascote-hamster-640.webp" alt="" width="447" height="603" loading="lazy">
    ${brand.whatsapp ? `<a class="button button-ghost" href="/whatsapp">${icon('chat')} Perguntar pelo WhatsApp</a>` : ''}</div>
    <div class="faq-list">${faq}</div></div></section>
  <section class="final">${confetti}<div class="wrap final-grid"><img class="final-mascot" src="/media/mascote-hamster-640.webp" alt="POF, o mascote da Anima Kids Festa, acenando" width="447" height="603" loading="lazy">
    <div><h2 class="display small">${h(site.home_final_title)}</h2>${site.home_final_lead ? `<p class="lead">${h(site.home_final_lead)}</p>` : ''}${cta('button-lg')}</div></div></section>`, undefined, 'home', link);
}

type Values = Record<string, string | undefined>;
type FieldIssue = { field?: string; message?: string };

function questionInput(question: Question, values: Values, error?: FieldIssue) {
  const key = 'qa_' + question.id;
  const required = question.required ? ' required' : '';
  const help = question.help ? `<span class="hint">${h(question.help)}</span>` : '';
  const label = `${h(question.label)}${question.required ? '' : ' <span class="optional">(opcional)</span>'}`;
  if (question.type === 'radio' || question.type === 'checkboxes') {
    const items = question.options.map((item, index) => question.type === 'radio'
      ? `<label class="pill"><input type="radio" name="${key}" value="${h(item)}"${values[key] === item ? ' checked' : ''}${index === 0 ? required : ''}><span>${h(item)}</span></label>`
      : `<label class="pill"><input type="checkbox" name="${key}_${index}" value="1"${checked(values[key + '_' + index] === '1')}><span>${h(item)}</span></label>`).join('');
    return `<fieldset class="field"${invalid(error, key)}><legend>${label}</legend>${help}<div class="pills">${items}</div>${fieldError(error, key)}</fieldset>`;
  }
  let control = '';
  const common = `name="${key}" id="${key}"${required}${invalid(error, key)}`;
  if (question.type === 'select') control = `<select ${common}><option value="">Selecione</option>${question.options.map(item => option(item, item, values[key])).join('')}</select>`;
  else if (question.type === 'textarea') control = `<textarea ${common} rows="3" maxlength="1500">${h(values[key])}</textarea>`;
  else if (question.type === 'date') control = `<input type="date" ${common} value="${h(values[key])}">`;
  else if (question.type === 'number') control = `<input inputmode="decimal" ${common} maxlength="10" value="${h(values[key])}">`;
  else control = `<input ${common} maxlength="300" value="${h(values[key])}">`;
  return `<div class="field"><label for="${key}">${label}</label>${help}${control}${fieldError(error, key)}</div>`;
}

/** Perguntas extras de antes da autorização (false) ou de logo abaixo dela (true). */
const questionsOf = (form: CaptureForm, values: Values, error: FieldIssue | undefined, afterConsent: boolean) =>
  form.config.questions.filter(question => Boolean(question.after_consent) === afterConsent).map(question => questionInput(question, values, error)).join('');

const presentation = (cls: string, caption = textDefaults.quote.video_caption) => `<figure class="presentation ${cls}"><video src="/media/vsl-puff-vertical.mp4?v=2" poster="/media/vsl-puff-vertical.webp?v=2" controls playsinline preload="none" aria-label="Vídeo de apresentação da carretinha"></video>${caption ? `<figcaption>${icon('star')} ${h(caption)}</figcaption>` : ''}</figure>`;

/** Formulário do cadastro promocional: responsável, crianças (várias) e autorização obrigatória. */
function signupFields(form: CaptureForm, values: Values, error?: FieldIssue) {
  const setup = form.config.signup ?? signupDefaults;
  const texts = textsOf(form);
  const field = (key: string, label: string, control: string, optional = false) =>
    `<div class="field"><label for="f-${key}">${h(label)}${optional ? ' <span class="optional">(opcional)</span>' : ''}</label>${control}${fieldError(error, key)}</div>`;
  const used = Object.keys(values).map(key => key.match(/^child_(?:name|date)_(\d+)$/)?.[1]).filter(Boolean).map(Number);
  const rows = Math.min(maxChildren, Math.max(1, Number(values.children_count) || 0, used.length ? Math.max(...used) + 1 : 0));
  const child = (index: number) => `<div class="child-row" data-child-row><p class="child-title">Criança <span data-child-number>${index + 1}</span></p>
    <div class="pair"><label>${h(texts.child_name)}<input name="child_name_${index}" maxlength="120" autocomplete="off" required value="${h(values['child_name_' + index])}"${invalid(error, 'child_name_' + index)}></label>
    <label>${h(texts.child_date)}<input type="date" name="child_date_${index}" min="1990-01-01" required value="${h(values['child_date_' + index])}"${invalid(error, 'child_date_' + index)}></label></div>
    ${fieldError(error, 'child_name_' + index)}${fieldError(error, 'child_date_' + index)}
    <button class="link-button" type="submit" name="remove_child" value="${index}" formnovalidate data-child-remove${rows === 1 ? ' hidden' : ''}>Remover esta criança</button></div>`;
  return `${field('name', form.config.labels.name, `<input id="f-name" name="name" autocomplete="name" required minlength="2" maxlength="120" value="${h(values.name)}"${invalid(error, 'name')}>`)}
    ${field('phone', form.config.labels.phone, `<input id="f-phone" type="tel" name="phone" autocomplete="tel-national" inputmode="tel" required maxlength="25" placeholder="(69) 99999-0000" value="${h(values.phone)}"${invalid(error, 'phone')}>`)}
    ${setup.email.enabled ? field('email', setup.email.label, `<input id="f-email" type="email" name="email" autocomplete="email" maxlength="254" value="${h(values.email)}"${invalid(error, 'email')}>`, true) : ''}
    ${setup.guardian_birth.enabled ? field('guardian_birth', setup.guardian_birth.label, `<input id="f-guardian_birth" type="date" name="guardian_birth" min="1920-01-01" value="${h(values.guardian_birth)}"${invalid(error, 'guardian_birth')}>`, true) : ''}
    <fieldset class="field children" data-children data-max="${maxChildren}"><legend>${h(setup.children_label || signupDefaults.children_label)}</legend>
      <input type="hidden" name="children_count" value="${rows}" data-children-count>
      ${Array.from({ length: rows }, (_, index) => child(index)).join('')}
      <button class="button button-ghost small" type="submit" name="add_child" value="1" formnovalidate data-child-add${rows >= maxChildren ? ' hidden' : ''}>${icon('plus')} ${h(texts.add_child)}</button></fieldset>
    ${questionsOf(form, values, error, false)}
    <label class="check consent required-consent"><input type="checkbox" name="marketing_consent" value="1" required${checked(values.marketing_consent === '1')}${invalid(error, 'marketing_consent')}> <span>${h(texts.marketing_consent)}</span></label>${fieldError(error, 'marketing_consent')}
    ${questionsOf(form, values, error, true)}
    <p class="privacy" id="privacy-note">${icon('lock')}<span>${h(texts.privacy_note)} <a href="/privacidade">Política de privacidade</a>.</span></p>`;
}

export function quote(form: CaptureForm, values: Values, error?: FieldIssue) {
  const { config: setup } = form;
  const texts = textsOf(form);
  const video = texts.video_enabled && form.slug !== 'whatsapp';
  const path = pagePath(form.slug);
  const hidden = ['request_id', 'origin', ...attributionKeys].map(key => `<input type="hidden" name="${key}" value="${h(values[key])}">`).join('');
  const field = (key: string, label: string, control: string, optional = false) =>
    `<div class="field"><label for="f-${key}">${h(label)}${optional ? ' <span class="optional">(opcional)</span>' : ''}</label>${control}${fieldError(error, key)}</div>`;
  const types = setup.type.options.map((item, index) => `<label class="pill"><input type="radio" name="type" value="${h(item)}"${values.type === item ? ' checked' : ''}${index === 0 && setup.type.required ? ' required' : ''}><span>${h(item)}</span></label>`).join('');
  return layout(form.headline, `<section class="capture scene">${scene}<div class="wrap capture-grid">
    <div class="capture-intro">
      ${texts.sticker ? `<p class="sticker">${icon('star')} ${h(texts.sticker)}</p>` : ''}
      <h1 class="display">${h(form.headline)}</h1>
      ${form.intro ? `<p class="lead">${h(form.intro)}</p>` : ''}
      ${texts.steps_enabled ? `<ol class="next-steps" aria-label="O que acontece depois do envio">${texts.steps.map((step, index) => `<li class="tone-${['pink', 'orange', 'green'][index]}"><span>${index + 1}</span>${h(step)}</li>`).join('')}</ol>` : ''}
      ${texts.service_note ? `<p class="service-note">${icon('pin')} ${h(texts.service_note)}</p>` : ''}
      ${video ? presentation('desktop-only', texts.video_caption) : ''}
    </div>
    <div class="form-wrap"><img class="peek" src="/media/mascote-hamster-640.webp" alt="" width="447" height="603">
    <form class="form-card" action="${h(path)}" method="post" novalidate>${hidden}<div class="rainbow" aria-hidden="true"></div><div class="form-body">
      ${texts.card_title || texts.card_subtitle ? `<p class="form-title">${h(texts.card_title)}${texts.card_subtitle ? ` <span>${h(texts.card_subtitle)}</span>` : ''}</p>` : ''}
      ${error ? `<div class="alert" role="alert"><strong>Confira o formulário.</strong> ${h(error.message)}</div>` : ''}
      ${form.kind === 'signup' ? signupFields(form, values, error) : `${field('name', setup.labels.name, `<input id="f-name" name="name" autocomplete="name" required minlength="2" maxlength="120" value="${h(values.name)}"${invalid(error, 'name')}>`)}
      ${field('phone', setup.labels.phone, `<input id="f-phone" type="tel" name="phone" autocomplete="tel-national" inputmode="tel" required maxlength="25" placeholder="(69) 99999-0000" value="${h(values.phone)}"${invalid(error, 'phone')}>`)}
      ${setup.date.enabled ? `<div class="field"><label for="f-date">${h(setup.date.label)}${setup.date.required ? '' : ' <span class="optional">(opcional)</span>'}</label><input id="f-date" type="date" name="date" value="${h(values.date)}"${invalid(error, 'date')}>
        <label class="check"><input type="checkbox" name="unknown" value="1"${checked(values.unknown === '1')}> ${h(texts.unknown_date)}</label>${fieldError(error, 'date')}</div>` : ''}
      ${setup.type.enabled ? `<fieldset class="field"${invalid(error, 'type')}><legend>${h(setup.type.label)}${setup.type.required ? '' : ' <span class="optional">(opcional)</span>'}</legend><div class="pills">${types}</div>${fieldError(error, 'type')}</fieldset>` : ''}
      ${questionsOf(form, values, error, false)}
      ${setup.birthday?.enabled ? `<fieldset class="field birthday-field"><legend>${h(setup.birthday.label)} <span class="optional">(opcional)</span></legend>
        <p class="hint">${h(texts.birthday_hint)}</p>
        <div class="pair"><label for="f-bname">Primeiro nome do aniversariante<input id="f-bname" name="birthday_name" maxlength="40" autocomplete="off" value="${h(values.birthday_name)}"${invalid(error, 'birthday_name')}></label>
        <label for="f-bdate">Data de nascimento<input id="f-bdate" type="date" name="birthday_date" min="1920-01-01" value="${h(values.birthday_date)}"${invalid(error, 'birthday_date')}></label></div>
        <label class="check"><input type="checkbox" name="birthday_consent" value="1"${checked(values.birthday_consent === '1')}${invalid(error, 'birthday_consent')}> <span>Sou o responsável e autorizo guardar esse primeiro nome e a data para receber o lembrete.</span></label>${fieldError(error, 'birthday_date')}${fieldError(error, 'birthday_name')}${fieldError(error, 'birthday_consent')}</fieldset>` : ''}
      ${setup.notes.enabled ? field('notes', setup.notes.label, `<textarea id="f-notes" name="notes" rows="3" maxlength="1500" aria-describedby="privacy-note">${h(values.notes)}</textarea>`, true) : ''}
      ${form.slug === 'whatsapp' ? '' : `<label class="check consent"><input type="checkbox" name="image_consent" value="1"${checked(values.image_consent === '1')}> <span>${h(texts.image_consent)} <span class="optional">(opcional, pode ser retirado a qualquer momento)</span></span></label>`}
      ${questionsOf(form, values, error, true)}
      <p class="privacy" id="privacy-note">${icon('lock')}<span>${h(texts.privacy_note)} <a href="/privacidade">Política de privacidade</a>.</span></p>`}
      <button class="button button-pink button-lg button-block" type="submit">${h(form.submit_label)} ${icon('send')}</button>
    </div></form></div>${video ? presentation('mobile-only', texts.video_caption) : ''}</div></section>`, undefined, 'public', path, form.theme);
}

export function quoteStart(form: CaptureForm, params: URLSearchParams) {
  return quote(form, Object.fromEntries([
    ...attributionKeys.map(key => [key, (params.get(key) || '').slice(0, 250)]),
    ['request_id', randomUUID()], ['origin', params.get('origin') === '/' ? '/' : pagePath(form.slug)]
  ]));
}

export function thanks(form: CaptureForm, signup?: { code: string; status: string }) {
  const texts = textsOf(form);
  const signed = form.kind === 'signup';
  // Cadastro: a pessoa manda o código pelo WhatsApp da Anima Kids e a equipe confirma o número no CRM.
  const confirm = signed && signup && signup.status !== 'verified' && signup.code && brand.whatsapp
    ? `<div class="verify-box"><p class="verify-title">Falta só confirmar seu WhatsApp</p><p>Toque no botão e envie a mensagem que já vem pronta, com o código <strong class="verify-code">${h(signup.code)}</strong>. Assim confirmamos que o número é seu.</p>
      <a class="button button-whats button-lg" href="${wa(brand.whatsapp)}?text=${encodeURIComponent(`Olá! Quero confirmar meu cadastro na Anima Kids Festa. Código: ${signup.code}`)}">${icon('chat')} ${h(texts.thanks_button)}</a></div>`
    : '';
  const contact = !signed && brand.whatsapp ? `<a class="button button-whats button-lg" href="${wa(brand.whatsapp)}?text=${encodeURIComponent('Olá! Acabei de pedir um orçamento pelo site da Anima Kids Festa.')}">${icon('chat')} ${h(texts.thanks_button)}</a>` : '';
  return layout(texts.thanks_title, `<section class="capture scene done">${scene}<div class="wrap narrow"><div class="form-card thanks"><div class="rainbow" aria-hidden="true"></div><div class="form-body center">
    ${clip('vinheta-puff-vertical', 'POF, o mascote da Anima Kids Festa, acenando', 'thanks-puff')}<h1 class="display small dark">${h(texts.thanks_title)}</h1><p class="lead dark">${h(form.success_message)}</p>
    ${confirm}${contact}
    <p><a href="/">Voltar à página inicial</a></p></div></div></div></section>`, undefined, 'public', pagePath(form.slug), form.theme);
}

/** Proposta pública (/p/<token>): o cliente vê os detalhes, copia o Pix do sinal e aceita. */
export function proposalPage(lead: Lead, settings: Settings, opts: { token: string; pix: string; qr: string; deposit: number; justAccepted?: string }) {
  const items = (text: unknown) => String(text || '').split(/\r?\n/).map(line => line.trim()).filter(Boolean).map(line => `<li>${h(line)}</li>`).join('');
  const first = String(lead.contact_name || '').split(/\s+/)[0];
  const accepted = Boolean(lead.accepted_at);
  const state = opts.justAccepted === 'confirmed' ? `<div class="accept-done">${icon('check')}<div><strong>Proposta aceita e data confirmada!</strong><p>Sua festa está na nossa agenda. Para garantir de vez, faça o Pix do sinal abaixo e mande o comprovante no WhatsApp.</p></div></div>`
    : accepted ? `<div class="accept-done">${icon('check')}<div><strong>Proposta aceita em ${timestamp(lead.accepted_at)}.</strong><p>${lead.stage === 'confirmed' ? 'Sua data está confirmada na agenda.' : 'A equipe vai falar com você pelo WhatsApp para acertar a data.'}</p></div></div>` : '';
  const pixBlock = opts.pix && opts.deposit > 0 ? `<section class="pix-box"><h2>${icon('wallet')} Sinal para garantir a data: ${money(opts.deposit)}</h2>
      <div class="pix-grid"><div class="pix-qr" aria-label="QR Code do Pix">${opts.qr}</div><div><p>Abra o app do banco, escolha <strong>Pix copia e cola</strong> e cole o código:</p>
      <textarea class="pix-code" readonly rows="3" aria-label="Pix copia e cola" data-copy-source>${h(opts.pix)}</textarea>
      <button class="button button-navy small" type="button" data-copy>${icon('check')} Copiar código</button>
      <p class="hint">Recebedor: ${h(settings.pix_name)}. Depois do pagamento, mande o comprovante no WhatsApp.</p></div></div></section>` : '';
  return layout('Proposta Anima Kids Festa', `<section class="capture scene done">${scene}<div class="wrap narrow"><article class="form-card proposal-card"><div class="rainbow" aria-hidden="true"></div><div class="form-body">
    <p class="sticker">${icon('star')} Proposta Anima Kids Festa</p>
    <h1 class="display small dark">Olá, ${h(first)}! Esta é a sua proposta</h1>
    ${state}
    <dl class="proposal-facts"><dt>Evento</dt><dd>${h(lead.event_type || 'Festa')}</dd><dt>Data</dt><dd>${lead.event_date ? date(lead.event_date) : 'A combinar'}${lead.start_time ? ' · ' + h(lead.start_time) : ''}</dd>
      <dt>Local</dt><dd>${lead.city ? h(lead.city) + ', ' : ''}${h(brand.serviceArea)}</dd><dt>Valor</dt><dd><strong>${lead.proposal_cents == null ? 'A combinar' : money(lead.proposal_cents)}</strong></dd></dl>
    <h2>O que está incluso</h2><ul class="proposal-list">${items(lead.proposal_notes || settings.proposal_included)}</ul>
    <h2>Condições</h2><ul class="proposal-list">${items(settings.proposal_conditions)}</ul>
    <p class="hint">Proposta válida por ${h(settings.proposal_validity_days)} dias. <a href="/proposta/${h(opts.token)}/proposta.pdf" download>Baixar em PDF</a>.</p>
    ${accepted ? '' : `<form class="accept-form" method="post" action="/proposta/${h(opts.token)}"><label class="check consent"><input type="checkbox" name="agree" value="1" required> <span>Li e aceito a proposta e as condições acima.</span></label>
      <button class="button button-pink button-lg button-block">${icon('check')} Aceitar proposta</button><p class="hint">Ao aceitar, registramos a data, a hora e o aparelho usado, como comprovante do aceite.</p></form>`}
    ${pixBlock}
    ${brand.whatsapp ? `<p class="center"><a class="button button-whats" href="${wa(brand.whatsapp)}?text=${encodeURIComponent(`Olá! Sou ${lead.contact_name} e tenho uma dúvida sobre a proposta.`)}">${icon('chat')} Falar com a equipe</a></p>` : ''}
  </div></article></div></section>`, undefined, 'public');
}

export function unavailable() {
  return layout('Página indisponível', `<section class="capture scene done">${scene}<div class="wrap narrow"><div class="form-card"><div class="rainbow" aria-hidden="true"></div><div class="form-body center">
    <h1 class="display small dark">Esta página não está mais no ar</h1><p class="lead dark">Você ainda pode pedir seu orçamento pela página principal.</p>
    <a class="button button-pink" href="/orcamento">Pedir orçamento ${icon('arrow')}</a></div></div></div></section>`);
}

const authField = (values: Values, error: FieldIssue | undefined) => (key: string, label: string, type = 'text', extra = '') =>
  `<label class="field" for="${key}">${label}<input id="${key}" name="${key}" type="${type}" value="${type === 'password' ? '' : h(values[key])}"${extra}${invalid(error, key)}>${fieldError(error, key)}</label>`;

export function setup(values: Values = {}, error?: FieldIssue) {
  const input = authField(values, error);
  return layout('Primeiro acesso', `<form class="auth-card" method="post" action="/crm/configurar"><h1>Primeiro acesso</h1>
    <p class="muted">Crie a conta de administrador. Esta tela deixa de existir depois que a primeira conta for criada.</p>${error && !error.field ? alert(error.message) : ''}
    ${input('token', 'Código de configuração', 'password', ' required autocomplete="off"')}${input('name', 'Seu nome', 'text', ' required maxlength="80" autocomplete="name"')}
    ${input('email', 'E-mail', 'email', ' required maxlength="254" autocomplete="username"')}${input('password', 'Senha <span class="optional">(mínimo de 12 caracteres)</span>', 'password', ' required minlength="12" maxlength="256" autocomplete="new-password"')}
    <button class="button button-primary button-block">Criar administrador</button></form>`, undefined, 'auth');
}

export function login(email = '', error?: string) {
  return layout('Entrar', `<form class="auth-card" method="post" action="/crm/entrar"><h1>Entrar</h1><p class="muted">Acesso exclusivo da equipe.</p>${alert(error)}
    <label class="field" for="email">E-mail<input id="email" name="email" type="email" autocomplete="username" maxlength="254" required value="${h(email)}"></label>
    <label class="field" for="password">Senha<input id="password" name="password" type="password" autocomplete="current-password" required maxlength="256"></label>
    <button class="button button-primary button-block">Entrar</button><a class="center-link" href="/crm/esqueci">Esqueci minha senha</a></form>`, undefined, 'auth');
}

const pageHead = (title: string, subtitle = '', actions = '', back?: [string, string]) =>
  `<header class="page-head">${back ? `<a class="back" href="${back[0]}">← ${back[1]}</a>` : ''}<div class="page-head-row"><div class="page-title">${back ? '' : '<!--mod-->'}<div><h1>${title}</h1>${subtitle ? `<p class="muted">${subtitle}</p>` : ''}</div></div>${actions ? `<div class="page-actions">${actions}</div>` : ''}</div></header>`;

/** Indicador com ícone colorido. Com href, leva à tela que explica o número. */
const statTile = (tone: string, name: string, label: string, valueText: string, note = '', href = '', valueClass = '') =>
  `<${href ? `a href="${href}"` : 'div'} class="stat tone-${tone}"><span class="stat-icon">${icon(name)}</span><span class="stat-text"><small>${label}</small><strong class="${valueClass}">${valueText}</strong>${note ? `<span class="stat-note">${note}</span>` : ''}</span></${href ? 'a' : 'div'}>`;
/** Janela sobre a tela (pop-up). O crm.js abre com showModal; sem JavaScript, o link #id mostra o formulário na própria página. */
const modal = (id: string, title: string, content: string, open = false, intro = '') =>
  `<dialog class="modal" id="${id}" aria-labelledby="${id}-titulo"${open ? ' data-open' : ''}><div class="modal-head"><h2 id="${id}-titulo">${title}</h2><a class="icon-button small" href="#" data-close aria-label="Fechar">${icon('x')}</a></div>${intro ? `<p class="muted modal-intro">${intro}</p>` : ''}<div class="modal-body">${content}</div></dialog>`;
const opener = (id: string, label: string, cls = 'button button-primary', iconName = 'plus') => `<a class="${cls}" href="#${id}" data-modal="${id}">${icon(iconName)} ${label}</a>`;

export function team(user: User, people: Row[], values: Values = {}, error?: FieldIssue, saved = false) {
  const createForm = `<form class="fields" method="post" action="/crm/equipe">${error?.field ? alert(error.message) : ''}
    <label>Nome<input name="name" required maxlength="80" value="${h(values.name)}"${invalid(error, 'name')}>${fieldError(error, 'name')}</label>
    <label>E-mail<input name="email" type="email" required maxlength="254" value="${h(values.email)}"${invalid(error, 'email')}>${fieldError(error, 'email')}</label>
    <fieldset class="choice-cards"><legend>Perfil</legend>
      <label class="choice-card"><input type="radio" name="role" value="attendant"${(values.role || 'attendant') === 'attendant' ? ' checked' : ''}><span><strong>Atendente</strong><small>Cuida das oportunidades, agenda e clientes.</small></span></label>
      <label class="choice-card"><input type="radio" name="role" value="admin"${values.role === 'admin' ? ' checked' : ''}><span><strong>Administrador</strong><small>Também cuida de páginas, links, equipe e financeiro.</small></span></label></fieldset>
    <label>Senha inicial <span class="optional">(mínimo de 12 caracteres)</span><input name="password" type="password" required minlength="12" maxlength="256" autocomplete="new-password"${invalid(error, 'password')}>${fieldError(error, 'password')}</label>
    <div class="modal-actions"><a class="button button-ghost" href="#" data-close>Cancelar</a><button class="button button-primary">Criar acesso</button></div></form>`;
  const passwordModal = (person: Row) => modal(`senha-${h(person.id)}`, `Nova senha para ${h(person.name)}`, `<form class="fields" method="post" action="/crm/equipe"><input type="hidden" name="action" value="password"><input type="hidden" name="id" value="${h(person.id)}">
    <label>Nova senha <span class="optional">(mínimo de 12 caracteres)</span><input name="password" type="password" minlength="12" maxlength="256" autocomplete="new-password" required></label>
    <p class="muted small-note">A pessoa sai dos aparelhos conectados e entra de novo com a senha nova. Envie a senha para ela pelo WhatsApp.</p>
    <div class="modal-actions"><a class="button button-ghost" href="#" data-close>Cancelar</a><button class="button button-primary">Salvar senha</button></div></form>`);
  const others = people.filter(person => Number(person.id) !== user.id);
  return layout('Equipe', `${pageHead('Equipe', 'Quem acessa o CRM e o que cada pessoa pode fazer.', opener('novo', 'Novo acesso'))}
  ${saved ? '<p class="notice" role="status">Equipe atualizada.</p>' : ''}${error && !error.field ? alert(error.message) : ''}
  ${modal('novo', 'Novo acesso', createForm, Boolean(error?.field), 'A pessoa entra com o e-mail e a senha inicial. Depois ela pode trocar a senha em Minha conta.')}
  <section class="panel"><header class="panel-head"><h2>Pessoas com acesso <span class="count">${people.length}</span></h2></header><table class="data team-table"><thead><tr><th>Pessoa</th><th>Perfil</th><th>Situação</th><th><span class="sr-only">Ações</span></th></tr></thead><tbody>${people.map(person => `<tr>
    <td><div class="person"><span class="avatar" aria-hidden="true">${h(initials(person.name))}</span><span><strong>${h(person.name)}</strong><small>${h(person.email)}</small></span></div></td>
    <td><span class="tag ${person.role === 'admin' ? 'tag-navy' : ''}">${person.role === 'admin' ? 'Administrador' : 'Atendente'}</span></td>
    <td>${person.active ? '<span class="status-dot is-on">Ativo</span>' : '<span class="status-dot">Desativado</span>'}</td>
    <td class="cell-actions">${Number(person.id) === user.id ? '<a class="button button-ghost small" href="/crm/conta">Minha senha</a>' : `<a class="button button-ghost small" href="#senha-${h(person.id)}" data-modal="senha-${h(person.id)}">${icon('key')} Redefinir senha</a><form method="post" action="/crm/equipe"><input type="hidden" name="action" value="toggle"><input type="hidden" name="id" value="${h(person.id)}"><button class="button button-ghost small">${person.active ? 'Desativar' : 'Reativar'}</button></form>${trashButton('/crm/equipe', person.name, '#excluir-acessos', person.id)}`}</td></tr>`).join('')}</tbody></table></section>
  ${others.map(passwordModal).join('')}
  ${others.length ? `<section class="panel panel-quiet" id="excluir-acessos"><header class="panel-head"><h2>Excluir acessos</h2></header><div class="panel-body">${others.map(person => dangerZone('/crm/equipe', `Excluir acesso de ${h(person.name)}`, 'Apaga o acesso. As oportunidades dela ficam sem responsável e o histórico continua. Se quiser só bloquear por um tempo, use Desativar.', { action: 'delete', id: person.id })).join('')}</div></section>` : ''}
`, user);
}

type Lead = Row;
const stageLabel = (value: unknown) => stages[value as keyof typeof stages];
const stageBadge = (value: unknown) => `<span class="stage-badge stage-${h(value)}">${h(stageLabel(value))}</span>`;
const stageHints: Record<string, string> = {
  new: 'Chegaram pelo site ou links', service: 'Conversa iniciada', proposal: 'Aguardando resposta', negotiation: 'Ajustando detalhes',
  confirmed: 'Data garantida', lost: 'Não seguiram'
};
const followTag = (value: unknown) => {
  if (!value) return '';
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date());
  const day = String(value).slice(0, 10);
  const tone = day < today ? 'late' : day === today ? 'today' : '';
  return `<span class="follow ${tone}" title="Próximo retorno">${icon('clock')} ${day === today ? 'Hoje' : date(day)}</span>`;
};

/** Mensagem de aniversário pronta (criança: oferta da festa; responsável: parabéns com condição especial). */
export const birthdayText = (alert: Row) => {
  const when = String(alert.birthday_on).slice(8, 10) + '/' + String(alert.birthday_on).slice(5, 7);
  const first = String(alert.contact_name).trim().split(/\s+/)[0];
  return alert.kind === 'child'
    ? birthdayMessage(String(alert.contact_name), String(alert.person_name).split(/\s+/)[0], Number(alert.days), String(alert.birthday_on), 0)
    : `Oi, ${first}! Aqui é da Anima Kids Festa. Seu aniversário está chegando (${when}) 🎉 Preparamos uma condição especial para você comemorar com a gente. Posso te contar?`;
};
export const birthdayUrl = (alert: Row) => `${wa(alert.phone)}?text=${encodeURIComponent(birthdayText(alert))}`;
const birthdayWhen = (alert: Row) => {
  const when = String(alert.birthday_on).slice(8, 10) + '/' + String(alert.birthday_on).slice(5, 7);
  return `${alert.days === 0 ? 'Hoje' : `em ${alert.days} ${alert.days === 1 ? 'dia' : 'dias'}`} · ${when}`;
};

/** Painel "Aniversários chegando": crianças (60/40/30 dias) e responsáveis (30 dias). */
export function birthdayPanel(alerts: Row[]) {
  if (!alerts.length) return '';
  const item = (alert: Row) => `<li class="bday-item"><div class="bday-main"><strong>${h(alert.person_name)}</strong>
      <span class="muted">${birthdayWhen(alert)}${alert.kind === 'child' ? ` · responsável <a href="/crm/clientes/${alert.contact_id}">${h(alert.contact_name)}</a>` : ` · <a href="/crm/clientes/${alert.contact_id}">ver ficha</a>`}</span></div>
      <span class="tag tag-lead">aviso de ${alert.lead_days} dias</span>
      <div class="bday-actions"><a class="icon-button small whats" href="${birthdayUrl(alert)}" target="_blank" rel="noopener noreferrer" title="Mandar mensagem" aria-label="Mandar mensagem para ${h(alert.contact_name)}">${icon('chat')}</a>
      <form method="post" action="/crm/aniversarios/${alert.id}/feito"><button class="button button-ghost small" title="Já tratei este aviso">${icon('check')} Feito</button></form></div></li>`;
  const group = (title: string, rows: Row[]) => rows.length ? `<div class="bday-group"><h3>${title} <span class="count">${rows.length}</span></h3><ul class="bday-list">${rows.slice(0, 3).map(item).join('')}</ul>${rows.length > 3 ? `<details class="more"><summary>Ver mais ${rows.length - 3}</summary><ul class="bday-list">${rows.slice(3).map(item).join('')}</ul></details>` : ''}</div>` : '';
  const kids = alerts.filter(alert => alert.kind === 'child');
  const adults = alerts.filter(alert => alert.kind === 'guardian');
  return `<section class="card birthday-panel" id="aniversarios"><div class="panel-title"><h2>${icon('gift')} Aniversários chegando</h2><span class="panel-links">${alerts.length > 1 ? `<a class="button button-whats small" href="/crm/aniversarios">${icon('chat')} Mandar em lote (${alerts.length})</a>` : ''}<a class="muted" href="/crm/clientes">Ver clientes</a></span></div>
    <div class="bday-groups">${group('Crianças', kids)}${group('Responsáveis', adults)}</div></section>`;
}

/** Aniversários em lote: fila com um toque por mensagem. Só quem autorizou receber ofertas. */
export function birthdayQueuePage(user: User, alerts: Row[]) {
  const row = (alert: Row) => `<li class="queue-item" data-queue-item><span class="avatar" aria-hidden="true">${h(initials(alert.person_name))}</span>
    <span class="item-main"><strong>${h(alert.person_name)}</strong><small>${birthdayWhen(alert)} · ${alert.kind === 'child' ? 'responsável ' + h(alert.contact_name) : 'responsável'} · ${h(phoneLabel(alert.phone))}</small></span>
    <form method="post" action="/crm/aniversarios/${alert.id}/enviar" target="_blank" data-queue-send><button class="button button-whats small">${icon('chat')} Enviar</button></form>
    <form method="post" action="/crm/aniversarios/${alert.id}/feito"><input type="hidden" name="back" value="/crm/aniversarios"><button class="button button-ghost small" title="Tirar da fila sem enviar">Pular</button></form></li>`;
  return layout('Aniversários em lote', `${pageHead('Aniversários em lote', `<span data-queue-count>${alerts.length}</span> mensage${alerts.length === 1 ? 'm' : 'ns'} para mandar`, '', ['/crm', 'Painel'])}
    <p class="muted page-note">Toque em Enviar: o WhatsApp abre com a mensagem pronta e o aviso sai da fila. Quem retirou a autorização de ofertas não aparece aqui.</p>
    ${alerts.length ? `<section class="panel"><ul class="item-list queue">${alerts.map(row).join('')}</ul></section>` : `<p class="card empty-state">${icon('check')} Nenhum aniversário na fila. Os próximos avisos aparecem 60, 40 e 30 dias antes.</p>`}`, user);
}

export async function dashboard(user: User, params: URLSearchParams, rows: Lead[], totals: Record<string, number>, list: boolean) {
  const [ownerList, formList] = await Promise.all([owners(), formOptions()]);
  const value = (key: string) => params.get(key) || '';
  const base = new URLSearchParams([...params].filter(([key]) => key !== 'view' && key !== 'excluido')).toString();
  const view = list ? 'view=lista&amp;' : '';
  const table = `<section class="panel"><table class="data"><thead><tr><th>Contato</th><th>Evento</th><th>Etapa</th><th class="hide-sm">Responsável</th><th class="hide-sm">Origem</th><th class="hide-sm">Entrada</th>${user.role === 'admin' ? '<th><span class="sr-only">Excluir</span></th>' : ''}</tr></thead><tbody>${rows.map(row => `<tr>
    <td><a class="strong-link" href="/crm/oportunidades/${row.id}">${h(row.contact_name)}</a><small>${h(phoneLabel(row.phone))}</small></td>
    <td>${row.form_kind === 'signup' ? 'Cadastro promocional' : date(row.event_date)}<small>${h(row.event_type || 'Tipo a definir')}</small></td><td>${stageBadge(row.stage)}${followTag(row.follow_up)}</td>
    <td class="hide-sm">${h(row.owner || 'Sem responsável')}</td><td class="hide-sm">${h(row.link_name || row.form_name || row.origin)}</td><td class="hide-sm">${timestamp(row.created_at)}</td>${user.role === 'admin' ? `<td class="cell-actions">${trashButton(`/crm/oportunidades/${row.id}/excluir`, row.contact_name, `/crm/oportunidades/${row.id}`)}</td>` : ''}</tr>`).join('')}</tbody></table></section>`;
  const board = `<div class="board" tabindex="0" aria-label="Funil comercial, role para os lados para ver todas as etapas">${Object.entries(stages).map(([key, label]) => {
    const leads = rows.filter(row => row.stage === key);
    const sum = leads.reduce((total, row) => total + Number(row.proposal_cents || 0), 0);
    return `<section class="lane lane-${key}" data-stage="${key}"><header class="lane-head"><h2>${label}</h2><span class="count">${leads.length}</span><p>${sum ? money(sum) : stageHints[key]}</p></header>
      ${leads.length ? leads.map(row => `<a class="lead-card" href="/crm/oportunidades/${row.id}" draggable="true" data-id="${row.id}" data-version="${h(row.version)}"><strong>${h(row.contact_name)}</strong>
      <span class="lead-meta">${row.form_kind === 'signup' ? `${icon('gift')} Cadastro promocional` : `${icon('calendar')} ${date(row.event_date)}`}</span>
      <span class="lead-foot"><span class="avatar xs" aria-hidden="true">${h(initials(row.owner || '–'))}</span><span class="grow">${row.proposal_cents != null ? `<b>${money(row.proposal_cents)}</b>` : h(row.owner || 'Sem responsável')}</span>${followTag(row.follow_up)}</span></a>`).join('') : '<p class="lane-empty">Nenhuma oportunidade</p>'}</section>`;
  }).join('')}</div>`;
  const focus = (key: string, label: string, name: string, href: string, tone: string) =>
    totals[key] ? `<a class="focus-chip tone-${tone}" href="${href}">${icon(name)}<strong>${totals[key]}</strong> ${label}</a>` : '';
  const chips = focus('today', 'retornos para hoje', 'clock', `/crm/funil?${view}retorno=hoje`, 'today') + focus('late', totals.late === 1 ? 'retorno atrasado' : 'retornos atrasados', 'alert', `/crm/funil?${view}retorno=atrasado`, 'late') + focus('unassigned', 'sem responsável', 'userx', `/crm/funil?${view}owner=none`, 'neutral');
  // Filtros ativos viram etiquetas com "x" para tirar um de cada vez.
  const ownerName = (id: string) => id === 'none' ? 'Sem responsável' : ownerList.find(row => String(row.id) === id)?.name || id;
  const labels: Record<string, (item: string) => string> = {
    q: item => `“${item}”`, stage: item => 'Etapa: ' + (stageLabel(item) || item), owner: item => 'Responsável: ' + ownerName(item),
    form: item => 'Página: ' + (formList.find(row => String(row.id) === item)?.name || item), origin: item => 'Canal: ' + item,
    from: item => 'Desde ' + date(item), to: item => 'Até ' + date(item), retorno: item => item === 'hoje' ? 'Retorno hoje' : 'Retorno atrasado'
  };
  const without = (key: string) => { const next = new URLSearchParams([...params].filter(([name]) => name !== key && name !== 'excluido')); return '/crm/funil' + (next.size ? '?' + next.toString() : ''); };
  const active = Object.keys(labels).filter(key => value(key));
  const extra = ['form', 'origin', 'from', 'to'].filter(key => value(key)).length;
  const filterbar = `<form class="filterbar" action="/crm/funil" role="search">${list ? '<input type="hidden" name="view" value="lista">' : ''}${value('retorno') ? `<input type="hidden" name="retorno" value="${h(value('retorno'))}">` : ''}
    <label class="search-field">${icon('search')}<input name="q" type="search" maxlength="120" placeholder="Buscar por nome ou WhatsApp" value="${h(value('q'))}" aria-label="Buscar oportunidades"></label>
    ${list ? `<select name="stage" aria-label="Etapa" data-autosubmit><option value="">Todas as etapas</option>${stageOptions(value('stage'))}</select>` : ''}
    <select name="owner" aria-label="Responsável" data-autosubmit><option value="">Todos os responsáveis</option>${option('none', 'Sem responsável', value('owner'))}${ownerOptions(ownerList, value('owner'))}</select>
    <details class="more-filters"><summary class="button button-ghost">${icon('filter')} Mais filtros${extra ? ` <span class="count">${extra}</span>` : ''}</summary><div class="popover fields">
      <label>Página<select name="form"><option value="">Todas</option>${formList.map(row => option(row.id, row.name, value('form'))).join('')}</select></label>
      <label>Canal<input name="origin" maxlength="250" placeholder="instagram, panfleto…" value="${h(value('origin'))}"></label>
      <div class="pair"><label>Entrada de<input name="from" type="date" value="${h(value('from'))}"></label><label>até<input name="to" type="date" value="${h(value('to'))}"></label></div>
      <button class="button button-primary">Aplicar filtros</button></div></details>
    <button class="sr-only" tabindex="-1">Buscar</button></form>
    ${active.length ? `<div class="active-filters" aria-label="Filtros ativos">${active.map(key => `<a class="filter-chip" href="${h(without(key))}" aria-label="Tirar filtro ${h(labels[key](value(key)))}">${h(labels[key](value(key)))} ${icon('x')}</a>`).join('')}<a class="link-quiet" href="/crm/funil${list ? '?view=lista' : ''}">Limpar tudo</a></div>` : ''}`;
  return layout(list ? 'Lista' : 'Funil', `${pageHead('Funil de vendas', `${rows.length} ${rows.length === 1 ? 'oportunidade' : 'oportunidades'}${active.length ? ' com os filtros' : ''}`, `${list && user.role === 'admin' ? `<a class="button button-ghost desk-only" href="/crm/exportar.csv?${h(base)}" download>${icon('download')} Exportar</a>` : ''}<div class="segmented" aria-label="Visualização"><a href="/crm/funil${base ? '?' + h(base) : ''}"${list ? '' : ' aria-current="page"'}>${icon('kanban')} Quadro</a><a href="/crm/funil?${h(base)}${base ? '&amp;' : ''}view=lista"${list ? ' aria-current="page"' : ''}>${icon('list')} Lista</a></div>`)}
  <div class="workbar">${filterbar}${chips ? `<div class="focus-chips" aria-label="Precisa de atenção">${chips}</div>` : ''}</div>
  ${list ? (rows.length ? table : '<p class="panel empty">Nenhuma oportunidade encontrada.</p>') : board + '<p class="muted small-note hide-touch">Arraste um card para outra coluna para mudar a etapa.</p><p class="drag-status" role="status" aria-live="polite"></p>'}`, user);
}

/** Painel: a primeira tela. O mês em números, o que fazer hoje e o que vem pela frente. */
export type AfterData = { after: Row[]; rewards: Row[]; origin?: string };
export function overview(user: User, data: Overview, alerts: Row[], todayIso: string, people: Named[] = [], settings: Settings = settingDefaultsView, extra: AfterData = { after: [], rewards: [] }) {
  const longDate = new Intl.DateTimeFormat('pt-BR', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' }).format(new Date(todayIso + 'T12:00:00Z'));
  const first = String(user.name).split(/\s+/)[0];
  const delta = data.leads - data.leadsBefore;
  const kpi = statTile;
  const leadRow = (row: Lead, extra: string) => `<li><a class="item-row" href="/crm/oportunidades/${row.id}"><span class="avatar" aria-hidden="true">${h(initials(row.contact_name))}</span>
    <span class="item-main"><strong>${h(row.contact_name)}</strong><small>${extra}</small></span>${stageBadge(row.stage)}</a></li>`;
  const todo = data.followUps.length ? `<ul class="item-list">${data.followUps.map(row => { const message = leadMessages(row, user, settings).find(item => item.key === suggestedKey(row))!; return `<li class="with-action">${leadRow(row, `${String(row.follow_up).slice(0, 10) < todayIso ? '<span class="late-text">Atrasado desde ' + date(row.follow_up) + '</span>' : 'Retorno hoje'} · ${h(row.owner || 'Sem responsável')}`).replace(/^<li>|<\/li>$/g, '')}<a class="wa-mini" href="${message.url}" target="_blank" rel="noopener noreferrer" title="${h(message.label)} no WhatsApp" aria-label="${h(message.label)} no WhatsApp: ${h(row.contact_name)}">${icon('chat')}</a></li>`; }).join('')}</ul>`
    : `<p class="empty-state">${icon('check')} Nenhum retorno pendente. Bom trabalho!</p>`;
  const events = data.nextEvents.length ? `<ul class="item-list">${data.nextEvents.map(row => `<li><a class="item-row" href="/crm/oportunidades/${row.id}"><span class="date-chip${row.stage === 'confirmed' ? '' : ' is-pending'}"><strong>${String(row.event_date).slice(8, 10)}</strong>${h(new Intl.DateTimeFormat('pt-BR', { month: 'short', timeZone: 'UTC' }).format(new Date(row.event_date + 'T12:00:00Z')).replace('.', ''))}</span>
    <span class="item-main"><strong>${h(row.contact_name)}</strong><small>${h(row.event_type || 'Evento')}${row.stage === 'confirmed' ? '' : ' · a confirmar'}</small></span>${row.proposal_cents != null ? `<span class="item-value">${money(row.proposal_cents)}</span>` : ''}</a></li>`).join('')}</ul>`
    : `<p class="empty-state">Nenhum evento marcado daqui para frente.</p>`;
  const goalEvents = Number(settings.goal_events) || 0, goalMoney = (Number(settings.goal_revenue) || 0) * 100;
  const step = (value: number, goal: number) => goal ? Math.min(100, Math.round(value / goal * 20) * 5) : 0;
  const goals = goalEvents || goalMoney ? `<div class="goal">${goalEvents ? `<div class="goal-row"><span>Eventos confirmados</span><strong>${data.events} de ${goalEvents}</strong></div><div class="goal-bar"><span class="w${step(data.events, goalEvents)}"></span></div>` : ''}
    ${goalMoney ? `<div class="goal-row"><span>Valor fechado</span><strong>${money(data.booked)} de ${money(goalMoney)}</strong></div><div class="goal-bar is-money"><span class="w${step(data.booked, goalMoney)}"></span></div>` : ''}</div>` : '';
  const open = Object.entries(stages).filter(([key]) => key !== 'lost');
  const most = Math.max(1, ...open.map(([key]) => data.byStage[key]?.total || 0));
  const pipeline = `<ul class="pipeline">${open.map(([key, label]) => { const item = data.byStage[key] || { total: 0, value: 0 }; return `<li><a href="/crm/funil?stage=${key}&amp;view=lista"><span class="pipe-label">${label}</span><span class="pipe-bar"><span class="pipe-fill pipe-${key} w${Math.round(item.total / most * 20) * 5}"></span></span><span class="pipe-num">${item.total}</span><span class="pipe-value">${item.value ? money(item.value) : ''}</span></a></li>`; }).join('')}</ul>`;
  return layout('Painel', `${pageHead(`Olá, ${h(first)}`, `${h(longDate.charAt(0).toUpperCase() + longDate.slice(1))} · resumo de ${h(monthLabel(data.month).toLowerCase())}`, `<a class="button button-ghost" href="/crm/funil">${icon('kanban')} Abrir funil</a>${opener('novo-evento', 'Novo evento')}`)}
  ${eventModal(user, people, {}, '/crm/agenda')}
  <div class="stats">
    ${kpi('pink', 'users', 'Novos contatos no mês', String(data.leads), delta === 0 ? 'igual ao mês passado' : `${delta > 0 ? '+' : ''}${delta} em relação ao mês passado`, '/crm/funil?view=lista&amp;from=' + data.month + '-01')}
    ${kpi('orange', 'calendar', 'Eventos confirmados no mês', String(data.events), data.booked ? money(data.booked) + ' fechados' : 'nenhum valor fechado ainda', '/crm/agenda')}
    ${kpi('green', 'wallet', 'Recebido no mês', money(data.income), `saldo ${money(data.income - data.expense)} depois das despesas`, '/crm/financeiro')}
    ${kpi('purple', 'clock', 'Falta receber', money(data.due), 'dos eventos confirmados', '/crm/financeiro')}
  </div>
  <div class="dash-grid">
    <section class="panel"><header class="panel-head"><h2>${icon('clock')} Para fazer hoje ${data.late + data.today ? `<span class="count tone-late">${data.late + data.today}</span>` : ''}</h2><a class="link-quiet" href="/crm/funil?view=lista&amp;retorno=atrasado">Ver todos</a></header>${todo}
      ${data.unassigned ? `<a class="panel-foot" href="/crm/funil?owner=none">${icon('userx')} ${data.unassigned} ${data.unassigned === 1 ? 'oportunidade sem responsável' : 'oportunidades sem responsável'}</a>` : ''}</section>
    <section class="panel"><header class="panel-head"><h2>${icon('calendar')} Próximos eventos</h2><a class="link-quiet" href="/crm/agenda">Agenda</a></header>${events}</section>
    <section class="panel"><header class="panel-head"><h2>${icon('star')} Meta do mês e funil</h2>${user.role === 'admin' ? '<a class="link-quiet" href="/crm/configuracoes#metas">Ajustar metas</a>' : ''}</header>${goals}${pipeline}</section>
    <section class="panel"><header class="panel-head"><h2>${icon('star')} Chegaram por último</h2><a class="link-quiet" href="/crm/funil?view=lista">Lista</a></header>${data.latest.length ? `<ul class="item-list">${data.latest.map(row => leadRow(row, `${timestamp(row.created_at)} · ${h(row.link_name || row.form_name || 'Cadastro manual')}`)).join('')}</ul>` : '<p class="empty-state">Ainda não chegou nenhum contato.</p>'}</section>
  </div>
  ${afterPanels(extra, settings)}
  ${birthdayPanel(alerts)}`, user);
}

/** Painel: pedir avaliação depois da festa e entregar prêmios de indicação. */
function afterPanels(extra: AfterData, settings: Settings) {
  const after = extra.after.length ? `<section class="panel" id="posfesta"><header class="panel-head"><h2>${icon('heart')} Pós-festa: pedir avaliação <span class="count">${extra.after.length}</span></h2>${settings.google_review_url ? '' : '<a class="link-quiet" href="/crm/configuracoes#posfesta">Cadastrar link do Google</a>'}</header>
    <ul class="item-list queue">${extra.after.map(row => `<li class="queue-item" data-queue-item><a class="item-row" href="/crm/oportunidades/${row.id}"><span class="avatar" aria-hidden="true">${h(initials(row.contact_name))}</span>
      <span class="item-main"><strong>${h(row.contact_name)}</strong><small>Festa em ${date(row.event_date)}${row.event_type ? ' · ' + h(row.event_type) : ''}</small></span></a>
      <form method="post" action="/crm/oportunidades/${row.id}/posfesta" target="_blank" data-queue-send><button class="button button-whats small">${icon('chat')} Pedir avaliação</button></form>
      <form method="post" action="/crm/oportunidades/${row.id}/posfesta"><input type="hidden" name="skip" value="1"><button class="button button-ghost small" title="Tirar da lista sem enviar">Dispensar</button></form></li>`).join('')}</ul></section>` : '';
  const rewards = extra.rewards.length ? `<section class="panel" id="indicacoes"><header class="panel-head"><h2>${icon('gift')} Prêmios de indicação <span class="count">${extra.rewards.length}</span></h2><small class="muted">${h(settings.referral_reward)}</small></header>
    <ul class="item-list">${extra.rewards.map(row => {
      const text = `Oi, ${String(row.referrer_name).split(/\s+/)[0]}! A festa de ${String(row.contact_name).split(/\s+/)[0]}, que você indicou, foi confirmada 🎉 Obrigado! Você ganhou ${settings.referral_reward}.`;
      return `<li class="queue-item"><a class="item-row" href="/crm/clientes/${row.referrer_id}"><span class="avatar" aria-hidden="true">${h(initials(row.referrer_name))}</span>
      <span class="item-main"><strong>${h(row.referrer_name)}</strong><small>indicou ${h(row.contact_name)} · festa em ${date(row.event_date)}</small></span></a>
      <a class="wa-mini" href="${wa(row.referrer_phone)}?text=${encodeURIComponent(text)}" target="_blank" rel="noopener noreferrer" title="Avisar no WhatsApp" aria-label="Avisar ${h(row.referrer_name)} no WhatsApp">${icon('chat')}</a>
      <form method="post" action="/crm/oportunidades/${row.id}/premio"><input type="hidden" name="back" value="/crm#indicacoes"><button class="button button-ghost small">${icon('check')} Prêmio entregue</button></form></li>`;
    }).join('')}</ul></section>` : '';
  return after || rewards ? `<div class="dash-grid after-grid">${after}${rewards}</div>` : '';
}

/** Mensagens prontas do WhatsApp (Configurações > Mensagens), já com os dados do cliente. */
export type MessageExtras = { link?: string; pix?: string; referral?: string };
export const leadMessages = (row: Lead, user: User, settings: Settings, extras: MessageExtras = {}) => {
  const total = row.proposal_cents == null ? null : Number(row.proposal_cents);
  const values: Record<string, string> = {
    cliente: String(row.contact_name || '').split(/\s+/)[0], atendente: String(row.owner || user.name).split(/\s+/)[0],
    data: row.event_date ? date(row.event_date) : 'a data da festa', valor: total == null ? 'valor a combinar' : money(total),
    sinal: total == null ? 'a combinar' : money(Math.round(total * Number(settings.deposit_percent) / 100)),
    link: extras.link || '', pix: extras.pix || settings.pix_key || '', avaliacao: settings.google_review_url || '',
    indicacao: extras.referral || '', premio: settings.referral_reward
  };
  const all: [string, string, keyof Settings][] = [['first', 'Primeiro contato', 'msg_first'], ['followup', 'Retorno', 'msg_followup'], ['proposal', 'Enviar proposta', 'msg_proposal'],
    ['deposit', 'Cobrar o sinal', 'msg_deposit'], ['confirmed', 'Festa confirmada', 'msg_confirmed'], ['after', 'Pós-festa (avaliação)', 'msg_after'], ['referral', 'Indicação', 'msg_referral']];
  return all.map(([key, label, setting]) => ({ key, label, url: wa(row.phone) + '?text=' + encodeURIComponent(fillMessage(settings[setting], values)) }));
};
/** Mensagem sugerida para a etapa em que o cliente está. */
const suggestedKey = (row: Lead) => row.stage === 'new' ? 'first' : row.stage === 'confirmed' ? (String(row.event_date) < todayIso() ? 'after' : 'confirmed') : row.stage === 'proposal' || row.stage === 'negotiation' ? 'followup' : 'first';
const whatsMenu = (row: Lead, user: User, settings: Settings, extras: MessageExtras = {}) => {
  const list = leadMessages(row, user, settings, extras);
  const best = list.find(item => item.key === suggestedKey(row))!;
  return `<div class="split-button"><a class="button button-whats" href="${best.url}" target="_blank" rel="noopener noreferrer">${icon('chat')} ${h(best.label)}</a><details class="more-filters whats-menu"><summary class="button button-whats" aria-label="Outras mensagens">▾</summary><div class="popover menu-list">
    <p class="menu-title">Mensagens prontas</p>${list.map(item => `<a href="${item.url}" target="_blank" rel="noopener noreferrer">${icon('chat')} ${h(item.label)}</a>`).join('')}
    ${user.role === 'admin' ? '<a class="menu-edit" href="/crm/configuracoes#mensagens">Editar mensagens</a>' : ''}</div></details></div>`;
};

export async function detail(user: User, row: Lead, values?: Fields, error?: string, extras: MessageExtras = {}) {
  const ownerList = user.role === 'admin' ? await owners() : [];
  const settings = await getSettings();
  // Link da proposta (aceite) e Pix do sinal entram nas mensagens prontas e no card "Proposta".
  const token = await ensureProposalToken(Number(row.id));
  const proposalLink = absolute('/proposta/' + token);
  const pix = depositPix(row, settings);
  const referralCode = row.contact_id ? await ensureReferralCode(Number(row.contact_id)) : '';
  extras = { link: proposalLink, pix, referral: referralCode ? absolute('/i/' + referralCode) : '', ...extras };
  const referrer = row.referred_by ? await db.get('SELECT id, name FROM contacts WHERE id=?', row.referred_by) : undefined;
  const referralFact = referrer ? `<dt>Indicação</dt><dd>Indicado por <a href="/crm/clientes/${referrer.id}">${h(referrer.name)}</a>${row.referral_rewarded_at ? ` · prêmio entregue em ${timestamp(row.referral_rewarded_at).slice(0, 10)}` : row.stage === 'confirmed' ? ` <form class="inline-form" method="post" action="/crm/oportunidades/${row.id}/premio"><input type="hidden" name="back" value="/crm/oportunidades/${row.id}"><button class="button button-ghost small">${icon('gift')} Marcar prêmio entregue</button></form>` : ' · prêmio quando a festa for confirmada'}</dd>` : '';
  const afterFact = row.after_done_at ? `<dt>Pós-festa</dt><dd>Pedido de avaliação em ${timestamp(row.after_done_at).slice(0, 10)}</dd>` : '';
  const form: Record<string, unknown> = values || {
    ...row, owner: row.owner_id, proposal: row.proposal_cents == null ? '' : (Number(row.proposal_cents) / 100).toFixed(2).replace('.', ',')
  };
  const campaign = Object.entries(json<Record<string, string>>(row.campaign, {})).map(([key, item]) => `<dt>${h(campaignLabels[key] || key)}</dt><dd>${h(item)}</dd>`).join('');
  const answers = json<{ label: string; value: string }[]>(row.answers, []).map(item => `<dt>${h(item.label)}</dt><dd class="preserve">${h(item.value)}</dd>`).join('');
  const entries = await entriesOf(Number(row.id));
  const history = await db.all('SELECT h.*, u.name FROM history h LEFT JOIN users u ON u.id=h.user_id WHERE h.opportunity_id=? ORDER BY h.id DESC', row.id);
  const origin = row.origin === '/' ? 'Site (página inicial)' : 'Página ' + row.origin;
  // Cadastro promocional: crianças cadastradas neste envio, autorização de ofertas e situação do WhatsApp.
  const signupFacts = row.form_kind === 'signup' ? await (async () => {
    const [kids, consent] = await Promise.all([
      db.all('SELECT name, birth_date FROM birthdays WHERE opportunity_id=? ORDER BY birth_date', row.id),
      db.get("SELECT created_at, text_version, revoked_at FROM consents WHERE opportunity_id=? AND purpose='marketing_whatsapp'", row.id)
    ]);
    const status = String(row.whatsapp_status || 'unverified') as keyof typeof whatsappStatus;
    return `<dt>Crianças</dt><dd>${kids.length ? kids.map(kid => `${h(kid.name)} · ${date(kid.birth_date)}`).join('<br>') : 'Nenhuma'}</dd>
      <dt>Ofertas</dt><dd>${consent ? `${consent.revoked_at ? 'Autorização retirada' : 'Autorizou'} em ${timestamp(consent.created_at)} · versão ${h(consent.text_version)}` : 'Sem autorização'}</dd>
      <dt>WhatsApp</dt><dd><span class="wa-status wa-${status}">${whatsappStatus[status]}</span> · <a href="/crm/clientes/${row.contact_id}#whatsapp">confirmar na ficha</a></dd>`;
  })() : '';
  const editable = canEdit(user, row);
  const historyItem = (item: Row) => `<li><small>${timestamp(item.created_at)} · ${h(item.name || 'Formulário do site')}</small><p class="preserve">${h(item.detail)}</p></li>`;
  const stage = String(form.stage);
  const editor = `<form class="card fields sticky lead-editor" method="post" action="/crm/oportunidades/${row.id}"><h2>Atualizar atendimento</h2>
  <input type="hidden" name="version" value="${h(form.version)}">
  <label>Etapa<select name="stage" data-stage-select>${stageOptions(form.stage)}</select></label>
  <label class="check when-confirmed${stage === 'confirmed' ? '' : ' is-hidden'}"><input type="checkbox" name="availability" value="1"${checked(form.availability === '1')}> Verifiquei que a data está livre</label>
  <label class="when-lost${stage === 'lost' ? '' : ' is-hidden'}">Motivo da perda<input name="lost_reason" maxlength="500" placeholder="Ex.: fechou com outra empresa" value="${h(form.lost_reason)}"></label>
  <div class="field-pair"><label>Data do evento<input type="date" name="event_date" value="${h(form.event_date)}"></label>
  <label>Próximo retorno<input type="date" name="follow_up" value="${h(form.follow_up)}"></label></div>
  <label>Endereço da festa <span class="optional">(rua e bairro em ${h(brand.serviceArea)})</span><input name="city" maxlength="100" value="${h(form.city)}"></label>
  <div class="field-pair"><label>Valor (R$)<input name="proposal" inputmode="decimal" maxlength="12" value="${h(form.proposal)}" placeholder="1.200,50"></label>
  ${user.role === 'admin' ? `<label>Responsável<select name="owner"><option value="">Ninguém</option>${ownerOptions(ownerList, form.owner)}</select></label>` : `<p class="muted">Responsável: ${h(row.owner || user.name)}</p>`}</div>
  <label>Anotação<textarea name="annotation" maxlength="1500" rows="2" placeholder="O que foi combinado com o cliente?">${h(form.annotation)}</textarea></label>
  <details class="more"${form.proposal_notes ? ' open' : ''}><summary>Mais opções</summary><div class="fields">
    <label>Itens desta proposta <span class="optional">(vazio usa o modelo padrão)</span><textarea name="proposal_notes" rows="3" maxlength="2000">${h(form.proposal_notes)}</textarea></label>
    <label class="check"><input type="checkbox" name="image_consent" value="1"${checked(values ? values.image_consent === '1' : row.image_consent)}> Cliente autorizou o uso de imagem</label></div></details>
  <button class="button button-primary button-block">Salvar</button></form>`;
  return layout('Oportunidade', `${pageHead(h(row.contact_name), `${stageBadge(row.stage)} <span>${row.form_kind === 'signup' ? 'Cadastro promocional' : date(row.event_date)}</span>${row.follow_up && !['confirmed', 'lost'].includes(row.stage) ? ` · <span>Retorno em ${date(row.follow_up)}</span>` : ''}`,
    `<details class="more-filters doc-menu"><summary class="button button-ghost">${icon('download')} Documentos</summary><div class="popover menu-list"><p class="menu-title">PDFs deste evento</p>
      <a href="/crm/oportunidades/${row.id}/proposta.pdf" download>${icon('download')} Proposta</a><a href="/crm/oportunidades/${row.id}/contrato.pdf" download>${icon('download')} Contrato</a>${entries.some(item => item.kind === 'in') ? `<a href="/crm/oportunidades/${row.id}/recibo.pdf" download>${icon('download')} Recibo dos pagamentos</a>` : ''}<a href="/crm/oportunidades/${row.id}/termo-imagem.pdf" download>${icon('download')} Termo de uso de imagem</a></div></details>${whatsMenu(row, user, settings, extras)}`, ['/crm/funil', 'Funil'])}${alert(error)}
  <div class="detail-grid"><div class="stack">
    <section class="card"><h2>Contato e evento</h2><dl class="facts"><dt>WhatsApp</dt><dd><a href="${wa(row.phone)}" target="_blank" rel="noopener noreferrer">${h(phoneLabel(row.phone))}</a>${row.contact_id ? ` · <a href="/crm/clientes/${row.contact_id}">ficha do cliente</a>` : ''}</dd>${signupFacts || `<dt>Evento</dt><dd>${h(row.event_type || 'Tipo a definir')} · ${date(row.event_date)}${row.city ? ' · ' + h(row.city) : ''}</dd>`}${editable ? '' : `<dt>Responsável</dt><dd>${h(row.owner || 'Sem responsável')}</dd><dt>Proposta</dt><dd>${money(row.proposal_cents)}</dd>`}${row.lost_reason ? `<dt>Motivo da perda</dt><dd>${h(row.lost_reason)}</dd>` : ''}${row.notes ? `<dt>Observações</dt><dd class="preserve">${h(row.notes)}</dd>` : ''}<dt>Uso de imagem</dt><dd>${row.image_consent ? `Autorizado${row.image_consent_at ? ' em ' + timestamp(row.image_consent_at).slice(0, 10) : ''}` : 'Não autorizado'} · <a href="/crm/oportunidades/${row.id}/termo-imagem.pdf" download>termo em PDF</a></dd><dt>Origem</dt><dd>${h(row.link_name ? 'Link ' + row.link_name : origin)}${row.form_name && row.origin !== '/' ? '' : row.form_name ? ' · ' + h(row.form_name) : ''}${campaign ? ` <details class="tech inline"><summary>UTM</summary><dl>${campaign}</dl></details>` : ''}</dd>${referralFact}${afterFact}</dl></section>
    <section class="card proposal-status" id="proposta"><div class="card-title"><h2>${icon('send')} Proposta para o cliente</h2>${row.accepted_at ? `<span class="tag tag-ok">${icon('check')} Aceita em ${timestamp(row.accepted_at)}</span>` : '<span class="tag">Ainda não aceita</span>'}</div>
      <p class="muted small-note">Mande o link pelo WhatsApp (mensagem "Enviar proposta"). O cliente vê a proposta, aceita com um toque${pix ? ' e paga o sinal pelo Pix' : ''}. Se a data estiver livre, o evento vai sozinho para Evento confirmado.</p>
      <div class="copy-row"><input readonly value="${h(proposalLink)}" aria-label="Link da proposta" data-copy-source><button class="button button-ghost small" type="button" data-copy>Copiar link</button><a class="button button-ghost small" href="${h(proposalLink)}" target="_blank" rel="noopener">${icon('external')} Ver</a></div>
      ${pix ? `<p class="muted small-note">Sinal: <strong>${money(depositOf(row, settings))}</strong> (${h(settings.deposit_percent)}% do valor). Quando o Pix cair, lance o recebimento no Financeiro abaixo.</p>` : user.role === 'admin' ? '<p class="muted small-note">Para o cliente pagar o sinal por Pix na proposta, cadastre a chave em <a href="/crm/configuracoes#pix">Configurações</a>.</p>' : ''}
      ${row.accepted_at ? `<p class="muted small-note">Comprovante do aceite: ${timestamp(row.accepted_at)} · IP ${h(row.accepted_ip || '—')} · ${h(String(row.accepted_agent || '').slice(0, 80))}</p>` : ''}</section>
    ${row.form_kind === 'signup' ? '' : sheetCard(user, row, settings, editable)}
    ${financeCard(user, row, entries)}
    ${answers ? `<section class="card"><h2>Respostas da página</h2><dl>${answers}</dl></section>` : ''}
    <section class="card"><h2>Histórico</h2><ol class="timeline">${history.slice(0, 5).map(historyItem).join('')}</ol>${history.length > 5 ? `<details class="more"><summary>Ver mais ${history.length - 5}</summary><ol class="timeline">${history.slice(5).map(historyItem).join('')}</ol></details>` : ''}</section></div>
  ${editable ? editor : '<p class="card">Somente o responsável e os administradores podem editar esta oportunidade.</p>'}</div>
  ${user.role === 'admin' ? dangerZone(`/crm/oportunidades/${row.id}/excluir`, 'Excluir esta oportunidade', 'Apaga a oportunidade, as respostas e o histórico. A ficha do cliente continua. Lançamentos de dinheiro ligados a ela ficam no Financeiro, sem o vínculo.') : ''}`, user);
}

const todayIso = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date());

/** Ficha da equipe na oportunidade: horários, monitores, endereço com mapa e checklist. */
function sheetCard(user: User, row: Lead, settings: Settings, editable: boolean) {
  const items = checklistItems(settings);
  const marked = checkedItems(row.checklist);
  const done = items.filter(item => marked[item]).length;
  const map = mapUrl(row.city);
  const place = row.city ? `<a href="${h(map)}" target="_blank" rel="noopener noreferrer">${icon('pin')} ${h(row.city)}</a> <span class="muted">· abrir no mapa</span>` : '<span class="muted">Informe o endereço da festa em "Atualizar atendimento".</span>';
  const head = `<div class="card-title"><h2>${icon('truck')} Ficha da equipe</h2><span class="tag${items.length && done === items.length ? ' tag-ok' : ''}">Checklist ${done}/${items.length}</span></div>`;
  if (!editable) return `<section class="card sheet-card" id="ficha">${head}<dl class="facts"><dt>Endereço</dt><dd>${place}</dd><dt>Chegada</dt><dd>${h(row.setup_time || 'A combinar')}</dd><dt>Início</dt><dd>${h(row.start_time || 'A combinar')}</dd><dt>Monitores</dt><dd>${h(row.crew || '—')}</dd></dl></section>`;
  return `<section class="card sheet-card" id="ficha">${head}
    <p class="sheet-place">${place}</p>
    <form class="fields" method="post" action="/crm/oportunidades/${row.id}/ficha" data-dirty-watch>
      <div class="field-trio"><label>Chegada da equipe<input type="time" name="setup_time" value="${h(row.setup_time)}"></label>
      <label>Início da festa<input type="time" name="start_time" value="${h(row.start_time)}"></label>
      <label>Monitores<input name="crew" maxlength="200" placeholder="Ex.: Matheus e Ana" value="${h(row.crew)}"></label></div>
      ${items.length ? `<fieldset class="checklist"><legend>Checklist do evento</legend>${items.map((item, index) => `<label class="check"><input type="checkbox" name="check_${index}" value="1"${checked(marked[item])}> ${h(item)}</label>`).join('')}</fieldset>` : ''}
      <div class="modal-actions">${row.event_date ? `<a class="button button-ghost small" href="/crm/ficha?dia=${h(String(row.event_date).slice(0, 10))}">${icon('list')} Ficha do dia</a>` : ''}<button class="button button-primary small">${icon('check')} Salvar ficha</button></div>
    </form>${user.role === 'admin' ? '<p class="muted small-note"><a href="/crm/configuracoes#ficha">Editar itens do checklist</a></p>' : ''}</section>`;
}

/** Ficha do dia: todos os eventos confirmados da data, prontos para a equipe (e para imprimir). */
export function daySheetPage(user: User, day: string, rows: Row[], settings: Settings) {
  const items = checklistItems(settings);
  const shift = (delta: number) => new Date(Date.parse(day + 'T12:00:00Z') + delta * 86_400_000).toISOString().slice(0, 10);
  const weekday = new Intl.DateTimeFormat('pt-BR', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' }).format(new Date(day + 'T12:00:00Z'));
  const actions = `<form class="day-picker" method="get" action="/crm/ficha"><a class="button button-ghost small" href="/crm/ficha?dia=${shift(-1)}" aria-label="Dia anterior">‹</a><input type="date" name="dia" value="${h(day)}" data-autosubmit aria-label="Escolher o dia"><a class="button button-ghost small" href="/crm/ficha?dia=${shift(1)}" aria-label="Próximo dia">›</a></form><button class="button button-ghost" type="button" data-print>${icon('download')} Imprimir</button>`;
  const cards = rows.map(row => {
    const marked = checkedItems(row.checklist);
    return `<article class="card day-sheet"><header class="card-title"><h2><a href="/crm/oportunidades/${row.id}#ficha">${h(row.contact_name)}</a></h2><span class="tag">${h(row.event_type || 'Evento')}</span></header>
      <dl class="facts"><dt>Horário</dt><dd>${row.setup_time ? 'Chegada ' + h(row.setup_time) : 'Chegada a combinar'}${row.start_time ? ' · início ' + h(row.start_time) : ''}</dd>
      <dt>Endereço</dt><dd>${row.city ? `<a href="${h(mapUrl(row.city))}" target="_blank" rel="noopener noreferrer">${icon('pin')} ${h(row.city)}</a>` : 'Não informado'}</dd>
      <dt>Contato</dt><dd><a href="${wa(row.phone)}" target="_blank" rel="noopener noreferrer">${h(phoneLabel(row.phone))}</a></dd>
      <dt>Monitores</dt><dd>${h(row.crew || '—')}</dd><dt>Responsável</dt><dd>${h(row.owner || '—')}</dd>
      ${row.notes ? `<dt>Observações</dt><dd class="preserve">${h(row.notes)}</dd>` : ''}</dl>
      ${items.length ? `<ul class="check-print">${items.map(item => `<li class="${marked[item] ? 'is-done' : ''}">${marked[item] ? icon('check') : '<span class="box"></span>'} ${h(item)}</li>`).join('')}</ul>` : ''}</article>`;
  }).join('');
  return layout('Ficha do dia', `${pageHead('Ficha do dia', h(weekday.charAt(0).toUpperCase() + weekday.slice(1)) + ` · ${rows.length} evento${rows.length === 1 ? '' : 's'} confirmado${rows.length === 1 ? '' : 's'}`, actions, ['/crm/agenda', 'Agenda'])}
    ${rows.length ? `<div class="day-sheets">${cards}</div>` : '<p class="card empty">Nenhum evento confirmado neste dia. Use as setas para ver outro dia.</p>'}`, user);
}

/** Formulário de lançamento (recebimento ou despesa). */
function entryForm(action: string, values: Record<string, string> = {}, error?: FieldIssue, inModal = false) {
  const kind = values.kind || 'in';
  values = { ...values, category: values.category || (kind === 'out' ? expenseCategories[0] : incomeCategories[0]) };
  return `<form class="fields entry-form" method="post" action="${action}" data-entry-form>
    ${error ? alert(error.message) : ''}
    <fieldset class="choice-cards kind-toggle"><legend>Tipo</legend>
      <label class="choice-card is-in"><input type="radio" name="kind" value="in"${kind === 'in' ? ' checked' : ''}><span><strong>+ Recebimento</strong><small>Dinheiro que entrou</small></span></label>
      <label class="choice-card is-out"><input type="radio" name="kind" value="out"${kind === 'out' ? ' checked' : ''}><span><strong>− Despesa</strong><small>Dinheiro que saiu</small></span></label></fieldset>
    <div class="pair"><label>Valor (R$)<span class="money-input"><span>R$</span><input name="amount" inputmode="decimal" maxlength="14" required placeholder="300,00" value="${h(values.amount)}"${invalid(error, 'amount')}></span></label>
    <label>Data<input name="paid_on" type="date" required value="${h(values.paid_on || todayIso())}"${invalid(error, 'paid_on')}></label></div>
    <div class="pair"><label>Categoria<select name="category"><optgroup label="Recebimento" data-kind="in">${incomeCategories.map(item => option(item, item, values.category)).join('')}</optgroup><optgroup label="Despesa" data-kind="out">${expenseCategories.map(item => option(item, item, values.category)).join('')}</optgroup></select></label>
    <label>Forma de pagamento<select name="method"><option value="">Não informar</option>${methods.map(item => option(item, item, values.method)).join('')}</select></label></div>
    <label>Descrição <span class="optional">(opcional)</span><input name="description" maxlength="300" placeholder="Ex.: sinal pago no Pix" value="${h(values.description)}"${invalid(error, 'description')}></label>
    <div class="modal-actions">${inModal ? '<a class="button button-ghost" href="#" data-close>Cancelar</a>' : ''}<button class="button button-primary">${icon('check')} Salvar lançamento</button></div></form>`;
}

const entryRows = (entries: Row[], user: User, back: string, showEvent = false) => entries.length ? `<ul class="ledger">${entries.map(item => `<li class="${item.kind === 'in' ? 'is-in' : 'is-out'}">
    <span class="ledger-date">${date(item.paid_on)}</span>
    <span class="ledger-main"><strong>${h(item.category)}</strong>${showEvent && item.contact_name ? ` · <a href="/crm/oportunidades/${item.opportunity_id}">${h(item.contact_name)}</a>` : ''}<small>${[item.method, item.description].filter(Boolean).map(h).join(' · ')}</small></span>
    <span class="ledger-value">${item.kind === 'in' ? '+' : '−'} ${money(item.amount_cents)}</span>
    ${user.role === 'admin' || Number(item.user_id) === user.id ? `<form method="post" action="/crm/financeiro/apagar"><input type="hidden" name="id" value="${h(item.id)}"><input type="hidden" name="back" value="${h(back)}"><button class="icon-button small" title="Apagar lançamento" aria-label="Apagar lançamento">×</button></form>` : ''}
  </li>`).join('')}</ul>` : '<p class="muted">Nenhum lançamento ainda.</p>';

/** Card Financeiro na ficha: valor combinado, recebido, saldo e lançamentos. */
function financeCard(user: User, row: Lead, entries: Row[]) {
  const received = entries.filter(item => item.kind === 'in').reduce((sum, item) => sum + Number(item.amount_cents), 0);
  const spent = entries.filter(item => item.kind === 'out').reduce((sum, item) => sum + Number(item.amount_cents), 0);
  const total = row.proposal_cents == null ? null : Number(row.proposal_cents);
  const due = total == null ? null : Math.max(total - received, 0);
  const path = `/crm/oportunidades/${row.id}`;
  const editable = canEdit(user, row);
  return `<section class="card finance-card" id="financeiro"><div class="card-title"><h2>${icon('wallet')} Financeiro</h2>${editable ? opener('lancar-evento', 'Lançar', 'button button-ghost small') : ''}</div>
    <div class="money-row"><div><small>Valor combinado</small><strong>${total == null ? '—' : money(total)}</strong></div>
      <div class="ok"><small>Recebido</small><strong>${money(received)}</strong></div>
      <div class="${due ? 'warn' : 'ok'}"><small>Falta receber</small><strong>${due == null ? '—' : money(due)}</strong></div>
</div>
    ${received ? `<p class="small-note"><a href="${path}/recibo.pdf" download>${icon('download')} Recibo dos pagamentos (PDF)</a></p>` : ''}
    ${spent ? `<p class="muted small-note">Despesas do evento: <strong>${money(spent)}</strong> · Lucro até agora: <strong>${money(received - spent)}</strong></p>` : ''}
    ${total == null ? '<p class="muted small-note">Informe o valor da proposta para ver quanto falta receber.</p>' : ''}
    ${entryRows(entries, user, path + '#financeiro')}
    ${editable ? modal('lancar-evento', 'Lançar no evento', entryForm(path + '/financeiro', {}, undefined, true), false, `Recebimento ou despesa do evento de ${h(row.contact_name)}.`) : ''}
  </section>`;
}

/** Tela Financeiro: resumo do mês, a receber e lançamentos. */
export function financePage(user: User, month: string, data: Awaited<ReturnType<typeof financeMonth>>, message = '', values?: Record<string, string>, error?: FieldIssue) {
  const balance = data.income - data.expense;
  const base = '/crm/financeiro?mes=';
  const today = todayIso();
  return layout('Financeiro', `${pageHead('Financeiro', 'Recebimentos, despesas e o que falta receber dos eventos confirmados.', user.role === 'admin' ? `<a class="button button-ghost" href="/crm/financeiro/fechamento.pdf?mes=${month}" download>${icon('download')} Fechamento do mês</a><a class="button button-ghost desk-only" href="/crm/financeiro/exportar.csv?mes=${month}" download>${icon('download')} Planilha</a>${opener('lancar', 'Novo lançamento')}` : '')}
  ${message ? `<p class="notice" role="status">${h(message)}</p>` : ''}
  ${user.role === 'admin' ? modal('lancar', 'Novo lançamento', entryForm('/crm/financeiro', values || { kind: 'out', paid_on: month === today.slice(0, 7) ? today : month + '-01' }, error, true), Boolean(error), 'Para gastos ou entradas que não são de um evento (manutenção, marketing…). Pagamento de cliente se lança na ficha do evento.') : ''}
  <div class="cal-head month-nav"><a class="button button-ghost small" href="${base + shiftMonth(month, -1)}" aria-label="Mês anterior">‹</a><h2>${h(monthLabel(month))}</h2><a class="button button-ghost small" href="${base + shiftMonth(month, 1)}" aria-label="Próximo mês">›</a>${month !== today.slice(0, 7) ? '<a class="button button-ghost small" href="/crm/financeiro">Mês atual</a>' : ''}</div>
  <div class="stats">
    ${statTile('green', 'wallet', 'Recebido no mês', money(data.income))}
    ${statTile('pink', 'trend', 'Despesas no mês', money(data.expense))}
    ${statTile('sky', 'check', 'Saldo do mês', money(balance), '', '', balance < 0 ? 'negative' : '')}
    ${statTile('purple', 'clock', 'Falta receber', money(data.due), 'de todos os eventos confirmados')}
  </div>
  <div class="split"><div class="stack">
    <section class="card"><h2>A receber</h2>${data.open.length ? `<ul class="ledger receivable">${data.open.map(row => `<li class="${String(row.event_date) < today ? 'late' : ''}">
      <span class="ledger-date">${date(row.event_date)}</span>
      <span class="ledger-main"><a class="strong-link" href="/crm/oportunidades/${row.id}#financeiro">${h(row.contact_name)}</a><small>${h(row.event_type || 'Evento')}${row.city ? ' · ' + h(row.city) : ''} · recebido ${money(row.received)} de ${money(row.proposal_cents)}</small></span>
      <span class="ledger-value">${money(row.due)}</span></li>`).join('')}</ul>` : '<p class="muted">Nenhum valor pendente nos eventos confirmados.</p>'}</section>
    <section class="card"><h2>Lançamentos do mês</h2>${entryRows(data.entries, user, base + month, true)}</section>
  </div><div class="stack">
    ${data.byCategory.length ? `<section class="card"><h2>Por categoria</h2><dl class="category-list">${data.byCategory.map(item => `<dt>${h(item.category)}</dt><dd class="${item.kind === 'in' ? 'pos' : 'neg'}">${item.kind === 'in' ? '+' : '−'} ${money(item.total)}</dd>`).join('')}</dl></section>` : ''}
  </div></div>`, user);
}

const whenLabel = (days: number) => days === 0 ? 'Hoje' : days === 1 ? 'Amanhã' : `Em ${days} dias`;
const birthdayWhats = (phone: unknown, contactName: string, item: { name: string; days: number; next: string; age: number }) =>
  `${wa(phone)}?text=${encodeURIComponent(birthdayMessage(contactName, item.name, item.days, item.next, item.age))}`;

function upcomingList(items: UpcomingBirthday[]) {
  return items.length ? `<ul class="ledger birthdays">${items.map(item => `<li class="${item.days <= 7 ? 'soon' : ''}">
    <span class="bday-badge"><strong>${item.next.slice(8, 10)}/${item.next.slice(5, 7)}</strong>${whenLabel(item.days)}</span>
    <span class="ledger-main"><strong>${h(item.name)}${item.age > 0 && item.age < 18 ? ` · faz ${item.age} ${item.age === 1 ? 'ano' : 'anos'}` : ''}</strong><small><a href="/crm/clientes/${item.contact_id}">${h(item.contact_name)}</a></small></span>
    <a class="button button-whats small" href="${birthdayWhats(item.phone, String(item.contact_name), { name: String(item.name), days: item.days, next: item.next, age: item.age })}" target="_blank" rel="noopener noreferrer" aria-label="Mandar mensagem no WhatsApp">${icon('chat')}<span class="btn-label"> Mensagem</span></a></li>`).join('')}</ul>`
    : '<p class="muted">Nenhum aniversário nos próximos 60 dias.</p>';
}

/** Tela Clientes: a base de clientes e os aniversários chegando. "Novo cliente" abre numa janela. */
export function clientsPage(user: User, rows: Row[], upcoming: UpcomingBirthday[], q: string, values?: Record<string, string>, error?: FieldIssue) {
  const createForm = `<form class="fields" method="post" action="/crm/clientes/novo">${error ? alert(error.message) : ''}${clientFields(values || {}, error)}
    <div class="modal-actions"><a class="button button-ghost" href="#" data-close>Cancelar</a><button class="button button-primary">Salvar cliente</button></div></form>`;
  return layout('Clientes', `${pageHead('Clientes', `${rows.length} ${rows.length === 1 ? 'cliente' : 'clientes'}${q ? ' encontrados' : ''}. Quem já pediu orçamento, fez festa ou se cadastrou.`, opener('novo-cliente', 'Novo cliente'))}
  ${modal('novo-cliente', 'Novo cliente', createForm, Boolean(error), 'Para quem chegou por indicação ou telefone. Depois dá para cadastrar os aniversários na ficha.')}
  <div class="split clients-split"><section class="panel">
    <header class="panel-head"><form class="filterbar compact" method="get" action="/crm/clientes" role="search"><label class="search-field">${icon('search')}<input name="q" type="search" maxlength="80" placeholder="Buscar por nome, WhatsApp ou aniversariante" value="${h(q)}" aria-label="Buscar clientes"></label><button class="button button-ghost">Buscar</button>${q ? '<a class="link-quiet" href="/crm/clientes">Limpar</a>' : ''}</form></header>
    <ul class="rows">${rows.length ? rows.map(row => `<li class="row client-row">
      <span class="avatar" aria-hidden="true">${h(initials(row.name))}</span>
      <div class="row-main"><a class="strong-link" href="/crm/clientes/${row.id}">${h(row.name)}</a><span class="muted">${h(phoneLabel(row.phone))}${row.whatsapp_status === 'verified' ? ' <span class="wa-status wa-verified" title="WhatsApp verificado">✓ verificado</span>' : row.whatsapp_status === 'pending' ? ' <span class="wa-status wa-pending">aguardando</span>' : ''}${row.marketing ? ' <span class="tag">ofertas</span>' : ''}${row.birthdays ? ` · 🎂 ${h(row.birthdays)}` : ''}</span></div>
      <span class="row-stat"><strong>${row.events}</strong> ${Number(row.events) === 1 ? 'festa' : 'festas'}</span>
      <span class="row-stat">${Number(row.paid) ? money(row.paid) : '—'}</span>${user.role === 'admin' ? trashButton(`/crm/clientes/${row.id}/excluir`, row.name, `/crm/clientes/${row.id}`) : ''}</li>`).join('') : '<li class="row"><span class="muted">Nenhum cliente encontrado.</span></li>'}</ul></section>
    <section class="panel"><header class="panel-head"><h2>${icon('gift')} Aniversários chegando</h2></header><div class="panel-body">${upcomingList(upcoming)}<p class="muted small-note">Os avisos aparecem no Painel e no celular: crianças com 60, 40 e 30 dias de antecedência (e lembrete 7 dias antes e no dia) e responsáveis 30 dias antes.</p></div></section>
  </div>`, user);
}

function clientFields(values: Record<string, unknown>, error?: FieldIssue) {
  return `<label>Nome<input name="name" required maxlength="120" value="${h(values.name)}"${invalid(error, 'name')}></label>
    <div class="pair"><label>WhatsApp com DDD<input name="phone" inputmode="tel" required maxlength="25" value="${h(values.phone ? phoneLabel(values.phone) : '')}"${invalid(error, 'phone')}></label>
    <label>E-mail <span class="optional">(opcional)</span><input name="email" type="email" maxlength="254" value="${h(values.email)}"${invalid(error, 'email')}></label></div>
    <label>Data de nascimento do responsável <span class="optional">(opcional)</span><input name="birth_date" type="date" min="1920-01-01" value="${h(values.birth_date ? String(values.birth_date).slice(0, 10) : '')}"${invalid(error, 'birth_date')}></label>
    <label>Observações <span class="optional">(preferências, como conheceu…)</span><textarea name="notes" rows="3" maxlength="1500">${h(values.notes)}</textarea></label>`;
}

export function newClientPage(user: User, values: Record<string, string> = {}, error?: FieldIssue) {
  return layout('Novo cliente', `${pageHead('Novo cliente', 'Para quem chegou por indicação ou telefone. Depois dá para cadastrar os aniversários.', '', ['/crm/clientes', 'Clientes'])}
  <section class="panel narrow-card"><div class="panel-body"><form class="fields" method="post" action="/crm/clientes/novo">${error ? alert(error.message) : ''}${clientFields(values, error)}<div class="modal-actions"><a class="button button-ghost" href="/crm/clientes">Cancelar</a><button class="button button-primary">Salvar cliente</button></div></form></div></section>`, user);
}

/** Ficha do cliente: dados, aniversários, festas e pagamentos. */
export function clientPage(user: User, data: NonNullable<Awaited<ReturnType<typeof getClient>>>, message = '', error?: FieldIssue, values?: Record<string, string>) {
  const { contact, birthdays, leads, paid, consents, guardian, referral } = data;
  const referralLink = absolute('/i/' + referral.code);
  const referralText = `Oi, ${String(contact.name).split(/\s+/)[0]}! Indique a Anima Kids Festa para os amigos com este link: ${referralLink}`;
  const referralCard = `<section class="card" id="indicacao"><h2>${icon('gift')} Indicação</h2>
    <p class="muted small-note">Quem pedir orçamento por este link fica marcado como indicação deste cliente. Quando a festa fechar, o Painel lembra de entregar o prêmio.</p>
    <div class="copy-row"><input readonly value="${h(referralLink)}" aria-label="Link de indicação" data-copy-source><button class="button button-ghost small" type="button" data-copy>Copiar link</button><a class="button button-whats small" href="${wa(contact.phone)}?text=${encodeURIComponent(referralText)}" target="_blank" rel="noopener noreferrer">${icon('chat')} Enviar</a></div>
    <p class="small-note">${referral.total ? `Indicou <strong>${referral.total}</strong> ${referral.total === 1 ? 'pessoa' : 'pessoas'} · ${referral.closed} ${referral.closed === 1 ? 'festa fechada' : 'festas fechadas'} · ${referral.rewarded} ${referral.rewarded === 1 ? 'prêmio entregue' : 'prêmios entregues'}` : 'Ainda não indicou ninguém.'}</p></section>`;
  const status = (String(contact.whatsapp_status || 'unverified')) as keyof typeof whatsappStatus;
  const active = consents.find(item => !item.revoked_at);
  const whatsappForm = (value: string, label: string, tone = 'button-ghost') => `<form method="post" action="${`/crm/clientes/${contact.id}/whatsapp`}"><input type="hidden" name="status" value="${value}"><button class="button ${tone} small">${label}</button></form>`;
  const whatsappCard = `<section class="card" id="whatsapp"><h2>${icon('chat')} WhatsApp e ofertas</h2>
    <dl class="facts"><dt>WhatsApp</dt><dd><span class="wa-status wa-${status}">${whatsappStatus[status]}</span>${contact.whatsapp_checked_at ? ` <span class="muted">em ${timestamp(contact.whatsapp_checked_at)}</span>` : ''}</dd>
    ${status === 'pending' && contact.whatsapp_code ? `<dt>Código</dt><dd><strong class="verify-code">${h(contact.whatsapp_code)}</strong> <span class="muted">Quando chegar uma mensagem deste número com este código, marque como verificado.</span></dd>` : ''}
    <dt>Ofertas</dt><dd>${active ? `Autorizou em ${timestamp(active.created_at)} · texto versão ${h(active.text_version)} · ${h(active.form_name || 'página excluída')} (${h(active.origin)})` : consents.length ? 'Autorização retirada em ' + timestamp(consents[0].revoked_at) : 'Sem autorização para receber ofertas'}</dd>
    ${guardian ? `<dt>Aniversário</dt><dd>${date(contact.birth_date)} · ${whenLabel(guardian.days)}</dd>` : ''}</dl>
    <div class="row-actions">${status !== 'verified' ? whatsappForm('verified', icon('check') + ' Marcar como verificado', 'button-primary') : ''}${status === 'pending' ? whatsappForm('failed', 'Falha na validação') : ''}${status !== 'pending' ? whatsappForm('pending', 'Gerar novo código') : ''}
    ${active ? `<form method="post" action="/crm/clientes/${contact.id}/ofertas/retirar"><button class="button button-ghost small">Retirar autorização de ofertas</button></form>` : ''}</div></section>`;
  const path = `/crm/clientes/${contact.id}`;
  const birthdayForm = values && error?.field?.startsWith('birthday') ? values : {};
  const clientValues = values && !error?.field?.startsWith('birthday') ? values : contact;
  return layout('Cliente', `${pageHead(h(contact.name), `${h(phoneLabel(contact.phone))}${contact.email ? ' · ' + h(contact.email) : ''}`, `<a class="button button-whats" href="${wa(contact.phone)}" target="_blank" rel="noopener noreferrer">${icon('chat')} WhatsApp</a><a class="button button-primary" href="/crm/agenda/novo">${icon('calendar')} Novo evento</a>`, ['/crm/clientes', 'Clientes'])}
  ${message ? `<p class="notice" role="status">${h(message)}</p>` : ''}${error ? alert(error.message) : ''}
  <div class="split"><div class="stack">
    ${whatsappCard}
    ${referralCard}
    <section class="card"><h2>${icon('gift')} Crianças e aniversários</h2>
      ${birthdays.length ? `<ul class="ledger birthdays">${birthdays.map(item => `<li class="${item.days <= 7 ? 'soon' : ''}">
        <span class="bday-badge"><strong>${date(item.birth_date).slice(0, 5)}</strong>${whenLabel(item.days)}</span>
        <span class="ledger-main"><strong>${h(item.name)}</strong><small>Nascimento ${date(item.birth_date)}${item.age > 0 ? ` · faz ${item.age} ${item.age === 1 ? 'ano' : 'anos'} em ${date(item.date)}` : ''}${item.consent_at ? ' · autorizado' : ''}</small></span>
        <a class="button button-whats small" href="${birthdayWhats(contact.phone, String(contact.name), { name: String(item.name), days: item.days, next: item.date, age: item.age })}" target="_blank" rel="noopener noreferrer">${icon('chat')} Mensagem</a>
        <form method="post" action="${path}/aniversarios/apagar"><input type="hidden" name="id" value="${h(item.id)}"><button class="icon-button small" title="Apagar aniversário" aria-label="Apagar aniversário de ${h(item.name)}">×</button></form></li>`).join('')}</ul>` : '<p class="muted">Nenhum aniversário cadastrado.</p>'}
      <details class="add-entry"${birthdays.length ? '' : ' open'}><summary>${icon('plus')} Cadastrar aniversário</summary>
        <form class="fields entry-form" method="post" action="${path}/aniversarios">
          <div class="pair"><label>Nome da criança<input name="birthday_name" maxlength="120" required value="${h(birthdayForm.birthday_name)}"${invalid(error, 'birthday_name')}></label>
          <label>Data de nascimento<input name="birthday_date" type="date" min="1920-01-01" required value="${h(birthdayForm.birthday_date)}"${invalid(error, 'birthday_date')}></label></div>
          <label class="check"><input type="checkbox" name="birthday_consent" value="1"${invalid(error, 'birthday_consent')}> <span>O responsável autorizou guardar o nome e a data para lembretes.</span></label>
          <button class="button button-primary">${icon('plus')} Salvar aniversário</button></form></details></section>
    <section class="card"><h2>Festas e pedidos</h2>${leads.length ? `<ul class="ledger">${leads.map(lead => `<li><span class="ledger-date">${lead.event_date ? date(lead.event_date) : 'Sem data'}</span>
      <span class="ledger-main"><a class="strong-link" href="/crm/oportunidades/${lead.id}">${h(lead.event_type || 'Evento')}</a><small>${lead.city ? h(lead.city) + ' · ' : ''}pedido em ${timestamp(lead.created_at).slice(0, 10)}</small></span>
      ${stageBadge(lead.stage)}</li>`).join('')}</ul>` : '<p class="muted">Nenhum pedido ainda.</p>'}
      <p class="muted small-note">Total recebido deste cliente: <strong>${money(paid)}</strong></p></section>
  </div><form class="card fields sticky" method="post" action="${path}"><h2>Dados do cliente</h2>${clientFields(clientValues, error?.field?.startsWith('birthday') ? undefined : error)}<button class="button button-primary button-block">Salvar</button></form></div>
  ${user.role === 'admin' ? dangerZone(`${path}/excluir`, 'Excluir cliente e todos os dados', 'Apaga o cliente, os aniversários e todas as festas e pedidos dele (atende ao pedido de exclusão da LGPD). Lançamentos de dinheiro ficam no Financeiro, sem o nome ligado.') : ''}`, user);
}

export type AgendaView = { list: boolean; month: string; today: string; message?: string; people?: Named[]; values?: Record<string, string>; error?: FieldIssue };
const monthLabel = (key: string) => {
  const text = new Intl.DateTimeFormat('pt-BR', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(key + '-01T12:00:00Z'));
  return text.charAt(0).toUpperCase() + text.slice(1);
};
const shiftMonth = (key: string, delta: number) => {
  const [year, month] = key.split('-').map(Number);
  const next = new Date(Date.UTC(year, month - 1 + delta, 1));
  return next.toISOString().slice(0, 7);
};

export function agenda(user: User, rows: Lead[], view: AgendaView) {
  const { list, month, today } = view;
  const query = (extra: string) => '/crm/agenda?' + extra;
  const actions = `<div class="segmented"><a href="${query('mes=' + month)}"${list ? '' : ' aria-current="page"'}>${icon('calendar')} Quadro</a><a href="${query('ver=lista')}"${list ? ' aria-current="page"' : ''}>${icon('list')} Lista</a></div>
    <a class="button button-ghost" href="/crm/ficha">${icon('truck')} Ficha do dia</a>${opener('novo-evento', 'Novo evento')}`;
  const back = list ? '/crm/agenda?ver=lista' : '/crm/agenda?mes=' + month;
  const notice = (view.message ? `<p class="notice" role="status">${h(view.message)}</p>` : '') + eventModal(user, view.people || [], view.values || {}, back, view.error);
  if (list) return layout('Agenda', `${pageHead('Agenda', 'Eventos confirmados de hoje em diante.', actions)}${notice}${agendaList(rows)}`, user);

  // Quadro do mês: semanas de domingo a sábado.
  const first = new Date(month + '-01T12:00:00Z');
  const start = new Date(first.getTime() - first.getUTCDay() * 86_400_000);
  const byDay = new Map<string, Lead[]>();
  for (const row of rows) byDay.set(String(row.event_date), [...(byDay.get(String(row.event_date)) || []), row]);
  const cells: string[] = [];
  for (let index = 0; index < 42; index++) {
    const day = new Date(start.getTime() + index * 86_400_000).toISOString().slice(0, 10);
    if (index === 35 && day.slice(0, 7) !== month) break;
    const items = byDay.get(day) || [];
    const outside = day.slice(0, 7) !== month;
    cells.push(`<div class="cal-day${outside ? ' outside' : ''}${day === today ? ' today' : ''}${day < today ? ' past' : ''}">
      <div class="cal-top">${day >= today ? `<a class="cal-num" href="/crm/agenda/novo?data=${day}" data-modal="novo-evento" data-date="${day}" aria-label="Novo evento em ${date(day)}">${Number(day.slice(8))}</a><a class="cal-add" href="/crm/agenda/novo?data=${day}" data-modal="novo-evento" data-date="${day}" tabindex="-1" aria-hidden="true" title="Novo evento">${icon('plus')}</a>` : `<span class="cal-num">${Number(day.slice(8))}</span>`}</div>
      ${items.map(row => `<a class="cal-event ${row.stage === 'confirmed' ? 'is-confirmed' : 'is-pending'}" href="/crm/oportunidades/${row.id}" title="${h(row.contact_name)} · ${h(row.stage === 'confirmed' ? 'Confirmado' : 'A confirmar')}"><strong>${h(row.contact_name)}</strong><span>${h(row.event_type || 'Evento')}${row.city ? ' · ' + h(row.city) : ''}</span></a>`).join('')}
    </div>`);
  }
  const confirmed = rows.filter(row => row.stage === 'confirmed' && String(row.event_date).startsWith(month)).length;
  const pending = rows.filter(row => row.stage !== 'confirmed' && String(row.event_date).startsWith(month)).length;
  return layout('Agenda', `${pageHead('Agenda', 'Toque em um dia para agendar. Toque no evento para remarcar ou ver os detalhes.', actions)}${notice}
  <section class="card cal">
    <div class="cal-head"><a class="button button-ghost small" href="${query('mes=' + shiftMonth(month, -1))}" aria-label="Mês anterior">‹</a>
      <h2>${h(monthLabel(month))}</h2>
      <a class="button button-ghost small" href="${query('mes=' + shiftMonth(month, 1))}" aria-label="Próximo mês">›</a>
      ${month !== today.slice(0, 7) ? `<a class="button button-ghost small" href="/crm/agenda">Hoje</a>` : ''}
      <p class="cal-legend"><span class="cal-key is-confirmed"></span> ${confirmed} confirmado${confirmed === 1 ? '' : 's'} <span class="cal-key is-pending"></span> ${pending} a confirmar</p></div>
    <div class="cal-grid">${['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'].map(name => `<div class="cal-dow">${name}</div>`).join('')}${cells.join('')}</div>
  </section>
  <section class="cal-month-list">${agendaList(rows.filter(row => String(row.event_date).startsWith(month)), 'Nenhum evento neste mês.')}</section>`, user);
}

function agendaList(rows: Lead[], empty = 'Nenhum evento confirmado daqui para frente. Use “Novo evento” para agendar.') {
  const months = new Map<string, Lead[]>();
  for (const row of rows) {
    const key = String(row.event_date).slice(0, 7);
    months.set(key, [...(months.get(key) || []), row]);
  }
  return rows.length ? [...months].map(([key, items]) => `<section class="agenda-month"><h2>${h(monthLabel(key))} <span class="count">${items.length}</span></h2><ul class="agenda-list">${items.map(row => `<li><a href="/crm/oportunidades/${row.id}">
    <span class="agenda-day${row.stage === 'confirmed' ? '' : ' is-pending'}"><strong>${String(row.event_date).slice(8, 10)}</strong>${h(new Intl.DateTimeFormat('pt-BR', { weekday: 'short', timeZone: 'UTC' }).format(new Date(row.event_date + 'T12:00:00Z')))}</span>
    <span class="agenda-info"><strong>${h(row.contact_name)}${row.stage === 'confirmed' ? '' : ' <em class="tag-pending">a confirmar</em>'}</strong><span><time datetime="${h(row.event_date)}">${date(row.event_date)}</time> · ${h(row.event_type || 'Evento')} · ${h(row.city || 'Cidade a definir')}</span></span>
    <span class="agenda-owner"><span class="avatar xs" aria-hidden="true">${h(initials(row.owner || '–'))}</span>${h(row.owner || 'Sem responsável')}</span></a></li>`).join('')}</ul></section>`).join('')
    : `<p class="card empty">${empty}</p>`;
}

/** Campos do evento criado direto na agenda (cliente que fechou por telefone, indicação etc.). */
function eventFields(user: User, people: Named[], values: Record<string, string>, back: string, error?: FieldIssue, inModal = false) {
  const status = values.status || 'confirmed';
  return `<form class="fields" method="post" action="/crm/agenda/novo">${error ? alert(error.message) : ''}
    <fieldset class="choice-cards"><legend>Situação</legend>
      <label class="choice-card"><input type="radio" name="status" value="confirmed"${status === 'confirmed' ? ' checked' : ''}><span><strong>Confirmado</strong><small>Data garantida.</small></span></label>
      <label class="choice-card"><input type="radio" name="status" value="proposal"${status === 'proposal' ? ' checked' : ''}><span><strong>Reservado</strong><small>Falta o cliente confirmar.</small></span></label></fieldset>
    <div class="pair"><label>Data do evento<input name="event_date" type="date" required value="${h(values.event_date)}"${invalid(error, 'event_date')}></label>
    <label>Tipo de evento<select name="type"><option value="">Selecione</option>${eventTypes.map(type => option(type, type, values.type)).join('')}</select></label></div>
    <div class="pair"><label>Nome do cliente<input name="name" maxlength="120" required autocomplete="off" value="${h(values.name)}"${invalid(error, 'name')}></label>
    <label>WhatsApp com DDD<input name="phone" inputmode="tel" maxlength="20" required placeholder="(69) 99999-0000" value="${h(values.phone)}"${invalid(error, 'phone')}></label></div>
    <label>Endereço da festa <span class="optional">(rua e bairro em ${h(brand.serviceArea)})</span><input name="city" maxlength="100" value="${h(values.city)}"${invalid(error, 'city')}></label>
    <div class="pair"><label>Valor combinado <span class="optional">(R$, opcional)</span><input name="proposal" inputmode="decimal" maxlength="13" placeholder="1200,00" value="${h(values.proposal)}"${invalid(error, 'proposal')}></label>
    ${people.length ? `<label>Responsável<select name="owner">${people.map(person => option(person.id, person.name, values.owner || user.id)).join('')}</select></label>` : ''}</div>
    <label>Observações <span class="optional">(horário, tema…)</span><textarea name="notes" rows="2" maxlength="1500">${h(values.notes)}</textarea></label>
    ${error?.field === 'clash_ok' ? '<label class="check danger"><input type="checkbox" name="clash_ok" value="1"> Agendar mesmo assim</label>' : ''}
    <input type="hidden" name="back" value="${h(back)}">
    <div class="modal-actions">${inModal ? '<a class="button button-ghost" href="#" data-close>Cancelar</a>' : `<a class="button button-ghost" href="${h(back)}">Cancelar</a>`}<button class="button button-primary">${icon('calendar')} Salvar na agenda</button></div></form>`;
}
export const eventModal = (user: User, people: Named[], values: Record<string, string>, back: string, error?: FieldIssue) =>
  modal('novo-evento', 'Novo evento', eventFields(user, people, values, back, error, true), Boolean(error), 'Cria o cliente e o evento de uma vez. Ele aparece na agenda e no funil.');

/** Página do novo evento: usada quando o navegador não abre a janela. */
export async function eventForm(user: User, values: Record<string, string>, back: string, error?: FieldIssue) {
  const people = user.role === 'admin' ? await owners() : [];
  return layout('Novo evento', `${pageHead('Novo evento', 'Cria o cliente e o evento de uma vez. Ele aparece na agenda e no funil.', '', [back, 'Agenda'])}
  <section class="panel narrow-card"><div class="panel-body">${eventFields(user, people, values, back, error)}</div></section>`, user);
}

const siteOrigin = (origin?: string) => config.publicUrl?.origin || origin || 'http://' + config.host + ':' + config.port;
const absolute = (path: string, origin?: string) => siteOrigin(origin) + path;
/** Endereço para mostrar na tela, sem https:// e sem www. */
const pretty = (path: string, origin?: string) => absolute(path, origin).replace(/^https?:\/\/(www\.)?/, '');
const hostLabel = (origin?: string) => pretty('/', origin);

export function pages(user: User, forms: CaptureForm[], host?: string) {
  return layout('Páginas de captura', `${pageHead('Páginas de captura', 'Cada página tem perguntas próprias. Todo envio entra no funil como Novo lead.', `<a class="button button-primary" href="/crm/paginas/nova">${icon('plus')} Nova página</a>`)}
  <div class="card flush"><ul class="rows">${forms.map(form => `<li class="row">
    <span class="dot theme-${h(form.theme)}" aria-hidden="true"></span>
    <div class="row-main"><a class="strong-link" href="/crm/paginas/${form.id}">${h(form.name)}</a><a class="url" href="${h(pagePath(form.slug))}" target="_blank" rel="noopener">${h(pretty(pagePath(form.slug), host))} ${icon('external')}</a></div>
    <span class="status ${form.active ? 'on' : 'off'}">${form.active ? 'No ar' : 'Pausada'}</span>
    <a class="row-stat" href="/crm/funil?view=lista&amp;form=${form.id}"><strong>${form.leads}</strong> ${form.leads === 1 ? 'lead' : 'leads'}</a>
    <div class="row-actions"><a class="button button-ghost small" href="/crm/links/novo?target=${form.id}">${icon('link')} Criar link</a><a class="button button-ghost small" href="/crm/paginas/${form.id}">${icon('edit')} Editar</a>${fixedSlugs.includes(form.slug) ? '' : trashButton(`/crm/paginas/${form.id}/excluir`, form.name, `/crm/paginas/${form.id}`)}</div></li>`).join('')}</ul></div>`, user);
}

function questionEditor(question: Partial<Question> & { order?: number }, index: number, error?: FieldIssue) {
  const key = (name: string) => `q${index}_${name}`;
  const isNew = !question.label;
  return `<fieldset class="question-card${isNew ? ' is-new' : ''}"><legend>${isNew ? 'Nova pergunta' : `Pergunta ${index + 1}`}</legend>
    <input type="hidden" name="${key('id')}" value="${h(question.id)}">
    <div class="q-grid"><label class="q-label">Pergunta<input name="${key('label')}" maxlength="160" placeholder="Ex.: Quantas crianças devem participar?" value="${h(question.label)}"${invalid(error, key('label'))}>${fieldError(error, key('label'))}</label>
    <label>Tipo de resposta<select name="${key('type')}">${Object.entries(questionTypes).map(([type, label]) => option(type, label, question.type || 'text')).join('')}</select></label>
    <label class="q-order">Ordem<input name="${key('order')}" inputmode="numeric" maxlength="3" value="${h(question.order ?? index + 1)}"></label></div>
    <label>Opções <span class="optional">(uma por linha, só para perguntas de escolha)</span><textarea name="${key('options')}" rows="3"${invalid(error, key('options'))}>${h((question.options || []).join('\n'))}</textarea>${fieldError(error, key('options'))}</label>
    <label>Explicação <span class="optional">(opcional)</span><input name="${key('help')}" maxlength="200" value="${h(question.help)}"></label>
    <div class="q-flags"><label class="check"><input type="checkbox" name="${key('required')}" value="1"${checked(question.required)}> Obrigatória</label>
    <label class="check"><input type="checkbox" name="${key('after_consent')}" value="1"${checked(question.after_consent)}> Mostrar abaixo da autorização</label>
    ${isNew ? '' : `<label class="check danger"><input type="checkbox" name="${key('remove')}" value="1"> Remover</label>`}</div></fieldset>`;
}

export async function pageEditor(user: User, form: CaptureForm | undefined, values?: Fields, error?: FieldIssue, host?: string, saved = false) {
  const pageLinks = form ? await listLinks(form.id) : [];
  const current = form?.config ?? (defaultFormConfig as unknown as CaptureForm['config']);
  const v = (key: string, fallback: unknown) => values ? values[key] : fallback;
  const flag = (key: string, fallback: unknown) => checked(values ? values[key] === '1' : fallback);
  const isDefault = form ? fixedSlugs.includes(form.slug) : false;
  let questions: (Partial<Question> & { order?: number })[] = form?.config.questions.map((question, index) => ({ ...question, order: index + 1 })) || [];
  if (values) {
    questions = [];
    for (let index = 0; index < Math.min(Number(values.q_count) || 0, 40); index++) {
      const key = (name: string) => values[`q${index}_${name}`] || '';
      if (!key('label') && index < Number(values.q_count) - 1) continue;
      questions.push({ id: key('id'), label: key('label'), type: key('type') as Question['type'], options: key('options').split(/\r?\n/).filter(Boolean), help: key('help'), required: key('required') === '1', after_consent: key('after_consent') === '1', order: Number(key('order')) || index + 1 });
    }
    questions = questions.filter(question => question.label);
  }
  const all = [...questions, { order: questions.length + 1 }];
  const standard = (name: 'date' | 'type' | 'notes' | 'birthday', title: string, extra = '') => {
    const item = current?.[name] as { enabled: boolean; required?: boolean; label: string } | undefined;
    return `<div class="std-field"><div class="std-head"><label class="switch"><input type="checkbox" name="${name}_enabled" value="1"${flag(name + '_enabled', item ? item.enabled : name !== 'birthday')}><span>${title}</span></label>
    ${name === 'notes' || name === 'birthday' ? '<span class="muted">Sempre opcional</span>' : `<label class="check"><input type="checkbox" name="${name}_required" value="1"${flag(name + '_required', item ? item.required : true)}> Obrigatória</label>`}</div>
    <label>Texto da pergunta<input name="${name}_label" maxlength="120" value="${h(v(name + '_label', item?.label ?? (name === 'birthday' ? birthdayLabel : undefined)))}"${invalid(error, name + '_label')}>${fieldError(error, name + '_label')}</label>${extra}</div>`;
  };
  const view = form ? `<a class="button button-ghost" href="${h(pagePath(form.slug))}" target="_blank" rel="noopener">${icon('external')} Ver página</a>` : '';
  const kind = (values?.kind ?? form?.kind ?? 'quote') === 'signup' && !isDefault ? 'signup' : 'quote';
  const texts = textsOf(form, kind);
  const signupSetup = current?.signup ?? signupDefaults;
  const quoteOnly = (html: string) => `<div class="when-quote fields${kind === 'quote' ? '' : ' is-hidden'}">${html}</div>`;
  const kindPicker = isDefault ? '' : `<fieldset class="kind-picker"><legend>Tipo de página</legend>${Object.entries(formKinds).map(([key, label]) => `<label class="check"><input type="radio" name="kind" value="${key}" data-kind-select${kind === key ? ' checked' : ''}> <span>${label}</span></label>`).join('')}
    <p class="hint">Orçamento: pede dados da festa e vai para o funil. Cadastro promocional: responsável, crianças e autorização para receber ofertas pelo WhatsApp.</p></fieldset>`;
  // data-quote / data-signup: ao trocar o tipo da página, o editor troca os textos que ainda estão no padrão.
  const defaultsOf = (key: string) => { const [name, index] = key.replace(/^text_/, '').split(/_(?=\d$)/); const pick = (type: 'quote' | 'signup') => index === undefined ? String((textDefaults[type] as Record<string, unknown>)[name] ?? '') : textDefaults[type].steps[Number(index)]; return ` data-quote="${h(pick('quote'))}" data-signup="${h(pick('signup'))}"`; };
  const textField = (key: string, label: string, value: string, max: number, hint = '') => `<label>${label}<input name="${key}" maxlength="${max}" value="${h(v(key, value))}"${defaultsOf(key.replace(/^text_step_/, 'text_steps_'))}${invalid(error, key)}>${hint ? `<span class="hint">${hint}</span>` : ''}${fieldError(error, key)}</label>`;
  const textArea = (key: string, label: string, value: string, max: number, rows = 2, hint = '') => `<label>${label}<textarea name="${key}" rows="${rows}" maxlength="${max}"${defaultsOf(key)}${invalid(error, key)}>${h(v(key, value))}</textarea>${hint ? `<span class="hint">${hint}</span>` : ''}${fieldError(error, key)}</label>`;
  const signupOnly = (html: string) => `<div class="when-signup fields${kind === 'signup' ? '' : ' is-hidden'}">${html}</div>`;
  const switchField = (key: string, label: string, on: boolean, extra = '') => `<label class="switch"><input type="checkbox" name="${key}" value="1"${extra}${flag(key, on)}><span>${label}</span></label>`;
  const section = (title: string, hint: string, body: string, open = true) => `<details class="panel editor-section"${open ? ' open' : ''}><summary class="panel-head"><span><h2>${title}</h2><small>${hint}</small></span></summary><div class="panel-body fields">${body}</div></details>`;
  const about = section('Sobre a página', 'Tipo, nome, endereço e cor', `${kindPicker}
      <label>Nome da página <span class="optional">(só a equipe vê)</span><input name="name" required maxlength="80" placeholder="Ex.: Festa na escola" value="${h(v('name', form?.name))}"${invalid(error, 'name')}>${fieldError(error, 'name')}</label>
      ${isDefault ? `<p class="muted">Endereço fixo: <strong>${h(pretty(pagePath(form!.slug), host))}</strong>. É usada pelos botões do site.</p>` : `<label>Endereço<span class="slug-input"><span>${h(hostLabel(host))}</span><input name="slug" maxlength="60" placeholder="festa-na-escola" value="${h(v('slug', form?.slug))}"${invalid(error, 'slug')}></span><span class="hint">Deixe em branco para criar a partir do nome.</span>${fieldError(error, 'slug')}</label>`}
      <fieldset class="swatches"><legend>Cor da página</legend>${Object.entries(themes).map(([key, label]) => `<label class="swatch swatch-${key}"><input type="radio" name="theme" value="${key}"${(v('theme', form?.theme ?? 'pink')) === key ? ' checked' : ''}><span>${label}</span></label>`).join('')}</fieldset>
      ${isDefault ? '' : switchField('active', 'Página no ar', form ? form.active : true)}`);
  const top = section('Topo da página', 'Selo, título, texto, passos e vídeo', `
      ${textField('text_sticker', 'Selo acima do título', texts.sticker, 60)}
      <label>Título<input name="headline" required maxlength="90" value="${h(v('headline', form?.headline ?? 'Garanta a data da sua festa'))}"${form ? '' : ` data-quote="Garanta a data da sua festa" data-signup="Cadastre-se e fique por dentro das novidades e ofertas especiais!"`}${invalid(error, 'headline')}>${fieldError(error, 'headline')}</label>
      <label>Texto de apoio<textarea name="intro" rows="2" maxlength="400"${form ? '' : ` data-quote="Conte quando será o evento e a equipe consulta a disponibilidade da carretinha para você." data-signup="Faça seu cadastro e receba ofertas e novidades da Anima Kids Festa pelo WhatsApp."`}${invalid(error, 'intro')}>${h(v('intro', form?.intro ?? 'Conte quando será o evento e a equipe consulta a disponibilidade da carretinha para você.'))}</textarea>${fieldError(error, 'intro')}</label>
      ${textField('text_service_note', 'Aviso de onde atendemos', texts.service_note, 140, 'Aparece com um alfinete abaixo do texto de apoio.')}
      ${switchField('steps_enabled', 'Mostrar os passos 1, 2 e 3', texts.steps_enabled, ' data-quote="" data-signup=""')}
      <div class="field-trio">${texts.steps.map((step, index) => textField(`text_step_${index}`, `Passo ${index + 1}`, step, 80)).join('')}</div>
      ${switchField('video_enabled', 'Mostrar o vídeo de apresentação da carretinha', texts.video_enabled, ' data-quote="1" data-signup=""')}
      ${textField('text_video_caption', 'Legenda do vídeo', texts.video_caption, 80)}`);
  const formPart = section('Formulário', 'Perguntas, opções, autorizações e botão', `
      <div class="field-pair">${textField('text_card_title', 'Título da caixa do formulário', texts.card_title, 80, 'Hoje aparece em cima dos campos, ex.: “Peça seu orçamento”.')}${textField('text_card_subtitle', 'Frase abaixo dele', texts.card_subtitle, 140)}</div>
      <div class="field-pair"><label>Pergunta do nome<input name="label_name" maxlength="120" value="${h(v('label_name', current?.labels.name ?? 'Nome do responsável pela festa'))}"${form ? '' : ` data-quote="Nome do responsável pela festa" data-signup="Nome completo do responsável"`}${invalid(error, 'label_name')}></label>
      <label>Pergunta do WhatsApp<input name="label_phone" maxlength="120" value="${h(v('label_phone', current?.labels.phone ?? 'WhatsApp com DDD'))}"${invalid(error, 'label_phone')}></label></div>
      ${quoteOnly(`${standard('date', 'Data do evento', textField('text_unknown_date', 'Opção para quem ainda não tem data', texts.unknown_date, 60))}
      ${standard('type', 'Tipo de evento', `<label>Opções <span class="optional">(uma por linha)</span><textarea name="type_options" rows="4"${invalid(error, 'type_options')}>${h(v('type_options', (current?.type.options ?? ['Aniversário infantil', 'Evento escolar', 'Evento de empresa', 'Outro']).join('\n')))}</textarea>${fieldError(error, 'type_options')}</label>`)}
      ${standard('notes', 'Observações livres')}
      ${standard('birthday', 'Aniversário (nome e data, com autorização)', textField('text_birthday_hint', 'Explicação', texts.birthday_hint, 200, 'Os dados vão para Clientes e geram lembretes.'))}
      ${textArea('text_image_consent', 'Autorização de uso de imagem <span class="optional">(sempre opcional para o cliente)</span>', texts.image_consent, 300)}`)}
      ${signupOnly(`<p class="muted">Sempre pedidos: nome completo e WhatsApp do responsável, e nome completo e data de nascimento de cada criança.</p>
      <div class="std-field"><div class="std-head">${switchField('signup_email_enabled', 'E-mail do responsável', signupSetup.email.enabled)}<span class="muted">Sempre opcional</span></div>
        <label>Texto da pergunta<input name="signup_email_label" maxlength="120" value="${h(v('signup_email_label', signupSetup.email.label))}"></label></div>
      <div class="std-field"><div class="std-head">${switchField('signup_birth_enabled', 'Data de nascimento do responsável', signupSetup.guardian_birth.enabled)}<span class="muted">Sempre opcional</span></div>
        <label>Texto da pergunta<input name="signup_birth_label" maxlength="120" value="${h(v('signup_birth_label', signupSetup.guardian_birth.label))}"></label></div>
      <div class="field-pair"><label>Título do bloco das crianças<input name="signup_children_label" maxlength="80" value="${h(v('signup_children_label', signupSetup.children_label ?? signupDefaults.children_label))}"></label>${textField('text_add_child', 'Botão de adicionar criança', texts.add_child, 60)}</div>
      <div class="field-pair">${textField('text_child_name', 'Pergunta do nome da criança', texts.child_name, 80)}${textField('text_child_date', 'Pergunta da data de nascimento', texts.child_date, 80)}</div>
      ${textArea('text_marketing_consent', 'Autorização para receber ofertas <span class="optional">(obrigatória para o cliente)</span>', texts.marketing_consent, 500, 3, 'Se mudar o texto, os próximos cadastros guardam o texto novo com uma versão própria.')}`)}
      ${textArea('text_privacy_note', 'Aviso de privacidade', texts.privacy_note, 300, 2, 'O link para a Política de privacidade vem logo depois.')}
      <label>Texto do botão de enviar<input name="submit_label" required maxlength="60" value="${h(v('submit_label', form?.submit_label ?? 'Consultar disponibilidade e orçamento'))}"${form ? '' : ` data-quote="Consultar disponibilidade e orçamento" data-signup="QUERO ME CADASTRAR"`}${invalid(error, 'submit_label')}>${fieldError(error, 'submit_label')}</label>
      <h3>Perguntas extras</h3><p class="muted small-note">Para perguntas com opções (escolha uma, lista ou várias), escreva uma opção por linha. Preencha o bloco "Nova pergunta" e salve: um novo bloco em branco aparece depois.</p>
      ${all.map((question, index) => questionEditor(question, index, error)).join('')}`);
  const after = section('Depois do envio', 'Tela de agradecimento', `
      ${textField('text_thanks_title', 'Título', texts.thanks_title, 60)}
      <label>Mensagem<textarea name="success_message" rows="2" maxlength="300"${form ? '' : ` data-quote="Recebemos seu pedido. A equipe da Anima Kids Festa vai entrar em contato pelo WhatsApp informado." data-signup="Cadastro recebido! Agora você fica por dentro das nossas ofertas e novidades."`}${invalid(error, 'success_message')}>${h(v('success_message', form?.success_message ?? 'Recebemos seu pedido. A equipe da Anima Kids Festa vai entrar em contato pelo WhatsApp informado.'))}</textarea>${fieldError(error, 'success_message')}</label>
      ${textField('text_thanks_button', 'Botão do WhatsApp', texts.thanks_button, 60, 'Abre o WhatsApp da Anima Kids.')}`);
  // Prévia da página: clique em qualquer texto e escreva ali mesmo. O texto vai junto para o campo do editor.
  const bind = (tag: string, cls: string, name: string, value: unknown, empty: string) => `<${tag} class="${cls}" data-bind="${name}" data-empty="${h(empty)}" tabindex="0" title="Clique para editar">${h(value)}</${tag}>`;
  const preview = `<section class="panel live-panel"><header class="panel-head"><h2>${icon('edit')} Prévia da página</h2>${form ? `<a class="link-quiet" href="${h(pagePath(form.slug))}" target="_blank" rel="noopener">Abrir no ar</a>` : ''}</header>
    <p class="live-tip">Clique em qualquer texto abaixo e escreva por cima. Depois é só salvar.</p>
    <div class="live-preview theme-${h(v('theme', form?.theme ?? 'pink'))}" data-live-preview>
      ${bind('p', 'lp-sticker', 'text_sticker', v('text_sticker', texts.sticker), 'Selo escondido')}
      ${bind('p', 'lp-headline', 'headline', v('headline', form?.headline ?? 'Garanta a data da sua festa'), 'Título da página')}
      ${bind('p', 'lp-intro', 'intro', v('intro', form?.intro ?? ''), 'Texto de apoio')}
      ${bind('p', 'lp-service', 'text_service_note', v('text_service_note', texts.service_note), 'Aviso de atendimento escondido')}
      <div class="lp-card"><div class="rainbow" aria-hidden="true"></div><div class="lp-card-body">
        ${bind('p', 'lp-card-title', 'text_card_title', v('text_card_title', texts.card_title), 'Título da caixa escondido')}
        ${bind('p', 'lp-card-sub', 'text_card_subtitle', v('text_card_subtitle', texts.card_subtitle), 'Frase escondida')}
        ${bind('span', 'lp-label', 'label_name', v('label_name', current?.labels.name ?? 'Nome do responsável pela festa'), 'Pergunta do nome')}<span class="lp-input"></span>
        ${bind('span', 'lp-label', 'label_phone', v('label_phone', current?.labels.phone ?? 'WhatsApp com DDD'), 'Pergunta do WhatsApp')}<span class="lp-input"></span>
        <span class="lp-more">… demais perguntas</span>
        ${bind('span', 'lp-button', 'submit_label', v('submit_label', form?.submit_label ?? 'Consultar disponibilidade e orçamento'), 'Texto do botão')}
      </div></div></div></section>`;
  return layout(form ? 'Editar página' : 'Nova página', `${pageHead(form ? h(form.name) : 'Nova página de captura', form ? `<a class="url" href="${h(pagePath(form.slug))}" target="_blank" rel="noopener">${h(pretty(pagePath(form.slug), host))}</a>` : 'Preencha o essencial. Tudo pode ser mudado depois.', view, ['/crm/paginas', 'Páginas'])}
  ${saved ? '<p class="notice" role="status">Página salva. As mudanças já estão no ar.</p>' : ''}${error ? alert(error.message) : ''}
  <div class="split editor-split"><form class="stack editor-form" id="editor" method="post" action="${form ? '/crm/paginas/' + form.id : '/crm/paginas/nova'}" data-dirty-watch><input type="hidden" name="q_count" value="${all.length}">
    ${about}${top}${formPart}${after}
    <p class="muted small-note">Selo, título e frase da caixa, aviso de atendimento e legenda do vídeo: apague o texto para esconder. Nos outros campos, vazio volta ao texto padrão.</p>
    <div class="save-bar"><span class="save-state" data-save-state>${form ? 'Tudo salvo' : 'Página nova'}</span><button class="button button-primary">${form ? 'Salvar alterações' : 'Criar página'}</button></div>
  </form>
  <aside class="stack editor-aside">${preview}
  ${form ? `<section class="panel" id="links"><header class="panel-head"><h2>${icon('link')} Links desta página</h2></header><div class="panel-body"><p class="muted small-note">Um link para cada lugar onde você divulga. Assim o CRM mostra de onde veio cada cliente.</p>
    ${linkRows(pageLinks, host, true)}<a class="button button-primary small" href="/crm/links/novo?target=${form.id}">${icon('plus')} Criar link</a></div></section>` : ''}</aside></div>
  ${form && !fixedSlugs.includes(form.slug) ? dangerZone(`/crm/paginas/${form.id}/excluir`, 'Excluir esta página', 'A página sai do ar. Os leads que vieram por ela continuam no CRM, só sem o nome da página.') : ''}`, user);
}

const channelLabel = (link: TrackedLink) => link.channel === 'outro' ? 'Outro: ' + link.utm_source.replace(/_/g, ' ') : channels[link.channel]?.label || link.channel;
function linkRows(links: TrackedLink[], host?: string, compact = false) {
  if (!links.length) return '<p class="empty-inline">Nenhum link criado ainda.</p>';
  return `<ul class="rows">${links.map(link => `<li class="row">
    <div class="row-main"><a class="strong-link" href="/crm/links/${link.id}">${h(link.name)}</a><span class="url">${h(pretty(linkPath(link), host))}</span>${compact ? '' : `<span class="muted">Leva para: ${h(link.form_name || 'Página inicial')}</span>`}</div>
    <span class="row-stat"><strong>${link.leads}</strong> ${link.leads === 1 ? 'lead' : 'leads'}${link.cost_cents ? `<small>${link.leads ? money(Math.round(link.cost_cents / link.leads)) + ' por lead' : money(link.cost_cents) + ' investidos'}</small>` : ''}</span>
    <div class="row-actions"><a class="button button-ghost small" href="/crm/links/${link.id}">${icon('qr')} QR Code</a>${trashButton(`/crm/links/${link.id}/excluir`, link.name, `/crm/links/${link.id}`)}</div></li>`).join('')}</ul>`;
}

export async function linksPage(user: User, host?: string) {
  const [links, report] = await Promise.all([listLinks(), sourceReport()]);
  return layout('Links', `${pageHead('Links de divulgação', 'Use um link diferente em cada lugar: Instagram, cartões, WhatsApp. O CRM mostra de onde veio cada cliente.', `<a class="button button-primary" href="/crm/links/novo">${icon('plus')} Novo link</a>`)}
  <div class="split"><section class="card flush">${linkRows(links, host)}</section>
  <section class="card"><h2>Clientes por canal</h2>${report.length ? `<table class="data compact"><thead><tr><th>Canal</th><th>Leads</th><th>Fechados</th></tr></thead><tbody>${report.map(row => `<tr><td>${h(String(row.source).replace(/_/g, ' '))}</td><td>${row.leads}</td><td>${row.confirmed}</td></tr>`).join('')}</tbody></table>` : '<p class="empty-inline">Ainda não há leads.</p>'}</section></div>`, user);
}

export async function linkEditor(user: User, link: TrackedLink | undefined, values?: Fields, error?: FieldIssue, host?: string, saved = false) {
  const formList = await formOptions();
  const v = (key: keyof TrackedLink | 'target', fallback: unknown) => values ? values[key] : fallback;
  const channel = String(v('channel', link?.channel ?? ''));
  const target = String(v('target', link ? (link.form_id ?? 'landing') : 'landing'));
  const advanced = Boolean(error && ['slug', 'utm_campaign', 'utm_content', 'name'].includes(error.field || ''));
  const editor = `<form class="card fields" method="post" action="${link ? '/crm/links/' + link.id : '/crm/links/novo'}">
    <label><span class="step-title"><span class="step">1</span> Para qual página o link leva?</span><select name="target"${invalid(error, 'target')}>${formList.map(row => option(row.id, row.name, target)).join('')}<option value="landing"${target === 'landing' ? ' selected' : ''}>Página inicial do site</option></select>${fieldError(error, 'target')}</label>
    <fieldset class="channel-pick"${invalid(error, 'channel')}><legend class="step-title"><span class="step">2</span> Onde você vai divulgar?</legend><div class="channel-grid">${Object.entries(channels).map(([key, item]) =>
      `<label class="channel"><input type="radio" name="channel" value="${key}" required${channel === key ? ' checked' : ''}><span>${h(item.label)}</span></label>`).join('')}</div>${fieldError(error, 'channel')}</fieldset>
    <label>Se escolheu "Outro lugar", qual? <span class="optional">(ex.: rádio, feira, parceiro)</span><input name="utm_source" maxlength="60" value="${h(v('utm_source', link?.channel === 'outro' ? link.utm_source.replace(/_/g, ' ') : ''))}"${invalid(error, 'utm_source')}>${fieldError(error, 'utm_source')}</label>
    <label><span class="step-title"><span class="step">3</span> Quanto foi investido? <span class="optional">(opcional: impressão, anúncio, parceiro)</span></span><span class="money-input"><span>R$</span><input name="cost" inputmode="decimal" maxlength="12" placeholder="0,00" value="${h(v('cost' as keyof TrackedLink, link?.cost_cents ? (link.cost_cents / 100).toFixed(2).replace('.', ',') : ''))}"${invalid(error, 'cost')}></span>${fieldError(error, 'cost')}</label>
    <details class="tech"${advanced ? ' open' : ''}><summary>Opções avançadas</summary><div class="fields">
      <label>Nome do link <span class="optional">(opcional)</span><input name="name" maxlength="80" placeholder="Criado automaticamente" value="${h(v('name', link?.name))}"${invalid(error, 'name')}>${fieldError(error, 'name')}</label>
      <label>Endereço<span class="slug-input"><span>${h(hostLabel(host))}</span><input name="slug" maxlength="60" placeholder="criado automaticamente" value="${h(v('slug', link?.slug))}"${invalid(error, 'slug')}></span>${fieldError(error, 'slug')}</label>
      <div class="field-pair"><label>Campanha <span class="optional">(utm_campaign)</span><input name="utm_campaign" maxlength="60" placeholder="ferias_2027" value="${h(v('utm_campaign', link?.utm_campaign))}"${invalid(error, 'utm_campaign')}></label>
      <label>Conteúdo <span class="optional">(utm_content)</span><input name="utm_content" maxlength="60" placeholder="cartao_frente" value="${h(v('utm_content', link?.utm_content))}"></label></div>
      <input type="hidden" name="utm_medium" value="${h(v('utm_medium', link?.channel === 'outro' ? link.utm_medium : ''))}"></div></details>
    <button class="button button-primary">${link ? 'Salvar link' : 'Criar link e QR Code'}</button></form>`;
  const result = link ? `<aside class="card qr-panel"><h2>Pronto para divulgar</h2><p class="big-url">${h(pretty(linkPath(link), host))}</p>
    <img class="qr-image" src="/crm/links/${link.id}/qrcode.svg" alt="QR Code do link ${h(link.name)}" width="240" height="240">
    <div class="row-actions"><a class="button button-primary small" href="/crm/links/${link.id}/qrcode.png" download="qrcode-${h(link.slug)}.png">${icon('download')} Baixar QR (PNG)</a><a class="button button-ghost small" href="/crm/links/${link.id}/qrcode.svg" download="qrcode-${h(link.slug)}.svg">SVG para gráfica</a></div>
    <dl><dt>Canal</dt><dd>${h(channelLabel(link))}</dd><dt>Leva para</dt><dd>${h(link.form_name || 'Página inicial')}</dd><dt>Clientes</dt><dd>${link.leads} (${link.confirmed} fechados)</dd>${link.cost_cents ? `<dt>Investimento</dt><dd>${money(link.cost_cents)}</dd><dt>Custo por contato</dt><dd>${link.leads ? money(Math.round(link.cost_cents / link.leads)) : '—'}</dd><dt>Custo por festa fechada</dt><dd>${link.confirmed ? money(Math.round(link.cost_cents / link.confirmed)) : '—'}</dd>` : ''}</dl>
    <details class="tech"><summary>Detalhes técnicos (UTM)</summary><dl><dt>utm_source</dt><dd>${h(link.utm_source)}</dd><dt>utm_medium</dt><dd>${h(link.utm_medium)}</dd><dt>utm_campaign</dt><dd>${h(link.utm_campaign)}</dd>${link.utm_content ? `<dt>utm_content</dt><dd>${h(link.utm_content)}</dd>` : ''}<dt>Link curto</dt><dd>${h(pretty('/r/' + link.code, host))}</dd></dl></details>
    ${config.publicUrl ? '' : '<p class="alert">Configure PUBLIC_URL com o endereço do site antes de imprimir.</p>'}</aside>` : '';
  return layout(link ? 'Link' : 'Novo link', `${pageHead(link ? h(link.name) : 'Novo link', link ? h(channelLabel(link)) : 'Escolha a página e onde vai divulgar. O resto o CRM faz sozinho.', '', ['/crm/links', 'Links'])}
  ${saved ? '<p class="notice" role="status">Link salvo.</p>' : ''}${error ? alert(error.message) : ''}
  <div class="split${link ? '' : ' single'}">${editor}${result}</div>
  ${link ? dangerZone(`/crm/links/${link.id}/excluir`, 'Excluir este link', 'O link e o QR Code param de funcionar. Os leads que vieram por ele continuam no CRM.') : ''}`, user);
}

export function account(user: User, message = '', error?: FieldIssue) {
  return layout('Minha conta', `${pageHead('Minha conta', h(user.name) + ' · ' + (user.role === 'admin' ? 'Administrador' : 'Atendente'))}
  ${message ? `<p class="notice" role="status">${h(message)}</p>` : ''}${error ? alert(error.message) : ''}
  <form class="card fields narrow-card" method="post" action="/crm/conta"><h2>Trocar senha</h2>
    <label>Senha atual<input name="current" type="password" autocomplete="current-password" required maxlength="256"${invalid(error, 'current')}></label>
    <label>Nova senha <span class="optional">(mínimo de 12 caracteres)</span><input name="password" type="password" autocomplete="new-password" required minlength="12" maxlength="256"${invalid(error, 'password')}></label>
    <label>Repita a nova senha<input name="confirm" type="password" autocomplete="new-password" required minlength="12" maxlength="256"${invalid(error, 'confirm')}></label>
    <button class="button button-primary">Salvar nova senha</button><p class="muted small-note">Outros aparelhos conectados com sua conta serão desconectados.</p></form>`, user);
}

/** Instalar o CRM como aplicativo e ligar os avisos (push) neste aparelho. */
export function phonePage(user: User, devices: number, vapidKey: string, message = '') {
  return layout('Celular e avisos', `${pageHead('Celular e avisos', 'Use o CRM como aplicativo e receba os avisos da agenda no celular.')}
  ${message ? `<p class="notice" role="status">${h(message)}</p>` : ''}
  <div class="split">
  <section class="card install-card"><h2>${icon('phone')} Instalar no celular</h2>
    <p class="muted">O CRM vira um ícone na tela inicial, abre em tela cheia e fica entrando direto, como um aplicativo. Não precisa de loja de aplicativos.</p>
    <p class="notice install-done" hidden>Você já está usando o CRM instalado neste aparelho.</p>
    <button class="button button-primary button-block" type="button" id="instalar" hidden>${icon('download')} Instalar o aplicativo</button>
    <div class="install-steps">
      <h3>Android <span class="optional">(Chrome)</span></h3>
      <ol><li>Abra <strong>${h(pretty('/crm'))}</strong> no <strong>Chrome</strong> e entre com seu e-mail e senha.</li>
        <li>Toque no botão <strong>Instalar o aplicativo</strong> acima. Se ele não aparecer, toque nos <strong>três pontinhos ⋮</strong> no canto de cima.</li>
        <li>Escolha <strong>Instalar app</strong> (ou <strong>Adicionar à tela inicial</strong>) e confirme.</li>
        <li>Pronto: o ícone <strong>Anima CRM</strong> aparece junto com os outros aplicativos.</li></ol>
      <h3>iPhone <span class="optional">(Safari)</span></h3>
      <ol><li>Abra <strong>${h(pretty('/crm'))}</strong> no <strong>Safari</strong> (em outro navegador a opção não aparece).</li>
        <li>Toque no botão <strong>Compartilhar</strong> (o quadrado com a seta para cima), na barra de baixo.</li>
        <li>Role e toque em <strong>Adicionar à Tela de Início</strong>, depois em <strong>Adicionar</strong>.</li>
        <li>Abra o CRM pelo novo ícone. No iPhone, os avisos só funcionam pelo ícone instalado.</li></ol>
    </div></section>
  <section class="card push-card" data-key="${h(vapidKey)}"><h2>${icon('bell')} Avisos no celular</h2>
    ${vapidKey ? `<p class="muted">Ligue os avisos em cada aparelho onde você usa o CRM. Você recebe:</p>
    <ul class="check-list"><li><strong>Agenda:</strong> às 8h, os eventos de hoje, de amanhã e de daqui a 7 dias.</li><li><strong>Lead novo:</strong> na hora em que alguém pede orçamento ou chama no WhatsApp pelo site.</li></ul>
    <p class="push-status muted" role="status">${devices ? `Avisos ligados em ${devices} ${devices === 1 ? 'aparelho' : 'aparelhos'} da sua conta.` : 'Os avisos ainda não estão ligados em nenhum aparelho seu.'}</p>
    <button class="button button-primary button-block" type="button" id="avisos" hidden>${icon('bell')} Ligar avisos neste aparelho</button>
    <button class="button button-ghost button-block" type="button" id="avisos-off" hidden>Desligar avisos neste aparelho</button>
    ${devices ? `<form method="post" action="/crm/celular/teste"><button class="button button-ghost button-block">Enviar um aviso de teste</button></form>` : ''}
    <p class="muted small-note">Se o celular perguntar, toque em <strong>Permitir</strong>. Se negou sem querer, libere em Configurações do celular › Apps › Chrome (ou Anima CRM) › Notificações.</p>`
      : '<p class="muted">Os avisos ainda não foram configurados no servidor.</p>'}
  </section></div>`, user);
}

export function forgot(sent = false, mail = true) {
  return layout('Esqueci minha senha', `<form class="auth-card" method="post" action="/crm/esqueci"><h1>Esqueci minha senha</h1>
    ${sent ? '<p class="notice" role="status">Se o e-mail estiver cadastrado, enviamos um link para criar uma nova senha. Ele vale por 1 hora.</p>'
      : `<p class="muted">${mail ? 'Informe seu e-mail. Enviaremos um link para criar uma nova senha.' : 'Peça a um administrador para redefinir sua senha em Equipe.'}</p>`}
    ${mail && !sent ? '<label class="field" for="email">E-mail<input id="email" name="email" type="email" autocomplete="username" maxlength="254" required></label><button class="button button-primary button-block">Enviar link</button>' : ''}
    <a class="center-link" href="/crm/entrar">Voltar para entrar</a></form>`, undefined, 'auth');
}

export function resetPassword(token: string, error = '') {
  return layout('Nova senha', `<form class="auth-card" method="post" action="/crm/redefinir"><h1>Criar nova senha</h1>${alert(error)}
    <input type="hidden" name="t" value="${h(token)}">
    <label class="field" for="password">Nova senha <span class="optional">(mínimo de 12 caracteres)</span><input id="password" name="password" type="password" autocomplete="new-password" required minlength="12" maxlength="256"></label>
    <label class="field" for="confirm">Repita a nova senha<input id="confirm" name="confirm" type="password" autocomplete="new-password" required minlength="12" maxlength="256"></label>
    <button class="button button-primary button-block">Salvar e entrar</button></form>`, undefined, 'auth');
}

export function settingsPage(user: User, values: Record<string, string>, saved = false, error = '') {
  const lines = (text: unknown) => String(text || '').split(/\r?\n/).map(line => line.trim()).filter(Boolean);
  const days = Number(values.proposal_validity_days) || 0;
  return layout('Modelo de proposta', `${pageHead('Modelo de proposta', 'O texto padrão do PDF que o cliente recebe. Em cada oportunidade dá para trocar os itens só daquela proposta.')}
  ${saved ? '<p class="notice" role="status">Modelo salvo. As próximas propostas já saem com este texto.</p>' : ''}${alert(error)}
  <div class="split proposal-split"><form class="panel" method="post" action="/crm/ajustes" data-proposal-form><div class="panel-body fields">
    <label>O que está incluso <span class="optional">(um item por linha)</span><textarea name="proposal_included" rows="6" maxlength="2000" data-preview="included">${h(values.proposal_included)}</textarea></label>
    <label>Condições <span class="optional">(um item por linha)</span><textarea name="proposal_conditions" rows="6" maxlength="2000" data-preview="conditions">${h(values.proposal_conditions)}</textarea></label>
    <label>Validade da proposta <span class="days-input"><input name="proposal_validity_days" inputmode="numeric" maxlength="3" value="${h(values.proposal_validity_days)}" data-preview="validity"><span>dias</span></span></label></div>
    <footer class="panel-foot-actions"><span class="muted small-note">A prévia ao lado muda enquanto você digita.</span><button class="button button-primary">Salvar modelo</button></footer></form>
  <aside class="proposal-preview" aria-label="Prévia da proposta"><div class="paper"><div class="paper-head"><img src="${h(brand.logo)}" alt="" width="44" height="44"><div><strong>Proposta comercial</strong><small>Anima Kids Festa · ${h(brand.serviceArea)}</small></div></div>
    <dl class="paper-facts"><dt>Cliente</dt><dd>Nome do cliente</dd><dt>Evento</dt><dd>Aniversário infantil · data da festa</dd><dt>Local</dt><dd>Endereço da festa, ${h(brand.serviceArea)}</dd><dt>Valor</dt><dd><strong>R$ 1.200,00</strong></dd></dl>
    <h3>O que está incluso</h3><ul data-preview-list="included">${lines(values.proposal_included).map(line => `<li>${h(line)}</li>`).join('')}</ul>
    <h3>Condições</h3><ul data-preview-list="conditions">${lines(values.proposal_conditions).map(line => `<li>${h(line)}</li>`).join('')}</ul>
    <p class="paper-foot">Proposta válida por <span data-preview-text="validity">${days || '—'}</span> dias.</p></div>
    <p class="muted small-note">Na ficha de cada oportunidade, o botão <strong>Proposta PDF</strong> gera este documento com os dados do cliente. Depois é só enviar pelo WhatsApp.</p></aside></div>`, user);
}

/** Configurações: mensagens prontas, metas, retorno automático, Pix, pós-festa, indicação e dados da empresa. */
export type PlayView = {
  day: string; sessions: Row[]; events: Row[]; packages: { minutes: number; cents: number }[]; extras: number[]; pending: Row[];
  /** Valor por minuto do pacote "Em aberto" (centavos), 0 = sem cobrança. */
  openRate?: number;
  values?: Record<string, string>; error?: FieldIssue; message?: string;
  /** Cartão com a edição de dados aberta (depois de um erro ao salvar). */
  editing?: { id: number; values: Record<string, string>; error: FieldIssue };
};
/** Resultado da busca geral. */
export function searchPage(user: User, q: string, clients: Row[], leads: Row[]) {
  const none = q.length >= 2 && !clients.length && !leads.length;
  return layout('Busca', `${pageHead('Buscar', q ? `Resultados para “${h(q)}”` : 'Encontre clientes, pedidos e eventos pelo nome, telefone ou endereço.')}
  <form class="search-field search-big" method="get" action="/crm/busca" role="search">${icon('search')}<input type="search" name="q" value="${h(q)}" placeholder="Nome, telefone ou endereço" aria-label="Buscar" autofocus></form>
  ${none ? `<p class="empty-state card">Nada encontrado para “${h(q)}”. <a href="/crm/clientes/novo">Cadastrar cliente</a></p>` : ''}
  ${q.length === 1 ? '<p class="muted">Digite pelo menos 2 letras.</p>' : ''}
  <div class="search-results">
  ${clients.length ? `<section class="panel"><header class="panel-head"><h2>${icon('users')} Clientes <span class="count">${clients.length}</span></h2></header><ul class="item-list">${clients.map(row => `<li><a class="item-row" href="/crm/clientes/${row.id}"><span class="avatar" aria-hidden="true">${h(initials(row.name))}</span><span class="item-main"><strong>${h(row.name)}</strong><small>${h(phoneLabel(row.phone))} · ${h(row.leads)} ${Number(row.leads) === 1 ? 'pedido' : 'pedidos'}</small></span></a></li>`).join('')}</ul></section>` : ''}
  ${leads.length ? `<section class="panel"><header class="panel-head"><h2>${icon('kanban')} Oportunidades e eventos <span class="count">${leads.length}</span></h2></header><ul class="item-list">${leads.map(row => `<li><a class="item-row" href="/crm/oportunidades/${row.id}"><span class="avatar" aria-hidden="true">${h(initials(row.contact_name))}</span><span class="item-main"><strong>${h(row.contact_name)}</strong><small>${h(row.event_type || 'Evento')} · ${date(row.event_date)}${row.city ? ' · ' + h(row.city) : ''}</small></span>${stageBadge(row.stage)}</a></li>`).join('')}</ul></section>` : ''}
  </div>`, user);
}

/**
 * Brincômetro: cronômetro por criança no celular da equipe, com aviso quando o tempo acaba.
 * Cartões em grade (relógio grande, pausa no cartão, menu ⋮), Pago ou A pagar, pacote "Em aberto" e
 * janela de Finalizar com tempo contratado, usado e devolução.
 */
export function playPage(user: User, view: PlayView) {
  const { day, sessions, events, packages, extras, pending, editing } = view;
  const openRate = view.openRate || 0;
  const values = view.values || {};
  const isAdmin = user.role === 'admin';
  const open = sessions.filter(row => !row.stopped_at);
  const done = sessions.filter(row => row.stopped_at);
  const charged = sessions.reduce((sum, row) => sum + Number(row.price_cents), 0);
  const isToday = day === todayIso();
  const where = (row: Row) => row.event_name ? 'Festa de ' + row.event_name : row.place || 'Avulso';
  const chosenPackage = values.package ?? (packages.length ? '0' : 'custom');
  const paidChoice = values.paid ?? '0';
  const dayField = `<input type="hidden" name="dia" value="${h(day)}">`;
  const methodSelect = (selected: string) => `<select name="payment_method" aria-label="Forma de pagamento"><option value="">Forma de pagamento</option>${methods.map(item => option(item, item, selected)).join('')}</select>`;
  const startForm = `<form class="fields play-start" method="post" action="/crm/brincometro/iniciar">
    ${view.error && view.values ? alert(view.error.message) : ''}
    <div class="field-pair"><label>Nome da criança <span class="optional">(pode completar depois)</span><input name="child_name" maxlength="80" autocomplete="off" value="${h(values.child_name)}"${invalid(view.error, 'child_name')}></label>
    <label>Responsável <span class="optional">(pode completar depois)</span><input name="guardian_name" maxlength="80" autocomplete="off" value="${h(values.guardian_name)}"></label></div>
    ${events.length ? `<label>Onde a carretinha está<select name="event"><option value="">Praça, feira ou evento aberto</option>${events.map(row => option(row.id, 'Festa de ' + row.contact_name + (row.event_type ? ' · ' + row.event_type : ''), values.event)).join('')}</select></label>` : ''}
    <fieldset class="choice-cards play-packages"><legend>Tempo</legend>
      ${packages.map((item, index) => `<label class="choice-card"><input type="radio" name="package" value="${index}"${chosenPackage === String(index) ? ' checked' : ''}><span>${icon('timer')}<strong>${item.minutes} min</strong><small>${item.cents ? money(item.cents) : 'sem cobrança'}</small></span></label>`).join('')}
      <label class="choice-card"><input type="radio" name="package" value="open"${chosenPackage === 'open' ? ' checked' : ''}><span>${icon('clock')}<strong>Em aberto</strong><small>${openRate ? 'R$ ?,?? · conta até sair' : 'conta até sair'}</small></span></label>
      <label class="choice-card"><input type="radio" name="package" value="custom"${chosenPackage === 'custom' ? ' checked' : ''}><span>${icon('edit')}<strong>Outro</strong><small>tempo e valor</small></span></label></fieldset>
    <div class="field-pair play-custom"><label>Minutos <span class="optional">(se escolheu Outro)</span><input name="minutes" type="number" min="1" max="600" inputmode="numeric" value="${h(values.minutes)}"${invalid(view.error, 'minutes')}></label>
    <label>Valor <span class="optional">(vazio = sem cobrança)</span><span class="money-input"><span>R$</span><input name="price" inputmode="decimal" maxlength="10" placeholder="0,00" value="${h(values.price)}"${invalid(view.error, 'price')}></span></label></div>
    <fieldset class="play-pay"><legend>Status do pagamento</legend>
      <div class="play-pay-options"><label class="play-pay-option is-unpaid"><input type="radio" name="paid" value="0"${paidChoice !== '1' ? ' checked' : ''}><span>A pagar</span></label>
      <label class="play-pay-option is-paid"><input type="radio" name="paid" value="1"${paidChoice === '1' ? ' checked' : ''}><span>$ Pago</span></label></div>
      ${methodSelect(values.payment_method || '')}</fieldset>
    <button class="button button-primary button-block">${icon('timer')} Começar a contar</button>
    <p class="muted small-note">Se o responsável ainda não chegou, comece a contar e toque no nome no cartão para completar os dados depois.${isAdmin ? ' <a href="/crm/configuracoes#brincometro">Editar pacotes</a>' : ''}</p></form>`;
  // Os números já saem prontos do servidor; o crm.js só os mantém andando. Assim a tela nunca fica com traços.
  const secondsOf = (row: Row) => Math.max(0, Math.floor(Number(row.played) * 60));
  const spanLabel = (seconds: number) => `${Math.floor(seconds / 60)}m ${String(seconds % 60).padStart(2, '0')}s`;
  const clockLabel = (seconds: number) => `${seconds < 0 ? '+' : ''}${String(Math.floor(Math.abs(seconds) / 60)).padStart(2, '0')}:${String(Math.abs(seconds) % 60).padStart(2, '0')}`;
  const reais = (value: number) => (value / 100).toFixed(2).replace('.', ',');
  const payChoice = (row: Row) => `<fieldset class="play-pay"><legend>Pagamento</legend>
        <div class="play-pay-options"><label class="play-pay-option is-unpaid"><input type="radio" name="paid" value="0"${row.paid ? '' : ' checked'}><span>A pagar</span></label>
        <label class="play-pay-option is-paid"><input type="radio" name="paid" value="1"${row.paid ? ' checked' : ''}><span>$ Pago</span></label></div>
        ${methodSelect(String(row.payment_method || ''))}</fieldset>`;
  const childLabel = (row: Row) => row.child_name ? String(row.child_name) : row.band ? `Pulseira ${row.band}` : 'Criança sem nome';
  const payBadge = (row: Row) => row.paid ? `<span class="play-pay-badge is-paid">$ Pago${row.payment_method ? ` <small>${h(row.payment_method)}</small>` : ''}</span>` : `<span class="play-pay-badge is-unpaid">A pagar</span>`;
  // Pago / A pagar (e a forma) enquanto não foi lançado no Financeiro.
  const paymentForm = (row: Row) => row.finance_entry_id ? '' : `<form class="play-pay-form" method="post" action="/crm/brincometro/${h(row.id)}/pagamento">${dayField}
    ${methodSelect(String(row.payment_method || ''))}<button class="button button-ghost small" name="paid" value="1">$ Marcar pago</button>${row.paid ? '<button class="button button-ghost small" name="paid" value="0">Voltar para A pagar</button>' : ''}</form>`;
  // Excluir: só o administrador vê; pede uma segunda confirmação sem janela do navegador.
  const deleteForm = (row: Row) => isAdmin && !row.finance_entry_id ? `<details class="play-delete"><summary>${icon('trash')} Excluir</summary>
    <form method="post" action="/crm/brincometro/${h(row.id)}/excluir">${dayField}<p class="small-note">Excluir o registro de ${h(childLabel(row))}${Number(row.price_cents) ? ' (' + money(row.price_cents) + ')' : ''}? Use para testes ou erros.</p>
    <button class="button button-danger small">${icon('trash')} Confirmar exclusão</button></form></details>` : '';
  const timer = (row: Row) => {
    const firstName = row.child_name ? String(row.child_name).split(/\s+/)[0] : 'a criança';
    const waText = `Oi${row.guardian_name ? ', ' + String(row.guardian_name).split(/\s+/)[0] : ''}! O tempo de ${firstName} na carretinha da Anima Kids Festa acabou. Pode vir buscar? 😊`;
    const paused = row.paused_at != null;
    const openEnded = Boolean(row.open_ended);
    const missing = !row.child_name;
    const edit = editing?.id === Number(row.id) ? editing : undefined;
    const data = edit?.values ?? { child_name: row.child_name, guardian_name: row.guardian_name };
    const minutes = Number(row.minutes);
    // Centavos por minuto: no pacote, o preço dividido pelos minutos; Em aberto, o valor das Configurações.
    const rate = openEnded ? openRate : minutes ? Number(row.price_cents) / minutes : 0;
    const used = secondsOf(row);
    const billed = openEnded ? Math.max(1, billedMinutes(used)) : Math.min(billedMinutes(used), minutes);
    const value = money(Math.round(billed * rate));
    const left = paused ? Number(row.paused_left) : Math.ceil((Number(row.ends_ms) - Date.now()) / 1000);
    const early = !openEnded && billedMinutes(used) < minutes;
    const editForm = `<details class="play-edit" data-play-edit${edit ? ' open' : ''}><summary>${icon('edit')} ${missing ? 'Completar dados' : 'Editar dados'}</summary>
      <form class="fields play-sheet" method="post" action="/crm/brincometro/${h(row.id)}/dados"><strong class="play-finish-title">Dados de ${h(childLabel(row))}</strong>${edit ? alert(edit.error.message!) : ''}
      <label>Nome da criança<input name="child_name" maxlength="80" autocomplete="off" value="${h(data.child_name)}"${invalid(edit?.error, 'child_name')}></label>
      <label>Responsável<input name="guardian_name" maxlength="80" autocomplete="off" value="${h(data.guardian_name)}"></label>
      <small class="muted">O tempo continua contando enquanto você edita.</small>
      <div class="play-sheet-actions"><button type="button" class="button button-ghost small" data-play-close>Cancelar</button><button class="button button-primary small">${icon('check')} Salvar dados</button></div></form></details>`;
    // Finalizar: resumo do tempo e do valor; quem saiu antes do tempo exige escolher entre só o tempo usado e o pacote inteiro.
    const finish = `<details class="play-finish" data-play-finish><summary class="button button-primary small">${icon('check')} Finalizar</summary>
      <form class="play-sheet" method="post" action="/crm/brincometro/${h(row.id)}/encerrar"><strong class="play-finish-title">Finalizar o tempo de ${h(childLabel(row))}?</strong>
      <dl class="play-summary">${openEnded ? '<dt>Pacote</dt><dd>Em aberto</dd>' : `<dt>Tempo contratado</dt><dd>${minutes} min</dd>`}
        <dt>Tempo utilizado</dt><dd data-play-used>${spanLabel(used)}</dd>${openEnded ? '' : `<dt>Tempo restante</dt><dd data-play-rest>${left > 0 ? spanLabel(left) : 'acabou'}</dd>`}
        ${rate ? `${openEnded ? '' : `<dt>Valor do pacote</dt><dd>${money(row.price_cents)}</dd>`}${openEnded ? `<dt>Valor a cobrar</dt><dd data-play-value>${value}</dd>` : ''}` : ''}</dl>
      ${rate && !openEnded ? `<fieldset class="choice-cards play-charge" data-play-early${early ? '' : ' hidden disabled'}><legend>Saiu antes do tempo. Quanto cobrar?</legend>
        <label class="choice-card"><input type="radio" name="charge" value="proportional" required><span><strong>Só o tempo usado</strong><small><span data-play-value>${value}</span> (<span data-play-billed>${billed}</span> min)</small></span></label>
        <label class="choice-card"><input type="radio" name="charge" value="full" required><span><strong>Pacote inteiro</strong><small>${money(row.price_cents)} (${minutes} min)</small></span></label></fieldset>` : ''}
      ${rate ? '' : `<label>Valor cobrado <span class="optional">(este registro está sem valor; vazio = sem cobrança)</span><span class="money-input"><span>R$</span><input name="price" inputmode="decimal" maxlength="10" placeholder="0,00"></span></label>`}
      ${payChoice(row)}
      <div class="play-sheet-actions"><button type="button" class="button button-ghost small" data-play-close>Cancelar</button><button class="button button-primary small">${icon('check')} Finalizar</button></div></form></details>`;
    return `<li class="play-card${paused ? ' is-paused' : ''}${openEnded ? ' is-open' : ''}" data-play-timer data-ends="${h(Math.round(Number(row.ends_ms)))}" data-minutes="${h(minutes)}" data-rate="${h(rate)}"${openEnded ? ' data-open' : ''} data-from="${h(Math.round(Number(row.counted_from_ms)))}"${paused ? ` data-paused="${h(Math.round(Number(row.paused_left)))}" data-elapsed="${h(Math.floor(Number(row.played) * 60))}"` : ''} data-name="${h(childLabel(row))}">
      <div class="play-top">${payBadge(row)}
        <form method="post" action="/crm/brincometro/${h(row.id)}/${paused ? 'retomar' : 'pausar'}"><button class="play-toggle${paused ? ' is-play' : ''}" aria-label="${paused ? 'Retomar' : 'Pausar'} o tempo de ${h(childLabel(row))}">${paused ? '▶' : '❚❚'}</button></form>
        <details class="play-menu"><summary aria-label="Mais opções de ${h(childLabel(row))}">⋮</summary><div class="play-menu-panel">
          <button type="button" class="play-menu-item" data-play-menu="edit">${icon('edit')} Editar dados</button>
          <button type="button" class="play-menu-item" data-play-menu="finish">${icon('check')} Finalizar</button>
          ${row.guardian_phone ? `<a class="play-menu-item" href="${wa(row.guardian_phone)}?text=${encodeURIComponent(waText)}" target="_blank" rel="noopener noreferrer">${icon('chat')} Avisar responsável</a>` : ''}
          ${paymentForm(row)}${deleteForm(row)}</div></details></div>
      <div class="play-main" data-play-open><strong>${h(childLabel(row))}</strong>${missing ? '<span class="tag tag-warn">Dados pendentes</span>' : ''}<small>${h(where(row))}${row.guardian_name ? ' · ' + h(row.guardian_name) : ''}</small></div>
      <div class="play-clock"><strong data-play-left>${clockLabel(openEnded ? used : left)}</strong><small>${paused ? 'pausado · ' : ''}${openEnded ? 'em aberto' : `de ${h(minutes)} min`}</small></div>
      <div class="play-money">${rate ? `<span data-play-money>${value}${openEnded ? '' : ' usado'}</span>` : '<span class="muted">sem cobrança</span>'}${!openEnded && Number(row.price_cents) ? `<strong>Total: ${money(row.price_cents)}</strong>` : ''}</div>
      ${openEnded ? '' : `<form class="play-extras" method="post" action="/crm/brincometro/${h(row.id)}/mais" aria-label="Mais tempo para ${h(childLabel(row))}"><span class="muted">Mais:</span>${extras.map(item => `<button class="button button-ghost small" name="extra" value="${item}">+${item} min</button>`).join('')}</form>`}
      ${finish}${editForm}</li>`;
  };
  // Corrigir: tempo, valor e pagamento de quem já saiu. O proporcional sugerido usa o preço do pacote contratado.
  const fixForm = (row: Row) => {
    if (!isAdmin) return '';
    const contracted = Number(row.minutes);
    const played = row.open_ended ? contracted : billedMinutes(secondsOf(row));
    const full = Number(row.price_cents) + Number(row.refunded_cents);
    const rate = row.open_ended ? openRate : (full || packages.find(item => item.minutes === contracted)?.cents || 0) / contracted;
    const limit = row.open_ended ? 600 : contracted;
    const launched = Boolean(row.finance_entry_id);
    return `<details class="play-finish play-fix" data-play-fix><summary class="button button-ghost small">${icon('edit')} Corrigir</summary>
      <form class="fields play-sheet" method="post" action="/crm/brincometro/${h(row.id)}/corrigir" data-fix-rate="${h(rate)}" data-fix-limit="${limit}">${dayField}<strong class="play-finish-title">Corrigir ${h(childLabel(row))}</strong>
      <p class="muted small-note">${row.open_ended ? 'Pacote Em aberto.' : `Contratou ${contracted} min${full ? ' por ' + money(full) : ', sem valor'}.`}</p>
      <label>Tempo brincado (minutos)<input name="minutes" type="number" min="0" max="600" inputmode="numeric" required value="${played}"></label>
      <label>Valor cobrado<span class="money-input"><span>R$</span><input name="price" inputmode="decimal" maxlength="10" placeholder="0,00" value="${Number(row.price_cents) ? reais(Number(row.price_cents)) : ''}"></span></label>
      ${rate ? `<button type="button" class="button button-ghost small" data-fix-use>Usar proporcional: <span data-fix-value>${money(Math.round(Math.min(played, limit) * rate))}</span></button>` : ''}
      ${launched ? `<input type="hidden" name="paid" value="${row.paid ? '1' : '0'}"><input type="hidden" name="payment_method" value="${h(row.payment_method)}"><p class="muted small-note">Já lançado no Financeiro: se o valor mudar, o lançamento é ajustado junto. Para mudar o pagamento, apague o lançamento antes.</p>` : payChoice(row)}
      <div class="play-sheet-actions"><button type="button" class="button button-ghost small" data-play-close>Cancelar</button><button class="button button-primary small">${icon('check')} Salvar correção</button></div></form></details>`;
  };
  const history = done.length ? `<div class="table-wrap"><table class="table play-history"><thead><tr><th>Criança</th><th>Onde</th><th>Tempo</th><th>Valor</th><th>Pagamento</th>${isAdmin ? '<th><span class="sr-only">Corrigir ou excluir</span></th>' : ''}</tr></thead><tbody>${done.map(row => `<tr${row.finance_entry_id ? '' : ' class="is-pending"'}><td>${h(childLabel(row))}${row.guardian_name ? ` <small class="muted">(${h(row.guardian_name)})</small>` : ''}</td><td>${h(where(row))}</td>
    <td>${row.open_ended ? h(row.minutes) : billedMinutes(secondsOf(row))} ${row.open_ended ? 'min (em aberto)' : `de ${h(row.minutes)} min`}</td>
    <td>${Number(row.price_cents) ? money(row.price_cents) : 'Sem valor'}${Number(row.refunded_cents) ? ` <small class="muted">(proporcional; pacote de ${money(Number(row.price_cents) + Number(row.refunded_cents))})</small>` : ''}</td>
    <td>${Number(row.price_cents) ? (row.finance_entry_id ? `${icon('check')} Lançado${row.payment_method ? ' · ' + h(row.payment_method) : ''}` : `${payBadge(row)}${isAdmin ? '' : `<details class="play-row-pay"><summary>Alterar pagamento</summary>${paymentForm(row)}</details>`}`) : 'Sem cobrança'}</td>
    ${isAdmin ? `<td class="play-row-actions">${fixForm(row)}${deleteForm(row)}</td>` : ''}</tr>`).join('')}</tbody></table></div>` : '<p class="muted">Ninguém terminou de brincar ainda.</p>';
  const launch = pending.length ? `<div class="play-launch"><p class="small-note muted">Confira a lista abaixo antes de lançar.${isAdmin ? ' Valor, tempo ou pagamento errado: use Corrigir. Testes: use Excluir.' : ' Registro errado: peça a um administrador para corrigir ou excluir.'} Só entra o que está marcado como Pago.</p>${pending.map(row => `<div class="play-launch-row">${Number(row.total) ? `<form method="post" action="/crm/brincometro/lancar">${dayField}<input type="hidden" name="event" value="${h(row.opportunity_id ?? '')}">
    <button class="button button-ghost small">${icon('wallet')} Lançar ${money(row.total)} no Financeiro</button></form>` : ''}<small class="muted">${h(row.event_name ? 'Festa de ' + row.event_name : row.place || 'Avulso')} · ${h(row.children)} ${Number(row.children) === 1 ? 'criança paga' : 'crianças pagas'}${Number(row.unpaid) ? ` · <span class="text-warn">${h(row.unpaid)} a pagar (${money(row.unpaid_total)})</span>` : ''}</small></div>`).join('')}</div>` : '';
  const shift = (delta: number) => new Date(Date.parse(day + 'T12:00:00Z') + delta * 86_400_000).toISOString().slice(0, 10);
  return layout('Brincômetro', `${pageHead('Brincômetro', isToday ? 'Tempo de cada criança na carretinha. O celular apita e vibra quando o tempo acaba.' : 'Histórico de ' + date(day), `<form class="day-picker" method="get" action="/crm/brincometro"><a class="button button-ghost small" href="/crm/brincometro?dia=${shift(-1)}" aria-label="Dia anterior">‹</a><input type="date" name="dia" value="${h(day)}" data-autosubmit aria-label="Escolher o dia">${isToday ? '' : `<a class="button button-ghost small" href="/crm/brincometro?dia=${shift(1)}" aria-label="Próximo dia">›</a>`}</form>`)}
  ${view.message ? `<p class="notice" role="status">${h(view.message)}</p>` : ''}
  ${view.error && !view.values ? alert(view.error.message) : ''}
  <nav class="play-tabs" aria-label="Seções do Brincômetro"><a href="#brincando">${icon('timer')} Painel${open.length ? ` <span class="count">${open.length}</span>` : ''}</a>${isToday ? `<a href="#nova">${icon('plus')} Nova criança</a>` : ''}<a href="#finalizados">${icon('check')} Finalizados${done.length ? ` <span class="count">${done.length}</span>` : ''}</a></nav>
  <div class="stats play-stats">${statTile('green', 'timer', 'Brincando agora', String(open.length))}${statTile('sky', 'users', 'Crianças no dia', String(sessions.length))}${statTile('orange', 'wallet', 'Cobrado no dia', money(charged))}</div>
  <div class="play-grid">
    <section class="panel" id="brincando"><header class="panel-head"><h2>${icon('timer')} Brincando agora ${open.length ? `<span class="count">${open.length}</span>` : ''}</h2>${open.length ? '<button class="button button-ghost small" type="button" data-play-sound>Testar som</button>' : ''}</header>
      ${open.length ? `<ul class="play-list" data-play-list data-now="${Date.now()}">${open.map(timer).join('')}</ul>` : `<p class="empty-state">${icon('timer')} Nenhuma criança no cronômetro.${isToday ? ' <a href="#nova">Adicionar a primeira</a>' : ''}</p>`}</section>
    ${isToday ? `<section class="panel" id="nova"><header class="panel-head"><h2>${icon('plus')} Nova criança</h2></header><div class="panel-body">${startForm}</div></section>` : ''}
  </div>
  <section class="panel" id="finalizados"><header class="panel-head"><h2>${icon('check')} Finalizados</h2><span class="muted">Cobrado no dia: <strong>${money(charged)}</strong></span></header><div class="panel-body">${launch}${history}</div></section>
  ${isToday ? `<a class="play-fab" href="#nova" aria-label="Nova criança">${icon('plus')}</a>` : ''}`, user);
}

/** CRM > Página inicial: todos os textos do site, depoimentos, perguntas e galeria de fotos. */
export function sitePage(user: User, values: Record<string, string>, photos: Row[], params: URLSearchParams, error = '') {
  const field = (key: keyof Settings, label: string, hint = '', max = 200) => `<label>${label}${hint ? ` <span class="optional">${hint}</span>` : ''}<input name="${key}" maxlength="${max}" value="${h(values[key])}"></label>`;
  const area = (key: keyof Settings, label: string, hint = '', rows = 3, max = 2000) => `<label>${label}${hint ? ` <span class="optional">${hint}</span>` : ''}<textarea name="${key}" rows="${rows}" maxlength="${max}">${h(values[key])}</textarea></label>`;
  const block = (id: string, iconName: string, title: string, hint: string, body: string) => `<section class="panel" id="${id}"><header class="panel-head"><span><h2>${icon(iconName)} ${title}</h2><small class="muted">${hint}</small></span></header><div class="panel-body fields">${body}</div></section>`;
  const notice = params.get('salvo') ? 'Página inicial salva. Já está no ar.' : params.get('foto') ? 'Foto adicionada à galeria.' : params.get('apagada') ? 'Foto apagada.' : params.get('ordem') ? 'Foto movida para o começo da galeria.' : '';
  const gallery = `<section class="panel" id="galeria"><header class="panel-head"><span><h2>${icon('star')} Galeria de fotos</h2><small class="muted">Aparecem na página inicial, na ordem abaixo. Só publique fotos de crianças com autorização de imagem dos responsáveis.</small></span></header>
    <div class="panel-body">
      ${photos.length ? `<ul class="photo-grid">${photos.map((item, index) => `<li><img src="/fotos/${h(item.id)}" alt="${h(item.caption || 'Foto ' + (index + 1))}" loading="lazy"><span class="photo-caption">${h(item.caption || 'Sem legenda')}</span>
        <div class="photo-actions">${index ? `<form method="post" action="/crm/site/fotos/${h(item.id)}/subir"><button class="button button-ghost small" title="Mostrar primeiro">Mostrar primeiro</button></form>` : '<span class="tag">Primeira</span>'}
        <form method="post" action="/crm/site/fotos/${h(item.id)}/excluir"><button class="icon-button small trash" title="Apagar foto" aria-label="Apagar foto">×</button></form></div></li>`).join('')}</ul>` : '<p class="muted">Nenhuma foto ainda. Adicione a primeira abaixo.</p>'}
      <form class="fields photo-upload" method="post" action="/crm/site/fotos" data-photo-upload>
        <label>Foto <span class="optional">(JPG, PNG ou WebP; o CRM reduz o tamanho sozinho)</span><input type="file" accept="image/jpeg,image/png,image/webp" data-photo-file required></label>
        <input type="hidden" name="photo" data-photo-data>
        <label>Legenda <span class="optional">(opcional)</span><input name="caption" maxlength="120" placeholder="Ex.: Aniversário da Lia, 5 anos"></label>
        <label class="check"><input type="checkbox" name="consent" value="1" required> As pessoas da foto (ou os responsáveis pelas crianças) autorizaram o uso de imagem.</label>
        <p class="muted small-note" data-photo-status></p>
        <button class="button button-primary">${icon('plus')} Adicionar foto</button></form>
    </div></section>`;
  return layout('Página inicial', `${pageHead('Página inicial', 'Tudo o que aparece no site: textos, vantagens, passos, depoimentos, perguntas e fotos.', `<a class="button button-ghost" href="/" target="_blank" rel="noopener">${icon('external')} Ver o site</a>`)}
  ${notice ? `<p class="notice" role="status">${notice}</p>` : ''}${alert(error)}
  <form class="stack editor-form" method="post" action="/crm/site" data-dirty-watch>
    ${block('topo', 'home', 'Topo da página', 'A primeira coisa que o cliente vê.', `
      ${field('home_badge', 'Selo', '(vazio esconde)', 120)}
      <div class="field-pair">${field('home_title', 'Título', '', 60)}${field('home_title_accent', 'Destaque do título', '(fica colorido)', 60)}</div>
      ${area('home_lead', 'Texto abaixo do título', '', 3, 400)}
      <div class="field-pair">${field('home_cta', 'Texto do botão', '', 60)}${area('home_points', 'Itens com check', '(um por linha)', 2, 300)}</div>
      ${area('home_ticker', 'Faixa que corre', '(um por linha; vazio esconde)', 3, 400)}`)}
    ${block('carretinha', 'truck', 'A carretinha', 'Seção logo abaixo do topo.', `
      ${field('home_about_title', 'Título', '', 100)}${area('home_about_lead', 'Texto', '', 3, 500)}
      ${area('home_benefits', 'Vantagens', '(uma por linha: Título | texto)', 5)}`)}
    ${block('depoimentos', 'heart', 'Depoimentos', 'Aparecem junto da galeria.', `
      ${field('home_gallery_title', 'Título da seção', '', 100)}
      ${area('home_testimonials', 'Depoimentos', '(um por linha: Texto do depoimento | Nome, festa)', 5, 4000)}`)}
    ${block('passos', 'list', 'Como reservar', 'Passo a passo numerado.', area('home_steps', 'Passos', '(um por linha: Título | texto)', 4))}
    ${block('perguntas', 'chat', 'Perguntas frequentes', '', area('home_faq', 'Perguntas', '(uma por linha: Pergunta | Resposta)', 6, 4000))}
    ${block('final', 'party', 'Chamada final', 'Última seção, antes do rodapé.', `${field('home_final_title', 'Título', '', 100)}${area('home_final_lead', 'Texto', '', 2, 400)}`)}
    <div class="save-bar"><span class="save-state" data-save-state>Tudo salvo</span><button class="button button-primary">Salvar página inicial</button></div>
  </form>
  ${gallery}`, user);
}

/** Empresa e marca: o que muda quando outra empresa usa o sistema (nome, logo, cores, cidade, contatos e dados fiscais). */
export function brandPage(user: User, values: Record<string, string>, params: URLSearchParams, error = '') {
  const field = (key: keyof Settings, label: string, hint = '', extra = '') => `<label>${label}${hint ? ` <span class="optional">${hint}</span>` : ''}<input name="${key}" value="${h(values[key])}"${extra}></label>`;
  const block = (id: string, iconName: string, title: string, hint: string, body: string) => `<section class="panel" id="${id}"><header class="panel-head"><span><h2>${icon(iconName)} ${title}</h2><small class="muted">${hint}</small></span></header><div class="panel-body fields">${body}</div></section>`;
  const color = (key: 'brand_color' | 'brand_ink', label: string, hint: string) => `<label class="color-field">${label} <span class="optional">${hint}</span><span class="color-input"><input type="color" name="${key}" value="${h(values[key])}" data-brand-color="${key === 'brand_color' ? '--brand' : '--b-ink'}"><code>${h(String(values[key]).toUpperCase())}</code></span></label>`;
  const notice = params.get('salvo') ? 'Marca salva. O sistema inteiro já usa os novos dados.' : params.get('logo') ? 'Logo atualizado.' : params.get('semlogo') ? 'Logo removido. Voltou o logo padrão.' : '';
  const whats = String(values.business_whatsapp || '').replace(/^55/, '');
  return layout('Empresa e marca', `${pageHead('Empresa e marca', 'Nome, logo, cores e contatos que aparecem no sistema, nas mensagens e nos PDFs.')}
  ${notice ? `<p class="notice" role="status">${notice}</p>` : ''}${alert(error)}
  <div class="brand-grid"><div class="stack">
  <form class="stack editor-form" method="post" action="/crm/configuracoes/marca" data-dirty-watch>
    ${block('identidade', 'star', 'Identidade', 'Como a empresa aparece no menu, no login e nos documentos.', `
      <div class="field-pair">${field('company_name', 'Nome da empresa', '(completo)', ' maxlength="120" required')}${field('brand_short', 'Nome curto', '(menu e celular)', ' maxlength="24"')}</div>
      ${field('brand_tagline', 'Frase da marca', '(aparece embaixo do nome)', ' maxlength="60"')}`)}
    ${block('cores', 'layout', 'Cores', 'A cor de destaque vai nos botões e seleções. A cor principal vai no menu lateral.', `
      <div class="field-pair">${color('brand_color', 'Cor de destaque', '(botões)')}${color('brand_ink', 'Cor principal', '(menu)')}</div>`)}
    ${block('atendimento', 'chat', 'Atendimento', 'Usados no site, nas mensagens e nos PDFs.', `
      <div class="field-trio">${field('service_area', 'Cidade atendida', '', ' maxlength="60" placeholder="Rolim de Moura (RO)"')}<label>WhatsApp da empresa<input name="business_whatsapp" inputmode="tel" maxlength="20" value="${h(whats)}" placeholder="(69) 99999-0000"></label>${field('instagram_handle', 'Instagram', '(só o nome do perfil)', ' maxlength="40"')}</div>`)}
    ${block('fiscal', 'layout', 'Dados para contrato e recibo', '', `
      <div class="field-pair">${field('company_doc', 'CNPJ ou CPF', '', ' maxlength="20"')}${field('company_address', 'Endereço', '', ' maxlength="200"')}</div>`)}
    <div class="save-bar"><span class="save-state" data-save-state>Tudo salvo</span><button class="button button-primary">Salvar marca</button></div>
  </form></div>
  <aside class="stack brand-aside">
    <section class="panel"><header class="panel-head"><h2>${icon('star')} Logo</h2></header><div class="panel-body">
      <div class="logo-preview"><img src="${h(brand.logo)}" alt="Logo atual" width="96" height="96"></div>
      <form class="fields" method="post" action="/crm/configuracoes/marca/logo" data-photo-upload data-max="512" data-type="image/png">
        <label>Novo logo <span class="optional">(quadrado, PNG ou JPG)</span><input type="file" accept="image/jpeg,image/png,image/webp" data-photo-file required></label>
        <input type="hidden" name="photo" data-photo-data><p class="muted small-note" data-photo-status></p>
        <button class="button button-ghost">${icon('download')} Enviar logo</button></form>
      ${brand.customLogo ? `<form method="post" action="/crm/configuracoes/marca/logo/remover"><button class="button button-ghost small">Voltar ao logo padrão</button></form>` : ''}
    </div></section>
    <section class="panel brand-preview" aria-label="Prévia"><header class="panel-head"><h2>${icon('layout')} Prévia</h2></header><div class="panel-body">
      <div class="mini-shell"><div class="mini-side"><span class="mini-logo"></span><span class="mini-line is-on"></span><span class="mini-line"></span><span class="mini-line"></span></div>
      <div class="mini-main"><span class="mini-title"></span><span class="mini-card"></span><span class="mini-button">Novo</span></div></div>
      <p class="muted small-note">A prévia muda enquanto você escolhe as cores. Salve para aplicar em todo o sistema.</p></div></section>
  </aside></div>`, user);
}

export function configPage(user: User, values: Record<string, string>, saved = false, error = '') {
  const field = (key: keyof Settings, label: string, hint = '', extra = '') => `<label>${label}${hint ? ` <span class="optional">${hint}</span>` : ''}<input name="${key}" value="${h(values[key])}"${extra}></label>`;
  const area = (key: keyof Settings, label: string) => `<label>${label}<textarea name="${key}" rows="3" maxlength="2000">${h(values[key])}</textarea></label>`;
  const block = (id: string, iconName: string, title: string, hint: string, body: string) => `<section class="panel" id="${id}"><header class="panel-head"><span><h2>${icon(iconName)} ${title}</h2><small class="muted">${hint}</small></span></header><div class="panel-body fields">${body}</div></section>`;
  return layout('Configurações', `${pageHead('Mensagens, metas e Pix', 'Mensagens prontas, metas, Pix do sinal, pós-festa, indicação, contrato, checklist da equipe e brincômetro.')}
  ${saved ? '<p class="notice" role="status">Configurações salvas.</p>' : ''}${alert(error)}
  <form class="stack editor-form" method="post" action="/crm/configuracoes" data-dirty-watch>
    ${block('mensagens', 'chat', 'Mensagens prontas do WhatsApp', 'Use {cliente}, {data}, {valor}, {sinal}, {atendente}, {link}, {pix}, {avaliacao}, {indicacao} e {premio}.', `
      ${area('msg_first', 'Primeiro contato')}${area('msg_followup', 'Retorno')}${area('msg_proposal', 'Enviar proposta')}${area('msg_deposit', 'Cobrar o sinal')}
      ${area('msg_confirmed', 'Festa confirmada')}${area('msg_after', 'Pós-festa (avaliação)')}${area('msg_referral', 'Indicação')}`)}
    ${block('metas', 'star', 'Metas e retorno automático', 'Aparecem no Painel. O retorno é marcado sozinho quando a proposta é enviada.', `
      <div class="field-trio">${field('goal_events', 'Meta de eventos no mês', '', ' inputmode="numeric" maxlength="3"')}${field('goal_revenue', 'Meta de valor fechado (R$)', '', ' inputmode="numeric" maxlength="7"')}${field('followup_days', 'Retorno automático (dias)', '', ' inputmode="numeric" maxlength="2"')}</div>`)}
    ${block('pix', 'wallet', 'Pix do sinal', 'Gera o Pix copia e cola com o valor do sinal na proposta e na mensagem de cobrança.', `
      <div class="field-pair">${field('pix_key', 'Chave Pix', '(CNPJ, CPF, e-mail, telefone com +55 ou chave aleatória)', ' maxlength="77"')}${field('deposit_percent', 'Sinal (% do valor)', '', ' inputmode="numeric" maxlength="3"')}</div>
      <div class="field-pair">${field('pix_name', 'Nome de quem recebe', '(até 25 letras)', ' maxlength="25"')}${field('pix_city', 'Cidade de quem recebe', '(até 15 letras)', ' maxlength="15"')}</div>`)}
    ${block('posfesta', 'heart', 'Pós-festa e indicação', 'No dia seguinte à festa, o Painel lembra de pedir a avaliação.', `
      ${field('google_review_url', 'Link de avaliação do Google', '(começa com https://)', ' maxlength="300" placeholder="https://g.page/r/..."')}
      ${field('referral_reward', 'Prêmio de quem indica', '', ' maxlength="120"')}`)}
    ${block('empresa', 'layout', 'Contrato', 'Nome, CNPJ e endereço da empresa ficam em Empresa e marca.', `
      <label>Cláusulas do contrato <span class="optional">(uma por linha)</span><textarea name="contract_clauses" rows="6" maxlength="2000">${h(values.contract_clauses)}</textarea></label>`)}
    ${block('brincometro', 'timer', 'Brincômetro', 'Pacotes de tempo da carretinha. Sem preço, só controla o tempo (festa fechada).', `
      <label>Pacotes <span class="optional">(um por linha: minutos | preço. Ex.: 15 | 10,00)</span><textarea name="play_packages" rows="4" maxlength="400">${h(values.play_packages)}</textarea></label>`)}
    ${block('ficha', 'truck', 'Ficha da equipe', 'O checklist aparece em cada evento e na Ficha do dia.', `
      <label>Itens do checklist <span class="optional">(um por linha, até 30)</span><textarea name="checklist_items" rows="7" maxlength="2000">${h(values.checklist_items)}</textarea></label>`)}
    <div class="save-bar"><span class="save-state" data-save-state>Tudo salvo</span><button class="button button-primary">Salvar configurações</button></div>
  </form>`, user);
}

export type Report = {
  from: string; to: string; leads: number; confirmed: number; revenue: number; lost: number; conversion: number; income: number; expense: number;
  sources: Row[]; forms: Row[]; reasons: Row[]; months: Row[]; stages: Row[];
};
/** Formato curto de dinheiro para o eixo dos gráficos: R$ 0, R$ 500, R$ 2,5 mil. */
export const moneyAxis = (cents: number) => {
  const reais = cents / 100;
  return reais >= 1000 ? 'R$ ' + (reais / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 1 }) + ' mil' : 'R$ ' + Math.round(reais).toLocaleString('pt-BR');
};
export const sourceName = (value: unknown) => String(value || 'direto').replace(/_/g, ' ').replace(/^./, char => char.toUpperCase());
export function reports(user: User, data: Report) {
  const pct = (value: number) => (value * 100).toLocaleString('pt-BR', { maximumFractionDigits: 1 }) + '%';
  const table = (title: string, head: string[], rows: string[][]) => `<section class="card"><h2>${title}</h2>${rows.length ? `<table class="data compact"><thead><tr>${head.map(cell => `<th>${cell}</th>`).join('')}</tr></thead><tbody>${rows.map(row => `<tr>${row.map(cell => `<td>${cell}</td>`).join('')}</tr>`).join('')}</tbody></table>` : '<p class="empty-inline">Sem dados no período.</p>'}</section>`;
  const months = data.months.map(row => ({ label: monthShort(String(row.month)), row }));
  const leadsChart = columnChart('Leads e fechamentos por mês', months.map(({ label, row }) => ({ label, values: [Number(row.leads), Number(row.confirmed)] })),
    [{ name: 'Leads', key: 's1' }, { name: 'Fechados', key: 's2' }], value => String(Math.round(value)), { labels: true, axis: value => Number.isInteger(value) ? String(value) : '' });
  const hasMoney = data.months.some(row => Number(row.income) || Number(row.expense));
  const moneyChart = hasMoney ? columnChart('Entradas e saídas por mês', months.map(({ label, row }) => ({ label, values: [Number(row.income), Number(row.expense)] })),
    [{ name: 'Entradas', key: 's1' }, { name: 'Saídas', key: 's2' }], value => money(value), { axis: moneyAxis }) : '<p class="empty-inline">Nenhum lançamento no financeiro nestes meses.</p>';
  const sources = data.sources.length ? barList(data.sources.map(row => ({ label: sourceName(row.source), value: Number(row.leads), note: `${row.confirmed} fechados`, tip: `${sourceName(row.source)}: ${row.leads} leads, ${row.confirmed} fechados` }))) : '<p class="empty-inline">Sem dados no período.</p>';
  const funnel = barList(data.stages.map(row => ({ label: stages[row.stage as keyof typeof stages] ?? String(row.stage), value: Number(row.total), note: Number(row.value) ? money(row.value) : '' })));
  const query = `from=${encodeURIComponent(data.from)}&amp;to=${encodeURIComponent(data.to)}`;
  // Atalhos de período: este mês, últimos 3 e 6 meses e este ano. "Outro período" abre as datas.
  const today = todayIso();
  const monthsBack = (count: number) => { const day = new Date(today.slice(0, 7) + '-01T12:00:00Z'); day.setUTCMonth(day.getUTCMonth() - count + 1); return day.toISOString().slice(0, 10); };
  const presets: [string, string][] = [['Este mês', monthsBack(1)], ['3 meses', monthsBack(3)], ['6 meses', monthsBack(6)], ['Este ano', today.slice(0, 4) + '-01-01']];
  const custom = !presets.some(([, from]) => from === data.from && data.to === today);
  const period = `<nav class="segmented" aria-label="Período">${presets.map(([label, from]) => `<a href="/crm/relatorios?from=${from}&amp;to=${today}"${from === data.from && data.to === today ? ' aria-current="page"' : ''}>${label}</a>`).join('')}</nav>
    <details class="more-filters"${custom ? ' data-active' : ''}><summary class="button button-ghost">${icon('calendar')} ${custom ? `${date(data.from)} – ${date(data.to)}` : 'Outro período'}</summary><form class="popover fields" action="/crm/relatorios"><div class="pair"><label>De<input type="date" name="from" value="${h(data.from)}"></label><label>Até<input type="date" name="to" value="${h(data.to)}"></label></div><button class="button button-primary">Ver período</button></form></details>`;
  return layout('Relatórios', `${pageHead('Relatórios', `De ${date(data.from)} a ${date(data.to)}`, `<a class="button button-primary" href="/crm/relatorios.pdf?${query}" download>${icon('download')} Baixar PDF</a>`)}
  <div class="workbar">${period}</div>
  <div class="stats six">${statTile('pink', 'users', 'Contatos no período', String(data.leads))}${statTile('orange', 'calendar', 'Eventos fechados', String(data.confirmed))}${statTile('sky', 'trend', 'Taxa de fechamento', pct(data.conversion), 'fechados ÷ contatos')}${statTile('green', 'wallet', 'Valor fechado', money(data.revenue))}${statTile('purple', 'star', 'Ticket médio', data.confirmed ? money(Math.round(data.revenue / data.confirmed)) : '—')}${statTile('navy', 'userx', 'Perdidos', String(data.lost))}</div>
  <div class="split even">
    <section class="card"><h2>Leads e fechamentos por mês</h2>${leadsChart}<p class="chart-note">Fechados: leads que chegaram no mês e hoje estão como evento confirmado.</p></section>
    <section class="card"><h2>Entradas e saídas por mês</h2>${moneyChart}<p class="chart-note">No período: entradas ${money(data.income)}, saídas ${money(data.expense)}, saldo ${money(data.income - data.expense)}.</p></section>
    <section class="card"><h2>De onde vêm os clientes</h2>${sources}</section>
    <section class="card"><h2>Funil agora</h2>${funnel}<p class="chart-note">Quantidade de oportunidades em cada etapa hoje e o valor das propostas.</p></section>
    ${table('Por página de captura', ['Página', 'Leads', 'Fechados', 'Valor'], data.forms.map(row => [h(row.name || '—'), String(row.leads), String(row.confirmed), money(row.revenue)]))}
    ${table('Motivos de perda', ['Motivo', 'Quantidade'], data.reasons.map(row => [h(row.reason), String(row.total)]))}
  </div>`, user);
}

export function privacy() {
  const section = (title: string, body: string) => `<h2>${title}</h2>${body}`;
  return layout('Política de privacidade', `<section class="section creme"><div class="wrap narrow prose">
    <h1 class="title-outline">Política de privacidade</h1><p class="muted">Última atualização: 14/12/2026</p>
    <p>Esta política explica como a ${brand.name} trata os dados pessoais enviados pelo site, conforme a Lei Geral de Proteção de Dados (Lei 13.709/2018).</p>
    ${section('Quais dados coletamos', '<p>Nos formulários do site: nome do responsável, WhatsApp, data e tipo do evento, as respostas que você escolher dar e a página ou link pelo qual você chegou (por exemplo, Instagram ou cartão de visita).</p><p>Se você quiser e autorizar, guardamos também o <strong>primeiro nome e a data de nascimento do aniversariante</strong>, só para lembrar você do próximo aniversário. Não pedimos sobrenome, documento nem foto da criança. Você pode pedir para apagar a qualquer momento pelo WhatsApp.</p>')}
    ${section('Cadastro promocional', '<p>Nas páginas de cadastro (por exemplo, na praça) pedimos o nome completo e o WhatsApp do responsável e, se você quiser, o e-mail e a sua data de nascimento. Também pedimos o nome completo e a data de nascimento de cada criança. Esse cadastro só é concluído com a sua autorização expressa para receber ofertas, novidades e lembretes de aniversário pelo WhatsApp. Guardamos a data, o horário e a versão do texto que você aceitou. Você pode cancelar quando quiser pelo WhatsApp, e a autorização para ofertas não vale para outras finalidades.</p><p>Para confirmar que o número é seu, mostramos um código que você envia para o nosso WhatsApp.</p>')}
    ${section('Para que usamos', '<p>Para responder ao seu pedido, consultar a disponibilidade da data, enviar a proposta e organizar o atendimento. A origem do contato serve para sabermos quais canais de divulgação funcionam.</p>')}
    ${section('Fotos e vídeos dos eventos', '<p>Só publicamos fotos e vídeos em que crianças apareçam com a autorização do responsável, dada no formulário ou em termo assinado. A autorização pode ser retirada a qualquer momento pelo WhatsApp. Publicações novas param na hora e as já feitas são removidas em até 15 dias.</p>')}
    ${section('Com quem compartilhamos', '<p>Não vendemos nem compartilhamos seus dados para fins de marketing de terceiros. Os dados ficam em serviços de hospedagem e banco de dados contratados para operar o site (Vercel e Supabase), que seguem padrões de segurança.</p>')}
    ${section('Por quanto tempo guardamos', '<p>Enquanto houver atendimento ou contrato e, depois, pelo prazo necessário para cumprir obrigações legais. Você pode pedir a exclusão antes disso.</p>')}
    ${section('Seus direitos', '<p>Você pode pedir acesso, correção, exclusão dos seus dados ou a retirada de autorizações. Basta falar com a gente pelo WhatsApp' + (brand.whatsapp ? ' <a href="/whatsapp">' + h(brand.whatsapp.replace(/^55(\d{2})(\d{5})(\d{4})$/, '($1) $2-$3')) + '</a>' : '') + ' ou pelo Instagram <a href="' + h(brand.instagram) + '">@animakidsfestarm</a>.</p>')}
    ${section('Medição de visitas', '<p>Usamos o Vercel Web Analytics para contar visitas de forma agregada, sem cookies e sem identificar você.</p>')}
  </div></section>`);
}
