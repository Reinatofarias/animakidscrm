CREATE TABLE users (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL CHECK(role IN ('admin','attendant'))
);
CREATE TABLE sessions (
  token_hash TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id),
  expires INTEGER NOT NULL
);
CREATE INDEX sessions_expires ON sessions(expires);
CREATE TABLE contacts (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  phone TEXT NOT NULL UNIQUE
);
CREATE TABLE opportunities (
  id INTEGER PRIMARY KEY,
  request_id TEXT NOT NULL UNIQUE,
  contact_id INTEGER NOT NULL REFERENCES contacts(id),
  contact_name TEXT NOT NULL,
  city TEXT NOT NULL,
  event_date TEXT,
  event_type TEXT NOT NULL,
  notes TEXT NOT NULL,
  origin TEXT NOT NULL,
  campaign TEXT NOT NULL,
  stage TEXT NOT NULL DEFAULT 'new' CHECK(stage IN ('new','service','proposal','negotiation','confirmed','lost')),
  owner_id INTEGER REFERENCES users(id),
  proposal_cents INTEGER CHECK(proposal_cents >= 0),
  follow_up TEXT,
  lost_reason TEXT,
  created_at TEXT NOT NULL,
  version INTEGER NOT NULL DEFAULT 0,
  CHECK(stage <> 'confirmed' OR event_date IS NOT NULL),
  CHECK(stage <> 'lost' OR length(trim(lost_reason)) > 0 AND lost_reason IS NOT NULL)
);
CREATE INDEX opportunities_stage_date ON opportunities(stage,event_date);
CREATE TABLE history (
  id INTEGER PRIMARY KEY,
  opportunity_id INTEGER NOT NULL REFERENCES opportunities(id),
  user_id INTEGER REFERENCES users(id),
  kind TEXT NOT NULL,
  detail TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX history_opportunity ON history(opportunity_id,id);
CREATE INDEX history_kind_date ON history(kind,created_at);
