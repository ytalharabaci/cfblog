-- Zamanlanmış yayın: derlenmiş site, yayına alınmamış bir Worker sürümü olarak bekler.
DROP TABLE pending_bundles;

CREATE TABLE pending_versions (
  id TEXT PRIMARY KEY,
  post_id TEXT NOT NULL REFERENCES posts (id) ON DELETE CASCADE,
  post_version INTEGER NOT NULL,
  publish_at TEXT NOT NULL,
  -- Başka bir bekleyen sürümü de gösterebildiği için yabancı anahtar değildir.
  base_deploy_id TEXT,
  version_id TEXT NOT NULL,
  files_changed INTEGER NOT NULL DEFAULT 0,
  problem TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX pending_versions_due ON pending_versions (publish_at, id);
CREATE INDEX pending_versions_post ON pending_versions (post_id);

CREATE INDEX comments_approved ON comments (post_id, status, approved_at);
-- Derleme, onaylı yorumları kimlik sırasıyla sayfalar.
CREATE INDEX comments_export ON comments (status, id);
CREATE INDEX posts_status_published ON posts (status, published_at);
