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
  assert.doesNotMatch(retained, /name="city"/);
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
  const board = await text('/crm/funil?view=lista&q=ana&origin=cartao&stage=new&owner=none', admin);
  assert.match(board, /Ana Teste/);
  const secondId = (await one('SELECT max(id) AS id FROM opportunities')).id;
  assert.doesNotMatch(board, new RegExp(`oportunidades/${secondId}"`));
  assert.match(await text('/crm/funil?view=lista&q=999990123', admin), new RegExp(`oportunidades/${secondId}"`));
  const lead = await text(leadPath, admin);
  for (const expected of ['Ana Teste', '17/04/2027', 'Aniversário infantil', 'Festa no salão', '5569999990123', '(69) 99999-0123', 'Site (página inicial)', 'instagram', 'ferias', 'cartao']) {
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
  const schedule = await text('/crm/agenda?ver=lista', admin);
  assert.match(schedule, /17\/04\/2027/);
  assert.match(schedule, /Ana Teste/);
  const month = await text('/crm/agenda?mes=2027-04', admin);
  assert.match(month, /Abril de 2027/);
  assert.match(month, /cal-event is-confirmed[^>]*>\s*<strong>Ana Teste/);

  // Agenda: novo evento direto na agenda, com aviso de data ocupada
  assert.match(await text('/crm/agenda/novo?data=2027-04-17', attendant), /value="2027-04-17"/);
  const event = { name: 'Carla Agenda', phone: '(69) 98888-7777', event_date: '2027-04-17', type: 'Evento escolar', city: 'Ji-Paraná', status: 'confirmed', proposal: '900', back: '/crm/agenda' };
  const clash = await post('/crm/agenda/novo', event, attendant);
  assert.equal(clash.status, 422);
  assert.match(await clash.text(), /Já existe evento confirmado em 17\/04\/2027: Ana Teste/);
  assert.equal((await post('/crm/agenda/novo', { ...event, phone: '123', clash_ok: '1' }, attendant)).status, 422);
  const saved = await post('/crm/agenda/novo', { ...event, clash_ok: '1' }, attendant);
  assert.equal(saved.status, 303);
  assert.equal(saved.headers.get('location'), '/crm/agenda?mes=2027-04&criado=1');
  const carla = await one("SELECT * FROM opportunities WHERE contact_name='Carla Agenda'");
  assert.equal(carla.stage, 'confirmed');
  assert.equal(Number(carla.owner_id), attendantId);
  assert.equal(Number(carla.proposal_cents), 90000);
  const reserved = await post('/crm/agenda/novo', { ...event, name: 'Davi Reserva', phone: '69 97777-6666', event_date: '2027-04-20', status: 'proposal' }, admin);
  assert.equal(reserved.status, 303);
  const april = await text('/crm/agenda?mes=2027-04&criado=1', admin);
  assert.match(april, /Evento salvo na agenda/);
  assert.match(april, /cal-event is-pending[^>]*>\s*<strong>Davi Reserva/);
  assert.match(april, /2 confirmados/);

  // Financeiro: sinal e despesa na ficha, resumo do mês e a receber
  const carlaPath = '/crm/oportunidades/' + carla.id;
  assert.equal((await post(carlaPath + '/financeiro', { kind: 'in', amount: 'abc', paid_on: '2027-03-10', category: 'Sinal' }, attendant)).status, 422);
  assert.equal((await post(carlaPath + '/financeiro', { kind: 'in', amount: '300', paid_on: '2027-03-10', category: 'Sinal', method: 'Pix' }, attendant)).status, 303);
  assert.equal((await post(carlaPath + '/financeiro', { kind: 'out', amount: '80,50', paid_on: '2027-03-12', category: 'Combustível' }, attendant)).status, 303);
  const carlaPage = (await text(carlaPath, attendant)).replaceAll('\u00a0', ' ');
  for (const expected of ['Falta receber', 'R$ 600,00', 'R$ 300,00', 'Combustível', 'Recebido R$ 300,00 · Sinal · Pix']) assert.ok(carlaPage.includes(expected), 'Financeiro sem ' + expected);
  const finance = (await text('/crm/financeiro?mes=2027-03', admin)).replaceAll('\u00a0', ' ');
  for (const expected of ['Recebido no mês', 'R$ 300,00', 'R$ 80,50', 'R$ 219,50', 'Carla Agenda']) assert.ok(finance.includes(expected), 'Resumo sem ' + expected);
  assert.equal((await post('/crm/financeiro', { kind: 'out', amount: '50', paid_on: '2027-03-15', category: 'Marketing' }, attendant)).status, 403);
  assert.equal((await post('/crm/financeiro', { kind: 'out', amount: '50', paid_on: '2027-03-15', category: 'Marketing' }, admin)).status, 303);
  // Alimentação é categoria própria (não cai em "Outra despesa").
  assert.equal((await post('/crm/financeiro', { kind: 'out', amount: '35', paid_on: '2027-05-15', category: 'Alimentação' }, admin)).status, 303);
  assert.ok(await one("DELETE FROM finance_entries WHERE category='Alimentação' AND kind='out' AND amount_cents=3500 RETURNING id"));
  const financeCsv = await request('/crm/financeiro/exportar.csv?mes=2027-03', { headers: { Cookie: admin } });
  assert.match(await financeCsv.text(), /Marketing;-50,00/);
  const entryId = (await one("SELECT id FROM finance_entries WHERE category='Combustível'")).id;
  assert.equal((await post('/crm/financeiro/apagar', { id: String(entryId), back: carlaPath + '#financeiro' }, admin)).status, 303);
  assert.equal((await one('SELECT count(*)::int AS total FROM finance_entries')).total, 2);

  // Clientes e aniversários
  assert.match(await text('/orcamento'), /Primeiro nome do aniversariante/);
  const bdayBase = { ...hidden(await text('/orcamento')), name: 'Gabi Mãe', phone: '69 95555-4444', city: 'Cacoal', date: '2027-05-01', type: 'Aniversário infantil', birthday_name: 'Lucas Silva', birthday_date: '2020-01-20' };
  const noConsent = await post('/orcamento', bdayBase);
  assert.equal(noConsent.status, 422);
  assert.match(await noConsent.text(), /marque a autorização/);
  assert.equal((await post('/orcamento', { ...bdayBase, ...hidden(await text('/orcamento')), birthday_consent: '1' })).status, 200);
  const bday = await one("SELECT b.*, c.name AS contact FROM birthdays b JOIN contacts c ON c.id=b.contact_id WHERE b.name='Lucas'");
  assert.equal(bday.contact, 'Gabi Mãe');
  assert.ok(bday.consent_at);
  const clients = await text('/crm/clientes?q=gabi', attendant);
  assert.match(clients, /Gabi Mãe/);
  assert.match(clients, /Lucas 20\/01/);
  const clientPath = '/crm/clientes/' + bday.contact_id;
  assert.match(await text(clientPath, attendant), /Lucas/);
  assert.equal((await post(clientPath + '/aniversarios', { birthday_name: 'Ana', birthday_date: '2022-02-10' }, attendant)).status, 422);
  assert.equal((await post(clientPath + '/aniversarios', { birthday_name: 'Ana', birthday_date: '2022-02-10', birthday_consent: '1' }, attendant)).status, 303);
  assert.equal((await post(clientPath, { name: 'Gabriela Mãe', phone: '69 95555-4444', email: 'x' }, attendant)).status, 422);
  assert.equal((await post(clientPath, { name: 'Gabriela Mãe', phone: '69 95555-4444', email: 'gabi@example.test', notes: 'Indicação' }, attendant)).status, 303);
  assert.equal((await post('/crm/clientes/novo', { name: 'Hugo Novo', phone: '69 94444-3333' }, attendant)).status, 303);
  assert.equal((await post('/crm/clientes/novo', { name: 'Hugo Dois', phone: '69 94444-3333' }, attendant)).status, 422);

  // Celular e avisos
  const phone = await text('/crm/celular', attendant);
  assert.match(phone, /Instalar no celular/);
  assert.match(phone, /Adicionar à Tela de Início/);
  assert.match(phone, /Instalar app/);
  assert.equal((await post('/crm/celular/avisos', { endpoint: 'https://push.example/1', p256dh: 'x', auth: 'y' }, attendant)).status, 422);
  assert.equal((await request('/sw.js')).status, 200);
  const otherPath = '/crm/oportunidades/' + secondId;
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
  assert.match(await text('/crm/funil?view=lista&form=' + pageId, admin), /Bia Cartão/);
  const pause = { ...builder, ...hidden(await text('/crm/paginas/' + pageId, admin)), active: '' };
  assert.equal((await post('/crm/paginas/' + pageId, pause, admin)).status, 303);
  assert.equal((await request('/cartao')).status, 404);
  assert.equal((await request('/nao-existe')).status, 404);

  // Recursos: privacidade, WhatsApp pelo CRM, relatórios, planilha, funil arrastável, PDFs, conta
  assert.match(await text('/privacidade'), /Política de privacidade/i);
  const whatsPage = await text('/whatsapp');
  const whats = await post('/whatsapp', { ...hidden(whatsPage), name: 'Eva Whats', phone: '69 96666-5555', notes: 'Quero saber preços' });
  assert.ok([200, 303].includes(whats.status));
  if (whats.status === 303) assert.match(whats.headers.get('location'), /^https:\/\/wa\.me\/\d+\?text=/);
  assert.equal((await one("SELECT stage FROM opportunities WHERE contact_name='Eva Whats'")).stage, 'new');
  const reportPage = await text('/crm/relatorios?from=2020-01-01', admin);
  assert.match(reportPage, /Leads e fechamentos por mês/);
  assert.match(reportPage, /<svg class="chart"/);
  assert.match(reportPage, /href="\/crm\/relatorios\.pdf\?from=2020-01-01/);
  const reportFile = await request('/crm/relatorios.pdf?from=2020-01-01', { headers: { Cookie: attendant } });
  assert.equal(reportFile.status, 200);
  assert.match(reportFile.headers.get('content-type'), /application\/pdf/);
  assert.equal(Buffer.from(await reportFile.arrayBuffer()).subarray(0, 4).toString(), '%PDF');
  assert.equal((await request('/crm/exportar.csv', { headers: { Cookie: attendant } })).status, 403);
  const csv = await request('/crm/exportar.csv', { headers: { Cookie: admin } });
  assert.match(csv.headers.get('content-type'), /text\/csv/);
  assert.match(await csv.text(), /Eva Whats/);
  const eva = await one("SELECT id, version FROM opportunities WHERE contact_name='Eva Whats'");
  const move = (stage, version) => post(`/crm/oportunidades/${eva.id}/mover`, { stage, version: String(version) }, admin);
  assert.deepEqual(await (await move('service', eva.version)).json(), { ok: true });
  assert.equal((await move('proposal', eva.version)).status, 409);
  assert.match((await (await move('confirmed', eva.version + 1)).json()).redirect, /etapa=confirmed/);
  for (const file of ['proposta', 'termo-imagem']) {
    const pdf = await request(`/crm/oportunidades/${eva.id}/${file}.pdf`, { headers: { Cookie: admin } });
    assert.equal(pdf.status, 200);
    assert.equal(pdf.headers.get('content-type'), 'application/pdf');
    assert.equal(Buffer.from(await pdf.arrayBuffer()).subarray(0, 4).toString(), '%PDF');
  }
  assert.equal((await post('/crm/conta', { current: 'errada', password: 'outra-senha-segura', confirm: 'outra-senha-segura' }, attendant)).status, 422);
  assert.equal((await request('/crm/esqueci')).status, 200);

  // Equipe e primeiro acesso
  assert.equal((await request('/crm/configurar')).status, 404);
  assert.equal((await request('/crm/equipe', { headers: { Cookie: attendant } })).status, 403);
  assert.equal((await post('/crm/equipe', { name: 'Nova Atendente', email: 'nova@example.test', password: 'curta', role: 'attendant' }, admin)).status, 422);
  assert.equal((await post('/crm/equipe', { name: 'Nova Atendente', email: 'nova@example.test', password: password, role: 'attendant' }, admin)).status, 303);
  assert.equal((await post('/crm/entrar', { email: 'nova@example.test', password })).status, 303);


  // Exclusão de dados e senha pela Equipe
  const nova = await one("SELECT id FROM users WHERE email='nova@example.test'");
  assert.match(await text('/crm/equipe', admin), /Redefinir senha/);
  assert.equal((await post('/crm/equipe', { action: 'password', id: String(nova.id), password: 'senha-redefinida-123' }, admin)).status, 303);
  assert.equal((await post('/crm/entrar', { email: 'nova@example.test', password: 'senha-redefinida-123' })).status, 303);
  assert.equal((await post('/crm/equipe', { action: 'delete', id: String(nova.id) }, admin)).status, 422);
  const me = await one("SELECT id FROM users WHERE role='admin' ORDER BY id LIMIT 1");
  assert.equal((await post('/crm/equipe', { action: 'delete', id: String(me.id), confirm: '1' }, admin)).status, 422);
  assert.equal((await post('/crm/equipe', { action: 'delete', id: String(nova.id), confirm: '1' }, admin)).status, 303);
  assert.equal(await one('SELECT id FROM users WHERE id=$1', [nova.id]), undefined);
  assert.match(await text(`/crm/oportunidades/${eva.id}`, admin), /Excluir esta oportunidade/);
  assert.equal((await post(`/crm/oportunidades/${eva.id}/excluir`, { confirm: '1' }, attendant)).status, 403);
  assert.equal((await post(`/crm/oportunidades/${eva.id}/excluir`, {}, admin)).status, 422);
  assert.equal((await post(`/crm/oportunidades/${eva.id}/excluir`, { confirm: '1' }, admin)).status, 303);
  assert.equal(await one('SELECT id FROM opportunities WHERE id=$1', [eva.id]), undefined);
  assert.match(await text('/crm?excluido=1', admin), /Excluído com sucesso/);
  const paid = await one("SELECT o.contact_id, e.id AS entry FROM finance_entries e JOIN opportunities o ON o.id=e.opportunity_id LIMIT 1");
  assert.ok(paid);
  {
    assert.equal((await post(`/crm/clientes/${paid.contact_id}/excluir`, { confirm: '1' }, admin)).status, 303);
    assert.equal(await one('SELECT id FROM contacts WHERE id=$1', [paid.contact_id]), undefined);
    assert.equal((await one('SELECT opportunity_id FROM finance_entries WHERE id=$1', [paid.entry])).opportunity_id, null);
  }
  const fixed = await one("SELECT id FROM forms WHERE slug='orcamento'");
  assert.equal((await post(`/crm/paginas/${fixed.id}/excluir`, { confirm: '1' }, admin)).status, 422);

  assert.equal((await post('/crm/sair', {}, admin)).status, 303);
  assert.equal((await request('/crm', { headers: { Cookie: admin } })).status, 303);
});
