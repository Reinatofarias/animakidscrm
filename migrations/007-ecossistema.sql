-- Ecossistema (14/12/2026): proposta com aceite e Pix, ficha da equipe, pós-festa,
-- indicação, custo por canal, galeria do site e brincômetro.

-- Proposta com link de aceite: o cliente abre /p/<token> e aceita. Guardamos quando e de qual aparelho.
ALTER TABLE opportunities ADD COLUMN IF NOT EXISTS proposal_token TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS opportunities_proposal_token ON opportunities (proposal_token) WHERE proposal_token IS NOT NULL;
ALTER TABLE opportunities ADD COLUMN IF NOT EXISTS accepted_at TIMESTAMPTZ;
ALTER TABLE opportunities ADD COLUMN IF NOT EXISTS accepted_ip TEXT;
ALTER TABLE opportunities ADD COLUMN IF NOT EXISTS accepted_agent TEXT;

-- Ficha da equipe: horários, monitores e checklist do evento.
ALTER TABLE opportunities ADD COLUMN IF NOT EXISTS start_time TEXT;
ALTER TABLE opportunities ADD COLUMN IF NOT EXISTS setup_time TEXT;
ALTER TABLE opportunities ADD COLUMN IF NOT EXISTS crew TEXT;
ALTER TABLE opportunities ADD COLUMN IF NOT EXISTS checklist JSONB NOT NULL DEFAULT '{}'::jsonb;

-- Pós-festa: quando a equipe já mandou o pedido de avaliação.
ALTER TABLE opportunities ADD COLUMN IF NOT EXISTS after_done_at TIMESTAMPTZ;

-- Indicação: cada cliente tem um código; a oportunidade guarda quem indicou e se o prêmio já foi dado.
ALTER TABLE contacts ADD COLUMN IF NOT EXISTS referral_code TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS contacts_referral_code ON contacts (referral_code) WHERE referral_code IS NOT NULL;
ALTER TABLE opportunities ADD COLUMN IF NOT EXISTS referred_by BIGINT REFERENCES contacts(id) ON DELETE SET NULL;
ALTER TABLE opportunities ADD COLUMN IF NOT EXISTS referral_rewarded_at TIMESTAMPTZ;

-- Custo de cada canal de divulgação (para saber quanto custou cada cliente).
ALTER TABLE links ADD COLUMN IF NOT EXISTS cost_cents BIGINT NOT NULL DEFAULT 0;

-- Fotos da galeria do site (só com autorização de imagem), guardadas no banco.
CREATE TABLE IF NOT EXISTS site_photos (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  caption TEXT NOT NULL DEFAULT '',
  mime TEXT NOT NULL,
  data BYTEA NOT NULL,
  position INT NOT NULL DEFAULT 0,
  created_by BIGINT REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Brincômetro: tempo de cada criança na carretinha, por evento.
CREATE TABLE IF NOT EXISTS play_sessions (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  opportunity_id BIGINT REFERENCES opportunities(id) ON DELETE SET NULL,
  place TEXT NOT NULL DEFAULT '',
  child_name TEXT NOT NULL,
  guardian_name TEXT NOT NULL DEFAULT '',
  guardian_phone TEXT NOT NULL DEFAULT '',
  band TEXT NOT NULL DEFAULT '',
  minutes INT NOT NULL CHECK (minutes BETWEEN 1 AND 600),
  price_cents BIGINT NOT NULL DEFAULT 0,
  started_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  ends_at TIMESTAMPTZ NOT NULL,
  stopped_at TIMESTAMPTZ,
  finance_entry_id BIGINT,
  user_id BIGINT REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS play_sessions_open ON play_sessions (started_at) WHERE stopped_at IS NULL;

-- Acesso só pelo servidor (mesmo padrão das outras tabelas).
ALTER TABLE site_photos ENABLE ROW LEVEL SECURITY;
ALTER TABLE play_sessions ENABLE ROW LEVEL SECURITY;
