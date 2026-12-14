# PostgreSQL

When PostgreSQL is available, the application loads the structured Quran catalog from PostgreSQL and stores reader state shared by all visitors. The checked-in `data/quran.json` remains a local seed and runtime fallback. Without a database connection, the reader still works from that file and saves preferences in each browser's local storage; this fallback is logged and shown in the UI.

## Configure and run

Install or provision PostgreSQL, create a database named `tafsirquran`, and set `DATABASE_URL` in the environment where Node.js runs. Do not commit credentials.

### Docker Compose (recommended for local use)

Install and start Docker Desktop, then run this from PowerShell in the repository:

```powershell
.\scripts\setup-postgres.ps1
```

The script creates `.env.docker` with a random password if needed, starts the app and PostgreSQL, and waits for `/api/health` to confirm PostgreSQL is active and the Quran catalog has been seeded. The password file is ignored by Git. The app binds to `127.0.0.1:3001` by default, so it can run alongside an existing server on port 3000.

To inspect or stop the services:

```powershell
docker compose --env-file .env.docker ps
docker compose --env-file .env.docker down
```

Open `http://localhost:3001`. The `postgres_data` volume survives `down`; do not use `down -v` unless you explicitly want to delete all PostgreSQL data.

The `postgres` service is private to the Compose network; only the app port is published to the host. The password in `.env.docker` is ignored by Git.

### Existing PostgreSQL server

PowerShell example:

```powershell
$env:DATABASE_URL = "postgresql://USER:PASSWORD@localhost:5432/tafsirquran"
npm run db:init
npm start
```

`.env.example` shows the expected connection-string format. The app does not load it automatically; configure the environment variable in your terminal, service manager, or hosting environment.

On startup, the server verifies the database connection, creates the schema, and seeds or updates the Quran catalog from `data/quran.json`. If PostgreSQL is not configured or cannot be reached, the server explicitly logs local fallback mode and serves the catalog from the local file; tafsir lookups continue from Shamela without the PostgreSQL cache.

## Stored data

- `quran_catalog`: complete structured surah, ayah, page, juz, hizb, and edition-mapping data as JSONB. A SHA-256 version hash updates this seed when the source file changes.
- `shared_reader_state`: one shared JSONB document for reading position, bookmarks, and reader preferences.
- `tafsir_cache`: source-attributed Shamela results, cached for up to 24 hours.
- `external_catalog_cache`: validated IslamHouse tafsir-audio metadata and Golden Quran ayah timings, with source-appropriate expiration.

Page-scan image files remain static assets under `public/pages/` and `public/pages-madani/`; audio recordings remain at their attributed providers and are streamed on demand. The database stores their metadata or timing data, not roughly 187 MB of image/audio binaries.

The first browser to visit an empty shared-state database can migrate its existing `localStorage` reader settings and bookmarks. In database mode, PostgreSQL is the source of truth and preferences are shared with every visitor; in local fallback mode, preferences remain browser-specific. Neither mode provides accounts or private per-user server storage.

## API

- `GET /api/reader-state` returns the shared reader-state object.
- `POST /api/reader-state` accepts `{ "updates": { "<known-setting-key>": "<string-value>" } }`; keys and values are validated before the JSONB update.
- `GET /api/health` reports `storage: "postgresql"` or `storage: "local"` so deployments can identify fallback mode.
- `GET /data/quran.json` serves the PostgreSQL catalog when connected, otherwise the local seed file.

The schema is in `db/schema.sql`. `npm run db:init` can be used to verify the connection and initialize the schema before launching the server.
