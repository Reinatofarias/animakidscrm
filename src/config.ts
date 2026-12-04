const env = process.env;
export const config = {
  host: env.HOST || '127.0.0.1',
  port: Number(env.PORT || 3000),
  database: env.DATABASE_PATH || 'data/animakit.sqlite',
  publicUrl: env.PUBLIC_URL ? new URL(env.PUBLIC_URL) : null
};

function asset(value = '') {
  return /^\/media\/[\w.-]+$/.test(value) ? value : '';
}

export const brand = {
  name: 'Anima Kids Festa',
  title: 'Leve a carretinha da Anima Kids Festa para a sua festa',
  description: 'Conte onde e quando será o evento para consultar a disponibilidade e solicitar um orçamento.',
  cta: 'Consultar disponibilidade e orçamento',
  logo: asset(env.BRAND_LOGO),
  mascot: asset(env.BRAND_MASCOT),
  hero: asset(env.BRAND_HERO),
  shareImage: asset(env.BRAND_SHARE_IMAGE) || '/compartilhar.svg',
  whatsapp: /^55[1-9]\d{10}$/.test(env.BUSINESS_WHATSAPP ?? '5569992374437') ? env.BUSINESS_WHATSAPP ?? '5569992374437' : '',
  instagram: 'https://www.instagram.com/animakidsfestarm/',
  privacy: /^https:\/\//i.test(env.PRIVACY_URL || '') ? env.PRIVACY_URL : '',
  gallery: [] as { image: string; caption: string }[],
  testimonials: [] as { quote: string; attribution: string }[],
  faq: [] as { question: string; answer: string }[]
};
