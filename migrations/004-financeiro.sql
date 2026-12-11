-- Financeiro: recebimentos (sinal, parcelas) e despesas, por evento ou gerais
CREATE TABLE IF NOT EXISTS finance_entries (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  opportunity_id BIGINT REFERENCES opportunities(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('in', 'out')),
  amount_cents BIGINT NOT NULL CHECK (amount_cents > 0),
  paid_on DATE NOT NULL,
  method TEXT NOT NULL DEFAULT '',
  category TEXT NOT NULL DEFAULT '',
  description TEXT NOT NULL DEFAULT '',
  user_id BIGINT REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS finance_entries_opportunity ON finance_entries (opportunity_id);
CREATE INDEX IF NOT EXISTS finance_entries_paid_on ON finance_entries (paid_on);
ALTER TABLE finance_entries ENABLE ROW LEVEL SECURITY;
INSERT INTO schema_migrations (version) VALUES ('004-financeiro') ON CONFLICT DO NOTHING;
