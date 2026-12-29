import type { IncomingMessage, ServerResponse } from 'node:http';
import { readFile } from 'node:fs/promises';
import QRCode from 'qrcode';
import { brand, config } from './config.ts';
import { applyBrand, themeCss } from './brand.ts';
import { db, fold } from './db.ts';
import { allowLogin, authenticate, checkPassword, clearLogin, createReset, currentUser, endSession, hashPassword, newSession, resetUser, setPassword, validAccount, validPassword } from './auth.ts';
import type { User } from './auth.ts';
import { addEntry, entriesOf, financeMonth, removeEntry } from './finance.ts';
import { closeBirthdayAlert, openBirthdayAlerts, syncBirthdayAlerts } from './reminders.ts';
import { addBirthday, todayIso, createClient, getClient, listClients, removeBirthday, updateClient, upcomingBirthdays } from './clients.ts';
import { canEdit, capture, owners, createEvent, getLead, moveLead, selectLead, stages, updateLead, validDate } from './crm.ts';
import type { Fields } from './crm.ts';
import type { PlayView } from './views.ts';
import { devicesOf, pushEnabled, sendPush, subscribe, unsubscribe, vapidPublicKey } from './push.ts';
import { getOverview } from './overview.ts';
import { acceptProposal, busyDates, depositOf, depositPix, leadByToken } from './proposal.ts';
import { account, agenda, overview, configPage, brandPage, searchPage, daySheetPage, playPage, sitePage, birthdayQueuePage, birthdayUrl, leadMessages, proposalPage, alert, clientPage, clientsPage, dashboard, detail, eventForm, financePage, newClientPage, forgot, landing, layout, linkEditor, linksPage, login, menu, pageEditor, phonePage, pages, privacy, quote, quoteStart, reports, moneyAxis, sourceName, resetPassword, settingsPage, setup, team, thanks, unavailable } from './views.ts';
import { getSettings, saveSettings } from './settings.ts';
import { mailEnabled, sendMail } from './mail.ts';
import { closingPdf, contractPdf, imageTermPdf, proposalPdf, receiptPdf, reportPdf } from './pdf.ts';
import { daySheets, saveSheet } from './ficha.ts';
import { changeSession, correctSession, deleteSession, eventsToday, extrasOf, launchDay, openRateOf, packagesOf, sessionsOf, startSession, today as playToday, unlaunched, updatePayment, updatePeople } from './brincometro.ts';
import { afterParties, contactByReferral, ensureReferralCode, markAfterParty, markReward, pendingRewards, revokedContacts } from './posfesta.ts';
import { monthShort } from './charts.ts';
import { revokeMarketing, setWhatsappStatus, signup } from './signup.ts';
import type { WhatsappStatus } from './signup.ts';
import { deleteClient, deleteForm, deleteLead, deleteLink, deleteUser } from './erase.ts';
import { defaultSlug, FormError, formFromFields, getForm, getFormBySlug, listForms, saveForm } from './forms.ts';
import { destination, getLink, linkByCode, linkBySlug, linkFromFields, linkPath, saveLink } from './links.ts';

type Issue = Error & { status?: number; field?: string };

function html(res: ServerResponse, body: string, status = 200) {
  res.writeHead(status, { 'Content-Type': 'text/html; charset=utf-8' }).end(body);
}
function redirect(res: ServerResponse, location: string, status = 303) {
  res.writeHead(status, { Location: location }).end();
}
/**
 * Conversa aberta pela equipe: no Android, vai direto para o WhatsApp Business (o número da empresa), e não para o pessoal.
 * Sem o Business instalado, ou em outro aparelho, abre o link comum. Os links das telas seguem a mesma regra em public/crm.js.
 */
function teamWhatsapp(req: IncomingMessage, link: string) {
  if (!/Android/i.test(req.headers['user-agent'] || '')) return link;
  const url = new URL(link);
  const text = url.searchParams.get('text');
  return `intent://send?phone=${url.pathname.slice(1)}${text ? '&text=' + encodeURIComponent(text) : ''}#Intent;scheme=whatsapp;package=com.whatsapp.w4b;S.browser_fallback_url=${encodeURIComponent(link)};end`;
}
function httpError(status: number, message: string) {
  return Object.assign(new Error(message), { status });
}
async function form(req: IncomingMessage, limit = 32_768): Promise<Fields> {
  if (!req.headers['content-type']?.startsWith('application/x-www-form-urlencoded')) {
    throw httpError(415, 'Formato de formulário inválido.');
  }
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > limit) {
      req.resume();
      throw httpError(413, 'O formulário excedeu o tamanho permitido.');
    }
    chunks.push(chunk);
  }
  return Object.fromEntries([...new URLSearchParams(Buffer.concat(chunks).toString('utf8'))]
    .map(([key, value]) => [key, key === 'password' ? value : value.trim()]));
}

/** Origem pública da requisição (https na Vercel, http no computador local). */
function originOf(req: IncomingMessage) {
  const proto = String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim() || 'http';
  const host = String(req.headers['x-forwarded-host'] || req.headers.host || '').split(',')[0].trim();
  return proto + '://' + host;
}
const clientIp = (req: IncomingMessage) =>
  String(req.headers['x-forwarded-for'] || '').split(',')[0].trim() || req.socket.remoteAddress || 'desconhecido';

const mime = { js: 'text/javascript; charset=utf-8', webmanifest: 'application/manifest+json', woff2: 'font/woff2', css: 'text/css; charset=utf-8', svg: 'image/svg+xml', webp: 'image/webp', avif: 'image/avif', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', mp4: 'video/mp4' };

const today = "(now() AT TIME ZONE 'America/Sao_Paulo')::date";

async function getDashboard(params: URLSearchParams, limit = 500) {
  const conditions: string[] = [];
  const bindings: unknown[] = [];
  const dateConditions: string[] = [];
  const dateBindings: unknown[] = [];
  for (const [key, operator] of [['from', '>='], ['to', '<=']]) {
    const value = params.get(key) || '';
    if (validDate(value)) {
      dateConditions.push(`(created_at AT TIME ZONE 'America/Sao_Paulo')::date ${operator} ?::date`);
      dateBindings.push(value);
    }
  }
  const query = (params.get('q') || '').trim().slice(0, 120);
  if (query) {
    const digits = query.replace(/\D/g, '');
    conditions.push(`(strpos(${fold('o.contact_name')}, ${fold('?')}) > 0 OR (? <> '' AND strpos(c.phone, ?) > 0))`);
    bindings.push(query, digits, digits);
  }
  const stage = params.get('stage');
  if (stage) {
    conditions.push('o.stage=?');
    bindings.push(stage);
  }
  const owner = params.get('owner');
  if (owner === 'none') conditions.push('o.owner_id IS NULL');
  else if (owner && /^\d{1,15}$/.test(owner)) {
    conditions.push('o.owner_id=?');
    bindings.push(Number(owner));
  }
  const formId = params.get('form');
  if (formId && /^\d{1,15}$/.test(formId)) {
    conditions.push('o.form_id=?');
    bindings.push(Number(formId));
  }
  const due = params.get('retorno');
  if (due === 'hoje') conditions.push(`o.follow_up = ${today} AND o.stage NOT IN ('confirmed','lost')`);
  if (due === 'atrasado') conditions.push(`o.follow_up < ${today} AND o.stage NOT IN ('confirmed','lost')`);
  const origin = params.get('origin')?.trim().slice(0, 250);
  if (origin) {
    conditions.push(`(strpos(${fold('o.origin')}, ${fold('?')}) > 0 OR strpos(${fold("coalesce(o.campaign->>'utm_source','')")}, ${fold('?')}) > 0 OR strpos(${fold("coalesce(o.campaign->>'origem','')")}, ${fold('?')}) > 0)`);
    bindings.push(origin, origin, origin);
  }
  conditions.push(...dateConditions.map(condition => condition.replace('created_at', 'o.created_at')));
  const where = conditions.length ? ' WHERE ' + conditions.join(' AND ') : '';
  const dates = dateConditions.length ? ' AND ' + dateConditions.join(' AND ') : '';
  const [rows, metrics, focus] = await Promise.all([
    db.all(selectLead + where + ' ORDER BY o.created_at DESC, o.id DESC LIMIT ' + limit, ...bindings, ...dateBindings),
    db.all("SELECT substr(kind,7) AS stage, count(DISTINCT opportunity_id) AS total FROM history WHERE kind IN ('stage:new','stage:proposal','stage:confirmed')" + dates + ' GROUP BY kind', ...dateBindings),
    db.get(`SELECT count(*) FILTER (WHERE follow_up = ${today}) AS today, count(*) FILTER (WHERE follow_up < ${today}) AS late,
      count(*) FILTER (WHERE owner_id IS NULL) AS unassigned FROM opportunities WHERE stage NOT IN ('confirmed','lost')`)
  ]);
  const totals = Object.fromEntries(metrics.map(item => [String(item.stage), Number(item.total)]));
  for (const key of ['today', 'late', 'unassigned']) totals[key] = Number(focus?.[key] ?? 0);
  return { rows, totals };
}

/** Avisa por e-mail quando entra um lead novo (NOTIFY_EMAIL ou e-mail dos administradores). */
/** Reorganiza as linhas de crianças ao adicionar ou remover uma (sem JavaScript). */
function childRows(fields: Fields) {
  const kids: [string, string][] = [];
  for (let index = 0; index < 40; index++) {
    if (fields[`child_name_${index}`] === undefined && fields[`child_date_${index}`] === undefined) continue;
    if (fields.remove_child === String(index)) continue;
    kids.push([fields[`child_name_${index}`] || '', fields[`child_date_${index}`] || '']);
  }
  if (fields.add_child) kids.push(['', '']);
  const rest = Object.fromEntries(Object.entries(fields).filter(([key]) => !/^child_(?:name|date)_\d+$|^(?:add_child|remove_child|children_count)$/.test(key)));
  kids.forEach(([name, date], index) => { rest[`child_name_${index}`] = name; rest[`child_date_${index}`] = date; });
  rest.children_count = String(Math.max(1, kids.length));
  return rest;
}

async function notifyLead(lead: NonNullable<Awaited<ReturnType<typeof capture>>>, origin: string) {
  await sendPush({ title: `Novo lead: ${lead.name}`, body: [lead.type, lead.city, lead.date && lead.date.split('-').reverse().join('/'), lead.form].filter(Boolean).join(' · '), url: `/crm/oportunidades/${lead.id}`, tag: 'lead-' + lead.id })
    .catch(error => console.error('Aviso de lead não enviado:', error.message));
  if (!mailEnabled()) return;
  const configured = (process.env.NOTIFY_EMAIL || '').split(',').map(item => item.trim()).filter(Boolean);
  const to = configured.length ? configured : (await db.all("SELECT email FROM users WHERE active AND role='admin'")).map(row => String(row.email));
  const phone = lead.phone.replace(/^55(\d{2})(\d{4,5})(\d{4})$/, '($1) $2-$3');
  const lines = [`Nome: ${lead.name}`, `WhatsApp: ${phone}`, lead.city && `Endereço: ${lead.city}`, lead.date && `Data: ${lead.date.split('-').reverse().join('/')}`,
    lead.type && `Tipo: ${lead.type}`, `Página: ${lead.form}`, lead.link && `Link: ${lead.link}`, lead.source && `Canal: ${lead.source}`].filter(Boolean);
  await sendMail(to, `Novo lead: ${lead.name}`, `Chegou um novo pedido pelo site.\n\n${lines.join('\n')}\n\nAbrir no CRM: ${(config.publicUrl?.origin || origin)}/crm/oportunidades/${lead.id}`);
}

const csvCell = (value: unknown) => {
  const text = value == null ? '' : String(value);
  const safe = /^[=+\-@\t\r]/.test(text) ? "'" + text : text;
  return /[;"\n\r]/.test(safe) ? '"' + safe.replace(/"/g, '""') + '"' : safe;
};
/** Planilha no formato do Excel em português: separador ponto e vírgula e BOM UTF-8. */
function toCsv(rows: Record<string, unknown>[]) {
  const brDate = (value: unknown) => value ? String(value).slice(0, 10).split('-').reverse().join('/') : '';
  const header = ['ID', 'Nome', 'WhatsApp', 'Endereço da festa', 'Data do evento', 'Tipo', 'Etapa', 'Responsável', 'Valor da proposta', 'Próximo retorno', 'Página', 'Link', 'Canal (utm_source)', 'Campanha', 'Autorizou imagem', 'Entrada', 'Observações'];
  const lines = rows.map(row => {
    const campaign = (typeof row.campaign === 'string' ? JSON.parse(row.campaign) : row.campaign || {}) as Record<string, string>;
    return [row.id, row.contact_name, row.phone, row.city, brDate(row.event_date), row.event_type, stages[row.stage as keyof typeof stages], row.owner || '',
      row.proposal_cents == null ? '' : (Number(row.proposal_cents) / 100).toFixed(2).replace('.', ','), brDate(row.follow_up), row.form_name, row.link_name,
      campaign.utm_source, campaign.utm_campaign, row.image_consent ? 'Sim' : 'Não',
      new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short', timeZone: 'America/Sao_Paulo' }).format(new Date(String(row.created_at))), row.notes].map(csvCell).join(';');
  });
  return '\uFEFF' + [header.join(';'), ...lines].join('\r\n');
}

/** Depois de uma exclusão, mostra o aviso logo abaixo do título da tela. */
const deletedNotice = (page: string, url: URL) => url.searchParams.get('excluido') === '1'
  ? page.replace(/(<header class="page-head">[\s\S]*?<\/header>)/, '$1<p class="notice" role="status">Excluído com sucesso.</p>') : page;

async function getReport(params: URLSearchParams) {
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date());
  // Padrão: últimos 3 meses (do dia 1º de dois meses atrás até hoje), igual ao atalho "3 meses".
  const start = new Date(today.slice(0, 7) + '-01T12:00:00Z'); start.setUTCMonth(start.getUTCMonth() - 2);
  const defaultFrom = start.toISOString().slice(0, 10);
  const from = validDate(params.get('from') || '') ? params.get('from')! : defaultFrom;
  const to = validDate(params.get('to') || '') ? params.get('to')! : today;
  const local = "(o.created_at AT TIME ZONE 'America/Sao_Paulo')::date";
  const period = `${local} BETWEEN ?::date AND ?::date`;
  const source = "coalesce(nullif(o.campaign->>'utm_source',''), CASE WHEN o.origin='/' THEN 'site' WHEN f.slug='whatsapp' THEN 'whatsapp do site' ELSE 'direto' END)";
  const [summary, closed, sources, forms, reasons, months, stageRows] = await Promise.all([
    db.get(`SELECT count(*) AS leads, count(*) FILTER (WHERE stage='lost') AS lost FROM opportunities o WHERE ${period}`, from, to),
    db.get(`SELECT count(DISTINCT o.id) AS confirmed, coalesce(sum(o.proposal_cents),0) AS revenue FROM opportunities o WHERE o.stage='confirmed' AND o.id IN
      (SELECT opportunity_id FROM history WHERE kind='stage:confirmed' AND (created_at AT TIME ZONE 'America/Sao_Paulo')::date BETWEEN ?::date AND ?::date)`, from, to),
    db.all(`SELECT ${source} AS source, count(*) AS leads, count(*) FILTER (WHERE o.stage='confirmed') AS confirmed FROM opportunities o LEFT JOIN forms f ON f.id=o.form_id WHERE ${period} GROUP BY 1 ORDER BY 2 DESC LIMIT 12`, from, to),
    db.all(`SELECT f.name, count(*) AS leads, count(*) FILTER (WHERE o.stage='confirmed') AS confirmed, coalesce(sum(o.proposal_cents) FILTER (WHERE o.stage='confirmed'),0) AS revenue
      FROM opportunities o LEFT JOIN forms f ON f.id=o.form_id WHERE ${period} GROUP BY f.name ORDER BY 2 DESC`, from, to),
    db.all(`SELECT lost_reason AS reason, count(*) AS total FROM opportunities o WHERE stage='lost' AND ${period} GROUP BY 1 ORDER BY 2 DESC LIMIT 10`, from, to),
    db.all(`WITH span AS (SELECT generate_series(greatest(date_trunc('month', ?::date), date_trunc('month', ?::date) - interval '11 months'), date_trunc('month', ?::date), interval '1 month')::date AS m)
      SELECT to_char(m, 'YYYY-MM') AS month,
        (SELECT count(*) FROM opportunities o WHERE date_trunc('month', o.created_at AT TIME ZONE 'America/Sao_Paulo')::date = m) AS leads,
        (SELECT count(*) FROM opportunities o WHERE o.stage='confirmed' AND date_trunc('month', o.created_at AT TIME ZONE 'America/Sao_Paulo')::date = m) AS confirmed,
        (SELECT coalesce(sum(amount_cents),0) FROM finance_entries e WHERE e.kind='in' AND date_trunc('month', e.paid_on)::date = m) AS income,
        (SELECT coalesce(sum(amount_cents),0) FROM finance_entries e WHERE e.kind='out' AND date_trunc('month', e.paid_on)::date = m) AS expense
      FROM span ORDER BY m`, from, to, to),
    db.all(`SELECT stage, count(*) AS total, coalesce(sum(proposal_cents),0) AS value FROM opportunities GROUP BY stage`)
  ]);
  const leads = Number(summary?.leads ?? 0);
  const money = await db.get(`SELECT coalesce(sum(amount_cents) FILTER (WHERE kind='in'),0) AS income, coalesce(sum(amount_cents) FILTER (WHERE kind='out'),0) AS expense FROM finance_entries WHERE paid_on BETWEEN ?::date AND ?::date`, from, to);
  const confirmedInPeriod = Number((await db.get(`SELECT count(*) AS total FROM opportunities o WHERE o.stage='confirmed' AND ${period}`, from, to))?.total ?? 0);
  const order = Object.keys(stages);
  return {
    from, to, leads, lost: Number(summary?.lost ?? 0), confirmed: Number(closed?.confirmed ?? 0), revenue: Number(closed?.revenue ?? 0),
    conversion: leads ? confirmedInPeriod / leads : 0, sources, forms, reasons, months,
    income: Number(money?.income ?? 0), expense: Number(money?.expense ?? 0),
    stages: order.map(stage => stageRows.find(row => row.stage === stage) || { stage, total: 0, value: 0 })
  };
}

async function route(req: IncomingMessage, res: ServerResponse) {
  const url = new URL(req.url || '/', 'http://localhost');
  const path = url.pathname;
  const method = req.method;
  const origin = originOf(req);
  const secure = origin.startsWith('https:') || config.publicUrl?.protocol === 'https:';
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'same-origin');
  res.setHeader('Content-Security-Policy', "default-src 'none'; style-src 'self'; img-src 'self'; media-src 'self'; font-src 'self'; manifest-src 'self'; script-src 'self'; connect-src 'self'; form-action 'self' https://wa.me https://api.whatsapp.com" + (/^\/crm(?:\/|$)/.test(url.pathname) ? ' intent:' : '') + "; frame-ancestors 'none'; base-uri 'none'");
  // Em produção, o endereço *.vercel.app leva para o domínio oficial (PUBLIC_URL).
  const host = String(req.headers['x-forwarded-host'] || req.headers.host || '').split(',')[0].trim().toLowerCase();
  if (config.publicUrl && process.env.VERCEL_ENV === 'production' && host.endsWith('.vercel.app') && host !== config.publicUrl.host && ['GET', 'HEAD'].includes(method || '')) {
    return redirect(res, config.publicUrl.origin + url.pathname + url.search, 308);
  }
  if (path === '/crm' || path.startsWith('/crm/')) res.setHeader('X-Robots-Tag', 'noindex, nofollow');
  if (method === 'POST') {
    const sent = req.headers.origin;
    const allowed = [origin, config.publicUrl?.origin].filter(Boolean);
    if ((sent && !allowed.includes(sent)) || ['cross-site', 'same-site'].includes(String(req.headers['sec-fetch-site'] || ''))) {
      throw httpError(403, 'Envio de outra origem bloqueado.');
    }
  }

  // Na Vercel os arquivos de public/ são servidos pela CDN. Este trecho atende o servidor local.
  if (method === 'GET' && (path === '/styles.css' || path === '/compartilhar.svg' || path === '/manifest.webmanifest' || path === '/crm.js' || path === '/sw.js' || path === '/site.js' || /^\/icons\/[\w.-]+\.png$/.test(path) || /^\/media\/[\w.-]+\.(?:svg|webp|avif|png|jpe?g|mp4)$/.test(path) || /^\/fonts\/[\w-]+\.woff2$/.test(path))) {
    try {
      const result = await readFile(new URL('../public' + path, import.meta.url));
      res.setHeader('Cache-Control', 'public, max-age=3600');
      return res.writeHead(200, { 'Content-Type': mime[path.split('.').at(-1) as keyof typeof mime] }).end(result);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') throw httpError(404, 'Arquivo não encontrado.');
      throw error;
    }
  }
  // Marca da empresa (white-label): nome, logo, cores, cidade e contatos das Configurações.
  await applyBrand();
  if (method === 'GET' && path === '/tema.css') {
    res.setHeader('Cache-Control', 'public, max-age=300');
    return res.writeHead(200, { 'Content-Type': 'text/css; charset=utf-8' }).end(themeCss());
  }
  if (method === 'GET' && path === '/marca/logo') {
    if (!brand.customLogo) return redirect(res, brand.defaultLogo, 302);
    res.setHeader('Cache-Control', 'public, max-age=86400');
    return res.writeHead(200, { 'Content-Type': brand.customLogo.mime }).end(brand.customLogo.data);
  }
  if (method === 'GET' && path === '/') {
    const [site, photos] = await Promise.all([getSettings(), db.all("SELECT id, caption FROM site_photos WHERE kind='gallery' ORDER BY position, id LIMIT 24")]);
    return html(res, landing(url.searchParams, site, photos));
  }
  // Fotos da galeria do site (guardadas no banco). O número muda a cada foto nova, então pode ficar em cache.
  const photo = path.match(/^\/fotos\/([1-9][0-9]{0,14})$/);
  if (photo && method === 'GET') {
    const row = await db.get("SELECT mime, data FROM site_photos WHERE id=? AND kind='gallery'", Number(photo[1]));
    if (!row) throw httpError(404, 'Foto não encontrada.');
    res.setHeader('Cache-Control', 'public, max-age=86400');
    return res.writeHead(200, { 'Content-Type': String(row.mime) }).end(row.data as Buffer);
  }
  if (method === 'GET' && path === '/privacidade') return html(res, privacy());
  // Datas já ocupadas, para o formulário do site avisar antes de enviar.
  if (method === 'GET' && path === '/disponibilidade.json') {
    res.setHeader('Content-Type', 'application/json');
    res.setHeader('Cache-Control', 'no-store');
    return res.end(JSON.stringify({ busy: await busyDates() }));
  }
  // Link de indicação de um cliente: leva para o orçamento guardando quem indicou.
  const referral = path.match(/^\/i\/([A-Za-z2-9]{6})$/);
  if (referral && method === 'GET') {
    res.setHeader('X-Robots-Tag', 'noindex, nofollow');
    const code = referral[1].toUpperCase();
    return redirect(res, (await contactByReferral(code)) ? `/orcamento?indicacao=${code}&utm_source=indicacao&utm_medium=whatsapp` : '/orcamento', 302);
  }
  // Proposta com link de aceite.
  const proposalMatch = path.match(/^\/proposta\/([\w-]{10,40})(\/proposta\.pdf)?$/);
  if (proposalMatch) {
    res.setHeader('X-Robots-Tag', 'noindex, nofollow');
    const lead = await leadByToken(proposalMatch[1]);
    if (!lead) throw httpError(404, 'Proposta não encontrada. Peça o link de novo para a equipe.');
    const settings = await getSettings();
    if (proposalMatch[2] && method === 'GET') {
      res.writeHead(200, { 'Content-Type': 'application/pdf', 'Content-Disposition': 'inline; filename="proposta-anima-kids-festa.pdf"' });
      return res.end(Buffer.from(await proposalPdf(lead, settings, String(lead.owner || 'Equipe Anima Kids Festa'))));
    }
    if (method === 'POST' && !proposalMatch[2]) {
      const fields = await form(req);
      if (fields.agree !== '1') throw httpError(422, 'Marque que leu e aceita a proposta.');
      const forwarded = String(req.headers['x-forwarded-for'] || req.socket.remoteAddress || '').split(',')[0].trim();
      const done = await acceptProposal(proposalMatch[1], forwarded, String(req.headers['user-agent'] || ''));
      if (done.status === 'confirmed' || done.status === 'negotiation') {
        await sendPush({ title: `Proposta aceita: ${done.name}`, body: done.status === 'confirmed' ? 'Data confirmada na agenda. Confira o sinal.' : 'Aceitou, mas a data precisa ser combinada.', url: `/crm/oportunidades/${done.id}`, tag: 'aceite-' + done.id }).catch(() => {});
      }
      return redirect(res, `/proposta/${proposalMatch[1]}?aceite=${done.status}`);
    }
    if (method === 'GET' && !proposalMatch[2]) {
      const pix = depositPix(lead, settings);
      const qr = pix ? await QRCode.toString(pix, { type: 'svg', margin: 1, width: 180 }) : '';
      return html(res, proposalPage(lead, settings, { token: proposalMatch[1], pix, qr, deposit: depositOf(lead, settings), justAccepted: url.searchParams.get('aceite') || '' }));
    }
  }
  // Endereços antigos /p/<página> continuam funcionando.
  const legacy = path.match(/^\/p\/([a-z0-9]+(?:-[a-z0-9]+)*)$/);
  if (legacy && method === 'GET') return redirect(res, '/' + legacy[1] + url.search, 301);
  const slug = !path.startsWith('/crm') ? path.match(/^\/([a-z0-9]+(?:-[a-z0-9]+)*)$/)?.[1] : undefined;
  const page = slug ? await getFormBySlug(slug) : undefined;
  if (!page && slug && method === 'GET') {
    const link = await linkBySlug(slug);
    if (link) return redirect(res, destination(link), 302);
  }
  if (page) {
    if (!page.active) return html(res, unavailable(), 404);
    if (method === 'GET') return html(res, quoteStart(page, url.searchParams));
    if (method === 'POST' && page.kind === 'signup') {
      const fields = await form(req);
      // Sem JavaScript, "Adicionar outra criança" e "Remover" voltam a mesma tela com uma linha a mais ou a menos.
      if (fields.add_child || fields.remove_child) return html(res, quote(page, childRows(fields)));
      try {
        const done = await signup(fields, page);
        if (done.created) {
          await notifyLead({ id: done.id, name: done.name, phone: done.phone, city: '', date: '', type: `Cadastro com ${done.children.length} ${done.children.length === 1 ? 'criança' : 'crianças'}`, form: done.form, link: done.link, source: done.source }, originOf(req));
        }
        return html(res, thanks(page, { code: done.code, status: done.status }), 200);
      } catch (error) {
        const issue = error as Issue;
        if (!issue.status) console.error('Falha ao gravar cadastro:', issue.message);
        const message = issue.status ? issue.message : 'Não foi possível gravar seu cadastro agora. Seus dados foram mantidos. Tente enviar novamente.';
        return html(res, quote(page, fields, { message, field: issue.field }), issue.status || 503);
      }
    }
    if (method === 'POST') {
      const fields = await form(req);
      try {
        const lead = await capture(fields, page);
        if (lead) await notifyLead(lead, originOf(req));
        if (page.slug === 'whatsapp' && brand.whatsapp) {
          const text = `Olá! Sou ${fields.name}.${fields.notes ? ' ' + fields.notes.slice(0, 500) : ''}`;
          return redirect(res, `https://wa.me/${brand.whatsapp}?text=${encodeURIComponent(text)}`);
        }
      } catch (error) {
        const issue = error as Issue;
        if (!issue.status) console.error('Falha ao gravar orçamento:', issue.message);
        const message = issue.status ? issue.message : 'Não foi possível gravar seu pedido agora. Seus dados foram mantidos. Tente enviar novamente.';
        return html(res, quote(page, fields, { message, field: issue.field }), issue.status || 503);
      }
      return html(res, thanks(page), 200);
    }
  }
  const short = path.match(/^\/r\/([a-z0-9]{6})$/);
  if (short && method === 'GET') {
    const link = await linkByCode(short[1]);
    return redirect(res, link ? destination(link) : '/', 302);
  }

  // Primeiro acesso: cria o administrador quando ainda não há nenhuma conta e SETUP_TOKEN confere.
  if (path === '/crm/configurar') {
    const hasUsers = await db.get('SELECT 1 FROM users LIMIT 1');
    if (hasUsers || !process.env.SETUP_TOKEN) throw httpError(404, 'Página não encontrada.');
    if (method === 'GET') return html(res, setup());
    if (method === 'POST') {
      const fields = await form(req);
      const ip = clientIp(req);
      if (!await allowLogin('setup:' + ip)) return html(res, setup(fields, { message: 'Muitas tentativas. Aguarde alguns minutos.' }), 429);
      if (fields.token !== process.env.SETUP_TOKEN) return html(res, setup(fields, { message: 'Código de configuração inválido.', field: 'token' }), 401);
      const account = validAccount({ ...fields, role: 'admin' });
      if ('error' in account) return html(res, setup(fields, { message: account.error, field: account.field }), 422);
      const created = await db.get(`INSERT INTO users (name,email,password_hash,role) SELECT ?,?,?,'admin' WHERE NOT EXISTS (SELECT 1 FROM users) RETURNING id`,
        account.name, account.email, await hashPassword(account.password));
      if (!created) throw httpError(409, 'O primeiro acesso já foi criado.');
      res.setHeader('Set-Cookie', await newSession(Number(created.id), secure));
      return redirect(res, '/crm');
    }
  }
  if (path === '/crm/esqueci') {
    if (method === 'GET') return html(res, forgot(false, mailEnabled()));
    if (method === 'POST') {
      const fields = await form(req);
      if (!await allowLogin('reset:' + clientIp(req))) return html(res, forgot(true), 429);
      const reset = mailEnabled() ? await createReset((fields.email || '').trim().toLowerCase().slice(0, 254)) : undefined;
      if (reset) {
        const link = (config.publicUrl?.origin || originOf(req)) + '/crm/redefinir?t=' + reset.token;
        await sendMail([reset.email], 'Criar nova senha · Anima Kids Festa', `Olá, ${reset.name}!\n\nPara criar uma nova senha no CRM, abra o link abaixo. Ele vale por 1 hora.\n\n${link}\n\nSe você não pediu, ignore este e-mail.`);
      }
      return html(res, forgot(true));
    }
  }
  if (path === '/crm/redefinir') {
    if (method === 'GET') {
      const token = url.searchParams.get('t') || '';
      return await resetUser(token) ? html(res, resetPassword(token)) : html(res, forgot(false, mailEnabled()).replace('<h1>Esqueci minha senha</h1>', '<h1>Esqueci minha senha</h1>' + alert('Este link expirou ou já foi usado. Peça um novo.')), 410);
    }
    if (method === 'POST') {
      const fields = await form(req);
      const id = await resetUser(fields.t || '');
      if (!id) return html(res, forgot(false, mailEnabled()), 410);
      if (!validPassword(fields.password)) return html(res, resetPassword(fields.t, 'Use uma senha com pelo menos 12 caracteres.'), 422);
      if (fields.password !== fields.confirm) return html(res, resetPassword(fields.t, 'As duas senhas não são iguais.'), 422);
      await setPassword(id, fields.password);
      res.setHeader('Set-Cookie', await newSession(id, secure));
      return redirect(res, '/crm');
    }
  }
  if (path === '/crm/entrar') {
    if (method === 'GET') {
      if (await currentUser(req.headers.cookie)) return redirect(res, '/crm');
      const empty = process.env.SETUP_TOKEN && !await db.get('SELECT 1 FROM users LIMIT 1');
      return empty ? redirect(res, '/crm/configurar') : html(res, login());
    }
    if (method === 'POST') {
      const fields = await form(req);
      const email = (fields.email || '').toLowerCase().slice(0, 254);
      const ip = clientIp(req);
      if (!await allowLogin('login:' + ip)) return html(res, login(email, 'Muitas tentativas. Aguarde alguns minutos para tentar novamente.'), 429);
      const password = fields.password || '';
      const id = password.length <= 256 ? await authenticate(email, password) : undefined;
      if (!id) return html(res, login(email, 'E-mail ou senha inválidos.'), 401);
      await clearLogin('login:' + ip);
      await endSession(req.headers.cookie, secure);
      res.setHeader('Set-Cookie', await newSession(id, secure));
      return redirect(res, '/crm');
    }
  }
  if (path === '/crm' || path.startsWith('/crm/')) {
    const user = await currentUser(req.headers.cookie);
    if (!user) return method === 'GET' ? redirect(res, '/crm/entrar') : html(res, login('', 'Entre para acessar o CRM.'), 401);
    user.id = Number(user.id);
    if (method === 'POST' && path === '/crm/sair') {
      res.setHeader('Set-Cookie', await endSession(req.headers.cookie, secure));
      return redirect(res, '/crm/entrar');
    }
    if (method === 'GET' && path === '/crm') {
      // Endereços antigos do funil (/crm?view=lista, filtros) continuam funcionando.
      if ([...url.searchParams.keys()].some(key => key !== 'excluido')) return redirect(res, '/crm/funil' + url.search);
      const today = todayIso();
      await syncBirthdayAlerts(today);
      const [data, alerts, people, settings, after, rewards] = await Promise.all([getOverview(today), openBirthdayAlerts(today), user.role === 'admin' ? owners() : [], getSettings(), afterParties(today), pendingRewards()]);
      return html(res, deletedNotice(overview(user, data, alerts, today, people, settings, { after, rewards }), url));
    }
    if (method === 'GET' && path === '/crm/funil') {
      const { rows, totals } = await getDashboard(url.searchParams);
      return html(res, deletedNotice(await dashboard(user, url.searchParams, rows, totals, url.searchParams.get('view') === 'lista'), url));
    }
    if (method === 'GET' && path === '/crm/menu') return html(res, menu(user));
    if (path === '/crm/conta') {
      if (method === 'GET') return html(res, account(user));
      if (method === 'POST') {
        const fields = await form(req);
        if (!await checkPassword(user.id, fields.current || '')) return html(res, account(user, '', { message: 'A senha atual está incorreta.', field: 'current' }), 422);
        if (!validPassword(fields.password)) return html(res, account(user, '', { message: 'Use uma senha com pelo menos 12 caracteres.', field: 'password' }), 422);
        if (fields.password !== fields.confirm) return html(res, account(user, '', { message: 'As duas senhas não são iguais.', field: 'confirm' }), 422);
        await setPassword(user.id, fields.password, req.headers.cookie);
        return html(res, account(user, 'Senha alterada.'));
      }
    }
    if (method === 'GET' && path === '/crm/celular') {
      return html(res, phonePage(user, await devicesOf(user.id), pushEnabled() ? vapidPublicKey : '', url.searchParams.has('ligado') ? 'Avisos ligados neste aparelho.' : url.searchParams.has('teste') ? 'Aviso de teste enviado. Ele chega em alguns segundos.' : ''));
    }
    if (method === 'POST' && path === '/crm/celular/avisos') {
      const fields = await form(req);
      res.setHeader('Content-Type', 'application/json');
      if (fields.remove === '1') {
        await unsubscribe(user.id, fields.endpoint || '');
        return res.end('{"ok":true}');
      }
      if (!pushEnabled() || !await subscribe(user.id, fields.endpoint || '', fields.p256dh || '', fields.auth || '')) return res.writeHead(422).end('{"ok":false}');
      return res.end('{"ok":true}');
    }
    if (method === 'POST' && path === '/crm/celular/teste') {
      await sendPush({ title: 'Anima CRM', body: 'Tudo certo! Os avisos estão chegando neste aparelho.', url: '/crm/agenda', tag: 'teste' }, [user.id]);
      return redirect(res, '/crm/celular?teste=1');
    }
    if (method === 'GET' && path === '/crm/relatorios') return html(res, reports(user, await getReport(url.searchParams)));
    if (method === 'GET' && path === '/crm/relatorios.pdf') {
      const data = await getReport(url.searchParams);
      const bytes = await reportPdf(data, { month: monthShort, stage: value => stages[value as keyof typeof stages] ?? value, source: sourceName, axisMoney: moneyAxis });
      res.setHeader('Content-Disposition', `attachment; filename="relatorio-${data.from}-a-${data.to}.pdf"`);
      return res.writeHead(200, { 'Content-Type': 'application/pdf' }).end(Buffer.from(bytes));
    }
    if (method === 'GET' && path === '/crm/exportar.csv') {
      if (user.role !== 'admin') throw httpError(403, 'Somente administradores podem exportar.');
      const { rows } = await getDashboard(url.searchParams, 10_000);
      const stamp = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date());
      res.setHeader('Content-Disposition', `attachment; filename="leads-anima-kids-${stamp}.csv"`);
      return res.writeHead(200, { 'Content-Type': 'text/csv; charset=utf-8' }).end(toCsv(rows));
    }
    if (path === '/crm/configuracoes/marca' || path.startsWith('/crm/configuracoes/marca/')) {
      if (user.role !== 'admin') throw httpError(403, 'Somente administradores podem acessar esta área.');
      if (method === 'GET' && path === '/crm/configuracoes/marca') return html(res, brandPage(user, await getSettings(), url.searchParams));
      if (method === 'POST' && path === '/crm/configuracoes/marca') {
        const fields = await form(req);
        const allowed = ['company_name', 'brand_short', 'brand_tagline', 'brand_color', 'brand_ink', 'service_area', 'business_whatsapp', 'instagram_handle', 'company_doc', 'company_address'];
        const picked = Object.fromEntries(Object.entries(fields).filter(([key]) => allowed.includes(key)));
        if (!String(picked.company_name || '').trim()) return html(res, brandPage(user, { ...await getSettings(), ...fields }, url.searchParams, 'Informe o nome da empresa.'), 422);
        const problem = await saveSettings(picked);
        if (problem) return html(res, brandPage(user, { ...await getSettings(), ...fields }, url.searchParams, problem), 422);
        return redirect(res, '/crm/configuracoes/marca?salvo=1');
      }
      if (method === 'POST' && path === '/crm/configuracoes/marca/logo') {
        const fields = await form(req, 2_000_000);
        const match = String(fields.photo || '').match(/^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/);
        const bytes = match ? Buffer.from(match[2], 'base64') : Buffer.alloc(0);
        if (!match || bytes.length < 60 || bytes.length > 1_000_000) return html(res, brandPage(user, await getSettings(), url.searchParams, 'Escolha uma imagem em PNG, JPG ou WebP.'), 422);
        const row = await db.get("INSERT INTO site_photos (caption, mime, data, kind, created_by) VALUES ('Logo', ?, ?, 'logo', ?) RETURNING id", match[1], bytes, user.id);
        await db.run("DELETE FROM site_photos WHERE kind='logo' AND id<>?", row!.id);
        await saveSettings({ brand_logo_id: String(row!.id) });
        return redirect(res, '/crm/configuracoes/marca?logo=1');
      }
      if (method === 'POST' && path === '/crm/configuracoes/marca/logo/remover') {
        await db.run("DELETE FROM site_photos WHERE kind='logo'");
        await saveSettings({ brand_logo_id: '' });
        return redirect(res, '/crm/configuracoes/marca?semlogo=1');
      }
    }
    if (path === '/crm/configuracoes') {
      if (user.role !== 'admin') throw httpError(403, 'Somente administradores podem acessar esta área.');
      if (method === 'GET') return html(res, configPage(user, await getSettings(), url.searchParams.get('salvo') === '1'));
      if (method === 'POST') {
        const fields = await form(req);
        const problem = await saveSettings(fields);
        return problem ? html(res, configPage(user, { ...await getSettings(), ...fields }, false, problem), 422) : redirect(res, '/crm/configuracoes?salvo=1');
      }
    }
    if (path === '/crm/ajustes') {
      if (user.role !== 'admin') throw httpError(403, 'Somente administradores podem acessar esta área.');
      if (method === 'GET') return html(res, settingsPage(user, await getSettings(), url.searchParams.get('salvo') === '1'));
      if (method === 'POST') {
        const fields = await form(req);
        const problem = await saveSettings(fields);
        return problem ? html(res, settingsPage(user, fields, false, problem), 422) : redirect(res, '/crm/ajustes?salvo=1');
      }
    }
    const document = path.match(/^\/crm\/oportunidades\/([1-9][0-9]{0,14})\/(proposta|termo-imagem|contrato|recibo)\.pdf$/);
    if (document && method === 'GET') {
      const lead = await getLead(Number(document[1]));
      if (!lead) throw httpError(404, 'Oportunidade não encontrada.');
      const settings = await getSettings();
      const kind = document[2];
      let bytes: Uint8Array;
      if (kind === 'proposta') bytes = await proposalPdf(lead, settings, user.name);
      else if (kind === 'termo-imagem') bytes = await imageTermPdf(lead);
      else {
        const payments = (await entriesOf(Number(lead.id))).filter(item => item.kind === 'in');
        const received = payments.reduce((sum, item) => sum + Number(item.amount_cents), 0);
        if (kind === 'contrato') bytes = await contractPdf(lead, settings, received, depositOf(lead, settings));
        else {
          const only = url.searchParams.get('lancamento');
          const chosen = only ? payments.filter(item => String(item.id) === only) : payments;
          if (!chosen.length) throw httpError(404, 'Nenhum recebimento lançado neste evento ainda.');
          bytes = await receiptPdf(lead, settings, chosen);
        }
      }
      const file = `${kind}-${String(lead.contact_name).normalize('NFD').replace(/[^a-zA-Z0-9]+/g, '-').toLowerCase()}.pdf`;
      res.setHeader('Content-Disposition', `inline; filename="${file}"`);
      return res.writeHead(200, { 'Content-Type': 'application/pdf' }).end(Buffer.from(bytes));
    }
    const sheet = path.match(/^\/crm\/oportunidades\/([1-9][0-9]{0,14})\/ficha$/);
    if (sheet && method === 'POST') {
      const id = Number(sheet[1]);
      const fields = await form(req);
      try {
        await saveSheet(id, fields, user, await getSettings());
      } catch (error) {
        const issue = error as Issue;
        if (!issue.status) throw error;
        const lead = await getLead(id);
        if (!lead) throw httpError(404, 'Oportunidade não encontrada.');
        return html(res, await detail(user, lead, undefined, issue.message), issue.status);
      }
      return redirect(res, `/crm/oportunidades/${id}?ficha=1#ficha`);
    }
    // Brincômetro: cronômetro por criança na carretinha.
    if (path === '/crm/brincometro' || path.startsWith('/crm/brincometro/')) {
      const settings = await getSettings();
      const screen = async (day: string, extra: Partial<PlayView> = {}, status = 200) => html(res, playPage(user, {
        day, sessions: await sessionsOf(day), events: await eventsToday(), packages: packagesOf(settings), extras: extrasOf(settings), openRate: openRateOf(settings), pending: await unlaunched(day), ...extra
      }), status);
      if (method === 'GET' && path === '/crm/brincometro') {
        const asked = url.searchParams.get('dia') || '';
        const message = url.searchParams.has('lancado') ? 'Valor lançado no Financeiro.' : url.searchParams.has('iniciado') ? 'Cronômetro iniciado.' : url.searchParams.has('dados') ? 'Dados salvos. O tempo continuou contando.' : url.searchParams.has('excluido') ? 'Registro excluído.' : url.searchParams.has('corrigido') ? 'Registro corrigido.' : url.searchParams.has('pago') ? 'Pagamento atualizado.' : '';
        return screen(validDate(asked) && asked <= playToday() ? asked : playToday(), { message, values: url.searchParams.get('evento') ? { event: url.searchParams.get('evento')!, package: '' } : undefined });
      }
      if (method === 'POST' && path === '/crm/brincometro/iniciar') {
        const fields = await form(req);
        try {
          await startSession(fields, user, settings);
        } catch (error) {
          if (!(error instanceof FormError)) throw error;
          return screen(playToday(), { values: fields, error: { message: error.message, field: error.field } }, 422);
        }
        // Mantém o local escolhido para a próxima criança.
        const keep = new URLSearchParams({ iniciado: '1' });
        if (fields.event) keep.set('evento', fields.event);
        return redirect(res, '/crm/brincometro?' + keep);
      }
      if (method === 'POST' && path === '/crm/brincometro/lancar') {
        const fields = await form(req);
        const day = validDate(fields.dia || '') ? fields.dia : playToday();
        await launchDay(day, /^[1-9]\d{0,14}$/.test(fields.event || '') ? Number(fields.event) : null, user);
        return redirect(res, `/crm/brincometro?dia=${day}&lancado=1`);
      }
      // Completa os dados (nome, responsável, WhatsApp, pulseira) com o tempo correndo.
      const people = path.match(/^\/crm\/brincometro\/([1-9][0-9]{0,14})\/dados$/);
      if (people && method === 'POST') {
        const fields = await form(req);
        try {
          await updatePeople(Number(people[1]), fields);
        } catch (error) {
          if (!(error instanceof FormError)) throw error;
          return screen(playToday(), { editing: { id: Number(people[1]), values: fields, error: { message: error.message, field: error.field } } }, 422);
        }
        return redirect(res, '/crm/brincometro?dados=1');
      }
      // Excluir (teste ou erro): só administrador, para ninguém apagar registro para fechar o caixa.
      const remove = path.match(/^\/crm\/brincometro\/([1-9][0-9]{0,14})\/excluir$/);
      if (remove && method === 'POST') {
        if (user.role !== 'admin') throw httpError(403, 'Somente administradores podem excluir registros do Brincômetro.');
        const fields = await form(req);
        const day = validDate(fields.dia || '') ? fields.dia : playToday();
        try {
          await deleteSession(Number(remove[1]));
        } catch (error) {
          if (!(error instanceof FormError)) throw error;
          return screen(day, { error: { message: error.message, field: error.field } }, 422);
        }
        return redirect(res, `/crm/brincometro?dia=${day}&excluido=1`);
      }
      // Pago ou A pagar, com a forma de pagamento.
      const payment = path.match(/^\/crm\/brincometro\/([1-9][0-9]{0,14})\/pagamento$/);
      if (payment && method === 'POST') {
        const fields = await form(req);
        const day = validDate(fields.dia || '') ? fields.dia : playToday();
        try {
          await updatePayment(Number(payment[1]), fields);
        } catch (error) {
          if (!(error instanceof FormError)) throw error;
          return screen(day, { error: { message: error.message, field: error.field } }, 422);
        }
        return redirect(res, `/crm/brincometro?dia=${day}&pago=1`);
      }
      // Corrigir um registro finalizado (tempo, valor e pagamento): só administrador, pelo mesmo motivo da exclusão.
      const fix = path.match(/^\/crm\/brincometro\/([1-9][0-9]{0,14})\/corrigir$/);
      if (fix && method === 'POST') {
        if (user.role !== 'admin') throw httpError(403, 'Somente administradores podem corrigir tempo e valor no Brincômetro.');
        const fields = await form(req);
        const day = validDate(fields.dia || '') ? fields.dia : playToday();
        try {
          await correctSession(Number(fix[1]), fields, user);
        } catch (error) {
          if (!(error instanceof FormError)) throw error;
          return screen(day, { error: { message: error.message, field: error.field } }, 422);
        }
        return redirect(res, `/crm/brincometro?dia=${day}&corrigido=1#finalizados`);
      }
      const change = path.match(/^\/crm\/brincometro\/([1-9][0-9]{0,14})\/(encerrar|mais|pausar|retomar)$/);
      if (change && method === 'POST') {
        const fields = await form(req);
        try {
          await changeSession(Number(change[1]), change[2] as 'encerrar' | 'mais' | 'pausar' | 'retomar', fields, settings);
        } catch (error) {
          if (!(error instanceof FormError)) throw error;
          return screen(playToday(), { error: { message: error.message, field: error.field } }, 422);
        }
        return redirect(res, '/crm/brincometro');
      }
    }
    // Busca geral: clientes, oportunidades e crianças, por nome ou telefone.
    if (method === 'GET' && path === '/crm/busca') {
      const q = (url.searchParams.get('q') || '').trim().slice(0, 80);
      const digits = q.replace(/\D/g, '');
      const term = '%' + q + '%';
      const [clients, leads] = q.length < 2 ? [[], []] : await Promise.all([
        db.all(`SELECT c.id, c.name, c.phone, (SELECT count(*) FROM opportunities o WHERE o.contact_id=c.id) AS leads FROM contacts c
          WHERE ${fold('c.name')} LIKE ${fold('?')} OR (? <> '' AND c.phone LIKE ?) OR EXISTS (SELECT 1 FROM birthdays b WHERE b.contact_id=c.id AND ${fold('b.name')} LIKE ${fold('?')})
          ORDER BY c.name LIMIT 12`, term, digits, '%' + digits + '%', term),
        db.all(selectLead + ` WHERE ${fold('o.contact_name')} LIKE ${fold('?')} OR (? <> '' AND c.phone LIKE ?) OR ${fold("coalesce(o.city,'')")} LIKE ${fold('?')}
          ORDER BY o.created_at DESC LIMIT 12`, term, digits, '%' + digits + '%', term)
      ]);
      return html(res, searchPage(user, q, clients, leads));
    }
    if (method === 'GET' && path === '/crm/ficha') {
      const todayIso = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date());
      const asked = url.searchParams.get('dia') || '';
      const day = validDate(asked) ? asked : todayIso;
      return html(res, daySheetPage(user, day, await daySheets(day), await getSettings()));
    }
    const move = path.match(/^\/crm\/oportunidades\/([1-9][0-9]{0,14})\/mover$/);
    if (move && method === 'POST') {
      const fields = await form(req);
      try {
        const result = await moveLead(Number(move[1]), fields.stage || '', fields.version || '', user);
        res.setHeader('Content-Type', 'application/json');
        return res.end(JSON.stringify(result === 'details' ? { redirect: `/crm/oportunidades/${move[1]}?etapa=${fields.stage}` } : { ok: true }));
      } catch (error) {
        const issue = error as Issue;
        if (!issue.status) throw error;
        return res.writeHead(issue.status, { 'Content-Type': 'application/json' }).end(JSON.stringify({ error: issue.message }));
      }
    }
    // Agenda: quadro do mês ou lista. Com erro no "Novo evento", a janela abre de novo com o que foi digitado.
    const agendaScreen = async (params: URLSearchParams, values?: Record<string, string>, error?: { message: string; field?: string }) => {
      const todayIso = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date());
      const message = params.has('criado') ? 'Evento salvo na agenda.' : '';
      const people = user.role === 'admin' ? await owners() : [];
      if (params.get('ver') === 'lista') {
        const rows = await db.all(selectLead + " WHERE o.stage='confirmed' AND o.event_date >= ? ORDER BY o.event_date, o.id", todayIso);
        return agenda(user, rows, { list: true, month: todayIso.slice(0, 7), today: todayIso, message, people, values, error });
      }
      const asked = params.get('mes') || '';
      const month = /^20\d{2}-(0[1-9]|1[0-2])$/.test(asked) ? asked : todayIso.slice(0, 7);
      // Mostra também os dias vizinhos que aparecem no quadro (até 6 dias antes e 14 depois).
      const rows = await db.all(selectLead + ` WHERE o.event_date BETWEEN (?::date - 6) AND ((?::date + interval '1 month')::date + 13)
        AND (o.stage = 'confirmed' OR o.stage IN ('proposal','negotiation')) ORDER BY o.event_date, o.stage = 'confirmed' DESC, o.id`, month + '-01', month + '-01');
      return agenda(user, rows, { list: false, month, today: todayIso, message, people, values, error });
    };
    if (method === 'GET' && path === '/crm/agenda') return html(res, await agendaScreen(url.searchParams));
    if (path === '/crm/agenda/novo') {
      const safeBack = (value: string) => /^\/crm\/agenda(\?[\w=&.-]*)?$/.test(value) ? value : '/crm/agenda';
      if (method === 'GET') {
        const day = url.searchParams.get('data') || '';
        const month = url.searchParams.get('mes') || day.slice(0, 7);
        return html(res, await eventForm(user, { event_date: validDate(day) ? day : '' }, month ? '/crm/agenda?mes=' + month : '/crm/agenda'));
      }
      if (method === 'POST') {
        const fields = await form(req);
        const back = safeBack(fields.back || '');
        try {
          await createEvent(fields, user);
        } catch (error) {
          const issue = error as FormError;
          if (!(issue instanceof FormError)) throw error;
          return html(res, await agendaScreen(new URL(back, 'http://x').searchParams, fields, { message: issue.message, field: issue.field }), 422);
        }
        return redirect(res, '/crm/agenda?mes=' + fields.event_date.slice(0, 7) + '&criado=1');
      }
    }
    if (['/crm/paginas', '/crm/links', '/crm/equipe', '/crm/site'].some(prefix => path === prefix || path.startsWith(prefix + '/'))) {
      if (user.role !== 'admin') throw httpError(403, 'Somente administradores podem acessar esta área.');
      return admin(req, res, url, user, origin);
    }
    if (method === 'GET' && path === '/crm/clientes') {
      const q = url.searchParams.get('q') || '';
      return html(res, deletedNotice(clientsPage(user, await listClients(q), await upcomingBirthdays(60), q), url));
    }
    if (path === '/crm/clientes/novo') {
      if (method === 'GET') return html(res, newClientPage(user));
      if (method === 'POST') {
        const fields = await form(req);
        try {
          const id = await createClient(fields);
          return redirect(res, `/crm/clientes/${id}?salvo=1`);
        } catch (error) {
          if (!(error instanceof FormError)) throw error;
          return html(res, clientsPage(user, await listClients(''), await upcomingBirthdays(60), '', fields, { message: error.message, field: error.field }), 422);
        }
      }
    }
    const alertDone = path.match(/^\/crm\/aniversarios\/([1-9][0-9]{0,14})\/(feito|enviar)$/);
    if (alertDone && method === 'POST') {
      const fields = await form(req);
      if (alertDone[2] === 'enviar') {
        // Aniversários em lote: tira da fila e abre o WhatsApp com a mensagem pronta (em outra aba).
        const today = todayIso();
        const alert = (await openBirthdayAlerts(today)).find(item => Number(item.id) === Number(alertDone[1]));
        if (!alert || (await revokedContacts()).has(Number(alert.contact_id))) return redirect(res, '/crm/aniversarios');
        await closeBirthdayAlert(Number(alert.id), user.id);
        return redirect(res, teamWhatsapp(req, birthdayUrl(alert)));
      }
      await closeBirthdayAlert(Number(alertDone[1]), user.id);
      return redirect(res, fields.back === '/crm/aniversarios' ? '/crm/aniversarios' : '/crm#aniversarios');
    }
    if (method === 'GET' && path === '/crm/aniversarios') {
      const today = todayIso();
      await syncBirthdayAlerts(today);
      const revoked = await revokedContacts();
      return html(res, birthdayQueuePage(user, (await openBirthdayAlerts(today)).filter(item => !revoked.has(Number(item.contact_id)))));
    }
    const afterMatch = path.match(/^\/crm\/oportunidades\/([1-9][0-9]{0,14})\/(posfesta|premio)$/);
    if (afterMatch && method === 'POST') {
      const id = Number(afterMatch[1]);
      const lead = await getLead(id);
      if (!lead) throw httpError(404, 'Oportunidade não encontrada.');
      const fields = await form(req);
      if (afterMatch[2] === 'premio') {
        await markReward(id, user);
        return redirect(res, fields.back === `/crm/oportunidades/${id}` ? fields.back : '/crm#indicacoes');
      }
      const skip = fields.skip === '1';
      await markAfterParty(id, user, skip);
      if (skip) return redirect(res, '/crm#posfesta');
      const settings = await getSettings();
      const code = lead.contact_id ? await ensureReferralCode(Number(lead.contact_id)) : '';
      const message = leadMessages(lead, user, settings, { referral: code ? (config.publicUrl?.origin || originOf(req)) + '/i/' + code : '' }).find(item => item.key === 'after')!;
      return redirect(res, teamWhatsapp(req, message.url.replace(/&amp;/g, '&')));
    }
    const whatsapp = path.match(/^\/crm\/clientes\/([1-9][0-9]{0,14})\/whatsapp$/);
    if (whatsapp && method === 'POST') {
      const fields = await form(req);
      await setWhatsappStatus(Number(whatsapp[1]), fields.status as WhatsappStatus, user.id);
      return redirect(res, `/crm/clientes/${whatsapp[1]}?whatsapp=1#whatsapp`);
    }
    const optOut = path.match(/^\/crm\/clientes\/([1-9][0-9]{0,14})\/ofertas\/retirar$/);
    if (optOut && method === 'POST') {
      await revokeMarketing(Number(optOut[1]));
      return redirect(res, `/crm/clientes/${optOut[1]}?ofertas=1#whatsapp`);
    }
    const erase = path.match(/^\/crm\/(oportunidades|clientes)\/([1-9][0-9]{0,14})\/excluir$/);
    if (erase && method === 'POST') {
      if (user.role !== 'admin') throw httpError(403, 'Somente administradores podem excluir dados.');
      if ((await form(req)).confirm !== '1') throw httpError(422, 'Marque a confirmação para excluir.');
      if (erase[1] === 'oportunidades') { await deleteLead(Number(erase[2])); return redirect(res, '/crm/funil?excluido=1'); }
      await deleteClient(Number(erase[2]));
      return redirect(res, '/crm/clientes?excluido=1');
    }
    const clientMatch = path.match(/^\/crm\/clientes\/([1-9][0-9]{0,14})(\/aniversarios(?:\/apagar)?)?$/);
    if (clientMatch) {
      const id = Number(clientMatch[1]);
      const data = await getClient(id);
      if (!data) throw httpError(404, 'Cliente não encontrado.');
      const base = `/crm/clientes/${id}`;
      if (method === 'GET' && !clientMatch[2]) return html(res, clientPage(user, data, url.searchParams.has('salvo') ? 'Dados salvos.' : url.searchParams.has('aniversario') ? 'Aniversário salvo.' : url.searchParams.has('whatsapp') ? 'Situação do WhatsApp atualizada.' : url.searchParams.has('ofertas') ? 'Autorização de ofertas retirada.' : ''));
      if (method === 'POST') {
        const fields = await form(req);
        if (clientMatch[2] === '/aniversarios/apagar') {
          await removeBirthday(id, Number(fields.id));
          return redirect(res, base);
        }
        try {
          if (clientMatch[2] === '/aniversarios') {
            await addBirthday(id, fields, user);
            return redirect(res, base + '?aniversario=1');
          }
          await updateClient(id, fields);
          return redirect(res, base + '?salvo=1');
        } catch (error) {
          if (!(error instanceof FormError)) throw error;
          return html(res, clientPage(user, data, '', { message: error.message, field: error.field }, fields), 422);
        }
      }
    }
    if (path === '/crm/financeiro') {
      const todayIso = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date());
      const asked = url.searchParams.get('mes') || '';
      const month = /^20\d{2}-(0[1-9]|1[0-2])$/.test(asked) ? asked : todayIso.slice(0, 7);
      if (method === 'GET') return html(res, financePage(user, month, await financeMonth(month), url.searchParams.has('salvo') ? 'Lançamento salvo.' : url.searchParams.has('apagado') ? 'Lançamento apagado.' : ''));
      if (method === 'POST') {
        if (user.role !== 'admin') throw httpError(403, 'Somente administradores fazem lançamentos gerais.');
        const fields = await form(req);
        try {
          await addEntry(fields, user, null);
        } catch (error) {
          if (!(error instanceof FormError)) throw error;
          const target = validDate(fields.paid_on || '') ? fields.paid_on.slice(0, 7) : month;
          return html(res, financePage(user, target, await financeMonth(target), '', fields, { message: error.message, field: error.field }), 422);
        }
        return redirect(res, '/crm/financeiro?mes=' + fields.paid_on.slice(0, 7) + '&salvo=1');
      }
    }
    if (method === 'POST' && path === '/crm/financeiro/apagar') {
      const fields = await form(req);
      const removed = await removeEntry(Number(fields.id), user);
      if (!removed) throw httpError(404, 'Lançamento não encontrado.');
      const back = fields.back || '';
      return redirect(res, /^\/crm\/(financeiro\?mes=20\d{2}-\d{2}|oportunidades\/\d+#financeiro)$/.test(back) ? (back.includes('#') ? back.replace('#', '?apagado=1#') : back + '&apagado=1') : '/crm/financeiro?apagado=1');
    }
    if (method === 'GET' && path === '/crm/financeiro/fechamento.pdf') {
      if (user.role !== 'admin') throw httpError(403, 'Somente administradores podem gerar o fechamento.');
      const month = /^20\d{2}-(0[1-9]|1[0-2])$/.test(url.searchParams.get('mes') || '') ? url.searchParams.get('mes')! : todayIso().slice(0, 7);
      const start = month + '-01';
      const [finance, counts, events, channels, links] = await Promise.all([
        financeMonth(month),
        db.get(`SELECT count(*) FILTER (WHERE (created_at AT TIME ZONE 'America/Sao_Paulo')::date >= ?::date AND (created_at AT TIME ZONE 'America/Sao_Paulo')::date < (?::date + interval '1 month')) AS leads,
          count(*) FILTER (WHERE stage='confirmed' AND event_date >= ?::date AND event_date < (?::date + interval '1 month')) AS confirmed FROM opportunities`, start, start, start, start),
        db.all(`SELECT o.contact_name, o.event_date, o.proposal_cents, coalesce((SELECT sum(amount_cents) FROM finance_entries f WHERE f.opportunity_id=o.id AND f.kind='in'), 0) AS received
          FROM opportunities o WHERE o.stage='confirmed' AND o.event_date >= ?::date AND o.event_date < (?::date + interval '1 month') ORDER BY o.event_date, o.id`, start, start),
        db.all(`SELECT coalesce(nullif(campaign->>'utm_source',''), CASE origin WHEN '/' THEN 'direto (site)' ELSE 'direto' END) AS source, count(*) AS leads, count(*) FILTER (WHERE stage='confirmed') AS confirmed
          FROM opportunities WHERE (created_at AT TIME ZONE 'America/Sao_Paulo')::date >= ?::date AND (created_at AT TIME ZONE 'America/Sao_Paulo')::date < (?::date + interval '1 month') GROUP BY 1 ORDER BY leads DESC LIMIT 12`, start, start),
        db.all(`SELECT l.name, l.cost_cents, (SELECT count(*) FROM opportunities o WHERE o.link_id=l.id) AS leads, (SELECT count(*) FROM opportunities o WHERE o.link_id=l.id AND o.stage='confirmed') AS confirmed
          FROM links l WHERE l.cost_cents > 0 ORDER BY l.cost_cents DESC LIMIT 20`)
      ]);
      const label = new Intl.DateTimeFormat('pt-BR', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(start + 'T12:00:00Z'));
      const bytes = await closingPdf({ month, label: label.charAt(0).toUpperCase() + label.slice(1), leads: Number(counts?.leads ?? 0), confirmed: Number(counts?.confirmed ?? 0),
        booked: finance.booked, income: finance.income, expense: finance.expense, due: finance.due, byCategory: finance.byCategory, events, channels, links });
      res.setHeader('Content-Disposition', `attachment; filename="fechamento-${month}.pdf"`);
      return res.writeHead(200, { 'Content-Type': 'application/pdf' }).end(Buffer.from(bytes));
    }
    if (method === 'GET' && path === '/crm/financeiro/exportar.csv') {
      if (user.role !== 'admin') throw httpError(403, 'Somente administradores podem exportar.');
      const month = /^20\d{2}-(0[1-9]|1[0-2])$/.test(url.searchParams.get('mes') || '') ? url.searchParams.get('mes')! : new Date().toISOString().slice(0, 7);
      const { entries } = await financeMonth(month);
      const header = ['Data', 'Tipo', 'Categoria', 'Valor', 'Forma', 'Cliente', 'Data do evento', 'Descrição'];
      const lines = entries.map(row => [String(row.paid_on).split('-').reverse().join('/'), row.kind === 'in' ? 'Recebimento' : 'Despesa', row.category,
        (Number(row.amount_cents) / 100 * (row.kind === 'in' ? 1 : -1)).toFixed(2).replace('.', ','), row.method, row.contact_name || '', row.event_date ? String(row.event_date).split('-').reverse().join('/') : '', row.description].map((cell, index) => index === 3 ? cell : csvCell(cell)).join(';'));
      res.writeHead(200, { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="financeiro-${month}.csv"` });
      return res.end('\ufeff' + [header.join(';'), ...lines].join('\r\n'));
    }
    const financeMatch = path.match(/^\/crm\/oportunidades\/([1-9][0-9]{0,14})\/financeiro$/);
    if (financeMatch && method === 'POST') {
      const id = Number(financeMatch[1]);
      const lead = await getLead(id);
      if (!lead) throw httpError(404, 'Oportunidade não encontrada.');
      if (!canEdit(user, lead)) throw httpError(403, 'Somente o responsável ou um administrador pode lançar neste evento.');
      const fields = await form(req);
      try {
        await addEntry(fields, user, id);
      } catch (error) {
        if (!(error instanceof FormError)) throw error;
        return html(res, await detail(user, lead, undefined, error.message), 422);
      }
      return redirect(res, `/crm/oportunidades/${id}#financeiro`);
    }
    const match = path.match(/^\/crm\/oportunidades\/([1-9][0-9]{0,14})$/);
    if (match) {
      const id = Number(match[1]);
      const lead = await getLead(id);
      if (!lead) throw httpError(404, 'Oportunidade não encontrada.');
      if (method === 'GET') {
        const wanted = url.searchParams.get('etapa');
        const preset = wanted && Object.hasOwn(stages, wanted) ? { ...lead, stage: wanted } : lead;
        return html(res, await detail(user, preset, undefined, wanted === 'confirmed' ? 'Para confirmar, informe a data e marque que verificou a disponibilidade. Depois clique em Salvar.' : wanted === 'lost' ? 'Informe o motivo da perda e clique em Salvar.' : undefined));
      }
      if (method === 'POST') {
        const fields = await form(req);
        try {
          await updateLead(id, fields, user);
        } catch (error) {
          const issue = error as Issue;
          if (!issue.status) throw error;
          return html(res, await detail(user, (await getLead(id))!, issue.status === 422 ? fields : undefined, issue.message), issue.status);
        }
        return redirect(res, path);
      }
    }
  }
  throw httpError(404, 'Página não encontrada.');
}

async function admin(req: IncomingMessage, res: ServerResponse, url: URL, user: User, origin: string) {
  const path = url.pathname;
  const method = req.method;
  const saved = url.searchParams.get('salvo') === '1';
  if (method === 'GET' && path === '/crm/paginas') return html(res, deletedNotice(pages(user, await listForms(), origin), url));
  // Página inicial do site: textos, depoimentos, perguntas e galeria de fotos.
  const sitePhotos = () => db.all("SELECT id, caption, position, created_at FROM site_photos WHERE kind='gallery' ORDER BY position, id");
  if (path === '/crm/site') {
    if (method === 'GET') return html(res, sitePage(user, await getSettings(), await sitePhotos(), url.searchParams));
    if (method === 'POST') {
      const fields = await form(req, 65_536);
      const problem = await saveSettings(fields);
      return problem ? html(res, sitePage(user, { ...(await getSettings()), ...fields }, await sitePhotos(), url.searchParams, problem), 422) : redirect(res, '/crm/site?salvo=1');
    }
  }
  if (method === 'POST' && path === '/crm/site/fotos') {
    const fields = await form(req, 4_000_000);
    const match = String(fields.photo || '').match(/^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/);
    const caption = String(fields.caption || '').slice(0, 120);
    const bytes = match ? Buffer.from(match[2], 'base64') : Buffer.alloc(0);
    if (!match || bytes.length < 100 || bytes.length > 2_500_000) return html(res, sitePage(user, await getSettings(), await sitePhotos(), url.searchParams, 'Escolha uma foto em JPG, PNG ou WebP.'), 422);
    if (fields.consent !== '1') return html(res, sitePage(user, await getSettings(), await sitePhotos(), url.searchParams, 'Confirme que há autorização de imagem das pessoas na foto.'), 422);
    await db.run("INSERT INTO site_photos (caption, mime, data, position, created_by) VALUES (?, ?, ?, (SELECT coalesce(max(position), 0) + 1 FROM site_photos WHERE kind='gallery'), ?)", caption, match[1], bytes, user.id);
    return redirect(res, '/crm/site?foto=1#galeria');
  }
  const photoAction = path.match(/^\/crm\/site\/fotos\/([1-9][0-9]{0,14})\/(excluir|subir)$/);
  if (photoAction && method === 'POST') {
    const id = Number(photoAction[1]);
    if (photoAction[2] === 'excluir') await db.run("DELETE FROM site_photos WHERE id=? AND kind='gallery'", id);
    else await db.run("UPDATE site_photos SET position=(SELECT coalesce(min(position), 0) - 1 FROM site_photos WHERE kind='gallery') WHERE id=?", id);
    return redirect(res, '/crm/site?' + (photoAction[2] === 'excluir' ? 'apagada=1' : 'ordem=1') + '#galeria');
  }
  if (method === 'GET' && path === '/crm/links') return html(res, deletedNotice(await linksPage(user, origin), url));
  if (path === '/crm/equipe') {
    const list = () => db.all('SELECT id,name,email,role,active FROM users ORDER BY active DESC, name');
    if (method === 'GET') return html(res, team(user, await list(), undefined, undefined, saved));
    if (method === 'POST') {
      const fields = await form(req);
      if (fields.action === 'password') {
        const target = Number(fields.id);
        if (!validPassword(fields.password)) return html(res, team(user, await list(), undefined, { message: 'Use uma senha com pelo menos 12 caracteres.' }), 422);
        if (!Number.isSafeInteger(target) || !await db.get('SELECT 1 FROM users WHERE id=?', target)) throw httpError(404, 'Pessoa não encontrada.');
        await setPassword(target, fields.password);
        return redirect(res, '/crm/equipe?salvo=1');
      }
      if (fields.action === 'delete') {
        if (fields.confirm !== '1') return html(res, team(user, await list(), undefined, { message: 'Marque a confirmação para excluir.' }), 422);
        try {
          await deleteUser(Number(fields.id), user.id);
        } catch (error) {
          const issue = error as Issue;
          if (issue.status !== 422) throw error;
          return html(res, team(user, await list(), undefined, { message: issue.message }), 422);
        }
        return redirect(res, '/crm/equipe?salvo=1');
      }
      if (fields.action === 'toggle') {
        const target = Number(fields.id);
        if (target === user.id) return html(res, team(user, await list(), undefined, { message: 'Você não pode desativar o próprio acesso.' }), 422);
        await db.run('UPDATE users SET active = NOT active WHERE id=?', target);
        await db.run('DELETE FROM sessions WHERE user_id=?', target);
        return redirect(res, '/crm/equipe?salvo=1');
      }
      const account = validAccount(fields);
      if ('error' in account) return html(res, team(user, await list(), fields, { message: account.error, field: account.field }), 422);
      const created = await db.get('INSERT INTO users (name,email,password_hash,role) VALUES (?,?,?,?) ON CONFLICT (email) DO NOTHING RETURNING id',
        account.name, account.email, await hashPassword(account.password), account.role);
      if (!created) return html(res, team(user, await list(), fields, { message: 'Já existe um acesso com esse e-mail.', field: 'email' }), 422);
      return redirect(res, '/crm/equipe?salvo=1');
    }
  }
  const removal = path.match(/^\/crm\/(paginas|links)\/([1-9][0-9]{0,9})\/excluir$/);
  if (removal && method === 'POST') {
    if ((await form(req)).confirm !== '1') throw httpError(422, 'Marque a confirmação para excluir.');
    if (removal[1] === 'paginas') { await deleteForm(Number(removal[2])); return redirect(res, '/crm/paginas?excluido=1'); }
    await deleteLink(Number(removal[2]));
    return redirect(res, '/crm/links?excluido=1');
  }
  const pageMatch = path.match(/^\/crm\/paginas\/(nova|[1-9][0-9]{0,9})$/);
  if (pageMatch) {
    const current = pageMatch[1] === 'nova' ? undefined : await getForm(Number(pageMatch[1]));
    if (pageMatch[1] !== 'nova' && !current) throw httpError(404, 'Página não encontrada.');
    if (method === 'GET') return html(res, await pageEditor(user, current, undefined, undefined, origin, saved));
    if (method === 'POST') {
      const fields = await form(req);
      try {
        const id = await saveForm(current?.id ?? null, await formFromFields(fields, current), user);
        return redirect(res, '/crm/paginas/' + id + '?salvo=1');
      } catch (error) {
        const issue = error as Issue;
        if (!issue.status) throw error;
        return html(res, await pageEditor(user, current, fields, { message: issue.message, field: issue.field }, origin), issue.status);
      }
    }
  }
  const linkMatch = path.match(/^\/crm\/links\/(novo|[1-9][0-9]{0,9})(\/qrcode\.(svg|png))?$/);
  if (linkMatch) {
    const current = linkMatch[1] === 'novo' ? undefined : await getLink(Number(linkMatch[1]));
    if (linkMatch[1] !== 'novo' && !current) throw httpError(404, 'Link não encontrado.');
    if (linkMatch[2] && current && method === 'GET') {
      const target = (config.publicUrl?.origin || origin) + linkPath(current);
      const options = { errorCorrectionLevel: 'M' as const, margin: 2, color: { dark: '#152169', light: '#ffffff' } };
      res.setHeader('Content-Disposition', `inline; filename="qrcode-${current.code}.${linkMatch[3]}"`);
      if (linkMatch[3] === 'svg') return res.writeHead(200, { 'Content-Type': 'image/svg+xml' }).end(await QRCode.toString(target, { ...options, type: 'svg' }));
      return res.writeHead(200, { 'Content-Type': 'image/png' }).end(await QRCode.toBuffer(target, { ...options, width: 1200 }));
    }
    if (!linkMatch[2] && method === 'GET') {
      const preset = current ? undefined : { target: url.searchParams.get('target') || String((await getFormBySlug(defaultSlug))?.id ?? 'landing'), channel: url.searchParams.get('canal') || '' } as Fields;
      return html(res, await linkEditor(user, current, preset, undefined, origin, saved));
    }
    if (!linkMatch[2] && method === 'POST') {
      const fields = await form(req);
      try {
        const id = await saveLink(current?.id ?? null, await linkFromFields(fields, current));
        return redirect(res, '/crm/links/' + id + '?salvo=1');
      } catch (error) {
        const issue = error as Issue;
        if (!issue.status) throw error;
        return html(res, await linkEditor(user, current, fields, { message: issue.message, field: issue.field }, origin), issue.status);
      }
    }
  }
  throw httpError(404, 'Página não encontrada.');
}

/** Ponto de entrada usado pelo servidor local e pela função da Vercel. */
export default async function handler(req: IncomingMessage, res: ServerResponse) {
  try {
    await route(req, res);
  } catch (caught) {
    const error = caught as Issue;
    if (res.headersSent) return void res.destroy();
    if (!error.status) console.error(error);
    html(res, layout('Aviso', `<section class="capture done"><div class="wrap narrow"><div class="form-card"><div class="rainbow" aria-hidden="true"></div><div class="form-body">${alert(error.status ? error.message : 'Não foi possível concluir a operação. Tente novamente em instantes.')}<p><a href="/">Voltar à página inicial</a></p></div></div></div></section>`), error.status || 500);
  }
}
