import { db } from './db.ts';

/**
 * Configurações editáveis no CRM: modelo de proposta, mensagens prontas do WhatsApp,
 * metas do mês, Pix do sinal, pós-festa, indicação e dados da empresa.
 * Nas mensagens, {cliente}, {data}, {valor}, {sinal}, {atendente}, {link}, {pix}, {avaliacao} e {indicacao}
 * são trocados pelos dados de cada cliente.
 */
export const settingDefaults = {
  proposal_included: 'Carretinha parque Anima Kids Festa montada no local do evento.\nTransporte, montagem e desmontagem.',
  proposal_conditions: 'Reserva da data mediante confirmação da proposta.\nForma de pagamento a combinar com a equipe.',
  proposal_validity_days: '7',
  msg_first: 'Olá, {cliente}! Aqui é {atendente}, da Anima Kids Festa. Recebemos seu pedido de orçamento para {data}. Posso te passar os detalhes da carretinha?',
  msg_followup: 'Oi, {cliente}! Tudo bem? Aqui é {atendente}, da Anima Kids Festa. Passando para saber se ficou alguma dúvida sobre a carretinha para {data}.',
  msg_proposal: 'Oi, {cliente}! Segue a proposta da Anima Kids Festa para {data} ({valor}): {link} Para aceitar é só tocar em "Aceitar proposta".',
  msg_deposit: 'Oi, {cliente}! Para garantir a data {data}, o sinal é de {sinal}. Pix copia e cola: {pix}',
  msg_confirmed: 'Oba, {cliente}! Sua festa em {data} está confirmada na agenda da Anima Kids Festa 🎉 Qualquer dúvida é só chamar por aqui.',
  msg_after: 'Oi, {cliente}! Obrigado por fazer a festa com a Anima Kids Festa 💛 Se puder, deixe sua avaliação, ajuda muito: {avaliacao}',
  msg_referral: 'Oi, {cliente}! Indique a Anima Kids Festa para os amigos com este link: {indicacao} Quando a festa deles fechar, você ganha {premio}.',
  goal_events: '8',
  goal_revenue: '12000',
  followup_days: '2',
  deposit_percent: '30',
  pix_key: '',
  pix_name: 'ANIMA KIDS FESTA',
  pix_city: 'ROLIM DE MOURA',
  google_review_url: '',
  referral_reward: 'R$ 50 de desconto na próxima festa',
  company_name: 'Anima Kids Festa',
  company_doc: '',
  company_address: 'Rolim de Moura (RO)',
  checklist_items: 'Carretinha revisada e limpa\nExtensão e adaptador de tomada\nTapetes e cones\nKit de limpeza\nPulseiras e cronômetro\nTermo de imagem impresso\nFotos e vídeo da festa',
  contract_clauses: 'A data fica reservada após o pagamento do sinal.\nO restante deve ser pago até o dia do evento.\nO cliente garante espaço plano e uma tomada 220 V a até 20 metros do local da montagem.\nAs crianças brincam sob supervisão dos monitores e dos responsáveis.\nEm caso de chuva forte ou risco à segurança, o horário pode ser remarcado em comum acordo.\nCancelamento com menos de 7 dias do evento: o sinal não é devolvido.'
};
export type Settings = typeof settingDefaults;
export type SettingKey = keyof Settings;

/** Limite de tamanho e validação de cada configuração. */
const rules: Partial<Record<SettingKey, { max?: number; number?: [number, number]; label: string; url?: boolean }>> = {
  proposal_validity_days: { number: [1, 999], label: 'Validade da proposta' },
  goal_events: { number: [0, 999], label: 'Meta de eventos' },
  goal_revenue: { number: [0, 9_999_999], label: 'Meta de faturamento' },
  followup_days: { number: [1, 60], label: 'Dias até o retorno' },
  deposit_percent: { number: [0, 100], label: 'Percentual do sinal' },
  pix_key: { max: 77, label: 'Chave Pix' },
  pix_name: { max: 25, label: 'Nome no Pix' },
  pix_city: { max: 15, label: 'Cidade no Pix' },
  google_review_url: { max: 300, url: true, label: 'Link de avaliação do Google' }
};

export async function getSettings(): Promise<Settings> {
  const rows = await db.all('SELECT key, value FROM settings');
  // JSONB: o pg já devolve o texto pronto; número antigo (ex.: validade 7) vira texto.
  const stored = Object.fromEntries(rows.map(row => [row.key, row.value == null ? '' : String(row.value)]));
  return { ...settingDefaults, ...Object.fromEntries(Object.entries(stored).filter(([key]) => Object.hasOwn(settingDefaults, key))) } as Settings;
}

/** Salva só as configurações enviadas pelo formulário. Devolve a mensagem de erro, ou vazio se deu certo. */
export async function saveSettings(fields: Record<string, string>) {
  const changes: [string, string][] = [];
  for (const key of Object.keys(settingDefaults) as SettingKey[]) {
    if (!Object.hasOwn(fields, key)) continue;
    const value = String(fields[key] ?? '').trim();
    const rule = rules[key];
    if (rule?.number) {
      if (!/^\d{1,7}$/.test(value) || Number(value) < rule.number[0] || Number(value) > rule.number[1]) return `Informe em "${rule.label}" um número de ${rule.number[0]} a ${rule.number[1]}.`;
    } else if (value.length > (rule?.max ?? 2000)) {
      return `Use até ${rule?.max ?? 2000} caracteres em "${rule?.label ?? 'cada texto'}".`;
    }
    if (rule?.url && value && !/^https:\/\/\S+$/i.test(value)) return `Informe em "${rule.label}" um link que comece com https://`;
    changes.push([key, value]);
  }
  for (const [key, value] of changes) {
    await db.run('INSERT INTO settings (key,value,updated_at) VALUES (?,?::jsonb,now()) ON CONFLICT (key) DO UPDATE SET value=excluded.value, updated_at=now()', key, JSON.stringify(value));
  }
  return '';
}

/** Troca {cliente}, {data} etc. pelos valores. Marcadores sem valor somem. */
export const fillMessage = (template: string, values: Record<string, string>) =>
  template.replace(/\{(\w+)\}/g, (_, key: string) => values[key] ?? '').replace(/\s{2,}/g, ' ').trim();
