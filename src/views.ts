import { randomUUID } from 'node:crypto';
import { brand, config } from './config.ts';
import { attributionKeys, stages, owners, canEdit } from './crm.ts';
import type { Fields } from './crm.ts';
import type { User } from './auth.ts';
import { db, json } from './db.ts';
import type { Row } from './db.ts';
import { choiceTypes, defaultSlug, formOptions, pagePath, questionTypes, themes } from './forms.ts';
import type { CaptureForm, Question } from './forms.ts';
import { channels, listLinks, sourceReport } from './links.ts';
import { defaultFormConfig } from './defaults.ts';
import type { TrackedLink } from './links.ts';

export function h(value: unknown = '') {
  return String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]!);
}

const icons: Record<string, string> = {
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
  logout: '<path d="M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3M10 16l-4-4 4-4M6 12h10"/>'
};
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

export function layout(title: string, body: string, user?: User, page: 'home' | 'public' | 'crm' = user ? 'crm' : 'public', quoteLink = '/orcamento', theme = 'pink') {
  const image = config.publicUrl ? new URL(brand.shareImage, config.publicUrl).href : brand.shareImage;
  const head = `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${h(title)} | Anima Kids Festa</title>
  <meta name="theme-color" content="#EC035B"><link rel="preload" href="/fonts/lilita-one.woff2" as="font" type="font/woff2" crossorigin><link rel="preload" href="/fonts/poppins-400.woff2" as="font" type="font/woff2" crossorigin>
  ${page === 'home' ? `<meta name="description" content="${h(brand.description)}"><meta property="og:title" content="${h(brand.title)}"><meta property="og:description" content="${h(brand.description)}"><meta property="og:image" content="${h(image)}"><meta property="og:type" content="website"><meta property="og:locale" content="pt_BR">` : ''}
  <link rel="icon" href="${h(brand.logo)}"><link rel="stylesheet" href="/styles.css"></head>`;
  if (user) {
    const links = [['/crm', 'Funil'], ['/crm?view=lista', 'Lista'], ['/crm/agenda', 'Agenda'], ...(user.role === 'admin' ? [['/crm/paginas', 'Páginas'], ['/crm/links', 'Links e UTMs'], ['/crm/equipe', 'Equipe']] : [])];
    return `${head}<body class="crm"><a href="#conteudo" class="skip">Ir para o conteúdo</a><header class="crm-bar"><div class="crm-bar-inner">
    <a class="crm-brand" href="/crm">${wordmark}<span class="crm-tag">CRM</span></a>
    <nav aria-label="CRM">${links.map(([href, label]) => `<a href="${href}">${label}</a>`).join('')}</nav>
    <div class="crm-user"><span class="avatar" aria-hidden="true">${h(initials(user.name))}</span><span class="crm-user-name">${h(user.name)}<small>${user.role === 'admin' ? 'Administrador' : 'Atendente'}</small></span>
    <form method="post" action="/crm/sair"><button class="icon-button" title="Sair" aria-label="Sair">${icon('logout')}</button></form></div></div></header>
    <main id="conteudo">${body}</main></body></html>`;
  }
  const nav = page === 'home'
    ? '<nav aria-label="Navegação principal"><a href="#carretinha">A carretinha</a><a href="#como-funciona">Como reservar</a><a href="#duvidas">Dúvidas</a></nav>'
    : '';
  return `${head}<body class="${page} theme-${h(theme)}"><a href="#conteudo" class="skip">Ir para o conteúdo</a><header class="site-header"><div class="wrap nav"><a class="home-link" href="/" aria-label="Anima Kids Festa, página inicial">${wordmark}</a>${nav}
  ${page === 'home' ? `<a class="button button-pink small nav-cta" href="${h(quoteLink)}">Pedir orçamento</a>` : ''}</div></header>
  <main id="conteudo">${body}</main>
  <footer class="site-footer"><div class="wrap footer"><div class="footer-brand">${wordmark}<p>A diversão vai até você.</p></div>
  <nav aria-label="Canais oficiais"><a href="${h(brand.instagram)}">${icon('instagram')} @animakidsfestarm</a>${brand.whatsapp ? `<a href="${wa(brand.whatsapp)}">${icon('chat')} WhatsApp</a>` : ''}${brand.privacy ? `<a href="${h(brand.privacy)}">${icon('lock')} Política de privacidade</a>` : ''}</nav></div>
  <div class="rainbow" aria-hidden="true"></div></footer></body></html>`;
}

const confetti = '<div class="confetti" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i></div>';

export function landing(params: URLSearchParams) {
  const query = new URLSearchParams({ origin: '/' });
  for (const key of attributionKeys) if (params.get(key)) query.set(key, params.get(key)!.slice(0, 250));
  const link = '/orcamento?' + query;
  const cta = (extra = '') => `<a class="button button-sun ${extra}" href="${h(link)}">${h(brand.cta)} ${icon('arrow')}</a>`;
  const gallery = brand.gallery.map(item => `<figure class="photo"><img loading="lazy" src="${h(item.image)}" alt="${h(item.caption)}"><figcaption>${h(item.caption)}</figcaption></figure>`).join('');
  const testimonials = brand.testimonials.map(item => `<blockquote class="quote-card">${icon('star')}<p>${h(item.quote)}</p><cite>${h(item.attribution)}</cite></blockquote>`).join('');
  const faq = brand.faq.map(item => `<details><summary>${h(item.question)}</summary><p>${h(item.answer)}</p></details>`).join('');
  const benefits = [
    ['ruler', 'pink', '9 metros de playground', 'Escorregador e estrutura para brincar, tudo em uma carretinha parque.'],
    ['truck', 'sky', 'A diversão vai até você', 'A carretinha é levada até o local da festa e chega pronta para brincar.'],
    ['heart', 'sun', 'Sem trabalho para os pais', 'Você recebe os convidados. A atração principal da festa já está garantida.'],
    ['party', 'green', 'Aniversários e eventos', 'Uma atração que vira o centro da festa e rende as melhores fotos.']
  ];
  return layout(brand.title, `<section class="hero">${confetti}<div class="wrap hero-grid">
    <div class="hero-copy">
      <p class="badge">${icon('star')} A única carretinha parque de 9 metros de Rolim de Moura</p>
      <h1 class="display">A diversão vai <span>até você!</span></h1>
      <p class="lead">Leve a carretinha da Anima Kids Festa para a sua festa. Um playground móvel que chega pronto ao local do evento, com escorregador e muita brincadeira.</p>
      <div class="hero-actions">${cta('button-lg')}</div>
      <ul class="hero-points"><li>${icon('check')} Leva menos de 1 minuto</li><li>${icon('check')} Atendimento pelo WhatsApp</li></ul>
    </div>
    <div class="hero-art"><span class="balloon b1" aria-hidden="true"></span><span class="balloon b2" aria-hidden="true"></span><span class="balloon b3" aria-hidden="true"></span>
      <div class="hero-disc">${brand.hero ? `<img class="hero-photo" src="${h(brand.hero)}" alt="Carretinha da Anima Kids Festa em uma festa" fetchpriority="high">` : `<img class="hero-emblem" src="${h(brand.mascot)}" alt="Mascote hamster da Anima Kids Festa acenando na frente da carretinha parque" width="640" height="640" fetchpriority="high">`}</div>
      <p class="bubble">Pensou em diversão?</p>
    </div></div><div class="scallop" aria-hidden="true"></div></section>
  <div class="ticker" aria-hidden="true"><div>${Array(2).fill('<span>Playground de 9 metros</span><span>✦</span><span>Vai até o local da festa</span><span>✦</span><span>Aniversários e eventos</span><span>✦</span><span>Rolim de Moura</span><span>✦</span>').join('')}</div></div>
  <section class="section creme" id="carretinha"><div class="wrap">
    <div class="section-head"><p class="kicker">A carretinha parque</p><h2 class="title-outline">Um parque de diversões sobre rodas</h2>
    <p class="lead dark">A carretinha da Anima Kids Festa leva um playground completo até a sua festa. As crianças brincam juntas e o evento ganha uma atração que ninguém esquece.</p></div>
    <ul class="benefits">${benefits.map(([name, color, title, text]) => `<li class="benefit tone-${color}"><span class="benefit-icon">${icon(name)}</span><h3>${title}</h3><p>${text}</p></li>`).join('')}</ul>
  </div></section>
  ${gallery || testimonials ? `<section class="section"><div class="wrap"><div class="section-head"><p class="kicker">Festas de verdade</p><h2 class="title-outline">A Anima Kids Festa nos eventos</h2></div><div class="gallery">${gallery}${testimonials}</div></div></section>` : ''}
  <section class="section sky" id="como-funciona"><div class="clouds" aria-hidden="true"></div><div class="wrap">
    <div class="section-head center"><p class="kicker">Como reservar</p><h2 class="title-outline">Garantir a data é simples</h2></div>
    <ol class="steps">
      <li><span class="step-num">1</span><h3>Conte sobre a festa</h3><p>Nome, WhatsApp, cidade e data. Leva menos de 1 minuto.</p></li>
      <li><span class="step-num">2</span><h3>A equipe confere a agenda</h3><p>Verificamos a disponibilidade da carretinha para a data e o local.</p></li>
      <li><span class="step-num">3</span><h3>Receba a proposta e confirme</h3><p>Com tudo combinado pelo WhatsApp, a data fica reservada para a sua festa.</p></li>
    </ol>
    <div class="center-actions">${cta()}</div>
  </div></section>
  <section class="section creme" id="duvidas"><div class="wrap faq">
    <div class="faq-side"><p class="kicker">Dúvidas</p><h2 class="title-outline">Perguntas frequentes</h2><img class="faq-mascot" src="/media/mascote-hamster-640.webp" alt="" width="447" height="603" loading="lazy">
    ${brand.whatsapp ? `<a class="button button-ghost" href="${wa(brand.whatsapp)}">${icon('chat')} Perguntar pelo WhatsApp</a>` : ''}</div>
    <div class="faq-list">${faq}</div></div></section>
  <section class="final">${confetti}<div class="wrap final-grid"><img class="final-mascot" src="/media/mascote-hamster-640.webp" alt="Mascote hamster da Anima Kids Festa acenando" width="447" height="603" loading="lazy">
    <div><h2 class="display small">Pensou em diversão?</h2><p class="lead">Garanta a data da sua festa. Conte onde e quando será o evento para consultar a disponibilidade.</p>${cta('button-lg')}</div></div></section>`, undefined, 'home', link);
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

export function quote(form: CaptureForm, values: Values, error?: FieldIssue) {
  const { config: setup } = form;
  const path = pagePath(form.slug);
  const hidden = ['request_id', 'origin', ...attributionKeys].map(key => `<input type="hidden" name="${key}" value="${h(values[key])}">`).join('');
  const field = (key: string, label: string, control: string, optional = false) =>
    `<div class="field"><label for="f-${key}">${h(label)}${optional ? ' <span class="optional">(opcional)</span>' : ''}</label>${control}${fieldError(error, key)}</div>`;
  const types = setup.type.options.map((item, index) => `<label class="pill"><input type="radio" name="type" value="${h(item)}"${values.type === item ? ' checked' : ''}${index === 0 && setup.type.required ? ' required' : ''}><span>${h(item)}</span></label>`).join('');
  return layout(form.headline, `<section class="capture">${confetti}<div class="wrap capture-grid">
    <div class="capture-intro">
      <img class="capture-mascot" src="/media/mascote-hamster-640.webp" alt="" width="447" height="603">
      <h1 class="display">${h(form.headline)}</h1>
      ${form.intro ? `<p class="lead">${h(form.intro)}</p>` : ''}
      <ol class="next-steps" aria-label="O que acontece depois do envio"><li><span>1</span>Você envia os dados da festa</li><li><span>2</span>A equipe consulta a disponibilidade</li><li><span>3</span>Você recebe a proposta pelo WhatsApp</li></ol>
    </div>
    <form class="form-card" action="${h(path)}" method="post" novalidate>${hidden}<div class="rainbow" aria-hidden="true"></div><div class="form-body">
      ${error ? `<div class="alert" role="alert"><strong>Confira o formulário.</strong> ${h(error.message)}</div>` : ''}
      ${field('name', setup.labels.name, `<input id="f-name" name="name" autocomplete="name" required minlength="2" maxlength="120" value="${h(values.name)}"${invalid(error, 'name')}>`)}
      ${field('phone', setup.labels.phone, `<input id="f-phone" type="tel" name="phone" autocomplete="tel-national" inputmode="tel" required maxlength="25" placeholder="(69) 99999-0000" value="${h(values.phone)}"${invalid(error, 'phone')}>`)}
      ${setup.city.enabled ? field('city', setup.city.label, `<input id="f-city" name="city" autocomplete="address-level2"${setup.city.required ? ' required' : ''} maxlength="100" value="${h(values.city)}"${invalid(error, 'city')}>`, !setup.city.required) : ''}
      ${setup.date.enabled ? `<div class="field"><label for="f-date">${h(setup.date.label)}${setup.date.required ? '' : ' <span class="optional">(opcional)</span>'}</label><input id="f-date" type="date" name="date" value="${h(values.date)}"${invalid(error, 'date')}>
        <label class="check"><input type="checkbox" name="unknown" value="1"${checked(values.unknown === '1')}> Ainda não defini a data</label>${fieldError(error, 'date')}</div>` : ''}
      ${setup.type.enabled ? `<fieldset class="field"${invalid(error, 'type')}><legend>${h(setup.type.label)}${setup.type.required ? '' : ' <span class="optional">(opcional)</span>'}</legend><div class="pills">${types}</div>${fieldError(error, 'type')}</fieldset>` : ''}
      ${setup.questions.map(question => questionInput(question, values, error)).join('')}
      ${setup.notes.enabled ? field('notes', setup.notes.label, `<textarea id="f-notes" name="notes" rows="3" maxlength="1500" aria-describedby="privacy-note">${h(values.notes)}</textarea>`, true) : ''}
      <p class="privacy" id="privacy-note">${icon('lock')}<span>Usamos seus dados só para responder a este pedido. Não informe nomes, fotos ou outros dados de crianças.${brand.privacy ? ` <a href="${h(brand.privacy)}">Política de privacidade</a>.` : ''}</span></p>
      <button class="button button-pink button-lg button-block" type="submit">${h(form.submit_label)} ${icon('send')}</button>
    </div></form></div></section>`, undefined, 'public', path, form.theme);
}

export function quoteStart(form: CaptureForm, params: URLSearchParams) {
  return quote(form, Object.fromEntries([
    ...attributionKeys.map(key => [key, (params.get(key) || '').slice(0, 250)]),
    ['request_id', randomUUID()], ['origin', params.get('origin') === '/' ? '/' : pagePath(form.slug)]
  ]));
}

export function thanks(form: CaptureForm) {
  return layout('Pedido recebido', `<section class="capture done">${confetti}<div class="wrap narrow"><div class="form-card thanks"><div class="rainbow" aria-hidden="true"></div><div class="form-body center">
    <span class="done-icon">${icon('check')}</span><h1 class="display small dark">Pedido recebido!</h1><p class="lead dark">${h(form.success_message)}</p>
    ${brand.whatsapp ? `<a class="button button-whats button-lg" href="${wa(brand.whatsapp)}">${icon('chat')} Falar agora no WhatsApp</a>` : ''}
    <p><a href="/">Voltar à página inicial</a></p></div></div></div></section>`, undefined, 'public', '/orcamento', form.theme);
}

export function unavailable() {
  return layout('Página indisponível', `<section class="capture done">${confetti}<div class="wrap narrow"><div class="form-card"><div class="rainbow" aria-hidden="true"></div><div class="form-body center">
    <h1 class="display small dark">Esta página não está mais no ar</h1><p class="lead dark">Você ainda pode pedir seu orçamento pela página principal.</p>
    <a class="button button-pink" href="/orcamento">Pedir orçamento ${icon('arrow')}</a></div></div></div></section>`);
}

export function setup(values: Values = {}, error?: FieldIssue) {
  const input = (key: string, label: string, type = 'text', extra = '') => `<div class="field"><label for="${key}">${label}</label><input id="${key}" name="${key}" type="${type}" value="${type === 'password' ? '' : h(values[key])}"${extra}${invalid(error, key)}>${fieldError(error, key)}</div>`;
  return layout('Primeiro acesso', `<section class="capture login">${confetti}<div class="wrap narrow"><form class="form-card" method="post" action="/crm/configurar"><div class="rainbow" aria-hidden="true"></div><div class="form-body">
    <h1 class="display small dark">Primeiro acesso</h1><p class="muted">Crie a conta de administrador do CRM. Esta tela some depois que a primeira conta existir.</p>${error && !error.field ? alert(error.message) : ''}
    ${input('token', 'Código de configuração (SETUP_TOKEN)', 'password', ' required autocomplete="off"')}${input('name', 'Seu nome', 'text', ' required maxlength="80" autocomplete="name"')}
    ${input('email', 'E-mail', 'email', ' required maxlength="254" autocomplete="username"')}${input('password', 'Senha (mínimo de 12 caracteres)', 'password', ' required minlength="12" maxlength="256" autocomplete="new-password"')}
    <button class="button button-pink button-block">Criar administrador</button></div></form></div></section>`);
}

export function team(user: User, people: Row[], values: Values = {}, error?: FieldIssue, saved = false) {
  return layout('Equipe', `<section class="crm-page"><div class="page-head"><div><p class="kicker">Acessos</p><h1>Equipe</h1><p class="muted">Administradores gerenciam páginas, links e a equipe. Atendentes cuidam das oportunidades.</p></div></div>
  ${saved ? '<p class="notice" role="status">Equipe atualizada.</p>' : ''}${error && !error.field ? `<p class="alert" role="alert">${h(error.message)}</p>` : ''}
  <div class="editor-grid"><section class="panel"><h2>Pessoas com acesso</h2><ul class="link-list">${people.map(person => `<li><div class="link-main"><strong>${h(person.name)}</strong><span class="muted">${h(person.email)}</span>
    <span class="chip">${person.role === 'admin' ? 'Administrador' : 'Atendente'}${person.active ? '' : ' · desativado'}</span></div>
    ${Number(person.id) === user.id ? '' : `<form method="post" action="/crm/equipe" class="card-actions"><input type="hidden" name="action" value="toggle"><input type="hidden" name="id" value="${h(person.id)}"><button class="button button-ghost small">${person.active ? 'Desativar acesso' : 'Reativar acesso'}</button></form>`}</li>`).join('')}</ul></section>
  <form class="panel fields" method="post" action="/crm/equipe"><h2>${icon('plus')} Novo acesso</h2>
    <label>Nome<input name="name" required maxlength="80" value="${h(values.name)}"${invalid(error, 'name')}>${fieldError(error, 'name')}</label>
    <label>E-mail<input name="email" type="email" required maxlength="254" value="${h(values.email)}"${invalid(error, 'email')}>${fieldError(error, 'email')}</label>
    <label>Senha inicial <span class="optional">(mínimo de 12 caracteres)</span><input name="password" type="password" required minlength="12" maxlength="256" autocomplete="new-password"${invalid(error, 'password')}>${fieldError(error, 'password')}</label>
    <label>Perfil<select name="role">${option('attendant', 'Atendente', values.role || 'attendant')}${option('admin', 'Administrador', values.role)}</select></label>
    <button class="button button-pink">Criar acesso</button></form></div></section>`, user);
}

export function login(email = '', error?: string) {
  return layout('Entrar no CRM', `<section class="capture login">${confetti}<div class="wrap narrow"><form class="form-card" method="post" action="/crm/entrar"><div class="rainbow" aria-hidden="true"></div><div class="form-body">
    <h1 class="display small dark">Entrar no CRM</h1><p class="muted">Área exclusiva da equipe Anima Kids Festa.</p>${alert(error)}
    <div class="field"><label for="email">E-mail</label><input id="email" name="email" type="email" autocomplete="username" maxlength="254" required value="${h(email)}"></div>
    <div class="field"><label for="password">Senha</label><input id="password" name="password" type="password" autocomplete="current-password" required maxlength="256"></div>
    <button class="button button-pink button-block">Entrar</button></div></form></div></section>`);
}

type Lead = Row;
const stageLabel = (value: unknown) => stages[value as keyof typeof stages];
const stageBadge = (value: unknown) => `<span class="stage-badge stage-${h(value)}">${h(stageLabel(value))}</span>`;

export async function dashboard(user: User, params: URLSearchParams, rows: Lead[], totals: Record<string, number>, list: boolean) {
  const [ownerList, formList] = await Promise.all([owners(), formOptions()]);
  const value = (key: string) => params.get(key) || '';
  const base = new URLSearchParams([...params].filter(([key]) => key !== 'view')).toString();
  const filtered = [...params].some(([key, item]) => key !== 'view' && item);
  const table = `<div class="table-card"><table><thead><tr><th>Contato</th><th>Evento</th><th>Etapa</th><th>Responsável</th><th>Página</th><th>Entrada</th></tr></thead><tbody>${rows.map(row => `<tr>
    <td><a class="strong-link" href="/crm/oportunidades/${row.id}">${h(row.contact_name)}</a><small>${h(phoneLabel(row.phone))}</small></td>
    <td>${h(row.city || '—')}<small>${date(row.event_date)}${row.event_type ? ' · ' + h(row.event_type) : ''}</small></td><td>${stageBadge(row.stage)}</td>
    <td>${h(row.owner || 'Sem responsável')}</td><td>${h(row.form_name || row.origin)}<small>${h(row.origin)}</small></td><td>${timestamp(row.created_at)}</td></tr>`).join('')}</tbody></table></div>`;
  const board = `<div class="board" tabindex="0" aria-label="Funil comercial com rolagem horizontal">${Object.entries(stages).map(([key, label]) => {
    const leads = rows.filter(row => row.stage === key);
    return `<section class="lane lane-${key}"><h2>${label} <span>${leads.length}</span></h2>${leads.length ? leads.map(row => `<a class="lead-card" href="/crm/oportunidades/${row.id}">
      <strong>${h(row.contact_name)}</strong><span class="lead-meta">${icon('pin')} ${h(row.city || 'Cidade a definir')}</span><span class="lead-meta">${icon('calendar')} ${date(row.event_date)}</span>
      ${row.proposal_cents != null ? `<span class="lead-value">${money(row.proposal_cents)}</span>` : ''}
      <span class="lead-foot"><span class="avatar xs" aria-hidden="true">${h(initials(row.owner || '–'))}</span>${h(row.owner || 'Sem responsável')}${row.follow_up ? `<em title="Próximo retorno">${date(row.follow_up)}</em>` : ''}</span></a>`).join('') : '<p class="lane-empty">Nenhuma oportunidade</p>'}</section>`;
  }).join('')}</div>`;
  const metric = (key: string, label: string, name: string, tone: string) => `<article class="metric tone-${tone}"><span class="metric-icon">${icon(name)}</span><div><span>${label}</span><strong>${totals[key] || 0}</strong></div></article>`;
  return layout('CRM comercial', `<section class="crm-page"><div class="page-head"><div><p class="kicker">Visão geral</p><h1>Oportunidades</h1></div>
    <div class="view-tabs" role="tablist"><a href="/crm?${h(base)}"${list ? '' : ' aria-current="page"'}>Funil</a><a href="/crm?${h(base)}${base ? '&amp;' : ''}view=lista"${list ? ' aria-current="page"' : ''}>Lista</a></div></div>
  <div class="metrics">${metric('new', 'Novos leads', 'users', 'sky')}${metric('proposal', 'Propostas enviadas', 'send', 'sun')}${metric('confirmed', 'Eventos confirmados', 'party', 'green')}</div>
  <details class="filter-box"${filtered ? ' open' : ''}><summary>Buscar e filtrar${filtered ? ' · filtros ativos' : ''}</summary><form class="filters panel" action="/crm"><input type="hidden" name="view" value="${list ? 'lista' : 'kanban'}">
    <label class="grow">Buscar<input name="q" type="search" maxlength="120" placeholder="Nome ou telefone" value="${h(value('q'))}"></label>
    <label>Etapa<select name="stage"><option value="">Todas</option>${stageOptions(value('stage'))}</select></label>
    <label>Responsável<select name="owner"><option value="">Todos</option>${option('none', 'Sem responsável', value('owner'))}${ownerOptions(ownerList, value('owner'))}</select></label>
    <label>Página de captura<select name="form"><option value="">Todas</option>${formList.map(row => option(row.id, row.name, value('form'))).join('')}</select></label>
    <label>Origem ou UTM<input name="origin" maxlength="250" placeholder="instagram, cartao…" value="${h(value('origin'))}"></label>
    <label>De<input name="from" type="date" value="${h(value('from'))}"></label><label>Até<input name="to" type="date" value="${h(value('to'))}"></label>
    <div class="filter-actions"><button class="button button-navy small">Filtrar</button>${filtered ? `<a class="button button-ghost small" href="/crm${list ? '?view=lista' : ''}">Limpar</a>` : ''}</div></form></details>
  <p class="muted small-note">O período filtra a entrada das oportunidades. Os indicadores contam as oportunidades que entraram em cada etapa no período.</p>
  ${list ? (rows.length ? table : '<p class="empty panel">Nenhuma oportunidade encontrada.</p>') : board}</section>`, user);
}

export async function detail(user: User, row: Lead, values?: Fields, error?: string) {
  const ownerList = user.role === 'admin' ? await owners() : [];
  const form: Record<string, unknown> = values || {
    ...row, owner: row.owner_id, proposal: row.proposal_cents == null ? '' : (Number(row.proposal_cents) / 100).toFixed(2).replace('.', ',')
  };
  const campaign = Object.entries(json<Record<string, string>>(row.campaign, {})).map(([key, item]) => `<dt>${h(campaignLabels[key] || key)}</dt><dd>${h(item)}</dd>`).join('');
  const answers = json<{ label: string; value: string }[]>(row.answers, []).map(item => `<dt>${h(item.label)}</dt><dd class="preserve">${h(item.value)}</dd>`).join('');
  const history = await db.all('SELECT h.*, u.name FROM history h LEFT JOIN users u ON u.id=h.user_id WHERE h.opportunity_id=? ORDER BY h.id DESC', row.id);
  const origin = row.origin === '/' ? 'Landing page (/)' : row.origin === '/orcamento' ? 'Link direto do orçamento (/orcamento)' : 'Link direto da página (' + row.origin + ')';
  const editor = `<form class="panel fields sticky" method="post" action="/crm/oportunidades/${row.id}"><h2>Atendimento</h2>
  <input type="hidden" name="version" value="${h(form.version)}">
  <label>Etapa<select name="stage">${stageOptions(form.stage)}</select></label>
  ${user.role === 'admin' ? `<label>Responsável<select name="owner"><option value="">Sem responsável</option>${ownerOptions(ownerList, form.owner)}</select></label>` : `<p class="muted">Responsável: ${h(row.owner || user.name)}</p>`}
  <div class="field-pair"><label>Data do evento<input type="date" name="event_date" value="${h(form.event_date)}"></label>
  <label>Próximo retorno<input type="date" name="follow_up" value="${h(form.follow_up)}"></label></div>
  <label>Valor da proposta (R$)<input name="proposal" inputmode="decimal" maxlength="12" value="${h(form.proposal)}" placeholder="1200,50"></label>
  <label class="check"><input type="checkbox" name="availability" value="1"${checked(form.availability === '1')}> Verifiquei a disponibilidade para confirmar o evento</label>
  <label>Motivo da perda <span class="optional">(etapa Perdido)</span><input name="lost_reason" maxlength="500" value="${h(form.lost_reason)}"></label>
  <label>Nova anotação<textarea name="annotation" maxlength="1500" rows="3" placeholder="O que foi combinado com o cliente?">${h(form.annotation)}</textarea></label><button class="button button-pink button-block">Salvar atendimento</button></form>`;
  return layout('Oportunidade', `<section class="crm-page"><a class="back" href="/crm">← Voltar ao funil</a>
  <div class="page-head"><div><h1>${h(row.contact_name)}</h1><p class="head-meta">${stageBadge(row.stage)}<span>${h(row.city || 'Cidade a definir')}</span><span>${date(row.event_date)}</span></p></div>
  <a class="button button-whats" href="${wa(row.phone)}" target="_blank" rel="noopener noreferrer">${icon('chat')} Abrir conversa no WhatsApp</a></div>${alert(error)}
  <div class="detail-grid"><div class="stack">
    <section class="panel"><h2>Contato e evento</h2><dl><dt>WhatsApp</dt><dd><a href="${wa(row.phone)}" target="_blank" rel="noopener noreferrer">${h(phoneLabel(row.phone))}</a></dd><dt>Tipo</dt><dd>${h(row.event_type || '—')}</dd><dt>Data</dt><dd>${date(row.event_date)}</dd><dt>Responsável</dt><dd>${h(row.owner || 'Sem responsável')}</dd><dt>Proposta</dt><dd>${money(row.proposal_cents)}</dd><dt>Próximo retorno</dt><dd>${row.follow_up ? date(row.follow_up) : '—'}</dd>${row.lost_reason ? `<dt>Motivo da perda</dt><dd>${h(row.lost_reason)}</dd>` : ''}<dt>Observações</dt><dd class="preserve">${h(row.notes || '—')}</dd></dl></section>
    ${answers ? `<section class="panel"><h2>Respostas da página</h2><dl>${answers}</dl></section>` : ''}
    <section class="panel"><h2>Origem</h2><dl><dt>Página de captura</dt><dd>${h(row.form_name || '—')}</dd>${row.link_name ? `<dt>Link rastreado</dt><dd>${h(row.link_name)}</dd>` : ''}<dt>Página de origem</dt><dd>${h(origin)}</dd>${campaign}</dl></section>
    <section class="panel"><h2>Histórico</h2><ol class="timeline">${history.map(item => `<li><small>${timestamp(item.created_at)} · ${h(item.name || 'Formulário público')}</small><p class="preserve">${h(item.detail)}</p></li>`).join('')}</ol></section></div>
  ${canEdit(user, row) ? editor : '<p class="panel">O responsável e os administradores podem editar esta oportunidade.</p>'}</div></section>`, user);
}

export function agenda(user: User, rows: Lead[]) {
  const months = new Map<string, Lead[]>();
  for (const row of rows) {
    const key = String(row.event_date).slice(0, 7);
    months.set(key, [...(months.get(key) || []), row]);
  }
  const monthName = (key: string) => new Intl.DateTimeFormat('pt-BR', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(key + '-01T12:00:00Z'));
  return layout('Agenda', `<section class="crm-page"><div class="page-head"><div><p class="kicker">Eventos confirmados</p><h1>Agenda</h1></div></div>
  ${rows.length ? [...months].map(([key, items]) => `<section class="agenda-month"><h2>${h(monthName(key))}</h2><ul class="agenda-list">${items.map(row => `<li><a href="/crm/oportunidades/${row.id}">
    <span class="agenda-day"><strong>${String(row.event_date).slice(8, 10)}</strong>${h(new Intl.DateTimeFormat('pt-BR', { weekday: 'short', timeZone: 'UTC' }).format(new Date(row.event_date + 'T12:00:00Z')))}</span>
    <span class="agenda-info"><strong>${h(row.contact_name)}</strong><span><time datetime="${h(row.event_date)}">${date(row.event_date)}</time> · ${h(row.event_type || 'Evento')} · ${h(row.city || 'Cidade a definir')}</span></span>
    <span class="agenda-owner"><span class="avatar xs" aria-hidden="true">${h(initials(row.owner || '–'))}</span>${h(row.owner || 'Sem responsável')}</span></a></li>`).join('')}</ul></section>`).join('') : '<p class="panel empty">Nenhum evento confirmado.</p>'}</section>`, user);
}

const absolute = (path: string, origin?: string) => (config.publicUrl?.origin || origin || 'http://' + config.host + ':' + config.port) + path;

export function pages(user: User, forms: CaptureForm[], host?: string) {
  return layout('Páginas de captura', `<section class="crm-page"><div class="page-head"><div><p class="kicker">Captação</p><h1>Páginas de captura</h1>
    <p class="muted">Crie páginas com perguntas próprias para cada campanha, cartão ou evento. Todo envio entra no funil como Novo lead.</p></div>
    <a class="button button-pink" href="/crm/paginas/nova">${icon('plus')} Nova página</a></div>
  <div class="page-cards">${forms.map(form => `<article class="page-card theme-${h(form.theme)}"><div class="page-card-top"><span class="status ${form.active ? 'on' : 'off'}">${form.active ? 'No ar' : 'Pausada'}</span><span class="muted">${form.leads} ${form.leads === 1 ? 'lead' : 'leads'}</span></div>
    <h2>${h(form.name)}</h2><p class="page-url">${h(absolute(pagePath(form.slug), host))}</p><p class="muted">${h(form.headline)} · ${form.config.questions.length} ${form.config.questions.length === 1 ? 'pergunta extra' : 'perguntas extras'}</p>
    <div class="card-actions"><a class="button button-navy small" href="/crm/paginas/${form.id}">${icon('edit')} Editar</a><a class="button button-ghost small" href="/crm/paginas/${form.id}#links">${icon('qr')} Links e QR</a><a class="button button-ghost small" href="${h(pagePath(form.slug))}" target="_blank" rel="noopener">${icon('external')} Abrir</a>
    <a class="button button-ghost small" href="/crm?view=lista&amp;form=${form.id}">${icon('users')} Leads</a></div></article>`).join('')}</div></section>`, user);
}

function questionEditor(question: Partial<Question> & { order?: number }, index: number, error?: FieldIssue) {
  const key = (name: string) => `q${index}_${name}`;
  const isNew = !question.label;
  return `<fieldset class="question-card${isNew ? ' is-new' : ''}"><legend>${isNew ? `${icon('plus')} Adicionar pergunta` : `Pergunta ${index + 1}`}</legend>
    <input type="hidden" name="${key('id')}" value="${h(question.id)}">
    <div class="q-grid"><label class="q-label">Pergunta<input name="${key('label')}" maxlength="160" placeholder="Ex.: Quantas crianças devem participar?" value="${h(question.label)}"${invalid(error, key('label'))}>${fieldError(error, key('label'))}</label>
    <label>Tipo de resposta<select name="${key('type')}">${Object.entries(questionTypes).map(([type, label]) => option(type, label, question.type || 'text')).join('')}</select></label>
    <label class="q-order">Ordem<input name="${key('order')}" inputmode="numeric" maxlength="3" value="${h(question.order ?? index + 1)}"></label></div>
    <label>Opções <span class="optional">(uma por linha, para escolha única ou múltipla)</span><textarea name="${key('options')}" rows="3"${invalid(error, key('options'))}>${h((question.options || []).join('\n'))}</textarea>${fieldError(error, key('options'))}</label>
    <label>Explicação <span class="optional">(opcional, aparece abaixo da pergunta)</span><input name="${key('help')}" maxlength="200" value="${h(question.help)}"></label>
    <div class="q-flags"><label class="check"><input type="checkbox" name="${key('required')}" value="1"${checked(question.required)}> Resposta obrigatória</label>
    ${isNew ? '' : `<label class="check danger"><input type="checkbox" name="${key('remove')}" value="1"> Remover pergunta</label>`}</div></fieldset>`;
}

export async function pageEditor(user: User, form: CaptureForm | undefined, values?: Fields, error?: FieldIssue, host?: string, saved = false) {
  const pageLinks = form ? await listLinks(form.id) : [];
  const current = form?.config ?? (defaultFormConfig as unknown as CaptureForm['config']);
  const v = (key: string, fallback: unknown) => values ? values[key] : fallback;
  const flag = (key: string, fallback: unknown) => checked(values ? values[key] === '1' : fallback);
  const isDefault = form?.slug === defaultSlug;
  let questions: (Partial<Question> & { order?: number })[] = form?.config.questions.map((question, index) => ({ ...question, order: index + 1 })) || [];
  if (values) {
    questions = [];
    for (let index = 0; index < Math.min(Number(values.q_count) || 0, 40); index++) {
      const key = (name: string) => values[`q${index}_${name}`] || '';
      if (!key('label') && index < Number(values.q_count) - 1) continue;
      questions.push({ id: key('id'), label: key('label'), type: key('type') as Question['type'], options: key('options').split(/\r?\n/).filter(Boolean), help: key('help'), required: key('required') === '1', order: Number(key('order')) || index + 1 });
    }
    questions = questions.filter(question => question.label);
  }
  const all = [...questions, { order: questions.length + 1 }];
  const url = form ? absolute(pagePath(form.slug), host) : '';
  const standard = (name: 'city' | 'date' | 'type' | 'notes', title: string, extra = '') => {
    const item = current?.[name] as { enabled: boolean; required?: boolean; label: string } | undefined;
    return `<div class="std-field"><div class="std-head"><label class="switch"><input type="checkbox" name="${name}_enabled" value="1"${flag(name + '_enabled', item ? item.enabled : true)}><span>${title}</span></label>
    ${name === 'notes' ? '<span class="muted">Sempre opcional</span>' : `<label class="check"><input type="checkbox" name="${name}_required" value="1"${flag(name + '_required', item ? item.required : true)}> Obrigatória</label>`}</div>
    <label>Texto da pergunta<input name="${name}_label" maxlength="120" value="${h(v(name + '_label', item?.label))}"${invalid(error, name + '_label')}>${fieldError(error, name + '_label')}</label>${extra}</div>`;
  };
  return layout(form ? 'Editar página' : 'Nova página', `<section class="crm-page"><a class="back" href="/crm/paginas">← Páginas de captura</a>
  <div class="page-head"><div><h1>${form ? h(form.name) : 'Nova página de captura'}</h1>${form ? `<p class="page-url">${h(url)}</p>` : ''}</div>${form ? `<a class="button button-ghost" href="${h(pagePath(form.slug))}" target="_blank" rel="noopener">${icon('external')} Ver página</a>` : ''}</div>
  ${saved ? '<p class="notice" role="status">Página salva. As mudanças já estão no ar.</p>' : ''}${error ? `<p class="alert" role="alert">${h(error.message)}</p>` : ''}
  <div class="editor-grid${form ? '' : ' single'}"><form class="stack" method="post" action="${form ? '/crm/paginas/' + form.id : '/crm/paginas/nova'}"><input type="hidden" name="q_count" value="${all.length}">
    <section class="panel fields"><h2>Conteúdo da página</h2>
      <label>Nome interno <span class="optional">(só a equipe vê)</span><input name="name" required maxlength="80" placeholder="Ex.: Cartão de visita" value="${h(v('name', form?.name))}"${invalid(error, 'name')}>${fieldError(error, 'name')}</label>
      ${isDefault ? `<p class="muted">Endereço fixo: <strong>/orcamento</strong>. É a página usada pela landing.</p>` : `<label>Endereço da página<span class="slug-input"><span>/p/</span><input name="slug" required maxlength="60" placeholder="cartao" value="${h(v('slug', form?.slug))}"${invalid(error, 'slug')}></span>${fieldError(error, 'slug')}</label>`}
      <label>Título<input name="headline" required maxlength="90" placeholder="Garanta a data da sua festa" value="${h(v('headline', form?.headline ?? 'Garanta a data da sua festa'))}"${invalid(error, 'headline')}>${fieldError(error, 'headline')}</label>
      <label>Texto de apoio<textarea name="intro" rows="2" maxlength="400"${invalid(error, 'intro')}>${h(v('intro', form?.intro ?? 'Conte onde e quando será o evento e a equipe consulta a disponibilidade da carretinha para você.'))}</textarea>${fieldError(error, 'intro')}</label>
      <label>Texto do botão de envio<input name="submit_label" required maxlength="60" value="${h(v('submit_label', form?.submit_label ?? 'Consultar disponibilidade e orçamento'))}"${invalid(error, 'submit_label')}>${fieldError(error, 'submit_label')}</label>
      <label>Mensagem depois do envio<textarea name="success_message" rows="2" maxlength="300"${invalid(error, 'success_message')}>${h(v('success_message', form?.success_message ?? 'Recebemos seu pedido. A equipe da Anima Kids Festa vai entrar em contato pelo WhatsApp informado.'))}</textarea>${fieldError(error, 'success_message')}</label>
      <fieldset class="swatches"><legend>Cor principal</legend>${Object.entries(themes).map(([key, label]) => `<label class="swatch swatch-${key}"><input type="radio" name="theme" value="${key}"${(v('theme', form?.theme ?? 'pink')) === key ? ' checked' : ''}><span>${label}</span></label>`).join('')}</fieldset>
      ${isDefault ? '' : `<label class="switch"><input type="checkbox" name="active" value="1"${flag('active', form ? form.active : true)}><span>Página no ar</span></label>`}
    </section>
    <section class="panel fields"><h2>Campos principais</h2><p class="muted">Nome e WhatsApp são sempre obrigatórios, porque criam o contato no CRM.</p>
      <div class="field-pair"><label>Pergunta do nome<input name="label_name" maxlength="120" value="${h(v('label_name', current?.labels.name ?? 'Nome do responsável pela festa'))}"${invalid(error, 'label_name')}></label>
      <label>Pergunta do WhatsApp<input name="label_phone" maxlength="120" value="${h(v('label_phone', current?.labels.phone ?? 'WhatsApp com DDD'))}"${invalid(error, 'label_phone')}></label></div>
      ${standard('city', 'Cidade do evento')}${standard('date', 'Data do evento')}
      ${standard('type', 'Tipo de evento', `<label>Opções <span class="optional">(uma por linha)</span><textarea name="type_options" rows="4"${invalid(error, 'type_options')}>${h(v('type_options', (current?.type.options ?? ['Aniversário infantil', 'Evento escolar', 'Evento de empresa', 'Outro']).join('\n')))}</textarea>${fieldError(error, 'type_options')}</label>`)}
      ${standard('notes', 'Observações livres')}
    </section>
    <section class="panel fields"><h2>Perguntas extras</h2><p class="muted">Preencha o último bloco para adicionar uma pergunta. Depois de salvar, aparece um novo bloco em branco.</p>
      ${all.map((question, index) => questionEditor(question, index, error)).join('')}</section>
    <div class="save-bar"><button class="button button-pink button-lg">${form ? 'Salvar alterações' : 'Criar página'}</button></div>
  </form>
  ${form ? `<aside class="stack"><section class="panel" id="links"><h2>${icon('qr')} Links e QR Codes</h2><p class="muted">Crie um link para cada canal. Cada um registra suas UTMs e gera um QR Code para os cartões.</p>
    ${linkRows(pageLinks, host)}<a class="button button-pink small" href="/crm/links/novo?target=${form.id}">${icon('plus')} Criar link para esta página</a></section></aside>` : ''}</div></section>`, user);
}

const shortUrl = (link: TrackedLink, host?: string) => absolute('/r/' + link.code, host);
function linkRows(links: TrackedLink[], host?: string) {
  if (!links.length) return '<p class="empty-inline">Nenhum link criado ainda.</p>';
  return `<ul class="link-list">${links.map(link => `<li><div class="link-main"><strong>${h(link.name)}</strong><span class="chip">${h(link.utm_source)} / ${h(link.utm_medium)}</span>
    <span class="page-url small">${h(shortUrl(link, host))}</span><span class="muted">${link.leads} ${link.leads === 1 ? 'lead' : 'leads'} · ${link.confirmed} ${link.confirmed === 1 ? 'confirmado' : 'confirmados'}</span></div>
    <div class="card-actions"><a class="button button-ghost small" href="/crm/links/${link.id}">${icon('qr')} QR e detalhes</a></div></li>`).join('')}</ul>`;
}

const targetOptions = (list: Named[], current: unknown) => `<option value="landing"${current === 'landing' ? ' selected' : ''}>Landing page (/)</option>` +
  list.map(row => option(row.id, 'Página: ' + row.name, current)).join('');

export async function linksPage(user: User, host?: string) {
  const [links, report] = await Promise.all([listLinks(), sourceReport()]);
  return layout('Links e UTMs', `<section class="crm-page"><div class="page-head"><div><p class="kicker">Rastreamento</p><h1>Links e UTMs</h1>
    <p class="muted">Use um link diferente em cada canal: Instagram, cartões, WhatsApp, anúncios. Cada lead chega ao CRM marcado com a origem certa.</p></div>
    <a class="button button-pink" href="/crm/links/novo">${icon('plus')} Novo link</a></div>
  <div class="links-grid"><section class="panel"><h2>Links rastreados</h2>${linkRows(links, host)}</section>
  <section class="panel"><h2>Leads por fonte</h2>${report.length ? `<table class="compact"><thead><tr><th>Fonte</th><th>Leads</th><th>Confirmados</th></tr></thead><tbody>${report.map(row => `<tr><td>${h(row.source)}</td><td>${row.leads}</td><td>${row.confirmed}</td></tr>`).join('')}</tbody></table>` : '<p class="empty-inline">Ainda não há leads.</p>'}
  <p class="muted small-note">Conta também os leads que chegaram por UTMs criadas fora do CRM.</p></section></div></section>`, user);
}

export async function linkEditor(user: User, link: TrackedLink | undefined, values?: Fields, error?: FieldIssue, host?: string, saved = false) {
  const formList = await formOptions();
  const v = (key: keyof TrackedLink | 'target', fallback: unknown) => values ? values[key] : fallback;
  const channel = v('channel', link?.channel ?? 'instagram_bio');
  return layout(link ? 'Link rastreado' : 'Novo link', `<section class="crm-page"><a class="back" href="/crm/links">← Links e UTMs</a>
  <div class="page-head"><div><h1>${link ? h(link.name) : 'Novo link rastreado'}</h1>${link ? `<p class="page-url">${h(shortUrl(link, host))}</p>` : ''}</div></div>
  ${saved ? '<p class="notice" role="status">Link salvo.</p>' : ''}${error ? `<p class="alert" role="alert">${h(error.message)}</p>` : ''}
  <div class="editor-grid"><form class="panel fields" method="post" action="${link ? '/crm/links/' + link.id : '/crm/links/novo'}"><h2>Configuração</h2>
    <label>Nome do link<input name="name" required maxlength="80" placeholder="Ex.: Cartão de visita da Dulce" value="${h(v('name', link?.name))}"${invalid(error, 'name')}>${fieldError(error, 'name')}</label>
    <label>Destino<select name="target"${invalid(error, 'target')}>${targetOptions(formList, String(v('target', link ? (link.form_id ?? 'landing') : 'landing')))}</select>${fieldError(error, 'target')}</label>
    <label>Canal<select name="channel">${Object.entries(channels).map(([key, item]) => option(key, item.label, channel)).join('')}</select>${fieldError(error, 'channel')}</label>
    <div class="field-pair"><label>Fonte (utm_source) <span class="optional">só para “Outro”</span><input name="utm_source" maxlength="60" value="${h(v('utm_source', link?.channel === 'outro' ? link.utm_source : ''))}"${invalid(error, 'utm_source')}>${fieldError(error, 'utm_source')}</label>
    <label>Mídia (utm_medium) <span class="optional">só para “Outro”</span><input name="utm_medium" maxlength="60" value="${h(v('utm_medium', link?.channel === 'outro' ? link.utm_medium : ''))}"${invalid(error, 'utm_medium')}>${fieldError(error, 'utm_medium')}</label></div>
    <div class="field-pair"><label>Campanha (utm_campaign)<input name="utm_campaign" required maxlength="60" placeholder="ferias_2027" value="${h(v('utm_campaign', link?.utm_campaign))}"${invalid(error, 'utm_campaign')}>${fieldError(error, 'utm_campaign')}</label>
    <label>Conteúdo (utm_content) <span class="optional">(opcional)</span><input name="utm_content" maxlength="60" placeholder="cartao_frente" value="${h(v('utm_content', link?.utm_content))}"></label></div>
    <p class="muted">Letras, números e espaços viram um código padronizado, como <code>ferias_2027</code>. Os canais prontos preenchem fonte e mídia sozinhos.</p>
    <button class="button button-pink button-lg">${link ? 'Salvar link' : 'Criar link e QR Code'}</button></form>
  ${link ? `<aside class="panel qr-panel"><h2>${icon('qr')} QR Code</h2><img class="qr-image" src="/crm/links/${link.id}/qrcode.svg" alt="QR Code do link ${h(link.name)}" width="240" height="240">
    <p class="page-url small">${h(shortUrl(link, host))}</p><p class="muted">O QR Code usa um link curto. Se você mudar a campanha ou o destino depois, os cartões já impressos continuam funcionando.</p>
    <div class="card-actions"><a class="button button-navy small" href="/crm/links/${link.id}/qrcode.png" download="qrcode-${h(link.code)}.png">Baixar PNG</a><a class="button button-ghost small" href="/crm/links/${link.id}/qrcode.svg" download="qrcode-${h(link.code)}.svg">Baixar SVG</a></div>
    <dl class="utm-list"><dt>utm_source</dt><dd>${h(link.utm_source)}</dd><dt>utm_medium</dt><dd>${h(link.utm_medium)}</dd><dt>utm_campaign</dt><dd>${h(link.utm_campaign)}</dd>${link.utm_content ? `<dt>utm_content</dt><dd>${h(link.utm_content)}</dd>` : ''}<dt>Leads</dt><dd>${link.leads} (${link.confirmed} confirmados)</dd></dl>
    ${config.publicUrl ? '' : '<p class="alert">Configure PUBLIC_URL com o endereço público do site antes de imprimir. Sem isso, o QR Code aponta para o endereço local.</p>'}</aside>` : ''}</div></section>`, user);
}
