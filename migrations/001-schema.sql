-- Anima Kids Festa · esquema do banco (PostgreSQL / Supabase)
-- Cole no SQL Editor do Supabase e clique em Run, ou aplique com `npm run db:migrate`.

CREATE TABLE schema_migrations (
  version TEXT PRIMARY KEY,
  applied_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE users (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('admin', 'attendant')),
  active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE sessions (
  token_hash TEXT PRIMARY KEY,
  user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires BIGINT NOT NULL
);
CREATE INDEX sessions_expires ON sessions (expires);

CREATE TABLE login_attempts (
  key TEXT PRIMARY KEY,
  count INTEGER NOT NULL,
  until BIGINT NOT NULL
);

CREATE TABLE contacts (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  name TEXT NOT NULL,
  phone TEXT NOT NULL UNIQUE
);

CREATE TABLE forms (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  headline TEXT NOT NULL,
  intro TEXT NOT NULL,
  submit_label TEXT NOT NULL,
  success_message TEXT NOT NULL,
  theme TEXT NOT NULL DEFAULT 'pink' CHECK (theme IN ('pink', 'sky', 'sun', 'purple')),
  config JSONB NOT NULL,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_by BIGINT REFERENCES users(id) ON DELETE SET NULL
);

CREATE TABLE links (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,
  form_id BIGINT REFERENCES forms(id) ON DELETE SET NULL,
  name TEXT NOT NULL,
  channel TEXT NOT NULL,
  utm_source TEXT NOT NULL,
  utm_medium TEXT NOT NULL,
  utm_campaign TEXT NOT NULL,
  utm_content TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE opportunities (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  request_id UUID NOT NULL UNIQUE,
  contact_id BIGINT NOT NULL REFERENCES contacts(id),
  contact_name TEXT NOT NULL,
  city TEXT NOT NULL DEFAULT '',
  event_date DATE,
  event_type TEXT NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT '',
  origin TEXT NOT NULL,
  campaign JSONB NOT NULL DEFAULT '{}',
  answers JSONB NOT NULL DEFAULT '[]',
  form_id BIGINT REFERENCES forms(id) ON DELETE SET NULL,
  link_id BIGINT REFERENCES links(id) ON DELETE SET NULL,
  stage TEXT NOT NULL DEFAULT 'new' CHECK (stage IN ('new', 'service', 'proposal', 'negotiation', 'confirmed', 'lost')),
  owner_id BIGINT REFERENCES users(id) ON DELETE SET NULL,
  proposal_cents BIGINT CHECK (proposal_cents >= 0),
  follow_up DATE,
  lost_reason TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  version INTEGER NOT NULL DEFAULT 0,
  CHECK (stage <> 'confirmed' OR event_date IS NOT NULL),
  CHECK (stage <> 'lost' OR (lost_reason IS NOT NULL AND length(trim(lost_reason)) > 0))
);
CREATE INDEX opportunities_stage_date ON opportunities (stage, event_date);
CREATE INDEX opportunities_created ON opportunities (created_at DESC);
CREATE INDEX opportunities_form ON opportunities (form_id);
CREATE INDEX opportunities_link ON opportunities (link_id);
CREATE INDEX opportunities_contact ON opportunities (contact_id);

CREATE TABLE history (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  opportunity_id BIGINT NOT NULL REFERENCES opportunities(id) ON DELETE CASCADE,
  user_id BIGINT REFERENCES users(id) ON DELETE SET NULL,
  kind TEXT NOT NULL,
  detail TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX history_opportunity ON history (opportunity_id, id);
CREATE INDEX history_kind_date ON history (kind, created_at);

-- Página de captura padrão (/orcamento), editável no CRM.
INSERT INTO forms (slug, name, headline, intro, submit_label, success_message, theme, config) VALUES (
  'orcamento',
  'Orçamento (página padrão)',
  'Garanta a data da sua festa',
  'Leva menos de 1 minuto. Conte onde e quando será o evento e a equipe consulta a disponibilidade da carretinha para você.',
  'Consultar disponibilidade e orçamento',
  'Recebemos seu pedido. A equipe da Anima Kids Festa vai entrar em contato pelo WhatsApp informado.',
  'pink',
  '{"labels":{"name":"Nome do responsável pela festa","phone":"WhatsApp com DDD"},"city":{"enabled":true,"required":true,"label":"Cidade do evento"},"date":{"enabled":true,"required":true,"label":"Data do evento"},"type":{"enabled":true,"required":true,"label":"Tipo de evento","options":["Aniversário infantil","Evento escolar","Evento de empresa","Outro"]},"notes":{"enabled":true,"label":"Quer contar mais alguma coisa?"},"questions":[]}'
);

-- O app acessa o banco só pelo servidor, com a conexão direta do Postgres.
-- Com RLS ligado e sem políticas, a API pública do Supabase (chave anon) não lê nem grava nada.
ALTER TABLE schema_migrations ENABLE ROW LEVEL SECURITY;
ALTER TABLE users ENABLE ROW LEVEL SECURITY;
ALTER TABLE sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE login_attempts ENABLE ROW LEVEL SECURITY;
ALTER TABLE contacts ENABLE ROW LEVEL SECURITY;
ALTER TABLE forms ENABLE ROW LEVEL SECURITY;
ALTER TABLE links ENABLE ROW LEVEL SECURITY;
ALTER TABLE opportunities ENABLE ROW LEVEL SECURITY;
ALTER TABLE history ENABLE ROW LEVEL SECURITY;

INSERT INTO schema_migrations (version) VALUES ('001-schema');
