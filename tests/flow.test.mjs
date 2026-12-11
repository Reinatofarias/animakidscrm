import assert from 'node:assert/strict';
import { once } from 'node:events';
import { randomBytes } from 'node:crypto';
import { spawn } from 'node:child_process';
import pg from 'pg';
import { test } from 'node:test';

test('orçamento, atribuição, funil, agenda e autenticação', { timeout: 30000 }, async t => {
  // Cria um banco Postgres temporário. TEST_DATABASE_URL aponta para um servidor onde o usuário pode criar bancos.
  const adminUrl = process.env.TEST_DATABASE_URL || 'postgres://animakit:animakit@127.0.0.1:5432/animakit';
  const name = 'animakids_test_' + randomBytes(4).toString('hex');
  const server0 = new pg.Client({ connectionString: adminUrl });
  await server0.connect();
  await server0.query('CREATE DATABASE ' + name);
  const databaseUrl = Object.assign(new URL(adminUrl), { pathname: '/' + name }).href;
  const env = { ...process.env, DATABASE_URL: databaseUrl, HOST: '127.0.0.1', PORT: '0', PUBLIC_URL: '', SETUP_TOKEN: '' };
  const migration = spawn(process.execPath, ['src/migrate.ts'], { env, stdio: 'inherit' });
  assert.equal((await once(migration, 'exit'))[0], 0);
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
    await db?.end();
    if (server.exitCode === null && !server.signalCode) {
      const exited = once(server, 'exit');
      server.kill();
      await exited;
    }
    await server0.query('DROP DATABASE IF EXISTS ' + name + ' WITH (FORCE)');
    await server0.end();
  });
  const [started] = await Promise.race([
    once(server.stdout, 'data'),
    once(server, 'exit').then(([code]) => { throw new Error('Servidor saiu com código ' + code); })
  ]);
  const base = String(started).match(/http:\/\/127\.0\.0\.1:\d+/)?.[0];
  assert.ok(base);
  db = new pg.Client({ connectionString: databaseUrl });
  await db.connect();
  const one = async (text, values) => (await db.query(text, values)).rows[0];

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
  assert.equal((await one('SELECT count(*)::int AS total FROM opportunities')).total, 1);

  const next = { ...fields, ...hidden(await text('/orcamento')), city: 'Ariquemes', unknown: '1', date: '' };
  await db.query("CREATE FUNCTION reject_test() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'falha simulada'; END $$; CREATE TRIGGER reject_test BEFORE INSERT ON opportunities FOR EACH ROW EXECUTE FUNCTION reject_test()");
  const failed = await post('/orcamento', next);
  assert.equal(failed.status, 503);
  const retained = await failed.text();
  assert.match(retained, /value="Ariquemes"/);
  assert.match(retained, /Festa no salão/);
  assert.doesNotMatch(retained, /Recebemos seu pedido/);
  assert.equal(hidden(retained).request_id, next.request_id);
  await db.query('DROP TRIGGER reject_test ON opportunities');
  assert.equal((await post('/orcamento', { ...next, ...hidden(retained) })).status, 200);
  assert.equal((await one('SELECT count(*)::int AS total FROM contacts')).total, 1);
  assert.equal((await one('SELECT count(*)::int AS total FROM opportunities')).total, 2);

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
  for (const expected of ['Ana Teste', 'Porto Velho', '17/04/2027', 'Aniversário infantil', 'Festa no salão', '5569999990123', '(69) 99999-0123', 'Site (página inicial)', 'instagram', 'ferias', 'cartao']) {
    assert.ok(lead.includes(expected), 'Campo ausente: ' + expected);
  }
  const attendantId = Number((await one("SELECT id FROM users WHERE role='attendant'")).id);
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
  assert.equal(Number((await one('SELECT owner_id FROM opportunities WHERE id=1')).owner_id), attendantId);
  const schedule = await text('/crm/agenda', admin);
  assert.match(schedule, /17\/04\/2027/);
  assert.match(schedule, /Ana Teste/);
  const otherPath = '/crm/oportunidades/' + (await one("SELECT id FROM opportunities WHERE city='Ariquemes'")).id;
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
  assert.equal((await post('/crm/paginas/nova', { ...builder, slug: 'crm' }, admin)).status, 422);
  const custom = await text('/cartao');
  const legacy = await request('/p/cartao?utm_source=x');
  assert.equal(legacy.status, 301);
  assert.equal(legacy.headers.get('location'), '/cartao?utm_source=x');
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
  assert.match(target, /^\/cartao\?l=/);
  assert.match(linkPage, /cartao-cartao/);
  const friendly = await request('/cartao-cartao');
  assert.equal(friendly.status, 302);
  assert.equal(friendly.headers.get('location'), target);
  const second = await post('/crm/links/novo', { target: pageId, channel: 'cartao' }, admin);
  assert.equal(second.status, 303);
  assert.match(await text(second.headers.get('location').split('?')[0], admin), /cartao-cartao-2/);
  assert.equal((await post('/crm/links/novo', { target: pageId, channel: 'outro' }, admin)).status, 422);
  assert.match(target, /utm_source=cartao&utm_medium=qrcode&utm_campaign=cartoes_2027/);
  const customValues = { ...hidden(await text(target)), name: 'Bia Cartão', phone: '69 99111-2222', city: 'Rolim de Moura', type: 'Aniversário' };
  const missing = await post('/cartao', customValues);
  assert.equal(missing.status, 422);
  assert.match(await missing.text(), /Responda “Quantas crianças\?”/);
  const questionId = custom.match(/name="(qa_[a-f0-9]{8})"/)[1];
  const doneCustom = await post('/cartao', { ...customValues, [questionId]: '16 a 30' });
  assert.equal(doneCustom.status, 200);
  assert.match(await doneCustom.text(), /Obrigado! Falamos com você pelo WhatsApp\./);
  const row = await one("SELECT o.*, l.code FROM opportunities o JOIN links l ON l.id=o.link_id WHERE contact_name='Bia Cartão'");
  assert.equal(row.code, code);
  assert.equal(row.origin, '/cartao');
  assert.match(JSON.stringify(row.answers), /16 a 30/);
  assert.equal(row.campaign.utm_campaign, 'cartoes_2027');
  const customLead = await text('/crm/oportunidades/' + row.id, admin);
  for (const expected of ['Quantas crianças?', '16 a 30', 'Cartões 2027', 'Cartão de visita']) assert.ok(customLead.includes(expected), 'Ficha sem ' + expected);
  assert.match(await text('/crm/links', admin), /Cartões 2027/);
  assert.match(await text('/crm?view=lista&form=' + pageId, admin), /Bia Cartão/);
  const pause = { ...builder, ...hidden(await text('/crm/paginas/' + pageId, admin)), active: '' };
  assert.equal((await post('/crm/paginas/' + pageId, pause, admin)).status, 303);
  assert.equal((await request('/cartao')).status, 404);
  assert.equal((await request('/nao-existe')).status, 404);

  // Equipe e primeiro acesso
  assert.equal((await request('/crm/configurar')).status, 404);
  assert.equal((await request('/crm/equipe', { headers: { Cookie: attendant } })).status, 403);
  assert.equal((await post('/crm/equipe', { name: 'Nova Atendente', email: 'nova@example.test', password: 'curta', role: 'attendant' }, admin)).status, 422);
  assert.equal((await post('/crm/equipe', { name: 'Nova Atendente', email: 'nova@example.test', password: password, role: 'attendant' }, admin)).status, 303);
  assert.equal((await post('/crm/entrar', { email: 'nova@example.test', password })).status, 303);

  assert.equal((await post('/crm/sair', {}, admin)).status, 303);
  assert.equal((await request('/crm', { headers: { Cookie: admin } })).status, 303);
});
