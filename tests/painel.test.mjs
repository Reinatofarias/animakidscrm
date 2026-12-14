import test from 'node:test';
import assert from 'node:assert/strict';
import { startApp } from './harness.mjs';

test('painel, funil, janelas, textos editáveis e área de atendimento', { timeout: 30000 }, async t => {
  const { one, request, post, text, signIn } = await startApp(t);
  const admin = await signIn('admin');

  // O Painel é a primeira tela; os endereços antigos do funil levam ao /crm/funil.
  const home = await text('/crm', admin);
  assert.match(home, /Olá, /);
  assert.match(home, /Para fazer hoje/);
  assert.match(home, /<dialog class="modal" id="novo-evento"/);
  const old = await request('/crm?view=lista&q=ana', { headers: { cookie: admin } });
  assert.equal(old.status, 303);
  assert.equal(old.headers.get('location'), '/crm/funil?view=lista&q=ana');
  const funnel = await text('/crm/funil', admin);
  assert.match(funnel, /class="filterbar"/);
  assert.doesNotMatch(funnel, /href="\/crm\?view=lista"/);

  // Janelas na própria tela, sem página separada.
  assert.match(await text('/crm/agenda', admin), /id="novo-evento"/);
  assert.match(await text('/crm/clientes', admin), /id="novo-cliente"/);
  assert.match(await text('/crm/financeiro', admin), /id="lancar"/);
  assert.match(await text('/crm/equipe', admin), /id="novo"/);
  // Erro no novo cliente reabre a janela com o que foi digitado.
  const failed = await post('/crm/clientes/novo', { name: 'Zé', phone: '12' }, admin);
  assert.equal(failed.status, 422);
  assert.match(await failed.text(), /<dialog class="modal" id="novo-cliente"[^>]*data-open/);
  // Erro no novo evento volta para a agenda com a janela aberta.
  const badEvent = await post('/crm/agenda/novo', { name: 'Ana', phone: '69999990000', event_date: '', back: '/crm/agenda' }, admin);
  assert.equal(badEvent.status, 422);
  assert.match(await badEvent.text(), /id="novo-evento"[^>]*data-open/);

  // Atende só em Rolim de Moura: a página não pergunta cidade e mostra o aviso.
  const quote = await text('/orcamento');
  assert.doesNotMatch(quote, /name="city"/);
  assert.match(quote, /Atendemos somente em Rolim de Moura \(RO\)/);
  const editor = await text('/crm/paginas/1', admin);
  assert.doesNotMatch(editor, /name="city_enabled"/);
  assert.match(editor, /name="text_privacy_note"/);
  assert.match(editor, /data-dirty-watch/);

  // Todos os textos editáveis: aviso de atendimento, legenda do vídeo, privacidade e autorização de imagem.
  const form = await one("SELECT * FROM forms WHERE slug='orcamento'");
  const saved = await post('/crm/paginas/' + form.id, {
    name: form.name, headline: 'Garanta a data', intro: 'Texto', submit_label: 'Enviar', success_message: 'Obrigado!', theme: 'pink',
    label_name: 'Seu nome', label_phone: 'WhatsApp', date_enabled: '1', date_label: 'Data da festa', type_enabled: '1', type_label: 'Tipo',
    type_options: 'Aniversário\nEscola', notes_label: 'Obs', steps_enabled: '1', video_enabled: '1',
    text_service_note: 'Só em Rolim de Moura!', text_video_caption: 'Conheça a carretinha', text_privacy_note: 'Seus dados estão seguros.',
    text_image_consent: 'Pode postar fotos da festa.', text_unknown_date: 'Ainda sem data', q_count: '0'
  }, admin);
  assert.equal(saved.status, 303);
  const page = await text('/orcamento');
  for (const phrase of ['Só em Rolim de Moura!', 'Conheça a carretinha', 'Seus dados estão seguros.', 'Pode postar fotos da festa.', 'Ainda sem data']) assert.match(page, new RegExp(phrase.replace(/[.!?]/g, '\\$&')));

  // Apagar o título da caixa esconde o título; o editor tem a prévia clicável.
  const cleared = await post('/crm/paginas/' + form.id, {
    name: form.name, headline: 'Garanta a data', intro: 'Texto', submit_label: 'Enviar', success_message: 'Obrigado!', theme: 'pink',
    label_name: 'Seu nome', label_phone: 'WhatsApp', date_enabled: '1', date_label: 'Data da festa', type_enabled: '1', type_label: 'Tipo',
    type_options: 'Aniversário\nEscola', notes_label: 'Obs', text_card_title: '', text_card_subtitle: 'Resposta rápida', q_count: '0'
  }, admin);
  assert.equal(cleared.status, 303);
  const plain = await text('/orcamento');
  assert.doesNotMatch(plain, /class="form-title">Peça seu orçamento/);
  assert.match(plain, /Resposta rápida/);
  assert.match(await text('/crm/paginas/' + form.id, admin), /data-bind="text_card_title"/);

  // Modelo de proposta com prévia e relatórios com atalhos de período.
  assert.match(await text('/crm/ajustes', admin), /class="paper"/);
  assert.match(await text('/crm/relatorios', admin), /aria-current="page">3 meses/);
});
