import test from 'node:test';
import assert from 'node:assert/strict';
import { startApp } from './harness.mjs';

const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date());
const plusDays = days => new Date(Date.parse(today() + 'T12:00:00Z') + days * 86_400_000).toISOString().slice(0, 10);

test('ecossistema: mensagens, retorno automático, metas e configurações', { timeout: 30000 }, async t => {
  const { one, post, text, signIn } = await startApp(t);
  const admin = await signIn('admin');

  // Configurações: metas, retorno em 3 dias e mensagem própria.
  const saved = await post('/crm/configuracoes', { goal_events: '5', goal_revenue: '10000', followup_days: '3', msg_followup: 'Oi {cliente}, e a festa de {data}?' }, admin);
  assert.equal(saved.status, 303);
  assert.equal((await post('/crm/configuracoes', { goal_events: 'muitos' }, admin)).status, 422);
  assert.equal((await post('/crm/configuracoes', { google_review_url: 'g.page/x' }, admin)).status, 422);

  // Evento criado como reservado (Proposta enviada) ganha retorno automático em 3 dias.
  assert.equal((await post('/crm/agenda/novo', { name: 'Bruna Alves', phone: '69999991111', event_date: plusDays(20), status: 'proposal', back: '/crm/agenda' }, admin)).status, 303);
  const lead = await one("SELECT id, follow_up, version FROM opportunities WHERE contact_name='Bruna Alves'");
  // Mover para Em negociação sem retorno futuro mantém/gera retorno.
  await one("UPDATE opportunities SET follow_up=NULL WHERE id=" + lead.id);
  const fresh = await one('SELECT version FROM opportunities WHERE id=' + lead.id);
  const moved = await post(`/crm/oportunidades/${lead.id}/mover`, { stage: 'negotiation', version: String(fresh.version) }, admin);
  assert.equal(moved.status, 200);
  const after = await one("SELECT to_char(follow_up,'YYYY-MM-DD') AS follow_up FROM opportunities WHERE id=" + lead.id);
  assert.equal(String(after.follow_up).slice(0, 10), plusDays(3));

  // Ficha: menu de mensagens prontas com a mensagem editada.
  const page = await text('/crm/oportunidades/' + lead.id, admin);
  assert.match(page, /Mensagens prontas/);
  assert.match(page, new RegExp(encodeURIComponent('Oi Bruna, e a festa de').replace(/[()]/g, '\\$&')));
  // Painel: meta do mês.
  assert.match(await text('/crm', admin), /Meta do mês e funil[\s\S]*de 5/);
  assert.match(await text('/crm/configuracoes', admin), /id="mensagens"/);
});

test('ecossistema: proposta com aceite, Pix do sinal e datas ocupadas', { timeout: 30000 }, async t => {
  const { one, post, text, signIn, request } = await startApp(t);
  const admin = await signIn('admin');
  assert.equal((await post('/crm/configuracoes', { pix_key: 'pix@animakids.test', deposit_percent: '30', pix_name: 'Anima Kids', pix_city: 'Rolim de Moura' }, admin)).status, 303);
  const day = plusDays(30);
  assert.equal((await post('/crm/agenda/novo', { name: 'Carla Souza', phone: '69999992222', event_date: day, status: 'proposal', proposal: '1000,00', back: '/crm/agenda' }, admin)).status, 303);
  const lead = await one("SELECT id FROM opportunities WHERE contact_name='Carla Souza'");
  const page = await text('/crm/oportunidades/' + lead.id, admin);
  assert.match(page, /Proposta para o cliente/);
  assert.match(page, /R\$\s300,00/);
  const { proposal_token: token } = await one('SELECT proposal_token FROM opportunities WHERE id=' + lead.id);
  assert.ok(token);
  const publicPage = await text('/proposta/' + token);
  assert.match(publicPage, /Olá, Carla! Esta é a sua proposta/);
  assert.match(publicPage, /br\.gov\.bcb\.pix/);
  assert.match(publicPage, /<svg/);
  assert.equal((await request('/proposta/naoexiste12345')).status, 404);
  // Sem marcar o aceite, não aceita.
  assert.equal((await post('/proposta/' + token, {})).status, 422);
  const accepted = await post('/proposta/' + token, { agree: '1' });
  assert.equal(accepted.status, 303);
  const after = await one('SELECT stage, accepted_at FROM opportunities WHERE id=' + lead.id);
  assert.equal(after.stage, 'confirmed');
  assert.ok(after.accepted_at);
  assert.match(await text('/proposta/' + token), /Proposta aceita em/);
  const busy = JSON.parse(await text('/disponibilidade.json'));
  assert.ok(busy.busy.includes(day));
  assert.doesNotMatch(await text('/disponibilidade.json'), /Carla/);
  // Segundo cliente com a mesma data: aceita, mas fica em negociação.
  assert.equal((await post('/crm/agenda/novo', { name: 'Davi Lima', phone: '69999993333', event_date: day, status: 'proposal', proposal: '900', back: '/crm/agenda', clash_ok: '1' }, admin)).status, 303);
  const second = await one("SELECT id FROM opportunities WHERE contact_name='Davi Lima'");
  await text('/crm/oportunidades/' + second.id, admin);
  const token2 = (await one('SELECT proposal_token FROM opportunities WHERE id=' + second.id)).proposal_token;
  await post('/proposta/' + token2, { agree: '1' });
  assert.equal((await one('SELECT stage FROM opportunities WHERE id=' + second.id)).stage, 'negotiation');
  // Pdf público da proposta.
  assert.equal((await request('/proposta/' + token + '/proposta.pdf')).headers.get('content-type'), 'application/pdf');
});

test('ecossistema: ficha da equipe, ficha do dia, contrato e recibo', { timeout: 30000 }, async t => {
  const { one, post, text, signIn, request } = await startApp(t);
  const admin = await signIn('admin');
  const day = plusDays(10);
  assert.equal((await post('/crm/agenda/novo', { name: 'Elisa Rocha', phone: '69999994444', event_date: day, status: 'confirmed', proposal: '1500', back: '/crm/agenda' }, admin)).status, 303);
  const lead = await one("SELECT id, version FROM opportunities WHERE contact_name='Elisa Rocha'");
  await one(`UPDATE opportunities SET city='Rua das Flores, 120 - Centro' WHERE id=${lead.id}`);
  let page = await text('/crm/oportunidades/' + lead.id, admin);
  assert.match(page, /Ficha da equipe/);
  assert.match(page, /google\.com\/maps\/search\/\?api=1&amp;query=Rua%20das%20Flores/);
  assert.match(page, /Checklist 0\/7/);
  // Hora inválida volta com erro.
  assert.equal((await post(`/crm/oportunidades/${lead.id}/ficha`, { setup_time: '25:00' }, admin)).status, 422);
  assert.equal((await post(`/crm/oportunidades/${lead.id}/ficha`, { setup_time: '13:30', start_time: '15:00', crew: 'Matheus e Ana', check_0: '1', check_2: '1' }, admin)).status, 303);
  const saved = await one('SELECT setup_time, start_time, crew, checklist FROM opportunities WHERE id=' + lead.id);
  assert.equal(saved.setup_time, '13:30');
  assert.equal(saved.crew, 'Matheus e Ana');
  assert.deepEqual(Object.keys(saved.checklist).length, 2);
  page = await text('/crm/oportunidades/' + lead.id, admin);
  assert.match(page, /Checklist 2\/7/);
  assert.match(page, /Contrato/);
  // Ficha do dia.
  const sheet = await text('/crm/ficha?dia=' + day, admin);
  assert.match(sheet, /Elisa Rocha/);
  assert.match(sheet, /Chegada 13:30/);
  assert.match(sheet, /Matheus e Ana/);
  assert.match(await text('/crm/ficha?dia=2020-01-01', admin), /Nenhum evento confirmado/);
  // Contrato em PDF; recibo só depois de um recebimento.
  assert.equal((await request(`/crm/oportunidades/${lead.id}/contrato.pdf`, { headers: { cookie: admin } })).headers.get('content-type'), 'application/pdf');
  assert.equal((await request(`/crm/oportunidades/${lead.id}/recibo.pdf`, { headers: { cookie: admin } })).status, 404);
  assert.equal((await post(`/crm/oportunidades/${lead.id}/financeiro`, { kind: 'in', amount: '450', paid_on: plusDays(0), category: 'Sinal', method: 'Pix' }, admin)).status, 303);
  const receipt = await request(`/crm/oportunidades/${lead.id}/recibo.pdf`, { headers: { cookie: admin } });
  assert.equal(receipt.headers.get('content-type'), 'application/pdf');
  assert.match(await text('/crm/oportunidades/' + lead.id, admin), /Recibo dos pagamentos/);
  // Checklist editável em Configurações.
  assert.equal((await post('/crm/configuracoes', { checklist_items: 'Item A\nItem B' }, admin)).status, 303);
  assert.match(await text('/crm/oportunidades/' + lead.id, admin), /Checklist 0\/2/);
});

test('ecossistema: pós-festa, indicação e aniversários em lote', { timeout: 30000 }, async t => {
  const { one, post, text, signIn, request, hidden } = await startApp(t);
  const admin = await signIn('admin');
  // Festa de ontem aparece no Painel para pedir avaliação.
  assert.equal((await post('/crm/configuracoes', { google_review_url: 'https://g.page/r/anima/review' }, admin)).status, 303);
  assert.equal((await post('/crm/agenda/novo', { name: 'Fabi Nunes', phone: '69999995555', event_date: plusDays(5), status: 'confirmed', proposal: '1200', back: '/crm/agenda' }, admin)).status, 303);
  const party = await one("SELECT id, contact_id FROM opportunities WHERE contact_name='Fabi Nunes'");
  await one(`UPDATE opportunities SET event_date=(now() AT TIME ZONE 'America/Sao_Paulo')::date - 1 WHERE id=${party.id}`);
  let painel = await text('/crm', admin);
  assert.match(painel, /Pós-festa: pedir avaliação/);
  assert.match(painel, /Fabi Nunes/);
  const sent = await post(`/crm/oportunidades/${party.id}/posfesta`, {}, admin);
  assert.equal(sent.status, 303);
  const location = sent.headers.get('location');
  assert.match(location, /^https:\/\/wa\.me\/5569999995555\?text=/);
  assert.match(decodeURIComponent(location), /g\.page\/r\/anima\/review/);
  assert.ok((await one('SELECT after_done_at FROM opportunities WHERE id=' + party.id)).after_done_at);
  assert.doesNotMatch(await text('/crm', admin), /Pós-festa: pedir avaliação/);

  // Link de indicação do cliente leva ao orçamento e marca quem indicou.
  const client = await text('/crm/clientes/' + party.contact_id, admin);
  const code = client.match(/\/i\/([A-Z2-9]{6})/)[1];
  const go = await request('/i/' + code.toLowerCase());
  assert.equal(go.status, 302);
  assert.equal(go.headers.get('location'), `/orcamento?indicacao=${code}&utm_source=indicacao&utm_medium=whatsapp`);
  assert.equal((await request('/i/ZZZZZZ')).headers.get('location'), '/orcamento');
  const quote = await text(go.headers.get('location'));
  const fields = { ...hidden(quote), name: 'Gabi Prado', phone: '(69) 99999-6666', date: plusDays(40), type: 'Aniversário infantil' };
  assert.equal(fields.indicacao, code);
  assert.equal((await post('/orcamento', fields)).status, 200);
  const referred = await one("SELECT o.id, o.referred_by, o.version FROM opportunities o WHERE contact_name='Gabi Prado'");
  assert.equal(Number(referred.referred_by), Number(party.contact_id));
  assert.match(await text('/crm/oportunidades/' + referred.id, admin), /Indicado por <a href="\/crm\/clientes\/\d+">Fabi Nunes/);
  // Quando confirma, o prêmio aparece no Painel; ao entregar, sai.
  await one(`UPDATE opportunities SET stage='confirmed' WHERE id=${referred.id}`);
  painel = await text('/crm', admin);
  assert.match(painel, /Prêmios de indicação/);
  assert.match(painel, /indicou Gabi Prado/);
  assert.equal((await post(`/crm/oportunidades/${referred.id}/premio`, { back: '/crm#indicacoes' }, admin)).status, 303);
  assert.ok((await one('SELECT referral_rewarded_at FROM opportunities WHERE id=' + referred.id)).referral_rewarded_at);
  assert.doesNotMatch(await text('/crm', admin), /Prêmios de indicação/);
  assert.match(await text('/crm/clientes/' + party.contact_id, admin), /Indicou <strong>1<\/strong> pessoa · 1 festa fechada · 1 prêmio entregue/);

  // Aniversários em lote: fila com envio de um toque; quem retirou a autorização fica de fora.
  const birthday = (days) => { const d = new Date(Date.now() + days * 86_400_000); return `2019-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`; };
  assert.equal((await post(`/crm/clientes/${party.contact_id}/aniversarios`, { birthday_name: 'Lia', birthday_date: birthday(30), birthday_consent: '1' }, admin)).status, 303);
  let queue = await text('/crm/aniversarios', admin);
  assert.match(queue, /Lia/);
  const alertId = queue.match(/\/crm\/aniversarios\/(\d+)\/enviar/)[1];
  const open = await post(`/crm/aniversarios/${alertId}/enviar`, {}, admin);
  assert.match(open.headers.get('location'), /^https:\/\/wa\.me\/5569999995555\?text=/);
  queue = await text('/crm/aniversarios', admin);
  assert.doesNotMatch(queue, /\/crm\/aniversarios\/\d+\/enviar/);

  // No Android, o CRM abre direto no WhatsApp Business (e não no pessoal). Sem o Business, cai no link comum.
  const android = { 'User-Agent': 'Mozilla/5.0 (Linux; Android 14; SM-A546E) AppleWebKit/537.36 Chrome/140.0.0.0 Mobile Safari/537.36' };
  const business = (await post(`/crm/oportunidades/${party.id}/posfesta`, {}, admin, android)).headers.get('location');
  assert.match(business, /^intent:\/\/send\?phone=5569999995555&text=[^#]+#Intent;scheme=whatsapp;package=com\.whatsapp\.w4b;S\.browser_fallback_url=https%3A%2F%2Fwa\.me%2F5569999995555/);
  assert.match(decodeURIComponent(business), /g\.page\/r\/anima\/review/);
  // A segurança da página libera esse endereço só no CRM; o cliente, no site, continua usando o WhatsApp dele.
  const policy = async (path, cookie) => (await request(path, { headers: cookie ? { Cookie: cookie } : {} })).headers.get('content-security-policy');
  assert.match(await policy('/crm', admin), /form-action [^;]*intent:/);
  assert.doesNotMatch(await policy('/orcamento'), /intent:/);
});

test('ecossistema: página inicial editável, galeria, custo por canal e fechamento do mês', { timeout: 30000 }, async t => {
  const { one, post, text, signIn, request } = await startApp(t);
  const admin = await signIn('admin');
  // Textos da página inicial.
  assert.match(await text('/'), /A diversão vai <span>até você!<\/span>/);
  assert.equal((await post('/crm/site', { home_title: 'Festa boa é', home_title_accent: 'com carretinha!', home_badge: '', home_testimonials: 'Foi incrível! | Paula, festa da Lia\nAs crianças amaram | Rafael',
    home_faq: 'Vocês levam monitor? | Sim, sempre com monitores.', home_steps: 'Chame no WhatsApp | Rápido\nReceba a proposta | Pelo link' }, admin)).status, 303);
  const home = await text('/');
  assert.match(home, /Festa boa é <span>com carretinha!<\/span>/);
  assert.doesNotMatch(home, /class="badge"/);
  assert.match(home, /Foi incrível![\s\S]*Paula, festa da Lia/);
  assert.match(home, /Vocês levam monitor\?/);
  assert.match(home, /step-num">2<\/span><h3>Receba a proposta/);
  assert.doesNotMatch(home, /step-num">3/);
  // Galeria: foto enviada já reduzida pelo navegador (data URL), com autorização de imagem.
  const pixel = 'data:image/png;base64,' + Buffer.from('89504e470d0a1a0a0000000d4948445200000001000000010806000000' + '1f15c4890000000d49444154789c626001000000ffff03000006000557bfabd40000000049454e44ae426082' + '00'.repeat(60), 'hex').toString('base64');
  assert.equal((await post('/crm/site/fotos', { photo: pixel, caption: 'Festa da Lia' }, admin)).status, 422);
  assert.equal((await post('/crm/site/fotos', { photo: pixel, caption: 'Festa da Lia', consent: '1' }, admin)).status, 303);
  const photo = await one('SELECT id FROM site_photos');
  assert.match(await text('/'), new RegExp(`src="/fotos/${photo.id}" alt="Festa da Lia"`));
  const served = await request('/fotos/' + photo.id);
  assert.equal(served.headers.get('content-type'), 'image/png');
  assert.equal((await post(`/crm/site/fotos/${photo.id}/excluir`, {}, admin)).status, 303);
  assert.equal((await request('/fotos/' + photo.id)).status, 404);
  // Não-administrador não acessa.
  const seller = await signIn('attendant');
  assert.equal((await request('/crm/site', { headers: { cookie: seller } })).status, 403);

  // Custo por canal no link.
  const created = await post('/crm/links/novo', { target: 'landing', channel: 'instagram_ads', cost: '150,00' }, admin);
  assert.equal(created.status, 303);
  const link = await one('SELECT id, cost_cents FROM links ORDER BY id DESC LIMIT 1');
  assert.equal(Number(link.cost_cents), 15000);
  assert.match(await text('/crm/links/' + link.id, admin), /Investimento<\/dt><dd>R\$\s150,00/);
  assert.equal((await post('/crm/links/novo', { target: 'landing', channel: 'instagram_ads', cost: 'abc' }, admin)).status, 422);

  // Fechamento do mês em PDF.
  const month = new Date().toISOString().slice(0, 7);
  const closing = await request('/crm/financeiro/fechamento.pdf?mes=' + month, { headers: { cookie: admin } });
  assert.equal(closing.status, 200);
  assert.equal(closing.headers.get('content-type'), 'application/pdf');
  assert.match(await text('/crm/financeiro', admin), /Fechamento do mês/);
});

test('ecossistema: brincômetro com tempo, aviso, cobrança e lançamento no Financeiro', { timeout: 30000 }, async t => {
  const { one, post, text, signIn } = await startApp(t);
  const user = await signIn('attendant');
  const admin = await signIn('admin');
  // Festa de hoje aparece para escolher.
  const today = plusDays(0);
  assert.equal((await post('/crm/agenda/novo', { name: 'Helena Dias', phone: '69999997777', event_date: today, status: 'confirmed', back: '/crm/agenda' }, admin)).status, 303);
  const party = await one("SELECT id FROM opportunities WHERE contact_name='Helena Dias'");
  let page = await text('/crm/brincometro', user);
  assert.match(page, /Festa de Helena Dias/);
  assert.match(page, /15 min[\s\S]*R\$\s10,00[\s\S]*Em aberto/);
  // Cadastro enxuto: sem local, sem WhatsApp e sem pulseira; com Pago / A pagar.
  const start = page.slice(page.indexOf('play-start'), page.indexOf('</form>', page.indexOf('play-start')));
  assert.doesNotMatch(start, /name="(place|guardian_phone|band)"/);
  assert.match(start, /name="paid" value="0"[\s\S]*name="paid" value="1"[\s\S]*name="payment_method"/);
  // Sem dados, começa a contar (o responsável ainda não chegou); o cartão fica com dados pendentes.
  assert.equal((await post('/crm/brincometro/iniciar', { package: '0' }, user)).status, 303);
  const pending = await one("SELECT id, ends_at, paid FROM play_sessions WHERE child_name=''");
  assert.equal(pending.paid, false);
  assert.match(await text('/crm/brincometro', user), /Criança sem nome[\s\S]*Dados pendentes[\s\S]*Completar dados/);
  // Completa os dados com o tempo correndo: o horário de término não muda.
  assert.equal((await post(`/crm/brincometro/${pending.id}/dados`, { child_name: 'Ana Júlia', guardian_name: 'Paula' }, user)).status, 303);
  const completed = await one('SELECT child_name, guardian_name, ends_at FROM play_sessions WHERE id=' + pending.id);
  assert.equal(completed.child_name, 'Ana Júlia');
  assert.equal(completed.guardian_name, 'Paula');
  assert.equal(completed.ends_at.getTime(), pending.ends_at.getTime());
  // Nome inválido na edição: volta com o cartão aberto e o erro.
  const badEdit = await post(`/crm/brincometro/${pending.id}/dados`, { child_name: 'A' }, user);
  assert.equal(badEdit.status, 422);
  assert.match(await badEdit.text(), /play-edit" data-play-edit open/);
  // Pausa: congela o tempo; retomar empurra o término pelo tempo parado.
  await one("UPDATE play_sessions SET started_at=now() - interval '5 minutes', ends_at=now() + interval '10 minutes' WHERE id=$1 RETURNING id", [pending.id]);
  assert.equal((await post(`/crm/brincometro/${pending.id}/pausar`, {}, user)).status, 303);
  assert.equal((await post(`/crm/brincometro/${pending.id}/pausar`, {}, user)).status, 303); // dois toques: pausa uma vez só
  page = await text('/crm/brincometro', user);
  assert.match(page, /is-paused" data-play-timer data-ends="\d+" data-minutes="15" data-rate="[\d.]+"[^>]* data-paused="(59\d|600)"/);
  assert.match(page, /Retomar/);
  // Acréscimo com a criança pausada soma ao tempo que faltava.
  assert.equal((await post(`/crm/brincometro/${pending.id}/mais`, { extra: '15' }, user)).status, 303);
  assert.match(await text('/crm/brincometro', user), /data-paused="(149\d|1500)"/);
  // Simula 3 minutos de pausa e retoma.
  await one("UPDATE play_sessions SET paused_at=paused_at - interval '3 minutes', ends_at=ends_at - interval '3 minutes', started_at=started_at - interval '3 minutes' WHERE id=$1 RETURNING id", [pending.id]);
  assert.equal((await post(`/crm/brincometro/${pending.id}/retomar`, {}, user)).status, 303);
  const resumed = await one('SELECT paused_at, paused_seconds, round(extract(epoch FROM ends_at - now()))::int AS left FROM play_sessions WHERE id=' + pending.id);
  assert.equal(resumed.paused_at, null);
  assert.ok(resumed.paused_seconds >= 179 && resumed.paused_seconds <= 182, String(resumed.paused_seconds));
  assert.ok(resumed.left >= 1495 && resumed.left <= 1500, String(resumed.left));
  // Só aceita os tempos de acréscimo dos pacotes.
  assert.equal((await post(`/crm/brincometro/${pending.id}/mais`, { extra: '7' }, user)).status, 422);
  assert.match(await text('/crm/brincometro', user), /name="extra" value="15">\+15 min[\s\S]*name="extra" value="30">\+30 min[\s\S]*name="extra" value="60">\+60 min/);
  // Pausa de novo e encerra: o tempo brincado desconta as pausas (5 + 3 min passados, 3 pausados = 5 min).
  assert.equal((await post(`/crm/brincometro/${pending.id}/pausar`, {}, user)).status, 303);
  assert.equal((await post(`/crm/brincometro/${pending.id}/encerrar`, { charge: 'full' }, user)).status, 303);
  const ended = await one('SELECT paused_at, round((extract(epoch FROM stopped_at - started_at) - paused_seconds) / 60)::int AS played FROM play_sessions WHERE id=' + pending.id);
  assert.equal(ended.paused_at, null);
  assert.equal(ended.played, 5);
  assert.match(await text('/crm/brincometro', user), /Ana Júlia[\s\S]*<td>5 de 30 min/);
  await one('DELETE FROM play_sessions WHERE id=$1 RETURNING id', [pending.id]);

  // Tempo excedido: contratou 15, brincou 17 (2 a mais) e pediu +15 → 32 min no total, e os 15 novos contam a partir de agora.
  assert.equal((await post('/crm/brincometro/iniciar', { child_name: 'Bento', package: '0', paid: '1', payment_method: 'Pix' }, user)).status, 303);
  const bento = await one("SELECT id FROM play_sessions WHERE child_name='Bento'");
  await one("UPDATE play_sessions SET started_at=now() - interval '17 minutes', ends_at=now() - interval '2 minutes' WHERE id=$1 RETURNING id", [bento.id]);
  assert.equal((await post(`/crm/brincometro/${bento.id}/mais`, { extra: '15' }, user)).status, 303);
  const overtime = await one('SELECT minutes, price_cents, round(extract(epoch FROM ends_at - now()))::int AS left FROM play_sessions WHERE id=' + bento.id);
  assert.equal(overtime.minutes, 32);
  assert.equal(Number(overtime.price_cents), 2000);
  assert.ok(overtime.left >= 895 && overtime.left <= 900, String(overtime.left));
  // Saiu antes do tempo: sem escolher quanto cobrar, não finaliza.
  const unanswered = await post(`/crm/brincometro/${bento.id}/encerrar`, {}, user);
  assert.equal(unanswered.status, 422);
  assert.match(await unanswered.text(), /Bento saiu antes do tempo/);
  assert.equal((await one('SELECT stopped_at FROM play_sessions WHERE id=' + bento.id)).stopped_at, null);
  assert.equal((await post(`/crm/brincometro/${bento.id}/encerrar`, { charge: 'full' }, user)).status, 303);

  // Em aberto: conta do zero até sair; minutos e valor (proporcional ao 1º pacote: R$ 10,00 / 15 min) calculados no Finalizar.
  assert.equal((await post('/crm/brincometro/iniciar', { child_name: 'Caio', package: 'open', paid: '1', payment_method: 'Dinheiro' }, user)).status, 303);
  const caio = await one("SELECT id, open_ended, payment_method FROM play_sessions WHERE child_name='Caio'");
  assert.ok(caio.open_ended);
  assert.equal(caio.payment_method, 'Dinheiro');
  page = await text('/crm/brincometro', user);
  assert.match(page, /is-open" data-play-timer[^>]*data-open data-from="\d+"/);
  assert.equal((await post(`/crm/brincometro/${caio.id}/mais`, { extra: '15' }, user)).status, 422);
  await one("UPDATE play_sessions SET started_at=now() - interval '12 minutes 35 seconds' WHERE id=$1 RETURNING id", [caio.id]);
  assert.equal((await post(`/crm/brincometro/${caio.id}/encerrar`, {}, user)).status, 303);
  const caioEnd = await one('SELECT minutes, price_cents FROM play_sessions WHERE id=' + caio.id);
  assert.equal(caioEnd.minutes, 13);
  assert.equal(Number(caioEnd.price_cents), 867);
  assert.match(await text('/crm/brincometro', user), /Caio[\s\S]*13 min \(em aberto\)/);

  // Regra dos 35 segundos: até 34 s fica no minuto atual; a partir de 35 s cobra o próximo. Aqui, R$ 1,00 por minuto.
  const { play_packages } = (await one("SELECT coalesce((SELECT value #>> '{}' FROM settings WHERE key='play_packages'), '15 | 10,00\n30 | 18,00\n60 | 30,00') AS play_packages"));
  assert.equal((await post('/crm/configuracoes', { play_packages: '15 | 15,00' }, admin)).status, 303);
  const leave = async (values, played, ending = {}) => {
    assert.equal((await post('/crm/brincometro/iniciar', { child_name: 'Regra', ...values }, user)).status, 303);
    const { id } = await one("SELECT id FROM play_sessions WHERE child_name='Regra'");
    await one(`UPDATE play_sessions SET started_at=now() - interval '${played}', ends_at=ends_at - interval '${played}' WHERE id=${id} RETURNING id`);
    assert.equal((await post(`/crm/brincometro/${id}/encerrar`, ending, user)).status, 303);
    const shown = (await text('/crm/brincometro', user)).match(/Regra[\s\S]*?<td>(\d+) (?:min|de)/)[1];
    const row = await one(`DELETE FROM play_sessions WHERE id=${id} RETURNING minutes, price_cents, refunded_cents`);
    return [row.minutes, Number(row.price_cents), Number(row.refunded_cents), Number(shown)];
  };
  for (const [played, minutes] of [['10 minutes', 10], ['10 minutes 10 seconds', 10], ['10 minutes 34 seconds', 10], ['10 minutes 35 seconds', 11], ['10 minutes 59 seconds', 11], ['5 seconds', 1]]) {
    assert.deepEqual(await leave({ package: 'open' }, played), [minutes, minutes * 100, 0, minutes], 'em aberto ' + played);
  }
  // Pacote com devolução: mesma regra. Sem devolução: cobra o pacote inteiro.
  assert.deepEqual(await leave({ package: '0' }, '10 minutes 34 seconds', { charge: 'proportional' }), [15, 1000, 500, 10]);
  assert.deepEqual(await leave({ package: '0' }, '10 minutes 35 seconds', { refund: '1' }), [15, 1100, 400, 11]);
  assert.deepEqual(await leave({ package: '0' }, '10 minutes 35 seconds', { charge: 'full' }), [15, 1500, 0, 11]);
  // Passou do tempo: não há o que escolher, cobra o pacote.
  assert.deepEqual(await leave({ package: '0' }, '16 minutes'), [15, 1500, 0, 16]);
  // Tempo avulso sem preço (era o registro que saía só com traços): dá para informar o valor ao finalizar.
  assert.deepEqual(await leave({ package: 'custom', minutes: '30' }, '25 minutes', { price: '15,00', paid: '1', payment_method: 'Pix' }), [30, 1500, 0, 25]);
  assert.equal((await post('/crm/configuracoes', { play_packages }, admin)).status, 303);

  // Saiu antes com devolução: pagou R$ 10,00 por 15 min, brincou 6 → cobra R$ 4,00 e registra R$ 6,00 devolvidos.
  assert.equal((await post('/crm/brincometro/iniciar', { event: String(party.id), child_name: 'Duda', package: '0', paid: '1', payment_method: 'Pix' }, user)).status, 303);
  const duda = await one("SELECT id FROM play_sessions WHERE child_name='Duda'");
  await one("UPDATE play_sessions SET started_at=now() - interval '6 minutes', ends_at=now() + interval '9 minutes' WHERE id=$1 RETURNING id", [duda.id]);
  assert.match(await text('/crm/brincometro', user), /Saiu antes do tempo\. Quanto cobrar\?[\s\S]*Só o tempo usado[\s\S]*Pacote inteiro/);
  assert.equal((await post(`/crm/brincometro/${duda.id}/encerrar`, { charge: 'proportional' }, user)).status, 303);
  const dudaEnd = await one('SELECT price_cents, refunded_cents FROM play_sessions WHERE id=' + duda.id);
  assert.equal(Number(dudaEnd.price_cents), 400);
  assert.equal(Number(dudaEnd.refunded_cents), 600);

  // Teste lançado por engano (como o "Auran"): o atendente não vê nem consegue excluir; o administrador exclui antes de lançar.
  assert.equal((await post('/crm/brincometro/iniciar', { child_name: 'Auran', package: '0', paid: '1', payment_method: 'Pix' }, user)).status, 303);
  const auran = await one("SELECT id FROM play_sessions WHERE child_name='Auran'");
  assert.equal((await post(`/crm/brincometro/${auran.id}/encerrar`, { charge: 'full' }, user)).status, 303);
  assert.doesNotMatch(await text('/crm/brincometro', user), /\/excluir"/);
  assert.equal((await post(`/crm/brincometro/${auran.id}/excluir`, { dia: today }, user)).status, 403);
  assert.match(await text('/crm/brincometro', admin), new RegExp(`/crm/brincometro/${auran.id}/excluir"`));
  assert.equal((await post(`/crm/brincometro/${auran.id}/excluir`, { dia: today }, admin)).status, 303);
  assert.equal(await one('SELECT id FROM play_sessions WHERE id=' + auran.id), undefined);

  // A pagar fica fora do lançamento até ser marcado como pago.
  assert.equal((await post('/crm/brincometro/iniciar', { child_name: 'Eva', package: '0' }, user)).status, 303);
  const eva = await one("SELECT id FROM play_sessions WHERE child_name='Eva'");
  assert.equal((await post(`/crm/brincometro/${eva.id}/encerrar`, { charge: 'full' }, user)).status, 303);
  page = await text('/crm/brincometro', user);
  // Avulso: Bento (Pix, R$ 20,00) + Caio (Dinheiro, R$ 8,67) pagos; Eva (R$ 10,00) a pagar.
  assert.match(page, /Lançar R\$\s28,67 no Financeiro[\s\S]*1 a pagar \(R\$\s10,00\)/);
  assert.equal((await post(`/crm/brincometro/${eva.id}/pagamento`, { dia: today, paid: '1', payment_method: 'Cartão' }, user)).status, 303);
  assert.match(await text('/crm/brincometro', user), /Lançar R\$\s38,67 no Financeiro/);
  // Lança uma vez só, um lançamento por forma de pagamento.
  assert.equal((await post('/crm/brincometro/lancar', { dia: today, event: '' }, user)).status, 303);
  assert.equal((await post('/crm/brincometro/lancar', { dia: today, event: '' }, user)).status, 303);
  const entries = await one("SELECT count(*)::int AS total, sum(amount_cents)::int AS amount, string_agg(method, ',' ORDER BY method) AS methods FROM finance_entries WHERE description LIKE 'Brincômetro%' AND opportunity_id IS NULL");
  assert.equal(entries.total, 3);
  assert.equal(entries.amount, 3867);
  assert.equal(entries.methods, 'Cartão,Dinheiro,Pix');
  // Depois de lançado: não exclui nem muda o pagamento.
  assert.equal((await post(`/crm/brincometro/${bento.id}/excluir`, { dia: today }, admin)).status, 422);
  assert.equal((await post(`/crm/brincometro/${bento.id}/pagamento`, { dia: today, paid: '0' }, user)).status, 422);
  // Festa da Helena: lança separado.
  assert.match(await text('/crm/brincometro', user), /Lançar R\$\s4,00 no Financeiro/);
  assert.equal((await post('/crm/brincometro/lancar', { dia: today, event: String(party.id) }, user)).status, 303);
  assert.doesNotMatch(await text('/crm/brincometro', user), /Lançar R\$/);
});

test('ecossistema: brincômetro com correção de registros finalizados', { timeout: 30000 }, async t => {
  const { one, post, text, signIn } = await startApp(t);
  const admin = await signIn('admin');
  const user = await signIn('attendant');
  const today = plusDays(0);
  const finish = async (name, played, values, ending) => {
    assert.equal((await post('/crm/brincometro/iniciar', { child_name: name, ...values }, user)).status, 303);
    const { id } = await one(`SELECT id FROM play_sessions WHERE child_name='${name}'`);
    await one(`UPDATE play_sessions SET started_at=now() - interval '${played} minutes', ends_at=ends_at - interval '${played} minutes' WHERE id=${id} RETURNING id`);
    // Com o tempo correndo, a tela já vem com os números, sem depender do script.
    const card = await text('/crm/brincometro', user);
    assert.doesNotMatch(card, />--(?::--)?</);
    assert.equal((await post(`/crm/brincometro/${id}/encerrar`, ending, user)).status, 303);
    return id;
  };
  const session = id => one(`SELECT minutes, price_cents::int AS price, refunded_cents::int AS refunded, paid, payment_method AS method, finance_entry_id,
    round((extract(epoch FROM stopped_at - started_at) - paused_seconds) / 60)::int AS played FROM play_sessions WHERE id=${id}`);
  const fix = (id, values, cookie = admin) => post(`/crm/brincometro/${id}/corrigir`, { dia: today, ...values }, cookie);

  // Pagamento na hora de finalizar (era fácil esquecer e ficar "A pagar").
  const nina = await finish('Nina', 30, { package: '1' }, { paid: '1', payment_method: 'Dinheiro' });
  assert.deepEqual(await session(nina).then(row => [row.paid, row.method, row.price]), [true, 'Dinheiro', 1800]);

  // Finalizado como 30 min cheios, mas brincou 20 e pagou proporcional.
  const theo = await finish('Theo', 30, { package: '1' }, {});
  assert.match(await text('/crm/brincometro', admin), new RegExp(`/crm/brincometro/${theo}/corrigir"[\\s\\S]*Usar proporcional`));
  assert.doesNotMatch(await text('/crm/brincometro', user), /\/corrigir"/);
  assert.equal((await fix(theo, { minutes: '20', price: '12,00', paid: '1', payment_method: 'Pix' }, user)).status, 403);
  assert.equal((await fix(theo, { minutes: 'x', price: '12,00' })).status, 422);
  assert.equal((await fix(theo, { minutes: '20', price: '12,00', paid: '1', payment_method: 'Pix' })).status, 303);
  assert.deepEqual(await session(theo), { minutes: 30, price: 1200, refunded: 0, paid: true, method: 'Pix', finance_entry_id: null, played: 20 });
  assert.match(await text('/crm/brincometro', admin), /Theo[\s\S]*20 de 30 min/);

  // Registro sem valor aparece por extenso e pode ser completado.
  const ravi = await finish('Ravi', 25, { package: 'custom', minutes: '30' }, {});
  assert.match(await text('/crm/brincometro', admin), /Ravi[\s\S]*25 de 30 min[\s\S]*Sem valor/);
  assert.equal((await fix(ravi, { minutes: '25', price: '15,00', paid: '1', payment_method: 'Pix' })).status, 303);

  // Dois celulares lançando ao mesmo tempo: um lançamento por forma de pagamento, sem repetir.
  await Promise.all([1, 2, 3].map(() => post('/crm/brincometro/lancar', { dia: today, event: '' }, admin)));
  const entries = () => one("SELECT count(*)::int AS total, coalesce(sum(amount_cents), 0)::int AS amount FROM finance_entries WHERE description LIKE 'Brincômetro%'");
  assert.deepEqual(await entries(), { total: 2, amount: 4500 });
  // Já lançado: o valor corrigido ajusta o mesmo lançamento; o pagamento não muda por aqui.
  assert.equal((await fix(theo, { minutes: '20', price: '10,00', paid: '1', payment_method: 'Pix' })).status, 303);
  assert.deepEqual(await entries(), { total: 2, amount: 4300 });
  assert.equal((await fix(theo, { minutes: '20', price: '10,00', paid: '0' })).status, 422);
  assert.equal((await fix(theo, { minutes: '20', price: '', paid: '1', payment_method: 'Pix' })).status, 422);
  // Apagou o lançamento no Financeiro: o registro destrava e pode ser lançado de novo.
  const { finance_entry_id } = await session(theo);
  assert.equal((await post('/crm/financeiro/apagar', { id: String(finance_entry_id) }, admin)).status, 303);
  assert.equal((await post(`/crm/brincometro/${theo}/pagamento`, { dia: today, paid: '1', payment_method: 'Cartão' }, user)).status, 303);
  assert.match(await text('/crm/brincometro', admin), /Lançar R\$\s25,00 no Financeiro/);
  assert.equal((await post('/crm/brincometro/lancar', { dia: today, event: '' }, admin)).status, 303);
  assert.deepEqual(await entries(), { total: 3, amount: 4300 });

  // Preço de pacote que o sistema não entende não passa mais em silêncio.
  assert.equal((await post('/crm/configuracoes', { play_packages: '30 | 18 reais' }, admin)).status, 422);
});

test('white-label: marca, cores, busca geral e menu novo', { timeout: 30000 }, async t => {
  const { post, text, signIn, request } = await startApp(t);
  const admin = await signIn('admin');
  const seller = await signIn('attendant');
  assert.match(await text('/crm', admin), /Configurações/);
  assert.match(await text('/crm', admin), /href="\/tema\.css\?v=/);
  assert.equal((await post('/crm/configuracoes/marca', { company_name: 'Pula Pula Festas', brand_short: 'Pula Pula', brand_tagline: 'Alegria sobre rodas', brand_color: '#0EA5E9', brand_ink: '#0F172A', service_area: 'Cacoal (RO)', business_whatsapp: '(69) 98888-7777', instagram_handle: '@pulapula' }, admin)).status, 303);
  const painel = await text('/crm', admin);
  assert.match(painel, /<strong>Pula Pula<\/strong><small>Alegria sobre rodas<\/small>/);
  assert.match(await text('/tema.css'), /--brand:#0EA5E9;[\s\S]*--b-ink:#0F172A/);
  assert.match(await text('/crm/configuracoes/marca', admin), /value="69988887777"/);
  assert.equal((await post('/crm/configuracoes/marca', { company_name: 'X', brand_color: 'azul', brand_ink: '#000000' }, admin)).status, 422);
  assert.equal((await request('/crm/configuracoes/marca', { headers: { cookie: seller } })).status, 403);
  // Atendente não vê as abas de administrador.
  const account = await text('/crm/conta', seller);
  assert.match(account, /class="settings-tabs"/);
  assert.doesNotMatch(account, /Empresa e marca/);
  // Busca geral.
  assert.equal((await post('/crm/agenda/novo', { name: 'Igor Matos', phone: '69999990000', event_date: plusDays(15), status: 'proposal', back: '/crm/agenda' }, admin)).status, 303);
  const found = await text('/crm/busca?q=igor', seller);
  assert.match(found, /Igor Matos/);
  assert.match(await text('/crm/busca?q=99990000', seller), /Igor Matos/);
  assert.match(await text('/crm/busca?q=zzzz', seller), /Nada encontrado/);
  assert.match(await text('/crm/menu', seller), /menu-tile/);
});
