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
