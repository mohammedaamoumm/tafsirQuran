const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const { Pool } = require("pg");

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  max: Number(process.env.PGPOOL_MAX) || 10,
  connectionTimeoutMillis: 10000,
});
const schemaPath = path.join(__dirname, "db", "schema.sql");
const seedPath = path.join(__dirname, "data", "quran.json");

function assertQuranCatalog(catalog) {
  if (!catalog || !Array.isArray(catalog.surahs) || catalog.surahs.length !== 114 ||
      !Array.isArray(catalog.ayahs) || catalog.ayahs.length !== catalog.meta?.totalAyahs ||
      !catalog.pages || !catalog.hafsPages) {
    throw new Error("بيانات المصحف لا تطابق البنية المتوقعة؛ أُوقف بدء الموقع.");
  }
}

function isDatabaseConfigured() {
  return Boolean(process.env.DATABASE_URL || process.env.PGHOST);
}

async function initializeDatabase() {
  if (!isDatabaseConfigured()) {
    throw new Error("PostgreSQL غير مهيأ. عيّن DATABASE_URL ثم أعد تشغيل الموقع.");
  }

  const seedBuffer = fs.readFileSync(seedPath);
  const seedCatalog = JSON.parse(seedBuffer.toString("utf8"));
  assertQuranCatalog(seedCatalog);
  const seedVersion = crypto.createHash("sha256").update(seedBuffer).digest("hex");
  const schema = fs.readFileSync(schemaPath, "utf8");
  const client = await pool.connect();

  try {
    await client.query("SELECT 1");
    await client.query(schema);
    await client.query("BEGIN");
    await client.query(
      `INSERT INTO quran_catalog (id, version, data)
       VALUES (1, $1, $2::jsonb)
       ON CONFLICT (id) DO UPDATE
       SET version = EXCLUDED.version,
           data = EXCLUDED.data,
           updated_at = now()
       WHERE quran_catalog.version IS DISTINCT FROM EXCLUDED.version`,
      [seedVersion, JSON.stringify(seedCatalog)]
    );
    await client.query(
      "INSERT INTO shared_reader_state (id, state) VALUES (1, '{}'::jsonb) ON CONFLICT (id) DO NOTHING"
    );
    const result = await client.query("SELECT data FROM quran_catalog WHERE id = 1");
    const catalog = result.rows[0]?.data;
    assertQuranCatalog(catalog);
    await client.query("COMMIT");
    return catalog;
  } catch (error) {
    try {
      await client.query("ROLLBACK");
    } catch (rollbackError) {
      console.error("Database initialization rollback failed:", rollbackError.message);
    }
    throw error;
  } finally {
    client.release();
  }
}

module.exports = {
  initializeDatabase,
  isDatabaseConfigured,
  pool,
};
