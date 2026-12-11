import { randomUUID } from 'node:crypto';
import { brand, config } from './config.ts';
import { eventTypes, attributionKeys, stages, owners, canEdit, getLead } from './crm.ts';
import type { Fields } from './crm.ts';
import type { User } from './auth.ts';
import { db } from './db.ts';

export function h(value: unknown = '') {
  return String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]!);
}
const wordmark = `<span class="brand-lockup">${brand.logo ? `<img class="logo" src="${h(brand.logo)}" alt="" width="54" height="54">` : '<span class="brand-symbol" aria-hidden="true">✦</span>'}<span class="wordmark">Anima <span>Kids</span> Festa</span></span>`;
const option = (value: unknown, label: unknown, current: unknown) => `<option value="${h(value)}"${String(value) === String(current ?? '') ? ' selected' : ''}>${h(label)}</option>`;
const stageOptions = (value: unknown) => Object.entries(stages).map(([key, label]) => option(key, label, value)).join('');
const ownerOptions = (value: unknown) => owners().map(row => option(row.id, row.name, value)).join('');
const date = (value: unknown) => value ? String(value).slice(0, 10).split('-').reverse().join('/') : 'A definir';
const timestamp = (value: unknown) => new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short', timeZone: 'America/Sao_Paulo' }).format(new Date(String(value)));
const money = (value: unknown) => value == null ? '—' : new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(Number(value) / 100);
const wa = (phone: unknown) => 'https://wa.me/' + h(phone);
const phoneLabel = (value: unknown) => {
  const national = String(value ?? '').replace(/^55/, '');
  const match = national.match(/^(\d{2})(\d{4,5})(\d{4})$/);
  return match ? `(${match[1]}) ${match[2]}-${match[3]}` : String(value ?? '');
};
const campaignLabels: Record<string, string> = {
  utm_source: 'Fonte (utm_source)', utm_medium: 'Mídia (utm_medium)', utm_campaign: 'Campanha (utm_campaign)',
  utm_term: 'Termo (utm_term)', utm_content: 'Conteúdo (utm_content)', utm_id: 'ID da campanha (utm_id)', origem: 'Origem informada no link'
};
export const alert = (message?: string) => message ? `<p class="alert" role="alert">${h(message)}</p>` : '';

export function layout(title: string, body: string, user?: User, home = false, quoteLink = '/orcamento') {
  const image = config.publicUrl ? new URL(brand.shareImage, config.publicUrl).href : brand.shareImage;
  const nav = user
    ? '<a href="/crm">Visão geral</a><a href="/crm?view=lista">Lista</a><a href="/crm/agenda">Agenda</a><form method="post" action="/crm/sair"><button class="plain">Sair</button></form>'
    : '<a href="/#experiencia">A carretinha</a><a href="/#como-funciona">Como reservar</a><a href="/#duvidas">Dúvidas</a>';
  return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${h(title)} | Anima Kids Festa</title>
  ${home ? `<meta name="description" content="${h(brand.description)}"><meta property="og:title" content="${h(brand.title)}"><meta property="og:description" content="${h(brand.description)}"><meta property="og:image" content="${h(image)}"><meta property="og:type" content="website">` : ''}
  <link rel="stylesheet" href="/styles.css"></head><body class="${user ? 'crm' : home ? 'home' : 'public-page'}"><a href="#conteudo" class="skip">Ir para o conteúdo</a><header class="site-header"><div class="wrap nav"><a href="${user ? '/crm' : '/'}" aria-label="Anima Kids Festa">${wordmark}</a><nav aria-label="Navegação principal">${nav}</nav>
  ${user ? `<span class="user-name">${h(user.name)}</span>` : `<a class="button small nav-cta" href="${h(quoteLink)}">Pedir orçamento</a>`}</div></header>
  <main id="conteudo">${body}</main><footer><div class="wrap footer"><a href="/">${wordmark}</a><span>Animação infantil para festas e eventos</span><a href="${h(brand.instagram)}">Instagram</a>${brand.whatsapp ? `<a href="${wa(brand.whatsapp)}">WhatsApp</a>` : ''}${brand.privacy ? `<a href="${h(brand.privacy)}">Política de privacidade</a>` : ''}</div></footer></body></html>`;
}

export function landing(params: URLSearchParams) {
  const query = new URLSearchParams({ origin: '/' });
  for (const key of attributionKeys) if (params.get(key)) query.set(key, params.get(key)!.slice(0, 250));
  const link = '/orcamento?' + query;
  const cta = `<a class="button" href="${h(link)}">${h(brand.cta)}</a>`;
  const emblem = brand.mascot || brand.logo;
  const art = `<div class="hero-stage ${brand.hero ? 'has-photo' : ''}">
    <span class="stage-stars" aria-hidden="true"><i>✦</i><i>✷</i><i>✦</i></span>
    ${brand.hero ? `<img class="hero-photo" src="${h(brand.hero)}" alt="Carretinha da Anima Kids Festa em um evento" fetchpriority="high">` : ''}
    ${emblem ? `<img class="hero-emblem" src="${h(emblem)}" alt="Mascote da Anima Kids Festa com a carretinha" ${brand.hero ? '' : 'fetchpriority="high"'}>` : '<span class="stage-type" aria-hidden="true">Anima <em>Kids</em> Festa</span>'}
  </div>`;
  const gallery = brand.gallery.map(item => `<figure><img loading="lazy" src="${h(item.image)}" alt="${h(item.caption)}"><figcaption>${h(item.caption)}</figcaption></figure>`).join('');
  const testimonials = brand.testimonials.map(item => `<blockquote>${h(item.quote)}<cite>${h(item.attribution)}</cite></blockquote>`).join('');
  const faq = brand.faq.map(item => `<details><summary>${h(item.question)}</summary><p>${h(item.answer)}</p></details>`).join('');
  return layout(brand.title, `<section class="hero"><div class="wrap hero-grid"><div class="hero-copy"><p class="eyebrow">Carretinha para festas infantis</p><h1>A diversão chega <em>sobre rodas.</em></h1><p class="intro">Leve a carretinha da Anima Kids Festa para o seu evento. Informe a cidade e a data para consultar a disponibilidade.</p><div class="hero-actions">${cta}<a class="text-action" href="#experiencia">Conhecer a carretinha</a></div></div>${art}</div></section>
  <section class="wrap section experience" id="experiencia"><div><h2>Um parque de diversões em miniatura</h2><p class="intro">A carretinha reúne atrações para brincar em um só lugar. Conte à equipe onde será a festa para conferir as condições de instalação no seu espaço.</p></div>
  <ul class="feature-grid" aria-label="Atrações da carretinha"><li><span class="feature-symbol" aria-hidden="true">↷</span><strong>Escorregador</strong></li><li><span class="feature-symbol" aria-hidden="true">●</span><strong>Piscina de bolinhas</strong></li><li><span class="feature-symbol" aria-hidden="true">◎</span><strong>Túnel de atividades</strong></li></ul></section>
  ${gallery || testimonials ? `<section class="wrap section"><h2>A Anima Kids Festa nos eventos</h2><div class="steps">${gallery}${testimonials}</div></section>` : ''}
  <section class="how" id="como-funciona"><div class="wrap section"><h2>Como reservar a carretinha</h2><ol class="steps booking-steps">
  <li><h3>Conte sobre a festa</h3><p>Informe a cidade, o tipo de evento e seu WhatsApp.</p></li>
  <li><h3>Confira a disponibilidade</h3><p>A equipe conversa com você pelo WhatsApp para verificar a data e o local.</p></li>
  <li><h3>Confirme a contratação</h3><p>Confira a proposta e combine os detalhes com a equipe.</p></li></ol></div></section>
  ${faq ? `<section class="wrap section faq" id="duvidas"><div><h2>Dúvidas frequentes</h2>${brand.whatsapp ? `<a class="text-action" href="${wa(brand.whatsapp)}">Perguntar pelo WhatsApp</a>` : ''}</div><div>${faq}</div></section>` : ''}
  <section class="wrap closing"><div class="final-cta"><h2>A carretinha pode ir à sua festa?</h2>${cta}</div></section>`, undefined, true, link);
}

export function quote(values: Fields, error?: string) {
  const hidden = ['request_id', 'origin', ...attributionKeys].map(key => `<input type="hidden" name="${key}" value="${h(values[key])}">`).join('');
  return layout('Solicitar orçamento', `<section class="wrap section quote-grid"><div class="quote-intro"><a href="/" class="back">Voltar à página inicial</a><h1>Conte sobre a sua festa</h1><p class="intro">Envie os dados para a equipe consultar a disponibilidade e conversar com você pelo WhatsApp.</p>${brand.mascot ? `<img class="quote-emblem" src="${h(brand.mascot)}" alt="" width="200" height="200">` : ''}</div>
  <form class="panel fields" action="/orcamento" method="post">${hidden}
  ${alert(error)}<label>Nome do responsável<input name="name" autocomplete="name" required minlength="2" maxlength="120" value="${h(values.name)}"></label>
  <label>WhatsApp com DDD<input type="tel" name="phone" autocomplete="tel" required maxlength="25" placeholder="(00) 00000-0000" value="${h(values.phone)}"></label>
  <label>Cidade do evento<input name="city" required minlength="2" maxlength="100" value="${h(values.city)}"></label>
  <div class="field-pair"><label>Data do evento<input type="date" name="date" value="${h(values.date)}"></label>
  <label>Tipo de evento<select name="type" required><option value="">Selecione</option>${eventTypes.map(type => option(type, type, values.type)).join('')}</select></label></div>
  <label class="check"><input type="checkbox" name="unknown" value="1"${values.unknown === '1' ? ' checked' : ''}> Ainda não defini a data</label>
  <label>Observações <span class="muted">(opcional)</span><textarea name="notes" rows="3" maxlength="1500" aria-describedby="privacy-note">${h(values.notes)}</textarea></label>
  <p class="muted" id="privacy-note">A Anima Kids Festa usa os dados para atender seu pedido de orçamento. Evite incluir nomes, fotos ou outros dados pessoais de crianças.${brand.privacy ? ` <a href="${h(brand.privacy)}">Leia a política de privacidade.</a>` : ''}</p>
  <button class="button" type="submit">Enviar pedido de orçamento</button></form></section>`);
}

export function quoteStart(params: URLSearchParams) {
  return quote(Object.fromEntries([
    ...attributionKeys.map(key => [key, (params.get(key) || '').slice(0, 250)]),
    ['request_id', randomUUID()], ['origin', params.get('origin') === '/' ? '/' : '/orcamento']
  ]));
}

export function thanks() {
  return layout('Pedido recebido', `<section class="wrap section narrow"><div class="panel"><h1>Pedido recebido</h1><p class="intro">Recebemos seu pedido. A equipe da Anima Kids Festa vai entrar em contato pelo WhatsApp informado.</p>${brand.whatsapp ? `<a class="button" href="${wa(brand.whatsapp)}">Abrir WhatsApp da Anima Kids Festa</a>` : ''}<p><a href="/">Voltar à página inicial</a></p></div></section>`);
}

export function login(email = '', error?: string) {
  return layout('Entrar no CRM', `<section class="wrap section narrow"><form class="panel fields" method="post" action="/crm/entrar"><h1>Entrar no CRM</h1>${alert(error)}<label>E-mail<input name="email" type="email" autocomplete="username" maxlength="254" required value="${h(email)}"></label><label>Senha<input name="password" type="password" autocomplete="current-password" required maxlength="256"></label><button class="button">Entrar</button></form></section>`);
}

type Lead = NonNullable<ReturnType<typeof getLead>>;
const stageLabel = (value: unknown) => stages[value as keyof typeof stages];
export function dashboard(user: User, params: URLSearchParams, rows: Lead[], totals: Record<string, number>, list: boolean) {
  const value = (key: string) => params.get(key) || '';
  const table = `<div class="table-scroll"><table><thead><tr><th>Contato</th><th>Evento</th><th>Etapa</th><th>Responsável</th><th>Origem</th></tr></thead><tbody>${rows.map(row => `<tr><td><a href="/crm/oportunidades/${row.id}">${h(row.contact_name)}</a><small>${h(phoneLabel(row.phone))}</small></td><td>${h(row.city)}<small>${date(row.event_date)}</small></td><td>${stageLabel(row.stage)}</td><td>${h(row.owner || 'Sem responsável')}</td><td>${h(row.origin)}</td></tr>`).join('')}</tbody></table></div>`;
  const board = `<div class="board" tabindex="0" aria-label="Funil comercial com rolagem horizontal">${Object.entries(stages).map(([key, label]) => {
    const leads = rows.filter(row => row.stage === key);
    return `<section class="lane"><h2>${label} <span>${leads.length}</span></h2>${leads.length ? leads.map(row => `<a class="lead-card" href="/crm/oportunidades/${row.id}"><strong>${h(row.contact_name)}</strong><span>${h(row.city)} · ${date(row.event_date)}</span><small>${h(row.owner || 'Sem responsável')}</small></a>`).join('') : '<p class="muted">Sem oportunidades.</p>'}</section>`;
  }).join('')}</div>`;
  return layout('CRM comercial', `<section class="wrap section crm-wrap"><h1>CRM comercial</h1>
  <div class="metrics">${['new', 'proposal', 'confirmed'].map((key, index) => `<article><span>${['Novos leads', 'Propostas enviadas', 'Eventos confirmados'][index]}</span><strong>${totals[key] || 0}</strong></article>`).join('')}</div>
  <div class="view-tabs"><a href="/crm?${h(new URLSearchParams([...params].filter(([key]) => key !== 'view')).toString())}"${list ? '' : ' aria-current="page"'}>Kanban</a>
  <a href="/crm?${h(new URLSearchParams([...params].filter(([key]) => key !== 'view')).toString())}&amp;view=lista"${list ? ' aria-current="page"' : ''}>Lista</a></div>
  <form class="filters" action="/crm"><input type="hidden" name="view" value="${list ? 'lista' : 'kanban'}">
  <label>Nome ou telefone<input name="q" type="search" maxlength="120" value="${h(value('q'))}"></label>
  <label>Etapa<select name="stage"><option value="">Todas</option>${stageOptions(value('stage'))}</select></label>
  <label>Responsável<select name="owner"><option value="">Todos</option>${option('none', 'Sem responsável', value('owner'))}${ownerOptions(value('owner'))}</select></label>
  <label>Origem ou UTM source<input name="origin" maxlength="250" value="${h(value('origin'))}"></label>
  <label>De<input name="from" type="date" value="${h(value('from'))}"></label><label>Até<input name="to" type="date" value="${h(value('to'))}"></label>
  <button class="button small">Filtrar</button></form><p class="muted">O período filtra a entrada das oportunidades. Os indicadores usam a data de cada entrada na etapa.</p>
  ${list ? (rows.length ? table : '<p>Nenhuma oportunidade encontrada.</p>') : board}</section>`, user);
}

export function detail(user: User, row: Lead, values?: Fields, error?: string) {
  const form: Record<string, unknown> = values || {
    ...row, owner: row.owner_id, proposal: row.proposal_cents == null ? '' : (Number(row.proposal_cents) / 100).toFixed(2).replace('.', ',')
  };
  const campaign = Object.entries(JSON.parse(String(row.campaign))).map(([key, value]) => `<dt>${h(campaignLabels[key] || key)}</dt><dd>${h(value)}</dd>`).join('');
  const history = db.prepare('SELECT h.*, u.name FROM history h LEFT JOIN users u ON u.id=h.user_id WHERE h.opportunity_id=? ORDER BY h.id DESC').all(row.id);
  const editor = `<form class="panel fields" method="post" action="/crm/oportunidades/${row.id}"><h2>Atendimento</h2>
  <input type="hidden" name="version" value="${h(form.version)}">
  <label>Etapa<select name="stage">${stageOptions(form.stage)}</select></label>
  ${user.role === 'admin' ? `<label>Responsável<select name="owner"><option value="">Sem responsável</option>${ownerOptions(form.owner)}</select></label>` : `<p>Responsável: ${h(row.owner || user.name)}</p>`}
  <div class="field-pair"><label>Data do evento<input type="date" name="event_date" value="${h(form.event_date)}"></label>
  <label>Próximo retorno<input type="date" name="follow_up" value="${h(form.follow_up)}"></label></div>
  <label>Valor da proposta (R$)<input name="proposal" inputmode="decimal" maxlength="12" value="${h(form.proposal)}" placeholder="1200,50"></label>
  <label class="check"><input type="checkbox" name="availability" value="1"${form.availability === '1' ? ' checked' : ''}> Verifiquei a disponibilidade para confirmar o evento</label>
  <label>Motivo da perda (etapa Perdido)<input name="lost_reason" maxlength="500" value="${h(form.lost_reason)}"></label>
  <label>Nova anotação<textarea name="annotation" maxlength="1500" rows="3">${h(form.annotation)}</textarea></label><button class="button">Salvar atendimento</button></form>`;
  return layout('Oportunidade', `<section class="wrap section crm-wrap"><a class="back" href="/crm">Voltar ao funil</a><h1>${h(row.contact_name)}</h1><p>${stageLabel(row.stage)} · ${h(row.city)}</p>${alert(error)}
  <div class="detail-grid"><div class="stack"><section class="panel"><h2>Contato e evento</h2><dl><dt>WhatsApp</dt><dd><a href="${wa(row.phone)}" target="_blank" rel="noopener noreferrer">${h(phoneLabel(row.phone))} · Abrir conversa</a></dd><dt>Tipo</dt><dd>${h(row.event_type)}</dd><dt>Data</dt><dd>${date(row.event_date)}</dd><dt>Responsável</dt><dd>${h(row.owner || 'Sem responsável')}</dd><dt>Proposta</dt><dd>${money(row.proposal_cents)}</dd><dt>Próximo retorno</dt><dd>${row.follow_up ? date(row.follow_up) : '—'}</dd>${row.lost_reason ? `<dt>Motivo da perda</dt><dd>${h(row.lost_reason)}</dd>` : ''}<dt>Observações do pedido</dt><dd class="preserve">${h(row.notes || '—')}</dd><dt>Página de origem</dt><dd>${row.origin === '/' ? 'Landing page (/)' : 'Link direto do orçamento (/orcamento)'}</dd>${campaign}</dl></section>
  <section class="panel"><h2>Histórico</h2><ol class="history">${history.map(item => `<li><small>${timestamp(item.created_at)} · ${h(item.name || 'Formulário público')}</small><p class="preserve">${h(item.detail)}</p></li>`).join('')}</ol></section></div>
  ${canEdit(user, row) ? editor : '<p class="panel">O responsável e os administradores podem editar esta oportunidade.</p>'}</div></section>`, user);
}

export function agenda(user: User, rows: Lead[]) {
  return layout('Agenda', `<section class="wrap section crm-wrap"><h1>Agenda de eventos</h1><p class="intro">Eventos confirmados, em ordem de data.</p>${rows.length ? `<div class="table-scroll"><table><thead><tr><th>Data</th><th>Evento</th><th>Cidade</th><th>Responsável</th></tr></thead><tbody>${rows.map(row => `<tr><td>${date(row.event_date)}</td><td><a href="/crm/oportunidades/${row.id}">${h(row.contact_name)}</a><small>${h(row.event_type)}</small></td><td>${h(row.city)}</td><td>${h(row.owner || 'Sem responsável')}</td></tr>`).join('')}</tbody></table></div>` : '<p class="panel">Nenhum evento confirmado.</p>'}</section>`, user);
}
