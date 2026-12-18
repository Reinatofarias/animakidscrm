-- Brincômetro depois dos testes de campo: pacote "Em aberto" (conta para cima até a criança sair).
-- open_ended: o tempo não tem limite; os minutos e o valor são calculados quando a criança sai.
ALTER TABLE play_sessions ADD COLUMN IF NOT EXISTS open_ended BOOLEAN NOT NULL DEFAULT false;
-- Pagamento de cada criança: Pago ou A pagar, com a forma (Pix, Dinheiro, Cartão...). Só o que está pago vai para o Financeiro.
ALTER TABLE play_sessions ADD COLUMN IF NOT EXISTS paid BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE play_sessions ADD COLUMN IF NOT EXISTS payment_method TEXT NOT NULL DEFAULT '';
-- Devolução quando a criança sai antes do tempo contratado (fica registrada; o valor cobrado já desconta).
ALTER TABLE play_sessions ADD COLUMN IF NOT EXISTS refunded_cents BIGINT NOT NULL DEFAULT 0;
-- O que já estava cobrado antes desta versão continua indo para o Financeiro como antes.
UPDATE play_sessions SET paid = true WHERE price_cents > 0;

-- Página /clientes: cópia exata da página da praça (mesmo visual, textos e perguntas), em um link separado
-- para quem já alugou a carretinha. Os cadastros chegam com o nome desta página, separados dos da praça.
INSERT INTO forms (slug, kind, name, headline, intro, submit_label, success_message, theme, config, active)
SELECT 'clientes', kind, 'Clientes que já alugaram', headline, intro, submit_label, success_message, theme, config, active
FROM forms
WHERE slug = 'praca'
  AND NOT EXISTS (SELECT 1 FROM forms WHERE slug = 'clientes')
  AND NOT EXISTS (SELECT 1 FROM links WHERE slug = 'clientes');

INSERT INTO schema_migrations (version) VALUES ('010-brincometro-campo') ON CONFLICT DO NOTHING;
