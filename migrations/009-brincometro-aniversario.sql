-- Brincômetro: pausa individual e cadastro completado depois (o tempo pode começar antes de o responsável passar os dados).
-- paused_at: quando a contagem foi pausada (NULL = correndo). paused_seconds: total já pausado, descontado do tempo brincado.
ALTER TABLE play_sessions ADD COLUMN IF NOT EXISTS paused_at TIMESTAMPTZ;
ALTER TABLE play_sessions ADD COLUMN IF NOT EXISTS paused_seconds INT NOT NULL DEFAULT 0;
ALTER TABLE play_sessions ALTER COLUMN child_name SET DEFAULT '';

-- Página /aniversario: cópia da página da praça (mesmo visual, textos e perguntas),
-- com a pesquisa de experiência logo abaixo da autorização. A página da praça não muda.
INSERT INTO forms (slug, kind, name, headline, intro, submit_label, success_message, theme, config, active)
SELECT 'aniversario', kind, 'Aniversário (pesquisa)', headline, intro, submit_label, success_message, theme,
  jsonb_set(config, '{questions}', coalesce(config->'questions', '[]'::jsonb) || jsonb_build_array(jsonb_build_object(
    'id', 'aniv0001',
    'label', 'O que você achou da experiência de participar de um aniversário com a carretinha da Anima Kids Festas?',
    'type', 'textarea',
    'options', '[]'::jsonb,
    'required', false,
    'help', '(O que você mais gostou ou teve alguma coisa que você não gostou?)',
    'after_consent', true
  ))), active
FROM forms
WHERE slug = 'praca'
  AND NOT EXISTS (SELECT 1 FROM forms WHERE slug = 'aniversario')
  AND NOT EXISTS (SELECT 1 FROM links WHERE slug = 'aniversario');

INSERT INTO schema_migrations (version) VALUES ('009-brincometro-aniversario') ON CONFLICT DO NOTHING;
