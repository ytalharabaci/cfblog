-- Kategori sırası ve görsellerin WebP olmayan kopyası ('jpg' | 'png').
ALTER TABLE terms ADD COLUMN position INTEGER NOT NULL DEFAULT 0;
ALTER TABLE media ADD COLUMN fallback TEXT;
