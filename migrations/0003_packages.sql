-- Yüklenmiş tema ve eklentiler. Dosyaları R2'dedir.
CREATE TABLE packages (
  name TEXT NOT NULL,
  version TEXT NOT NULL,
  manifest_json TEXT NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY (name, version)
) WITHOUT ROWID;
