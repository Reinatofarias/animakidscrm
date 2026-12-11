import { createServer, IncomingMessage, ServerResponse } from 'node:http';
import { readFile } from 'node:fs/promises';
import { config } from './config.ts';
import { db } from './db.ts';
import { authenticate, currentUser, endSession, newSession } from './auth.ts';
import { capture, getLead, selectLead, updateLead, validDate } from './crm.ts';
import type { Fields } from './crm.ts';
import QRCode from 'qrcode';
import { agenda, alert, dashboard, detail, landing, layout, linkEditor, linksPage, login, pageEditor, pages, quote, quoteStart, thanks, unavailable } from './views.ts';
import { defaultSlug, formFromFields, getForm, getFormBySlug, listForms, saveForm } from './forms.ts';
import { destination, getLink, linkByCode, linkFromFields, saveLink } from './links.ts';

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

const mime = { woff2: 'font/woff2', css: 'text/css; charset=utf-8', svg: 'image/svg+xml', webp: 'image/webp', avif: 'image/avif', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg' };
const loginAttempts = new Map<string, { count: number; until: number }>();
function allowLogin(ip: string) {
  const now = Date.now();
  for (const [key, item] of loginAttempts) if (item.until <= now) loginAttempts.delete(key);
  let item = loginAttempts.get(ip);
  if (!item) {
    if (loginAttempts.size >= 10_000) return false;
    item = { count: 0, until: now + 10 * 60_000 };
    loginAttempts.set(ip, item);
  }
  return ++item.count <= 10;
}

function getDashboard(params: URLSearchParams) {
  const conditions: string[] = [];
  const bindings: string[] = [];
  const dateConditions: string[] = [];
  const dateBindings: string[] = [];
  for (const [key, operator] of [['from', '>='], ['to', '<=']]) {
    const value = params.get(key) || '';
    if (validDate(value)) {
      dateConditions.push(`date(created_at,'-3 hours') ${operator} ?`);
      dateBindings.push(value);
    }
  }
  const query = (params.get('q') || '').trim().slice(0, 120);
  if (query) {
    const digits = query.replace(/\D/g, '');
    conditions.push('(instr(fold(o.contact_name),fold(?))>0 OR (?<>\'\' AND instr(c.phone,?)>0))');
    bindings.push(query, digits, digits);
  }
  const stage = params.get('stage');
  if (stage) {
    conditions.push('o.stage=?');
    bindings.push(stage);
  }
  const owner = params.get('owner');
  if (owner === 'none') conditions.push('o.owner_id IS NULL');
  else if (owner && /^\d+$/.test(owner)) {
    conditions.push('o.owner_id=?');
    bindings.push(owner);
  }
  const form = params.get('form');
  if (form && /^\d+$/.test(form)) {
    conditions.push('o.form_id=?');
    bindings.push(form);
  }
  const origin = params.get('origin')?.trim().slice(0, 250);
  if (origin) {
    conditions.push("(instr(fold(o.origin),fold(?))>0 OR instr(fold(coalesce(json_extract(o.campaign,'$.utm_source'),'')),fold(?))>0 OR instr(fold(coalesce(json_extract(o.campaign,'$.origem'),'')),fold(?))>0)");
    bindings.push(origin, origin, origin);
  }
  conditions.push(...dateConditions.map(condition => condition.replace('created_at', 'o.created_at')));
  const where = conditions.length ? ' WHERE ' + conditions.join(' AND ') : '';
  const rows = db.prepare(selectLead + where + ' ORDER BY o.created_at DESC,o.id DESC').all(...bindings, ...dateBindings);
  const dates = dateConditions.length ? ' AND ' + dateConditions.join(' AND ') : '';
  const metrics = db.prepare("SELECT substr(kind,7) AS stage,count(DISTINCT opportunity_id) AS total FROM history WHERE kind IN ('stage:new','stage:proposal','stage:confirmed')" + dates + ' GROUP BY kind').all(...dateBindings);
  return { rows, totals: Object.fromEntries(metrics.map(item => [String(item.stage), Number(item.total)])) };
}
db.function('fold', { deterministic: true }, value => String(value ?? '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase());

async function route(req: IncomingMessage, res: ServerResponse) {
  const url = new URL(req.url || '/', 'http://localhost');
  const path = url.pathname;
  const method = req.method;
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'same-origin');
  res.setHeader('Content-Security-Policy', "default-src 'none'; style-src 'self'; img-src 'self'; font-src 'self'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'");
  if (path === '/crm' || path.startsWith('/crm/')) res.setHeader('X-Robots-Tag', 'noindex, nofollow');
  if (method === 'POST') {
    const origin = req.headers.origin;
    const expected = config.publicUrl?.origin || 'http://' + req.headers.host;
    if ((origin && origin !== expected) || ['cross-site', 'same-site'].includes(req.headers['sec-fetch-site'] || '')) {
      throw httpError(403, 'Envio de outra origem bloqueado.');
    }
  }

  if (method === 'GET' && (path === '/styles.css' || path === '/compartilhar.svg' || /^\/media\/[\w.-]+\.(?:svg|webp|avif|png|jpe?g)$/.test(path) || /^\/fonts\/[\w-]+\.woff2$/.test(path))) {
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
  const capturePath = path === '/orcamento' ? defaultSlug : path.match(/^\/p\/([a-z0-9]+(?:-[a-z0-9]+)*)$/)?.[1];
  if (capturePath && path !== '/p/' + defaultSlug) {
    const page = getFormBySlug(capturePath);
    if (!page) throw httpError(404, 'Página não encontrada.');
    if (!page.active) return html(res, unavailable(), 404);
    if (method === 'GET') return html(res, quoteStart(page, url.searchParams));
    if (method === 'POST') {
      const fields = await form(req);
      try {
        capture(fields, page);
      } catch (error) {
        const issue = error as Error & { status?: number; field?: string };
        if (!issue.status) console.error('Falha ao gravar orçamento:', issue.message);
        const message = issue.status ? issue.message : 'Não foi possível gravar seu pedido agora. Seus dados foram mantidos. Tente enviar novamente.';
        return html(res, quote(page, fields, { message, field: issue.field }), issue.status || 503);
      }
      return html(res, thanks(page), 200);
    }
  }
  const short = path.match(/^\/r\/([a-z0-9]{6})$/);
  if (short && method === 'GET') {
    const link = linkByCode(short[1]);
    return redirect(res, link ? destination(link) : '/', 302);
  }
  if (path === '/crm/entrar') {
    if (method === 'GET') return currentUser(req.headers.cookie) ? redirect(res, '/crm') : html(res, login());
    if (method === 'POST') {
      const fields = await form(req);
      const email = (fields.email || '').toLowerCase().slice(0, 254);
      const ip = req.socket.remoteAddress || 'unknown';
      if (!allowLogin(ip)) return html(res, login(email, 'Muitas tentativas. Aguarde alguns minutos para tentar novamente.'), 429);
      const password = fields.password || '';
      const id = password.length <= 256 ? await authenticate(email, password) : undefined;
      if (!id) return html(res, login(email, 'E-mail ou senha inválidos.'), 401);
      loginAttempts.delete(ip);
      endSession(req.headers.cookie);
      res.setHeader('Set-Cookie', newSession(id));
      return redirect(res, '/crm');
    }
  }
  if (path === '/crm' || path.startsWith('/crm/')) {
    const user = currentUser(req.headers.cookie);
    if (!user) return method === 'GET' ? redirect(res, '/crm/entrar') : html(res, login('', 'Entre para acessar o CRM.'), 401);
    if (method === 'POST' && path === '/crm/sair') {
      res.setHeader('Set-Cookie', endSession(req.headers.cookie));
      return redirect(res, '/crm/entrar');
    }
    if (method === 'GET' && path === '/crm') {
      const { rows, totals } = getDashboard(url.searchParams);
      return html(res, dashboard(user, url.searchParams, rows, totals, url.searchParams.get('view') === 'lista'));
    }
    if (method === 'GET' && path === '/crm/agenda') {
      const rows = db.prepare(selectLead + " WHERE o.stage='confirmed' ORDER BY o.event_date,o.id").all();
      return html(res, agenda(user, rows));
    }
    const host = req.headers.host;
    if (path === '/crm/paginas' || path.startsWith('/crm/paginas/') || path === '/crm/links' || path.startsWith('/crm/links/')) {
      if (user.role !== 'admin') throw httpError(403, 'Somente administradores podem gerenciar páginas e links.');
      if (method === 'GET' && path === '/crm/paginas') return html(res, pages(user, listForms(), host));
      if (method === 'GET' && path === '/crm/links') return html(res, linksPage(user, host));
      const pageMatch = path.match(/^\/crm\/paginas\/(nova|[1-9][0-9]{0,9})$/);
      if (pageMatch) {
        const current = pageMatch[1] === 'nova' ? undefined : getForm(Number(pageMatch[1]));
        if (pageMatch[1] !== 'nova' && !current) throw httpError(404, 'Página não encontrada.');
        if (method === 'GET') return html(res, pageEditor(user, current, undefined, undefined, host, url.searchParams.get('salvo') === '1'));
        if (method === 'POST') {
          const fields = await form(req);
          try {
            const id = saveForm(current?.id ?? null, formFromFields(fields, current), user);
            return redirect(res, '/crm/paginas/' + id + '?salvo=1');
          } catch (error) {
            const issue = error as Error & { status?: number; field?: string };
            if (!issue.status) throw error;
            return html(res, pageEditor(user, current, fields, { message: issue.message, field: issue.field }, host), issue.status);
          }
        }
      }
      const linkMatch = path.match(/^\/crm\/links\/(novo|[1-9][0-9]{0,9})(\/qrcode\.(svg|png))?$/);
      if (linkMatch) {
        const current = linkMatch[1] === 'novo' ? undefined : getLink(Number(linkMatch[1]));
        if (linkMatch[1] !== 'novo' && !current) throw httpError(404, 'Link não encontrado.');
        if (linkMatch[2] && current && method === 'GET') {
          const target = (config.publicUrl?.origin || 'http://' + host) + '/r/' + current.code;
          const options = { errorCorrectionLevel: 'M' as const, margin: 2, color: { dark: '#152169', light: '#ffffff' } };
          res.setHeader('Content-Disposition', `inline; filename="qrcode-${current.code}.${linkMatch[3]}"`);
          if (linkMatch[3] === 'svg') return res.writeHead(200, { 'Content-Type': 'image/svg+xml' }).end(await QRCode.toString(target, { ...options, type: 'svg' }));
          return res.writeHead(200, { 'Content-Type': 'image/png' }).end(await QRCode.toBuffer(target, { ...options, width: 1200 }));
        }
        if (!linkMatch[2] && method === 'GET') {
          const preset = current ? undefined : { target: url.searchParams.get('target') || 'landing', channel: 'instagram_bio' } as Fields;
          return html(res, linkEditor(user, current, preset, undefined, host, url.searchParams.get('salvo') === '1'));
        }
        if (!linkMatch[2] && method === 'POST') {
          const fields = await form(req);
          try {
            const id = saveLink(current?.id ?? null, linkFromFields(fields));
            return redirect(res, '/crm/links/' + id + '?salvo=1');
          } catch (error) {
            const issue = error as Error & { status?: number; field?: string };
            if (!issue.status) throw error;
            return html(res, linkEditor(user, current, fields, { message: issue.message, field: issue.field }, host), issue.status);
          }
        }
      }
    }
    const match = path.match(/^\/crm\/oportunidades\/([1-9][0-9]{0,14})$/);
    if (match) {
      const id = Number(match[1]);
      const lead = getLead(id);
      if (!lead) throw httpError(404, 'Oportunidade não encontrada.');
      if (method === 'GET') return html(res, detail(user, lead));
      if (method === 'POST') {
        const fields = await form(req);
        try {
          updateLead(id, fields, user);
        } catch (error) {
          const issue = error as Error & { status?: number };
          if (!issue.status) throw error;
          return html(res, detail(user, getLead(id)!, issue.status === 422 ? fields : undefined, issue.message), issue.status);
        }
        return redirect(res, path);
      }
    }
  }
  throw httpError(404, 'Página não encontrada.');
}

const server = createServer((req, res) => {
  route(req, res).catch((error: Error & { status?: number }) => {
    if (res.headersSent) return res.destroy();
    if (!error.status) console.error(error);
    html(res, layout('Aviso', `<section class="wrap section narrow">${alert(error.status ? error.message : 'Não foi possível concluir a operação.')}</section>`), error.status || 500);
  });
});
server.listen(config.port, config.host, () => {
  const address = server.address();
  console.log('Anima Kids Festa disponível em http://' + config.host + ':' + (typeof address === 'object' ? address?.port : config.port));
});
