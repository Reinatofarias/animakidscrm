import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import { startApp } from './harness.mjs';
import { nextBirthday } from '../src/clients.ts';
import { leadFor, childLeads, guardianLeads } from '../src/reminders.ts';
import { marketingConsent } from '../src/signup.ts';

const zone = 'America/Sao_Paulo';
const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: zone }).format(new Date());
/** Data de nascimento (no ano informado) cujo próximo aniversário cai daqui a `days` dias. */
const bornIn = (year, days) => {
  const target = new Date(Date.parse(today() + 'T12:00:00Z') + days * 86_400_000).toISOString().slice(5, 10);
  return target === '02-29' ? `2020-02-29` : `${year}-${target}`;
};

test('aniversários: cálculo na virada do ano e antecedência dos avisos', () => {
  assert.deepEqual(nextBirthday('2015-01-10', '2026-12-20'), { date: '2027-01-10', days: 21, age: 12 });
  assert.deepEqual(nextBirthday('2018-12-20', '2026-12-20'), { date: '2026-12-20', days: 0, age: 8 });
  assert.equal(nextBirthday('2016-02-29', '2027-02-01').date, '2027-02-28');
  assert.equal(nextBirthday('1990-03-05', '2026-12-31').date, '2027-03-05');
  assert.equal(leadFor(61, childLeads), null);
  assert.equal(leadFor(60, childLeads), 60);
  assert.equal(leadFor(41, childLeads), 60);
  assert.equal(leadFor(40, childLeads), 40);
  assert.equal(leadFor(31, childLeads), 40);
  assert.equal(leadFor(30, childLeads), 30);
  assert.equal(leadFor(0, childLeads), 30);
  assert.equal(leadFor(31, guardianLeads), null);
  assert.equal(leadFor(30, guardianLeads), 30);
});

test('cadastro promocional, crianças, consentimento, WhatsApp e avisos', { timeout: 30000 }, async t => {
  const { db, one, request, post, text, hidden, signIn } = await startApp(t);
  const admin = await signIn('admin');
  const count = async table => (await one(`SELECT count(*)::int AS total FROM ${table}`)).total;

  // Orçamento sem o campo cidade (item 13).
  const quote = await text('/orcamento');
  assert.doesNotMatch(quote, /name="city"/);
  assert.match(quote, /Peça seu orçamento/);

  // Construtor: cria a página da praça como cadastro promocional, com textos próprios.
  const created = await post('/crm/paginas/nova', {
    kind: 'signup', name: 'Praça', slug: 'praca', headline: 'Cadastre-se e fique por dentro das novidades e ofertas especiais!',
    intro: 'Ganhe um brinde.', submit_label: 'QUERO ME CADASTRAR', success_message: 'Cadastro recebido. Mostre esta tela para retirar o brinde.',
    theme: 'sun', active: '1', label_name: 'Nome completo do responsável', label_phone: 'WhatsApp com DDD',
    city_label: 'Cidade', date_label: 'Data', type_label: 'Tipo', notes_label: 'Obs', type_options: '',
    text_sticker: 'Cadastro na praça', text_card_title: 'Faça seu cadastro', text_card_subtitle: '', text_step_0: '', text_step_1: '', text_step_2: '',
    text_thanks_title: '', text_thanks_button: '', signup_email_enabled: '1', signup_email_label: 'E-mail', signup_birth_enabled: '1',
    signup_birth_label: 'Sua data de nascimento', signup_children_label: 'Crianças', q_count: '0'
  }, admin);
  assert.equal(created.status, 303);
  const form = await one("SELECT id, kind, config FROM forms WHERE slug='praca'");
  assert.equal(form.kind, 'signup');
  assert.equal(form.config.texts.sticker, 'Cadastro na praça');
  assert.equal(form.config.texts.steps_enabled, false);

  // Página: sem passos 1-2-3, sem "Peça seu orçamento", com botão de cadastro e de adicionar criança.
  const page = await text('/praca?utm_source=praca&utm_campaign=natal');
  assert.match(page, /Cadastre-se e fique por dentro/);
  assert.match(page, /QUERO ME CADASTRAR/);
  assert.match(page, /Adicionar outra criança/);
  assert.match(page, /Cadastro na praça/);
  assert.doesNotMatch(page, /Peça seu orçamento/);
  assert.doesNotMatch(page, /class="next-steps"/);
  assert.doesNotMatch(page, /vsl-puff/);
  assert.ok(page.includes(marketingConsent.text));
  const base = hidden(page);

  // Sem JavaScript: "Adicionar outra criança" devolve a tela com mais uma linha, sem gravar nada.
  const more = await post('/praca', { ...base, name: 'Rita', child_name_0: 'Ana Clara', child_date_0: '2019-05-01', add_child: '1' });
  assert.equal(more.status, 200);
  const moreBody = await more.text();
  assert.match(moreBody, /name="child_name_1"/);
  assert.match(moreBody, /value="Ana Clara"/);
  const fewer = await (await post('/praca', { ...base, child_name_0: 'A', child_date_0: '', child_name_1: 'B', child_date_1: '', remove_child: '0' })).text();
  assert.match(fewer, /name="child_name_0"[^>]*value="B"/);
  assert.doesNotMatch(fewer, /name="child_name_1"/);
  assert.equal(await count('contacts'), 0);

  // Item 5: sem consentimento o cadastro não é concluído e nada é gravado.
  const one1 = { ...base, name: 'Maria Souza', phone: '(69) 98111-2233', child_name_0: 'João Souza', child_date_0: bornIn(2019, 40) };
  const refused = await post('/praca', one1);
  assert.equal(refused.status, 422);
  const refusedBody = await refused.text();
  assert.match(refusedBody, /marque a autorização/);
  assert.match(refusedBody, /value="João Souza"/);
  assert.equal(await count('contacts'), 0);
  assert.equal(await count('consents'), 0);
  assert.equal(await count('birthdays'), 0);

  // Itens 1, 3 e 4: uma criança, sem e-mail e sem data de nascimento do responsável.
  const first = await post('/praca', { ...one1, marketing_consent: '1' });
  assert.equal(first.status, 200);
  const receipt = await first.text();
  assert.match(receipt, /Falta só confirmar seu WhatsApp/);
  const code = receipt.match(/class="verify-code">(\d{4})</)[1];
  assert.match(receipt, new RegExp(`wa\\.me/5569992374437\\?text=[^"]*${code}`));
  assert.match(receipt, /POF, o mascote/);
  const maria = await one("SELECT * FROM contacts WHERE phone='5569981112233'");
  assert.equal(maria.email, '');
  assert.equal(maria.birth_date, null);
  assert.equal(maria.whatsapp_status, 'pending');
  assert.equal(maria.whatsapp_code, code);
  const consent = await one('SELECT * FROM consents WHERE contact_id=$1', [maria.id]);
  assert.equal(consent.purpose, 'marketing_whatsapp');
  assert.equal(consent.text_version, marketingConsent.version);
  assert.equal(consent.text, marketingConsent.text);
  assert.equal(Number(consent.form_id), Number(form.id));
  assert.equal(consent.origin, '/praca');
  assert.equal(consent.campaign.utm_source, 'praca');
  assert.ok(consent.created_at instanceof Date);

  // Mesmo envio repetido (duplo clique) não duplica.
  assert.equal((await post('/praca', { ...one1, marketing_consent: '1' })).status, 200);
  assert.equal((await one('SELECT count(*)::int AS total FROM opportunities WHERE contact_id=$1', [maria.id])).total, 1);

  // Itens 2, 7 e 8: várias crianças, com e-mail e data do responsável; tudo ligado ao mesmo responsável.
  const fresh = hidden(await text('/praca'));
  const family = {
    ...fresh, name: 'Paula Lima', phone: '69 98222-3344', email: 'Paula@Example.test', guardian_birth: bornIn(1990, 30), marketing_consent: '1',
    child_name_0: 'Lia Lima', child_date_0: bornIn(2018, 60), child_name_1: 'Leo Lima', child_date_1: bornIn(2020, 40), child_name_2: 'Luna Lima', child_date_2: bornIn(2022, 30)
  };
  assert.equal((await post('/praca', family)).status, 200);
  const paula = await one("SELECT * FROM contacts WHERE phone='5569982223344'");
  assert.equal(paula.email, 'paula@example.test');
  assert.equal(paula.birth_date, family.guardian_birth);
  const kids = (await one('SELECT array_agg(name ORDER BY name) AS names, count(DISTINCT contact_id)::int AS parents FROM birthdays WHERE contact_id=$1', [paula.id]));
  assert.deepEqual(kids.names, ['Leo Lima', 'Lia Lima', 'Luna Lima']);
  assert.equal(kids.parents, 1);
  const lead = await one('SELECT o.id, f.slug FROM opportunities o JOIN forms f ON f.id=o.form_id WHERE o.contact_id=$1', [paula.id]);
  assert.equal(lead.slug, 'praca');
  const leadPage = await text('/crm/oportunidades/' + lead.id, admin);
  for (const expected of ['Leo Lima', 'Lia Lima', 'Luna Lima', 'Aguardando confirmação', 'versão ' + marketingConsent.version]) assert.ok(leadPage.includes(expected), 'Ficha sem ' + expected);
  assert.match(await text('/crm/funil?view=lista', admin), /Paula Lima/);

  // Sem bloqueio de repetidos: o mesmo responsável pode se cadastrar de novo.
  const again = { ...family, ...hidden(await text('/praca')), child_name_0: 'Bia Lima', child_date_0: '2021-03-03', child_name_1: '', child_date_1: '', child_name_2: '', child_date_2: '' };
  assert.equal((await post('/praca', again)).status, 200);
  assert.equal((await one('SELECT count(*)::int AS total FROM birthdays WHERE contact_id=$1', [paula.id])).total, 4);
  assert.equal((await one('SELECT count(*)::int AS total FROM consents WHERE contact_id=$1', [paula.id])).total, 2);

  // Item 6: validação do WhatsApp feita pela equipe na ficha do cliente.
  const client = await text(`/crm/clientes/${maria.id}`, admin);
  assert.match(client, /Aguardando confirmação/);
  assert.ok(client.includes(code));
  assert.equal((await post(`/crm/clientes/${maria.id}/whatsapp`, { status: 'verified' }, admin)).status, 303);
  const verified = await one('SELECT whatsapp_status, whatsapp_code, whatsapp_checked_at FROM contacts WHERE id=$1', [maria.id]);
  assert.equal(verified.whatsapp_status, 'verified');
  assert.equal(verified.whatsapp_code, null);
  assert.ok(verified.whatsapp_checked_at);
  assert.equal((await post(`/crm/clientes/${paula.id}/whatsapp`, { status: 'failed' }, admin)).status, 303);
  assert.equal((await one('SELECT whatsapp_status FROM contacts WHERE id=$1', [paula.id])).whatsapp_status, 'failed');
  assert.equal((await post(`/crm/clientes/${paula.id}/whatsapp`, { status: 'inventado' }, admin)).status, 422);
  // Número verificado continua verificado num novo cadastro.
  assert.equal((await post('/praca', { ...one1, ...hidden(await text('/praca')), marketing_consent: '1' })).status, 200);
  assert.equal((await one('SELECT whatsapp_status FROM contacts WHERE id=$1', [maria.id])).whatsapp_status, 'verified');

  // Itens 9 a 12: avisos no painel (crianças 60/40/30, responsável 30), sem duplicar.
  const board = await text('/crm', admin);
  assert.match(board, /Aniversários chegando/);
  for (const [who, lead] of [['Lia Lima', 60], ['Leo Lima', 40], ['Luna Lima', 30], ['João Souza', 40]]) {
    assert.match(board, new RegExp(`${who}</strong>[\\s\\S]*?aviso de ${lead} dias`), `${who} deveria ter aviso de ${lead} dias`);
  }
  assert.match(board, /Responsáveis/);
  assert.match(board, /bday-main"><strong>Paula Lima<\/strong>/);
  const alerts = await count('birthday_alerts');
  assert.equal(alerts, 5);
  await text('/crm', admin);
  await text('/crm', admin);
  assert.equal(await count('birthday_alerts'), alerts);
  const guardianAlert = await one("SELECT * FROM birthday_alerts WHERE kind='guardian'");
  assert.equal(guardianAlert.lead_days, 30);
  assert.equal(Number(guardianAlert.contact_id), Number(paula.id));
  // "Feito" tira o aviso do painel.
  assert.equal((await post(`/crm/aniversarios/${guardianAlert.id}/feito`, {}, admin)).status, 303);
  assert.doesNotMatch(await text('/crm', admin), /bday-main"><strong>Paula Lima<\/strong>/);

  // Retirar a autorização de ofertas.
  assert.equal((await post(`/crm/clientes/${maria.id}/ofertas/retirar`, {}, admin)).status, 303);
  assert.equal((await one("SELECT count(*)::int AS total FROM consents WHERE contact_id=$1 AND revoked_at IS NULL", [maria.id])).total, 0);

  // Item 14: links e QR Code da página de cadastro.
  assert.equal((await post('/crm/links/novo', { name: 'Praça do centro', target: String(form.id), channel: 'panfleto' }, admin)).status, 303);
  const link = await one("SELECT id, code, slug FROM links WHERE form_id=$1", [form.id]);
  const short = await request('/r/' + link.code);
  assert.equal(short.status, 302);
  assert.match(short.headers.get('location'), /^\/praca\?/);
  const qr = await request(`/crm/links/${link.id}/qrcode.svg`, { headers: { Cookie: admin } });
  assert.equal(qr.status, 200);
  assert.match(await qr.text(), /<svg/);

  // O nome do mascote aparece como POF nos textos do site.
  const home = await text('/');
  assert.match(home, /POF, o mascote/);
  assert.doesNotMatch(home, /\bPuff\b/);

  // Página /aniversario: a migração copia a página da praça e põe a pesquisa logo abaixo da autorização.
  const migration = readFileSync(new URL('../migrations/009-brincometro-aniversario.sql', import.meta.url), 'utf8');
  await db.query(migration);
  await db.query(migration); // rodar de novo não duplica
  assert.equal((await one("SELECT count(*)::int AS total FROM forms WHERE slug='aniversario'")).total, 1);
  const praca = await text('/praca');
  const birthday = await text('/aniversario');
  const question = 'O que você achou da experiência de participar de um aniversário com a carretinha da Anima Kids Festas?';
  assert.ok(!praca.includes(question), 'a página da praça continua igual');
  const strip = body => body.replace(/action="\/(praca|aniversario)"/, 'action=""').replace(/<input type="hidden"[^>]*>/g, '').replace(/<label class="check consent required-consent">[\s\S]*?<\/label>[^<]*/, '').replace(/<div class="field"><label for="qa_aniv0001">[\s\S]*?<\/textarea><\/div>/, '');
  assert.equal(strip(birthday).replace(/\s+/g, ' '), strip(praca).replace(/\s+/g, ' '), 'mesmo layout e perguntas, fora a pesquisa');
  assert.match(birthday, /name="marketing_consent"[\s\S]*<\/label>[\s\S]*O que você achou da experiência[\s\S]*\(O que você mais gostou ou teve alguma coisa que você não gostou\?\)[\s\S]*<textarea name="qa_aniv0001"/);
  const party = { ...hidden(birthday), name: 'Lia Prado', phone: '(69) 98222-4455', child_name_0: 'Davi Prado', child_date_0: bornIn(2020, 90), marketing_consent: '1', qa_aniv0001: 'Amamos o escorregador!' };
  assert.equal((await post('/aniversario', party)).status, 200);
  const answered = await one("SELECT o.answers, o.origin FROM opportunities o JOIN contacts c ON c.id=o.contact_id WHERE c.phone='5569982224455'");
  assert.equal(answered.origin, '/aniversario');
  assert.deepEqual(answered.answers, [{ label: question, value: 'Amamos o escorregador!' }]);
  // No editor, a pergunta fica marcada para aparecer abaixo da autorização.
  const birthdayForm = await one("SELECT id FROM forms WHERE slug='aniversario'");
  assert.match(await text(`/crm/paginas/${birthdayForm.id}`, admin), /name="q0_after_consent" value="1" checked/);

  // Página /clientes (quem já alugou): cópia exata da praça em outro link; a origem separa os cadastros.
  const rentals = readFileSync(new URL('../migrations/010-brincometro-campo.sql', import.meta.url), 'utf8');
  await db.query(rentals);
  await db.query(rentals); // rodar de novo não duplica
  assert.equal((await one("SELECT count(*)::int AS total FROM forms WHERE slug='clientes'")).total, 1);
  const clients = await text('/clientes');
  const same = body => body.replace(/action="\/(praca|clientes)"/, 'action=""').replace(/<input type="hidden"[^>]*>/g, '').replace(/\s+/g, ' ');
  assert.equal(same(clients), same(await text('/praca')), 'mesmo layout e perguntas da praça');
  const rental = { ...hidden(clients), name: 'Rita Souza', phone: '(69) 98333-1122', child_name_0: 'Gael Souza', child_date_0: bornIn(2019, 40), marketing_consent: '1' };
  assert.equal((await post('/clientes', rental)).status, 200);
  const fromRental = await one("SELECT o.origin, f.name FROM opportunities o JOIN contacts c ON c.id=o.contact_id JOIN forms f ON f.id=o.form_id WHERE c.phone='5569983331122'");
  assert.equal(fromRental.origin, '/clientes');
  assert.equal(fromRental.name, 'Clientes que já alugaram');
});
