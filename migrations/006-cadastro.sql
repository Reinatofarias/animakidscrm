-- Reunião de 14/12/2026: cadastro promocional (praça), validação do WhatsApp,
-- consentimento de marketing e avisos de aniversário antecipados.

-- Tipo da página: orçamento (funil de vendas) ou cadastro promocional (base de ofertas).
ALTER TABLE forms ADD COLUMN IF NOT EXISTS kind TEXT NOT NULL DEFAULT 'quote';
DO $$ BEGIN
  ALTER TABLE forms ADD CONSTRAINT forms_kind_check CHECK (kind IN ('quote', 'signup'));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- Responsável: data de nascimento (opcional) e situação do WhatsApp.
ALTER TABLE contacts ADD COLUMN IF NOT EXISTS birth_date DATE;
ALTER TABLE contacts ADD COLUMN IF NOT EXISTS whatsapp_status TEXT NOT NULL DEFAULT 'unverified';
ALTER TABLE contacts ADD COLUMN IF NOT EXISTS whatsapp_code TEXT;
ALTER TABLE contacts ADD COLUMN IF NOT EXISTS whatsapp_checked_at TIMESTAMPTZ;
DO $$ BEGIN
  ALTER TABLE contacts ADD CONSTRAINT contacts_whatsapp_status_check CHECK (whatsapp_status IN ('unverified', 'pending', 'verified', 'failed'));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- Consentimentos registrados (um por envio), com a versão do texto aceito.
CREATE TABLE IF NOT EXISTS consents (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  contact_id BIGINT NOT NULL REFERENCES contacts(id) ON DELETE CASCADE,
  purpose TEXT NOT NULL CHECK (purpose IN ('marketing_whatsapp')),
  text_version TEXT NOT NULL,
  text TEXT NOT NULL,
  form_id BIGINT REFERENCES forms(id) ON DELETE SET NULL,
  opportunity_id BIGINT REFERENCES opportunities(id) ON DELETE SET NULL,
  origin TEXT NOT NULL DEFAULT '',
  campaign JSONB NOT NULL DEFAULT '{}',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  revoked_at TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS consents_contact ON consents (contact_id, purpose);
ALTER TABLE consents ENABLE ROW LEVEL SECURITY;

-- Avisos de aniversário mostrados no painel. A chave única impede aviso repetido.
CREATE TABLE IF NOT EXISTS birthday_alerts (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  key TEXT NOT NULL UNIQUE,
  kind TEXT NOT NULL CHECK (kind IN ('child', 'guardian')),
  contact_id BIGINT NOT NULL REFERENCES contacts(id) ON DELETE CASCADE,
  birthday_id BIGINT REFERENCES birthdays(id) ON DELETE CASCADE,
  person_name TEXT NOT NULL,
  birthday_on DATE NOT NULL,
  lead_days INTEGER NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  pushed_at TIMESTAMPTZ,
  done_at TIMESTAMPTZ,
  done_by BIGINT REFERENCES users(id) ON DELETE SET NULL
);
CREATE INDEX IF NOT EXISTS birthday_alerts_open ON birthday_alerts (birthday_on) WHERE done_at IS NULL;
ALTER TABLE birthday_alerts ENABLE ROW LEVEL SECURITY;

-- Orçamento: a operação atende só Rolim de Moura, então o campo cidade sai das páginas de orçamento.
UPDATE forms SET config = jsonb_set(config, '{city,enabled}', 'false'::jsonb) WHERE kind = 'quote' AND config ? 'city';
UPDATE forms SET intro = replace(intro, 'Conte onde e quando', 'Conte quando') WHERE kind = 'quote';

-- A página da praça vira cadastro promocional.
UPDATE forms SET kind = 'signup',
  headline = 'Cadastre-se e fique por dentro das novidades e ofertas especiais!',
  submit_label = 'QUERO ME CADASTRAR',
  config = config
    || '{"city":{"enabled":false,"required":false,"label":"Cidade do evento"}}'::jsonb
    || '{"date":{"enabled":false,"required":false,"label":"Data do evento"}}'::jsonb
    || '{"type":{"enabled":false,"required":false,"label":"Tipo de evento","options":["Aniversário infantil","Outro"]}}'::jsonb
    || '{"notes":{"enabled":false,"label":"Quer contar mais alguma coisa?"}}'::jsonb
    || '{"birthday":{"enabled":false,"label":"Quer um lembrete no próximo aniversário?"}}'::jsonb
    || '{"labels":{"name":"Nome completo do responsável","phone":"WhatsApp com DDD"}}'::jsonb
    || '{"signup":{"email":{"enabled":true,"label":"E-mail"},"guardian_birth":{"enabled":true,"label":"Sua data de nascimento"},"children_label":"Crianças"}}'::jsonb
    || '{"texts":{"sticker":"Cadastro Anima Kids","card_title":"Faça seu cadastro","card_subtitle":"Leva menos de 2 minutos.","steps_enabled":false,"video_enabled":false}}'::jsonb
  WHERE slug = 'praca';

INSERT INTO schema_migrations (version) VALUES ('006-cadastro') ON CONFLICT DO NOTHING;
