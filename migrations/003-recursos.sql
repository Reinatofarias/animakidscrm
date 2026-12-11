-- Ajustes editáveis no CRM (modelo de proposta etc.)
CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value JSONB NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
-- Redefinição de senha por e-mail
CREATE TABLE IF NOT EXISTS password_resets (
  token_hash TEXT PRIMARY KEY,
  user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires BIGINT NOT NULL
);
-- Autorização de uso de imagem (LGPD) e itens da proposta
ALTER TABLE opportunities ADD COLUMN IF NOT EXISTS image_consent BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE opportunities ADD COLUMN IF NOT EXISTS image_consent_at TIMESTAMPTZ;
ALTER TABLE opportunities ADD COLUMN IF NOT EXISTS proposal_notes TEXT;
CREATE INDEX IF NOT EXISTS opportunities_created ON opportunities (created_at);

-- Página de contato pelo WhatsApp: registra o contato no CRM antes de abrir a conversa.
INSERT INTO forms (slug, name, headline, intro, submit_label, success_message, theme, config) VALUES (
  'whatsapp',
  'Contato pelo WhatsApp',
  'Fale com a gente no WhatsApp',
  'Deixe seu nome e WhatsApp para a equipe já saber quem é você. Em seguida, a conversa abre no seu celular.',
  'Abrir conversa no WhatsApp',
  'Abrindo o WhatsApp…',
  'sky',
  '{"labels":{"name":"Seu nome","phone":"Seu WhatsApp com DDD"},"city":{"enabled":false,"required":false,"label":"Cidade do evento"},"date":{"enabled":false,"required":false,"label":"Data do evento"},"type":{"enabled":false,"required":false,"label":"Tipo de evento","options":["Aniversário infantil","Evento escolar","Evento de empresa","Outro"]},"notes":{"enabled":true,"label":"Sobre o que você quer falar?"},"questions":[]}'
) ON CONFLICT (slug) DO NOTHING;

-- Avisos no celular (Web Push): um registro por aparelho, e o que já foi avisado
CREATE TABLE IF NOT EXISTS push_subscriptions (
  id BIGSERIAL PRIMARY KEY,
  user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  endpoint TEXT NOT NULL UNIQUE,
  p256dh TEXT NOT NULL,
  auth TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS push_subscriptions_user ON push_subscriptions (user_id);
CREATE TABLE IF NOT EXISTS push_log (
  key TEXT PRIMARY KEY,
  sent_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE push_subscriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE push_log ENABLE ROW LEVEL SECURITY;
ALTER TABLE settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE password_resets ENABLE ROW LEVEL SECURITY;
INSERT INTO schema_migrations (version) VALUES ('003-recursos') ON CONFLICT DO NOTHING;
