CREATE TABLE IF NOT EXISTS quran_catalog (
  id smallint PRIMARY KEY CHECK (id = 1),
  version text NOT NULL,
  data jsonb NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS shared_reader_state (
  id smallint PRIMARY KEY CHECK (id = 1),
  state jsonb NOT NULL DEFAULT '{}'::jsonb,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS tafsir_cache (
  source_key text NOT NULL,
  surah smallint NOT NULL CHECK (surah BETWEEN 1 AND 114),
  ayah smallint NOT NULL CHECK (ayah > 0),
  result jsonb NOT NULL,
  cached_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (source_key, surah, ayah)
);

CREATE TABLE IF NOT EXISTS external_catalog_cache (
  cache_key text PRIMARY KEY,
  payload jsonb NOT NULL,
  fetched_at timestamptz NOT NULL DEFAULT now()
);
