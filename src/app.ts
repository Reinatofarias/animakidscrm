import type { IncomingMessage, ServerResponse } from 'node:http';
import { readFile } from 'node:fs/promises';
import QRCode from 'qrcode';
import { config } from './config.ts';
import { db, fold } from './db.ts';
import { allowLogin, authenticate, clearLogin, currentUser, endSession, hashPassword, newSession, validAccount } from './auth.ts';
import type { User } from './auth.ts';
import { capture, getLead, selectLead, updateLead, validDate } from './crm.ts';
import type { Fields } from './crm.ts';
import { agenda, alert, dashboard, detail, landing, layout, linkEditor, linksPage, login, pageEditor, pages, quote, quoteStart, setup, team, thanks, unavailable } from './views.ts';
import { defaultSlug, formFromFields, getForm, getFormBySlug, listForms, saveForm } from './forms.ts';
import { destination, getLink, linkByCode, linkBySlug, linkFromFields, linkPath, saveLink } from './links.ts';

type Issue = Error & { status?: number; field?: string };

function html(res: ServerResponse, body: string, status = 200) {
  res.writeHead(status, { 'Content-Type': 'text/html; charset=utf-8' }).end(body);
}
function redirect(res: ServerResponse, location: string, status = 303) {
  res.writeHead(status, { Location: location }).end();
}
function httpError(status: number, message: string) {
  return Object.assign(new Error(message), { status });
}
async function form(req: IncomingMessage): Promise<Fields> {
  if (!req.headers['content-type']?.startsWith('application/x-www-form-urlencoded')) {
    throw httpError(415, 'Formato de formulário inválido.');
  }
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > 32_768) {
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

const mime = { webmanifest: 'application/manifest+json', woff2: 'font/woff2', css: 'text/css; charset=utf-8', svg: 'image/svg+xml', webp: 'image/webp', avif: 'image/avif', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg' };

const today = "(now() AT TIME ZONE 'America/Sao_Paulo')::date";

async function getDashboard(params: URLSearchParams) {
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
    db.all(selectLead + where + ' ORDER BY o.created_at DESC, o.id DESC LIMIT 500', ...bindings, ...dateBindings),
    db.all("SELECT substr(kind,7) AS stage, count(DISTINCT opportunity_id) AS total FROM history WHERE kind IN ('stage:new','stage:proposal','stage:confirmed')" + dates + ' GROUP BY kind', ...dateBindings),
    db.get(`SELECT count(*) FILTER (WHERE follow_up = ${today}) AS today, count(*) FILTER (WHERE follow_up < ${today}) AS late,
      count(*) FILTER (WHERE owner_id IS NULL) AS unassigned FROM opportunities WHERE stage NOT IN ('confirmed','lost')`)
  ]);
  const totals = Object.fromEntries(metrics.map(item => [String(item.stage), Number(item.total)]));
  for (const key of ['today', 'late', 'unassigned']) totals[key] = Number(focus?.[key] ?? 0);
  return { rows, totals };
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
  res.setHeader('Content-Security-Policy', "default-src 'none'; style-src 'self'; img-src 'self'; font-src 'self'; manifest-src 'self'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'");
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
  if (method === 'GET' && (path === '/styles.css' || path === '/compartilhar.svg' || path === '/manifest.webmanifest' || /^\/icons\/[\w.-]+\.png$/.test(path) || /^\/media\/[\w.-]+\.(?:svg|webp|avif|png|jpe?g)$/.test(path) || /^\/fonts\/[\w-]+\.woff2$/.test(path))) {
    try {
      const result = await readFile(new URL('../public' + path, import.meta.url));
      res.setHeader('Cache-Control', 'public, max-age=3600');
      return res.writeHead(200, { 'Content-Type': mime[path.split('.').at(-1) as keyof typeof mime] }).end(result);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') throw httpError(404, 'Arquivo não encontrado.');
      throw error;
    }
  }
  if (method === 'GET' && path === '/') return html(res, landing(url.searchParams));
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
    if (method === 'POST') {
      const fields = await form(req);
      try {
        await capture(fields, page);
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
      const { rows, totals } = await getDashboard(url.searchParams);
      return html(res, await dashboard(user, url.searchParams, rows, totals, url.searchParams.get('view') === 'lista'));
    }
    if (method === 'GET' && path === '/crm/agenda') {
      const rows = await db.all(selectLead + " WHERE o.stage='confirmed' ORDER BY o.event_date, o.id");
      return html(res, agenda(user, rows));
    }
    if (['/crm/paginas', '/crm/links', '/crm/equipe'].some(prefix => path === prefix || path.startsWith(prefix + '/'))) {
      if (user.role !== 'admin') throw httpError(403, 'Somente administradores podem acessar esta área.');
      return admin(req, res, url, user, origin);
    }
    const match = path.match(/^\/crm\/oportunidades\/([1-9][0-9]{0,14})$/);
    if (match) {
      const id = Number(match[1]);
      const lead = await getLead(id);
      if (!lead) throw httpError(404, 'Oportunidade não encontrada.');
      if (method === 'GET') return html(res, await detail(user, lead));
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
  if (method === 'GET' && path === '/crm/paginas') return html(res, pages(user, await listForms(), origin));
  if (method === 'GET' && path === '/crm/links') return html(res, await linksPage(user, origin));
  if (path === '/crm/equipe') {
    const list = () => db.all('SELECT id,name,email,role,active FROM users ORDER BY active DESC, name');
    if (method === 'GET') return html(res, team(user, await list(), undefined, undefined, saved));
    if (method === 'POST') {
      const fields = await form(req);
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
