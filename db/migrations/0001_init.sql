-- Visitor insight and lead capture schema. Times are Unix epoch milliseconds.

CREATE TABLE leads (
  id INTEGER PRIMARY KEY,
  email TEXT NOT NULL UNIQUE COLLATE NOCASE,
  name TEXT,
  company TEXT,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'confirmed', 'unsubscribed')),
  newsletter INTEGER NOT NULL DEFAULT 0,
  score INTEGER NOT NULL DEFAULT 0,
  hot_alerted INTEGER NOT NULL DEFAULT 0,
  source TEXT,
  medium TEXT,
  campaign TEXT,
  referrer TEXT,
  landing TEXT,
  created_at INTEGER NOT NULL,
  confirmed_at INTEGER,
  last_activity INTEGER,
  updated_at INTEGER
);
CREATE INDEX leads_status ON leads (status);
CREATE INDEX leads_activity ON leads (last_activity);

CREATE TABLE visitors (
  id TEXT PRIMARY KEY,
  first_seen INTEGER NOT NULL,
  last_seen INTEGER NOT NULL,
  sessions INTEGER NOT NULL DEFAULT 1,
  source TEXT,
  medium TEXT,
  campaign TEXT,
  referrer TEXT,
  landing TEXT,
  lead_id INTEGER REFERENCES leads (id) ON DELETE SET NULL
);
CREATE INDEX visitors_lead ON visitors (lead_id);
CREATE INDEX visitors_last_seen ON visitors (last_seen);

CREATE TABLE events (
  id INTEGER PRIMARY KEY,
  visitor_id TEXT,
  lead_id INTEGER,
  type TEXT NOT NULL,
  path TEXT NOT NULL,
  meta TEXT,
  ts INTEGER NOT NULL
);
CREATE INDEX events_ts ON events (ts);
CREATE INDEX events_visitor ON events (visitor_id);
CREATE INDEX events_lead ON events (lead_id);

CREATE TABLE consents (
  id INTEGER PRIMARY KEY,
  lead_id INTEGER NOT NULL REFERENCES leads (id) ON DELETE CASCADE,
  purpose TEXT NOT NULL CHECK (purpose IN ('whitepaper', 'newsletter', 'tracking')),
  granted INTEGER NOT NULL,
  wording_version TEXT NOT NULL,
  page TEXT,
  ts INTEGER NOT NULL
);
CREATE INDEX consents_lead ON consents (lead_id);

CREATE TABLE downloads (
  id INTEGER PRIMARY KEY,
  lead_id INTEGER NOT NULL REFERENCES leads (id) ON DELETE CASCADE,
  whitepaper TEXT NOT NULL,
  requested_at INTEGER NOT NULL,
  sent_at INTEGER,
  count INTEGER NOT NULL DEFAULT 0,
  last_download INTEGER,
  UNIQUE (lead_id, whitepaper)
);

CREATE TABLE rate_limits (
  key TEXT PRIMARY KEY,
  win INTEGER NOT NULL,
  count INTEGER NOT NULL
);
