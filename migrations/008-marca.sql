-- Marca configurável (white-label): o logo da empresa fica junto das fotos do site, marcado como "logo".
ALTER TABLE site_photos ADD COLUMN IF NOT EXISTS kind TEXT NOT NULL DEFAULT 'gallery';
CREATE INDEX IF NOT EXISTS site_photos_kind ON site_photos (kind, position);
