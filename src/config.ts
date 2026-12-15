const env = process.env;
const emblem = '/media/mascote-carretinha-640.webp';
const emblemSmall = '/media/mascote-carretinha-128.webp';
export const config = {
  host: env.HOST || '127.0.0.1',
  port: Number(env.PORT || 3000),
  publicUrl: env.PUBLIC_URL ? new URL(env.PUBLIC_URL) : null
};

function asset(value = '') {
  return /^\/media\/[\w.-]+$/.test(value) ? value : '';
}

/**
 * Marca da empresa. Os valores abaixo são o padrão; cada empresa troca nome, logo, cores, cidade e contatos
 * em CRM > Configurações > Empresa e marca (src/brand.ts aplica a cada acesso).
 */
export const brand = {
  name: 'Anima Kids Festa',
  short: 'Anima Kids',
  tagline: 'A diversão vai até você!',
  color: '#EC035B',
  ink: '#152169',
  instagramHandle: 'animakidsfestarm',
  defaultLogo: asset(env.BRAND_LOGO || emblemSmall),
  customLogo: null as null | { mime: string; data: Buffer; id: string },
  title: 'Leve a carretinha da Anima Kids Festa para a sua festa',
  description: 'Conte quando será o evento para consultar a disponibilidade e solicitar um orçamento.',
  cta: 'Consultar disponibilidade e orçamento',
  /** A carretinha atende só nesta cidade. Aparece no site, nas páginas de captura, na agenda e na proposta. */
  serviceArea: 'Rolim de Moura (RO)',
  logo: asset(env.BRAND_LOGO || emblemSmall),
  mascot: asset(env.BRAND_MASCOT || emblem),
  hero: asset(env.BRAND_HERO),
  shareImage: asset(env.BRAND_SHARE_IMAGE) || '/compartilhar.svg',
  whatsapp: /^55[1-9]\d{10}$/.test(env.BUSINESS_WHATSAPP ?? '5569992374437') ? env.BUSINESS_WHATSAPP ?? '5569992374437' : '',
  instagram: 'https://www.instagram.com/animakidsfestarm/',
  privacy: /^https:\/\//i.test(env.PRIVACY_URL || '') ? env.PRIVACY_URL : '',
  gallery: [] as { image: string; caption: string }[],
  testimonials: [] as { quote: string; attribution: string }[],
  faq: [
    { question: 'Posso pedir orçamento sem ter a data definida?', answer: 'Sim. Marque “Ainda não defini a data” no formulário. Você pode combinar a data com a equipe depois.' },
    { question: 'Onde vocês atendem?', answer: 'Atendemos somente em Rolim de Moura (RO). A carretinha vai até o endereço da festa dentro da cidade.' },
    { question: 'O pedido de orçamento já reserva a data?', answer: 'A reserva é confirmada com a equipe depois da consulta de disponibilidade e da aceitação da proposta.' }
  ]
};
