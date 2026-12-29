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
  brand_short: 'Anima Kids',
  brand_tagline: 'A diversão vai até você!',
  brand_color: '#EC035B',
  brand_ink: '#152169',
  brand_logo_id: '',
  service_area: 'Rolim de Moura (RO)',
  business_whatsapp: '5569992374437',
  instagram_handle: 'animakidsfestarm',
  company_doc: '',
  company_address: 'Rolim de Moura (RO)',
  checklist_items: 'Carretinha revisada e limpa\nExtensão e adaptador de tomada\nTapetes e cones\nKit de limpeza\nPulseiras e cronômetro\nTermo de imagem impresso\nFotos e vídeo da festa',
  home_badge: 'A única carretinha parque de 9 metros de Rolim de Moura',
  home_title: 'A diversão vai',
  home_title_accent: 'até você!',
  home_lead: 'Leve a carretinha da Anima Kids Festa para a sua festa. Um playground móvel que chega pronto ao local do evento, com escorregador e muita brincadeira.',
  home_cta: 'Consultar disponibilidade e orçamento',
  home_points: 'Leva menos de 1 minuto\nAtendimento pelo WhatsApp',
  home_ticker: 'Playground de 9 metros\nVai até o local da festa\nAniversários e eventos\nRolim de Moura',
  home_about_title: 'Um parque de diversões sobre rodas',
  home_about_lead: 'A carretinha da Anima Kids Festa leva um playground completo até a sua festa. As crianças brincam juntas e o evento ganha uma atração que ninguém esquece.',
  home_benefits: '9 metros de playground | Escorregador e estrutura para brincar, tudo em uma carretinha parque.\nA diversão vai até você | A carretinha é levada até o local da festa e chega pronta para brincar.\nSem trabalho para os pais | Você recebe os convidados. A atração principal da festa já está garantida.\nAniversários e eventos | Uma atração que vira o centro da festa e rende as melhores fotos.',
  home_gallery_title: 'A Anima Kids Festa nos eventos',
  home_testimonials: '',
  home_steps: 'Conte sobre a festa | Nome, WhatsApp e data. Leva menos de 1 minuto.\nA equipe confere a agenda | Verificamos a disponibilidade da carretinha para a data e o local.\nReceba a proposta e confirme | Com tudo combinado pelo WhatsApp, a data fica reservada para a sua festa.',
  home_faq: 'Posso pedir orçamento sem ter a data definida? | Sim. Marque “Ainda não defini a data” no formulário. Você pode combinar a data com a equipe depois.\nOnde vocês atendem? | Atendemos somente em Rolim de Moura (RO). A carretinha vai até o endereço da festa dentro da cidade.\nO pedido de orçamento já reserva a data? | A reserva é confirmada com a equipe depois da consulta de disponibilidade e da aceitação da proposta.',
  home_final_title: 'Pensou em diversão?',
  home_final_lead: 'Garanta a data da sua festa. Conte quando será o evento para consultar a disponibilidade.',
  play_packages: '15 | 10,00\n30 | 18,00\n60 | 30,00',
  contract_clauses: 'A data fica reservada após o pagamento do sinal.\nO restante deve ser pago até o dia do evento.\nO cliente garante espaço plano e uma tomada 220 V a até 20 metros do local da montagem.\nAs crianças brincam sob supervisão dos monitores e dos responsáveis.\nEm caso de chuva forte ou risco à segurança, o horário pode ser remarcado em comum acordo.\nCancelamento com menos de 7 dias do evento: o sinal não é devolvido.'
};
export type Settings = typeof settingDefaults;
export type SettingKey = keyof Settings;

/** Limite de tamanho e validação de cada configuração. */
const rules: Partial<Record<SettingKey, { max?: number; number?: [number, number]; label: string; url?: boolean; color?: boolean; phone?: boolean; handle?: boolean }>> = {
  proposal_validity_days: { number: [1, 999], label: 'Validade da proposta' },
  goal_events: { number: [0, 999], label: 'Meta de eventos' },
  goal_revenue: { number: [0, 9_999_999], label: 'Meta de faturamento' },
  followup_days: { number: [1, 60], label: 'Dias até o retorno' },
  deposit_percent: { number: [0, 100], label: 'Percentual do sinal' },
  pix_key: { max: 77, label: 'Chave Pix' },
  pix_name: { max: 25, label: 'Nome no Pix' },
  pix_city: { max: 15, label: 'Cidade no Pix' },
  google_review_url: { max: 300, url: true, label: 'Link de avaliação do Google' },
  home_testimonials: { max: 4000, label: 'Depoimentos' },
  brand_short: { max: 24, label: 'Nome curto' },
  brand_tagline: { max: 60, label: 'Frase da marca' },
  brand_color: { max: 7, color: true, label: 'Cor de destaque' },
  brand_ink: { max: 7, color: true, label: 'Cor principal' },
  service_area: { max: 60, label: 'Cidade atendida' },
  business_whatsapp: { max: 20, phone: true, label: 'WhatsApp da empresa' },
  instagram_handle: { max: 40, handle: true, label: 'Instagram' },
  company_name: { max: 120, label: 'Nome da empresa' },
  home_faq: { max: 4000, label: 'Perguntas frequentes' },
  home_badge: { max: 120, label: 'Selo do topo' },
  home_title: { max: 60, label: 'Título' },
  home_title_accent: { max: 60, label: 'Destaque do título' },
  home_cta: { max: 60, label: 'Texto do botão' }
};

// As configurações são lidas em quase toda tela; guardamos por alguns segundos para não ir ao banco toda hora.
let cached: { at: number; value: Settings } | null = null;
export async function getSettings(): Promise<Settings> {
  if (cached && Date.now() - cached.at < 5_000) return cached.value;
  const value = await loadSettings();
  cached = { at: Date.now(), value };
  return value;
}
async function loadSettings(): Promise<Settings> {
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
    if (rule?.color && !/^#[0-9a-f]{6}$/i.test(value)) return `Escolha uma cor válida em "${rule.label}".`;
    let clean = value;
    if (rule?.phone) {
      const digits = value.replace(/\D/g, '');
      clean = digits.length === 10 || digits.length === 11 ? '55' + digits : digits;
      if (clean && !/^55[1-9]\d{9,10}$/.test(clean)) return `Informe em "${rule.label}" o número com DDD, como (69) 99999-0000.`;
    }
    if (rule?.handle) clean = value.replace(/^@/, '').replace(/^https?:\/\/(www\.)?instagram\.com\//i, '').replace(/\/.*$/, '');
    if (rule?.handle && clean && !/^[\w.]{1,30}$/.test(clean)) return `Informe em "${rule.label}" só o nome do perfil, como animakidsfestarm.`;
    // Um preço que não dá para entender viraria "sem cobrança" sem ninguém perceber.
    if (key === 'play_packages') for (const [minutes, price] of pairsOf(value)) {
      if (!/^\d{1,3}$/.test(minutes) || Number(minutes) < 1 || Number(minutes) > 600 || (price && !/^(?:R\$\s*)?\d{1,6}(?:[,.]\d{1,2})?$/.test(price))) return `Nos pacotes do Brincômetro, escreva cada linha como 30 | 18,00 (minutos | preço). Confira: "${[minutes, price].filter(Boolean).join(' | ')}".`;
    }
    changes.push([key, clean]);
  }
  cached = null;
  for (const [key, value] of changes) {
    await db.run('INSERT INTO settings (key,value,updated_at) VALUES (?,?::jsonb,now()) ON CONFLICT (key) DO UPDATE SET value=excluded.value, updated_at=now()', key, JSON.stringify(value));
  }
  cached = null;
  return '';
}

/** Lista "Título | texto" (uma por linha) das configurações da página inicial. */
export const pairsOf = (text: string) => text.split('\n').map(line => line.trim()).filter(Boolean)
  .map(line => { const at = line.indexOf('|'); return at < 0 ? [line, ''] : [line.slice(0, at).trim(), line.slice(at + 1).trim()]; }) as [string, string][];
export const linesOf = (text: string) => text.split('\n').map(line => line.trim()).filter(Boolean);

/** Troca {cliente}, {data} etc. pelos valores. Marcadores sem valor somem. */
export const fillMessage = (template: string, values: Record<string, string>) =>
  template.replace(/\{(\w+)\}/g, (_, key: string) => values[key] ?? '').replace(/\s{2,}/g, ' ').trim();
