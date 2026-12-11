-- Endereço amigável dos links rastreados: animakidsfesta.com.br/<slug>
ALTER TABLE links ADD COLUMN IF NOT EXISTS slug TEXT;
UPDATE links SET slug = code WHERE slug IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS links_slug_key ON links (slug);
INSERT INTO schema_migrations (version) VALUES ('002-link-slugs');
