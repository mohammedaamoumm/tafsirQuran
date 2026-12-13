# PostgreSQL

The application stores its structured Quran catalog and shared reader data in PostgreSQL. All visitors to this server use the same reading position, bookmarks, edition, reciter, theme, number style, and reading-size settings; there are no per-user accounts.

## Configure and run

Install or provision PostgreSQL, create a database named `tafsirquran`, and set `DATABASE_URL` in the environment where Node.js runs. Do not commit credentials.

### Docker Compose (recommended for local use)

Install Docker Desktop, copy `.env.docker.example` to `.env.docker`, and replace `POSTGRES_PASSWORD` with a long random hexadecimal value. The compose file keeps PostgreSQL data in the persistent `postgres_data` volume and binds the app to `127.0.0.1:3001` by default, so it can run alongside an existing server on port 3000.

PowerShell:

```powershell
Copy-Item .env.docker.example .env.docker
$env:POSTGRES_PASSWORD = (node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))")
$dockerEnv = Get-Content .env.docker -Raw
$dockerEnv.Replace('replace-with-a-long-random-hex-password', $env:POSTGRES_PASSWORD) | Set-Content .env.docker -Encoding ascii -NoNewline
docker compose --env-file .env.docker up --build -d
docker compose --env-file .env.docker ps
```

Open `http://localhost:3001`. The app waits for PostgreSQL's health check, then creates the schema and seeds the catalog. Check app readiness at `/api/health`. To stop the containers while preserving database data, run:

```powershell
docker compose --env-file .env.docker down
```

The database volume is intentionally retained by `down`; do not use `down -v` unless you explicitly want to delete all PostgreSQL data.

The `postgres` service is private to the Compose network; only the app port is published to the host. The password in `.env.docker` is ignored by Git.

### Existing PostgreSQL server

PowerShell example:

```powershell
$env:DATABASE_URL = "postgresql://USER:PASSWORD@localhost:5432/tafsirquran"
npm run db:init
npm start
```

`.env.example` shows the expected connection-string format. The app does not load it automatically; configure the environment variable in your terminal, service manager, or hosting environment.

On startup, the server verifies the database connection, creates the schema, and seeds or updates the Quran catalog from `data/quran.json`. Startup fails with a clear error if PostgreSQL is not configured or cannot be reached; it does not silently fall back to browser-only storage.

## Stored data

- `quran_catalog`: complete structured surah, ayah, page, juz, hizb, and edition-mapping data as JSONB. A SHA-256 version hash updates this seed when the source file changes.
- `shared_reader_state`: one shared JSONB document for reading position, bookmarks, and reader preferences.
- `tafsir_cache`: source-attributed Shamela results, cached for up to 24 hours.
- `external_catalog_cache`: validated IslamHouse tafsir-audio metadata and Golden Quran ayah timings, with source-appropriate expiration.

Page-scan image files remain static assets under `public/pages/` and `public/pages-madani/`; audio recordings remain at their attributed providers and are streamed on demand. The database stores their metadata or timing data, not roughly 187 MB of image/audio binaries.

The first browser to visit an empty shared-state database can migrate its existing `localStorage` reader settings and bookmarks. After that, PostgreSQL is the source of truth; these settings are shared with every visitor and should not be used for private or account-specific data.

## API

- `GET /api/reader-state` returns the shared reader-state object.
- `POST /api/reader-state` accepts `{ "updates": { "<known-setting-key>": "<string-value>" } }`; keys and values are validated before the JSONB update.
- `GET /api/health` checks that the app can reach PostgreSQL.
- `GET /data/quran.json` serves the database-loaded catalog to the reader.

The schema is in `db/schema.sql`. `npm run db:init` can be used to verify the connection and initialize the schema before launching the server.
