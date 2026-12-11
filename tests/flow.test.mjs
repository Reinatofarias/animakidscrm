import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawn } from 'node:child_process';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';

test('orçamento, atribuição, funil, agenda e autenticação', { timeout: 30000 }, async t => {
  const directory = await mkdtemp(join(tmpdir(), 'animakids-'));
  const database = join(directory, 'test.sqlite');
  const env = { ...process.env, DATABASE_PATH: database, HOST: '127.0.0.1', PORT: '0', PUBLIC_URL: '' };
  const password = 'senha-exclusiva-dos-testes';
  for (const [role, name] of [['admin', 'Admin Teste'], ['attendant', 'Atendente Teste']]) {
    const command = spawn(process.execPath, ['src/users.ts', role], {
      env: { ...env, ADMIN_NAME: name, ADMIN_EMAIL: role + '@example.test', ADMIN_PASSWORD: password },
      stdio: 'inherit'
    });
    assert.equal((await once(command, 'exit'))[0], 0);
  }
  const server = spawn(process.execPath, ['src/server.ts'], { env, stdio: ['ignore', 'pipe', 'inherit'] });
  let db;
  t.after(async () => {
    db?.close();
    if (server.exitCode === null && !server.signalCode) {
      const exited = once(server, 'exit');
      server.kill();
      await exited;
    }
    await rm(directory, { recursive: true, force: true });
  });
  const [started] = await Promise.race([
    once(server.stdout, 'data'),
    once(server, 'exit').then(([code]) => { throw new Error('Servidor saiu com código ' + code); })
  ]);
  const base = String(started).match(/http:\/\/127\.0\.0\.1:\d+/)?.[0];
  assert.ok(base);
  db = new DatabaseSync(database);

  const request = (path, options) => fetch(base + path, { redirect: 'manual', ...options });
  const post = (path, values, cookie, headers) => request(path, {
    method: 'POST',
    headers: { ...(cookie ? { Cookie: cookie } : {}), ...headers },
    body: new URLSearchParams(values)
  });
  const text = async (path, cookie) => {
    const response = await request(path, { headers: cookie ? { Cookie: cookie } : {} });
    assert.equal(response.status, 200);
    return response.text();
  };
  const hidden = body => Object.fromEntries([...body.matchAll(/type="hidden" name="([^"]+)" value="([^"]*)"/g)]
    .map(([, key, value]) => [key, value.replaceAll('&amp;', '&')]));
  const signIn = async role => {
    const response = await post('/crm/entrar', { email: role + '@example.test', password });
    assert.equal(response.status, 303);
    const cookie = response.headers.get('set-cookie');
    assert.match(cookie, /HttpOnly; SameSite=Strict/);
    return cookie.split(';')[0];
  };

  const home = await text('/?utm_source=instagram&utm_campaign=ferias&origem=cartao');
  assert.match(home, /Anima Kids Festa/);
  assert.match(home, /name="viewport"/);
  assert.match(home, /mascote-carretinha-640\.webp/);
  assert.match(home, /A diversão vai/);
  const cta = home.match(/href="(\/orcamento\?[^"]+)"/)[1].replaceAll('&amp;', '&');
  const capture = await text(cta);
  const fields = {
    ...hidden(capture), name: 'Ana Teste', phone: '(69) 99999-0123', city: 'Porto Velho',
    date: '2027-04-17', type: 'Aniversário infantil', notes: 'Festa no salão.'
  };
  assert.ok(fields.request_id);
  const invalid = await post('/orcamento', { ...fields, phone: '123' });
  assert.equal(invalid.status, 422);
  assert.match(await invalid.text(), /value="Ana Teste"/);
  const sent = await Promise.all([post('/orcamento', fields), post('/orcamento', fields)]);
  for (const response of sent) {
    assert.equal(response.status, 200);
    const receipt = await response.text();
    assert.match(receipt, /Recebemos seu pedido/);
    assert.match(receipt, /wa\.me\/5569992374437/);
  }
  assert.equal(db.prepare('SELECT count(*) AS total FROM opportunities').get().total, 1);

  const next = { ...fields, ...hidden(await text('/orcamento')), city: 'Ariquemes', unknown: '1', date: '' };
  db.exec("CREATE TRIGGER reject_test BEFORE INSERT ON opportunities BEGIN SELECT RAISE(ABORT, 'falha simulada'); END");
  const failed = await post('/orcamento', next);
  assert.equal(failed.status, 503);
  const retained = await failed.text();
  assert.match(retained, /value="Ariquemes"/);
  assert.match(retained, /Festa no salão/);
  assert.doesNotMatch(retained, /Recebemos seu pedido/);
  assert.equal(hidden(retained).request_id, next.request_id);
  db.exec('DROP TRIGGER reject_test');
  assert.equal((await post('/orcamento', { ...next, ...hidden(retained) })).status, 200);
  assert.equal(db.prepare('SELECT count(*) AS total FROM contacts').get().total, 1);
  assert.equal(db.prepare('SELECT count(*) AS total FROM opportunities').get().total, 2);

  const leadPath = '/crm/oportunidades/1';
  for (const path of ['/crm', '/crm/agenda', leadPath]) {
    const denied = await request(path);
    assert.equal(denied.status, 303);
    assert.equal(denied.headers.get('location'), '/crm/entrar');
  }
  assert.equal((await post(leadPath, { stage: 'lost' })).status, 401);
  const admin = await signIn('admin');
  const attendant = await signIn('attendant');
  const board = await text('/crm?view=lista&q=ana&origin=cartao&stage=new&owner=none', admin);
  assert.match(board, /Ana Teste/);
  assert.match(board, /Porto Velho/);
  assert.doesNotMatch(board, /Ariquemes/);
  assert.match(await text('/crm?view=lista&q=999990123', admin), /Ariquemes/);
  const lead = await text(leadPath, admin);
  for (const expected of ['Ana Teste', 'Porto Velho', '17/04/2027', 'Aniversário infantil', 'Festa no salão', '5569999990123', '(69) 99999-0123', 'Landing page (/)', 'instagram', 'ferias', 'cartao']) {
    assert.ok(lead.includes(expected), 'Campo ausente: ' + expected);
  }
  const attendantId = db.prepare("SELECT id FROM users WHERE role='attendant'").get().id;
  const change = { ...hidden(lead), stage: 'proposal', owner: String(attendantId), event_date: fields.date, proposal: '1200,50', follow_up: '2027-02-25', annotation: 'Proposta enviada por telefone.' };
  assert.equal((await post(leadPath, change, admin, { Origin: 'https://different.example' })).status, 403);
  assert.equal((await post(leadPath, change, admin)).status, 303);
  assert.equal((await post(leadPath, change, admin)).status, 409);
  const updated = await text(leadPath, attendant);
  for (const expected of ['Atendente Teste', 'Novo lead → Proposta enviada', 'Proposta enviada por telefone.', 'Admin Teste', '1.200,50', '25/02/2027']) {
    assert.ok(updated.includes(expected), 'Histórico incompleto: ' + expected);
  }
  const confirmation = { ...change, ...hidden(updated), stage: 'confirmed', annotation: '' };
  assert.equal((await post(leadPath, confirmation, attendant)).status, 422);
  assert.equal((await post(leadPath, { ...confirmation, event_date: '', availability: '1' }, attendant)).status, 422);
  assert.equal((await post(leadPath, { ...confirmation, availability: '1', owner: '1' }, attendant)).status, 303);
  assert.equal(db.prepare('SELECT owner_id FROM opportunities WHERE id=1').get().owner_id, attendantId);
  const schedule = await text('/crm/agenda', admin);
  assert.match(schedule, /17\/04\/2027/);
  assert.match(schedule, /Ana Teste/);
  const otherPath = '/crm/oportunidades/2';
  const other = await text(otherPath, admin);
  const lost = { ...hidden(other), owner: '1', stage: 'lost', lost_reason: 'Cliente mudou a data.' };
  assert.equal((await post(otherPath, { ...lost, lost_reason: '' }, admin)).status, 422);
  assert.equal((await post(otherPath, lost, admin)).status, 303);
  assert.match(await text(otherPath, admin), /Cliente mudou a data/);
  assert.equal((await post(otherPath, lost, attendant)).status, 403);

  // Páginas de captura personalizadas, links rastreados e QR Code
  assert.equal((await request('/crm/paginas', { headers: { Cookie: attendant } })).status, 403);
  assert.equal((await post('/crm/paginas/nova', { name: 'x' }, attendant)).status, 403);
  const editor = await text('/crm/paginas/nova', admin);
  const builder = { ...hidden(editor), name: 'Cartão de visita', slug: 'cartao', headline: 'Sua festa com a carretinha', intro: '', submit_label: 'Quero meu orçamento',
    success_message: 'Obrigado! Falamos com você pelo WhatsApp.', theme: 'sky', active: '1', label_name: 'Seu nome', label_phone: 'Seu WhatsApp',
    city_enabled: '1', city_required: '1', city_label: 'Cidade', date_label: 'Data', type_label: 'Tipo', type_options: 'Aniversário\nOutro', notes_label: 'Obs',
    q0_label: 'Quantas crianças?', q0_type: 'radio', q0_options: 'Até 15\n16 a 30', q0_required: '1', q0_order: '1' };
  assert.equal((await post('/crm/paginas/nova', { ...builder, slug: 'Cartão!' }, admin)).status, 422);
  const created = await post('/crm/paginas/nova', builder, admin);
  assert.equal(created.status, 303);
  const pageId = created.headers.get('location').match(/\/crm\/paginas\/(\d+)/)[1];
  const custom = await text('/p/cartao');
  assert.match(custom, /Quantas crianças\?/);
  assert.match(custom, /Quero meu orçamento/);
  assert.doesNotMatch(custom, /name="date"/);
  const link = await post('/crm/links/novo', { name: 'Cartões 2027', target: pageId, channel: 'cartao', utm_campaign: 'Cartões 2027' }, admin);
  assert.equal(link.status, 303);
  const linkPath = link.headers.get('location').split('?')[0];
  const linkPage = await text(linkPath, admin);
  const code = linkPage.match(/\/r\/([a-z0-9]{6})/)[1];
  const svg = await request(linkPath + '/qrcode.svg', { headers: { Cookie: admin } });
  assert.equal(svg.headers.get('content-type'), 'image/svg+xml');
  assert.match(await svg.text(), /<svg/);
  assert.equal((await request(linkPath + '/qrcode.png')).status, 303);
  const jump = await request('/r/' + code);
  assert.equal(jump.status, 302);
  const target = jump.headers.get('location');
  assert.match(target, /^\/p\/cartao\?l=/);
  assert.match(target, /utm_source=cartao&utm_medium=qrcode&utm_campaign=cartoes_2027/);
  const customValues = { ...hidden(await text(target)), name: 'Bia Cartão', phone: '69 99111-2222', city: 'Rolim de Moura', type: 'Aniversário' };
  const missing = await post('/p/cartao', customValues);
  assert.equal(missing.status, 422);
  assert.match(await missing.text(), /Responda “Quantas crianças\?”/);
  const questionId = custom.match(/name="(qa_[a-f0-9]{8})"/)[1];
  const doneCustom = await post('/p/cartao', { ...customValues, [questionId]: '16 a 30' });
  assert.equal(doneCustom.status, 200);
  assert.match(await doneCustom.text(), /Obrigado! Falamos com você pelo WhatsApp\./);
  const row = db.prepare("SELECT o.*, l.code FROM opportunities o JOIN links l ON l.id=o.link_id WHERE contact_name='Bia Cartão'").get();
  assert.equal(row.code, code);
  assert.equal(row.origin, '/p/cartao');
  assert.match(row.answers, /16 a 30/);
  assert.equal(JSON.parse(row.campaign).utm_campaign, 'cartoes_2027');
  const customLead = await text('/crm/oportunidades/' + row.id, admin);
  for (const expected of ['Quantas crianças?', '16 a 30', 'Cartões 2027', 'Cartão de visita']) assert.ok(customLead.includes(expected), 'Ficha sem ' + expected);
  assert.match(await text('/crm/links', admin), /Cartões 2027/);
  assert.match(await text('/crm?view=lista&form=' + pageId, admin), /Bia Cartão/);
  const pause = { ...builder, ...hidden(await text('/crm/paginas/' + pageId, admin)), active: '' };
  assert.equal((await post('/crm/paginas/' + pageId, pause, admin)).status, 303);
  assert.equal((await request('/p/cartao')).status, 404);

  assert.equal((await post('/crm/sair', {}, admin)).status, 303);
  assert.equal((await request('/crm', { headers: { Cookie: admin } })).status, 303);
});
