CREATE TABLE forms (
  id INTEGER PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  headline TEXT NOT NULL,
  intro TEXT NOT NULL,
  submit_label TEXT NOT NULL,
  success_message TEXT NOT NULL,
  theme TEXT NOT NULL DEFAULT 'pink' CHECK(theme IN ('pink','sky','sun','purple')),
  config TEXT NOT NULL,
  active INTEGER NOT NULL DEFAULT 1 CHECK(active IN (0,1)),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  updated_by INTEGER REFERENCES users(id)
);
ALTER TABLE opportunities ADD COLUMN form_id INTEGER REFERENCES forms(id);
ALTER TABLE opportunities ADD COLUMN answers TEXT NOT NULL DEFAULT '[]';
CREATE INDEX opportunities_form ON opportunities(form_id);
CREATE TABLE links (
  id INTEGER PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,
  form_id INTEGER REFERENCES forms(id),
  name TEXT NOT NULL,
  channel TEXT NOT NULL,
  utm_source TEXT NOT NULL,
  utm_medium TEXT NOT NULL,
  utm_campaign TEXT NOT NULL,
  utm_content TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
ALTER TABLE opportunities ADD COLUMN link_id INTEGER REFERENCES links(id);
CREATE INDEX opportunities_link ON opportunities(link_id);
