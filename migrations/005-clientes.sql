-- Clientes: dados extras do contato e aniversários (para lembrar a próxima festa)
ALTER TABLE contacts ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ NOT NULL DEFAULT now();
ALTER TABLE contacts ADD COLUMN IF NOT EXISTS email TEXT NOT NULL DEFAULT '';
ALTER TABLE contacts ADD COLUMN IF NOT EXISTS notes TEXT NOT NULL DEFAULT '';

-- Só o primeiro nome e a data, guardados com a autorização do responsável (LGPD art. 14).
CREATE TABLE IF NOT EXISTS birthdays (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  contact_id BIGINT NOT NULL REFERENCES contacts(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  birth_date DATE NOT NULL,
  opportunity_id BIGINT REFERENCES opportunities(id) ON DELETE SET NULL,
  consent_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS birthdays_unique ON birthdays (contact_id, lower(name), birth_date);
ALTER TABLE birthdays ENABLE ROW LEVEL SECURITY;

-- Liga a pergunta de aniversário na página de orçamento (opcional para o cliente).
UPDATE forms SET config = config || '{"birthday":{"enabled":true,"label":"Quer um lembrete no próximo aniversário?"}}'::jsonb
  WHERE slug = 'orcamento' AND NOT config ? 'birthday';
UPDATE forms SET config = config || '{"birthday":{"enabled":false,"label":"Quer um lembrete no próximo aniversário?"}}'::jsonb
  WHERE NOT config ? 'birthday';

INSERT INTO schema_migrations (version) VALUES ('005-clientes') ON CONFLICT DO NOTHING;
