// Configuração inicial da página de captura padrão (/orcamento). Pode ser editada no CRM.
export const defaultFormConfig = {
  labels: { name: 'Nome do responsável pela festa', phone: 'WhatsApp com DDD' },
  city: { enabled: true, required: true, label: 'Cidade do evento' },
  date: { enabled: true, required: true, label: 'Data do evento' },
  type: { enabled: true, required: true, label: 'Tipo de evento', options: ['Aniversário infantil', 'Evento escolar', 'Evento de empresa', 'Outro'] },
  notes: { enabled: true, label: 'Quer contar mais alguma coisa?' },
  questions: [] as unknown[]
};
export const defaultForm = {
  slug: 'orcamento',
  name: 'Orçamento (página padrão)',
  headline: 'Garanta a data da sua festa',
  intro: 'Leva menos de 1 minuto. Conte onde e quando será o evento e a equipe consulta a disponibilidade da carretinha para você.',
  submit_label: 'Consultar disponibilidade e orçamento',
  success_message: 'Recebemos seu pedido. A equipe da Anima Kids Festa vai entrar em contato pelo WhatsApp informado.',
  theme: 'pink'
};
