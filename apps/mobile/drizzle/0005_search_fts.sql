-- Tam metin arama (Faz 7.8, ADR-004). FTS5 tablosu Drizzle şemasında yok: drizzle-kit sanal
-- tabloları tanımıyor. `body` Türkçe kurallarla katlanmış metin (`foldTr`), `raw` gösterilecek asıl
-- metin. Dizin JS'ten oturum oturum tazelenir (`features/search`); `search_meta.sig` oturumun
-- içerik imzasıdır, değişince o oturumun satırları yeniden yazılır.
CREATE VIRTUAL TABLE `search_fts` USING fts5(
  `body`,
  `raw` UNINDEXED,
  `kind` UNINDEXED,
  `ref` UNINDEXED,
  `session_id` UNINDEXED,
  `at_ms` UNINDEXED,
  tokenize = 'unicode61 remove_diacritics 0'
);
--> statement-breakpoint
CREATE TABLE `search_meta` (
  `session_id` text PRIMARY KEY NOT NULL,
  `sig` text NOT NULL
);
