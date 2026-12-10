-- Tarihler UTC ISO 8601 metnidir; mantıksal değerler 0/1'dir.

CREATE TABLE IF NOT EXISTS site_settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE media (
  id TEXT PRIMARY KEY,
  r2_base_key TEXT NOT NULL UNIQUE,
  mime TEXT NOT NULL,
  width INTEGER,
  height INTEGER,
  variants_json TEXT NOT NULL DEFAULT '[]',
  alt TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL
);
CREATE INDEX media_created ON media (created_at);

CREATE TABLE posts (
  id TEXT PRIMARY KEY,
  type TEXT NOT NULL CHECK (type IN ('post', 'page')),
  slug TEXT NOT NULL,
  title TEXT NOT NULL,
  excerpt TEXT NOT NULL DEFAULT '',
  content_md TEXT NOT NULL DEFAULT '',
  cover_media_id TEXT REFERENCES media (id) ON DELETE SET NULL,
  status TEXT NOT NULL CHECK (status IN ('draft', 'scheduled', 'published', 'trashed')),
  published_at TEXT,
  updated_at TEXT NOT NULL,
  version INTEGER NOT NULL CHECK (version > 0),
  comments_enabled INTEGER CHECK (comments_enabled IN (0, 1)),
  likes_enabled INTEGER CHECK (likes_enabled IN (0, 1)),
  meta_json TEXT NOT NULL DEFAULT '{}',
  UNIQUE (type, slug),
  CHECK (status NOT IN ('scheduled', 'published') OR published_at IS NOT NULL)
);
CREATE INDEX posts_updated ON posts (updated_at, id);
-- Derleme, yayındaki yazıları kimlik sırasıyla sayfalar.
CREATE INDEX posts_status ON posts (status, id);
CREATE INDEX posts_status_updated ON posts (status, updated_at, id);
CREATE INDEX posts_type_updated ON posts (type, updated_at, id);
CREATE INDEX posts_type_status_updated ON posts (type, status, updated_at, id);

CREATE TABLE post_revisions (
  id TEXT PRIMARY KEY,
  post_id TEXT NOT NULL REFERENCES posts (id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  content_md TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX post_revisions_post ON post_revisions (post_id, created_at);

CREATE TABLE terms (
  id TEXT PRIMARY KEY,
  taxonomy TEXT NOT NULL CHECK (taxonomy IN ('category', 'tag')),
  slug TEXT NOT NULL,
  name TEXT NOT NULL,
  parent_id TEXT REFERENCES terms (id) ON DELETE SET NULL,
  description TEXT NOT NULL DEFAULT '',
  UNIQUE (taxonomy, slug)
);

CREATE TABLE post_terms (
  post_id TEXT NOT NULL REFERENCES posts (id) ON DELETE CASCADE,
  term_id TEXT NOT NULL REFERENCES terms (id) ON DELETE CASCADE,
  PRIMARY KEY (post_id, term_id)
) WITHOUT ROWID;
CREATE INDEX post_terms_term ON post_terms (term_id);

CREATE TABLE post_stats (
  post_id TEXT PRIMARY KEY REFERENCES posts (id) ON DELETE CASCADE,
  likes INTEGER NOT NULL DEFAULT 0,
  comments_approved INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE comments (
  id TEXT PRIMARY KEY,
  post_id TEXT NOT NULL REFERENCES posts (id) ON DELETE CASCADE,
  parent_id TEXT REFERENCES comments (id) ON DELETE CASCADE,
  author_name TEXT NOT NULL,
  author_email TEXT,
  content_text TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('pending', 'approved', 'spam', 'trashed')),
  ip_hash TEXT NOT NULL,
  edit_key_hash TEXT NOT NULL,
  created_at TEXT NOT NULL,
  approved_at TEXT
);
CREATE INDEX comments_post ON comments (post_id, status, created_at);
CREATE INDEX comments_status ON comments (status, created_at);
CREATE INDEX comments_ip ON comments (ip_hash, created_at);
CREATE INDEX comments_parent ON comments (parent_id);

CREATE TABLE likes (
  post_id TEXT NOT NULL REFERENCES posts (id) ON DELETE CASCADE,
  visitor_hash TEXT NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY (post_id, visitor_hash)
) WITHOUT ROWID;

CREATE TABLE redirects (
  from_path TEXT PRIMARY KEY,
  to_path TEXT NOT NULL,
  code INTEGER NOT NULL CHECK (code IN (301, 302))
);
CREATE INDEX redirects_to ON redirects (to_path);

CREATE TABLE deploys (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL CHECK (kind IN ('publish', 'rebuild', 'scheduled', 'theme')),
  status TEXT NOT NULL CHECK (status IN ('running', 'success', 'failed')),
  files_changed INTEGER NOT NULL DEFAULT 0,
  started_at TEXT NOT NULL,
  finished_at TEXT,
  error TEXT
);
CREATE INDEX deploys_finished ON deploys (status, finished_at);
CREATE INDEX deploys_started ON deploys (status, started_at);

CREATE TABLE pending_bundles (
  id TEXT PRIMARY KEY,
  post_id TEXT NOT NULL REFERENCES posts (id) ON DELETE CASCADE,
  publish_at TEXT NOT NULL,
  r2_prefix TEXT NOT NULL,
  base_deploy_id TEXT REFERENCES deploys (id) ON DELETE SET NULL
);
CREATE INDEX pending_bundles_due ON pending_bundles (publish_at);

CREATE TABLE webhooks (
  id TEXT PRIMARY KEY,
  event TEXT NOT NULL,
  url TEXT NOT NULL,
  secret TEXT NOT NULL,
  active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1))
);
CREATE INDEX webhooks_event ON webhooks (event, active);
