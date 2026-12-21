const express = require("express");
const { diacritizeArabic: diacritizeArabicShared, applyPronunciationCorrections, diacriticsRatio } = require("./lib/arabic-diacritize.cjs");
const fs = require("node:fs");
const path = require("node:path");
const { Readable } = require("node:stream");
const { pipeline } = require("node:stream/promises");
const { initializeDatabase, isDatabaseConfigured, pool } = require("./database");

const app = express();
const port = Number(process.env.PORT) || 3000;
const publicDir = path.join(__dirname, "public");
const localQuran = JSON.parse(fs.readFileSync(path.join(__dirname, "data", "quran.json"), "utf8"));
let quranSimple = {};
try {
  quranSimple = JSON.parse(
    fs.readFileSync(path.join(__dirname, "data", "quran-simple.json"), "utf8")
  );
} catch (error) {
  console.warn("Simple Quran matching text unavailable:", error.message);
}
let quran = localQuran;
let ayahsByKey = new Map(quran.ayahs.map((ayah) => [`${ayah.s}:${ayah.a}`, ayah]));
let databaseReady = false;

const tafsirBooks = {
  "ibn-kathir": {
    id: 8473,
    title: "تفسير ابن كثير",
    author: "إسماعيل بن عمر بن كثير",
  },
  tabari: {
    id: 7798,
    title: "جامع البيان عن تأويل آي القرآن",
    author: "محمد بن جرير الطبري",
  },
  saadi: {
    id: 42,
    title: "تيسير الكريم الرحمن",
    author: "عبد الرحمن بن ناصر السعدي",
  },
};
const bookOrder = Object.keys(tafsirBooks);
const tafsirVoice = "ar-SA-HamedNeural";
const goldenQuranBase = "https://goldenquran.org";
const goldenQuranReciterId = 91;
const islamHouseApiBase = "https://api3.islamhouse.com/v3";
const islamHousePublicApiKey = "paV29H2gm56kvLPy";
const islamHouseTafsirAuthorId = 2827792;
const timingCache = new Map();
let goldenQuranCookiesPromise = null;
let islamHouseTafsirAudioCatalog = null;
let islamHouseTafsirAudioCatalogExpiresAt = 0;
let islamHouseTafsirAudioCatalogPending = null;

app.use(express.static(publicDir));
app.use("/pages", express.static(path.join(publicDir, "pages"), {
  maxAge: "7d",
  immutable: true,
}));
app.get("/data/quran.json", (_request, response) => {
  response.set("X-Quran-Storage", databaseReady ? "postgresql" : "local");
  response.json(quran);
});
app.get("/data/quran-simple.json", (_request, response) => {
  response.set("Cache-Control", "public, max-age=86400");
  response.json(quranSimple);
});

app.get("/api/health", async (_request, response) => {
  if (!databaseReady) {
    response.json({ status: "degraded", storage: "local" });
    return;
  }
  try {
    await pool.query("SELECT 1");
    response.json({ status: "ok", storage: "postgresql" });
  } catch (error) {
    console.error("Application health check failed:", error.message);
    useLocalCatalog(error);
    response.json({ status: "degraded", storage: "local" });
  }
});

function useLocalCatalog(error) {
  if (error) {
    console.error("PostgreSQL unavailable; switching to the local Quran catalog:", error.message);
  }
  databaseReady = false;
  quran = localQuran;
  ayahsByKey = new Map(quran.ayahs.map((ayah) => [`${ayah.s}:${ayah.a}`, ayah]));
}

const readerStateKeys = new Set([
  "tafsir-quran:last-page",
  "tafsir-quran:last-ayah",
  "tafsir-quran:bookmarks",
  "tafsir-quran:theme",
  "tafsir-quran:reading-scale",
  "tafsir-quran:number-style",
  "tafsir-quran:mushaf-edition",
  "tafsir-quran:reciter",
]);

function isValidAyahReference(value) {
  const match = /^(?:(warsh|hafs):)?(\d{1,3}):(\d{1,3})$/.exec(value);
  if (!match) return false;
  const surah = quran.surahs.find((item) => item.n === Number(match[2]));
  if (!surah) return false;
  const maxAyahs = match[1] === "hafs"
    ? surah.ayahsHafs
    : match[1] === "warsh"
      ? surah.ayahsWarsh
      : Math.max(surah.ayahsHafs, surah.ayahsWarsh);
  return Number(match[3]) >= 1 && Number(match[3]) <= maxAyahs;
}

function isValidBookmark(bookmark) {
  if (!bookmark || typeof bookmark !== "object" || Array.isArray(bookmark) ||
      !Number.isInteger(bookmark.page) || bookmark.page < 1 || bookmark.page > 640) {
    return false;
  }
  const noAyah = bookmark.s === null && bookmark.a === null;
  const hasAyah = Number.isInteger(bookmark.s) && Number.isInteger(bookmark.a) &&
    isValidAyahReference(`warsh:${bookmark.s}:${bookmark.a}`);
  const hasHafs = bookmark.hafs === null ||
    (typeof bookmark.hafs === "string" && isValidAyahReference(`hafs:${bookmark.hafs}`));
  return (noAyah || hasAyah) && hasHafs;
}

function validateReaderStateUpdates(updates) {
  if (!updates || typeof updates !== "object" || Array.isArray(updates)) {
    return "صيغة بيانات القراءة غير صحيحة.";
  }
  const keys = Object.keys(updates);
  if (!keys.length || keys.some((key) => !readerStateKeys.has(key))) {
    return "تتضمن بيانات القراءة مفتاحًا غير مسموح.";
  }

  for (const [key, value] of Object.entries(updates)) {
    if (typeof value !== "string" || value.length > 1000000) {
      return "قيمة بيانات القراءة غير صحيحة أو كبيرة جدًا.";
    }
    if (key === "tafsir-quran:last-page" &&
        (!/^\d+$/.test(value) || Number(value) < 1 || Number(value) > 640)) {
      return "رقم صفحة القراءة غير صحيح.";
    }
    if (key === "tafsir-quran:last-ayah" && !isValidAyahReference(value)) {
      return "مرجع الآية المحفوظ غير صحيح.";
    }
    if (key === "tafsir-quran:bookmarks") {
      let bookmarks;
      try {
        bookmarks = JSON.parse(value);
      } catch {
        return "صيغة العلامات المرجعية غير صحيحة.";
      }
      if (!Array.isArray(bookmarks) || bookmarks.length > 7000 ||
          !bookmarks.every(isValidBookmark)) {
        return "تتضمن العلامات المرجعية موضعًا غير صحيح.";
      }
    }
    if (key === "tafsir-quran:theme" && !["light", "dark"].includes(value)) {
      return "اختيار المظهر غير صحيح.";
    }
    if (key === "tafsir-quran:reading-scale" &&
        (!/^(?:\d+(?:\.\d+)?|\.\d+)$/.test(value) ||
          Number(value) < 0.85 || Number(value) > 1.6)) {
      return "حجم القراءة غير صحيح.";
    }
    if (key === "tafsir-quran:number-style" &&
        !["arabic-indic", "western"].includes(value)) {
      return "طريقة عرض الأرقام غير صحيحة.";
    }
    if (key === "tafsir-quran:mushaf-edition" &&
        !["maghribi-warsh", "madani-hafs"].includes(value)) {
      return "طبعة المصحف غير صحيحة.";
    }
    if (key === "tafsir-quran:reciter" &&
        !["alafasy-hafs", "alkouchi-warsh"].includes(value)) {
      return "اختيار القارئ غير صحيح.";
    }
  }
  return null;
}

app.get("/api/reader-state", async (_request, response) => {
  if (!databaseReady) {
    response.json({ state: {}, storage: "browser" });
    return;
  }
  try {
    const result = await pool.query("SELECT state FROM shared_reader_state WHERE id = 1");
    response.json({ state: result.rows[0]?.state || {}, storage: "postgresql" });
  } catch (error) {
    console.error("Shared reader state query failed:", error.message);
    useLocalCatalog(error);
    response.json({ state: {}, storage: "browser" });
  }
});

app.post("/api/reader-state", express.json({ limit: "2mb" }), async (request, response) => {
  if (!databaseReady) {
    response.status(503).json({
      storage: "browser",
      error: "PostgreSQL غير متاح؛ استخدم التخزين المحلي في المتصفح.",
    });
    return;
  }
  const updates = request.body?.updates;
  const validationError = validateReaderStateUpdates(updates);
  if (validationError) {
    response.status(400).json({ error: validationError });
    return;
  }
  try {
    const result = await pool.query(
      `UPDATE shared_reader_state
       SET state = state || $1::jsonb, updated_at = now()
       WHERE id = 1
       RETURNING state`,
      [JSON.stringify(updates)]
    );
    if (!result.rowCount) throw new Error("Shared reader state row is missing.");
    response.json({ state: result.rows[0].state });
  } catch (error) {
    console.error("Shared reader state update failed:", error.message);
    useLocalCatalog(error);
    response.status(503).json({
      storage: "browser",
      error: "PostgreSQL غير متاح؛ استخدم التخزين المحلي في المتصفح.",
    });
  }
});

async function getPersistentCache(cacheKey, maxAgeMs) {
  if (!databaseReady) return null;
  try {
    const result = await pool.query(
      `SELECT payload FROM external_catalog_cache
       WHERE cache_key = $1
         AND fetched_at > now() - ($2::double precision * interval '1 millisecond')`,
      [cacheKey, maxAgeMs]
    );
    return result.rows[0]?.payload || null;
  } catch (error) {
    useLocalCatalog(error);
    return null;
  }
}

async function savePersistentCache(cacheKey, payload) {
  if (!databaseReady) return;
  try {
    await pool.query(
      `INSERT INTO external_catalog_cache (cache_key, payload, fetched_at)
       VALUES ($1, $2::jsonb, now())
       ON CONFLICT (cache_key) DO UPDATE
       SET payload = EXCLUDED.payload, fetched_at = EXCLUDED.fetched_at`,
      [cacheKey, JSON.stringify(payload)]
    );
  } catch (error) {
    useLocalCatalog(error);
  }
}

function normalizeArabic(value) {
  // Normalize before folding so an alif followed by a combining maddah is
  // handled consistently with the forms already present in Shamela text.
  return String(value || "")
    .normalize("NFKC")
    // In Uthmani script the long alif in صلاة/زكاة/حياة/ربا is drawn over a
    // waw. Replace that combination with a plain alif, while leaving plural
    // forms such as صلوات intact.
    .replace(/\u0648\u0670(?=\u0629|\u0627|\u0653?\u0627)/g, "\u0627")
    .replace(/\u0670/g, "\u0627")
    .replace(/[\u0622\u0623\u0625\u0671]/g, "\u0627")
    .replace(/[\u0640\u064B-\u065F\u06D6-\u06ED]/g, "")
    // Uthmani often writes a standalone hamza before a carrier alif
    // (e.g. وءامنوا), while modern imla'i text writes وآمنوا.
    .replace(/\u0621(?=\p{L})/gu, "\u0627")
    .replace(/اا/g, "\u0627")
    .replace(/\u0649/g, "\u064A")
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function parseArabicNumber(value) {
  const ascii = value
    .replace(/[٠-٩]/g, (digit) => String("٠١٢٣٤٥٦٧٨٩".indexOf(digit)))
    .replace(/[۰-۹]/g, (digit) => String("۰۱۲۳۴۵۶۷۸۹".indexOf(digit)));
  return Number(ascii);
}

function isIslamHouseAudioUrl(value) {
  try {
    const url = new URL(value);
    return url.protocol === "https:" &&
      url.hostname === "d1.islamhouse.com" &&
      url.pathname.startsWith("/data/ar/ih_sounds/") &&
      url.pathname.toLowerCase().endsWith(".mp3");
  } catch {
    return false;
  }
}

function matchSurahs(normalizedText, normalizedSurahs) {
  return normalizedSurahs.filter((surah) =>
    normalizedText.includes(surah.normalizedName)
  );
}

function normalizeArabicForMatch(value) {
  // Matching key that ignores orthographic differences in long alif
  // (e.g. إله vs إلٰه, الصلاة vs الصلوٰة). Used only for comparison, never
  // for Shamela search queries.
  return normalizeArabic(value)
    .replace(/\u0627/g, "")
    .replace(/[\u0624\u0626]/g, "\u0621")
    .replace(/\u0629/g, "\u0647")
    .replace(/\s+/g, " ")
    .trim();
}

function matchNamedSurahPair(normalizedText, normalizedSurahs) {
  const pair = normalizedText.match(/سورتي\s+(\S+)\s+و(\S+)/);
  if (!pair) return [];
  const names = [normalizeArabic(pair[1]), normalizeArabic(pair[2])];
  return normalizedSurahs.filter((surah) => {
    const bareName = surah.normalizedName.replace(/^سورة\s+/, "");
    return names.includes(bareName);
  });
}

function parseIslamHouseTafsirAudioItems(items) {
  const tafsirTitle = normalizeArabic("تفسير ابن كثير");
  const normalizedSurahs = quran.surahs
    .map((surah) => ({
      ...surah,
      normalizedName: normalizeArabic(`سورة ${surah.name}`),
    }))
    .sort((first, second) => second.normalizedName.length - first.normalizedName.length);
  const segments = [];

  for (const item of items) {
    if (!normalizeArabic(item.title || "").includes(tafsirTitle)) continue;
    for (const attachment of item.attachments || []) {
      if (attachment.extension_type?.toUpperCase() !== "MP3" ||
          !isIslamHouseAudioUrl(attachment.url)) continue;

      const description = String(attachment.description || "");
      const normalizedDescription = normalizeArabic(description);
      let descriptionSurahs = matchSurahs(
        normalizedDescription.replace(/سورتي/g, "سورة"),
        normalizedSurahs
      );
      if (descriptionSurahs.length < 2) {
        const pairSurahs = matchNamedSurahPair(normalizedDescription, normalizedSurahs);
        if (pairSurahs.length > descriptionSurahs.length) descriptionSurahs = pairSurahs;
      }
      let matchingSurahs = descriptionSurahs;
      if (!matchingSurahs.length) {
        const normalizedTitle = normalizeArabic(item.title || "").replace(/سورتي/g, "سورة");
        matchingSurahs = matchSurahs(normalizedTitle, normalizedSurahs);
      }
      if (!matchingSurahs.length) continue;

      // Descriptions look like "تفسير سورة البقرة [ 05 ] الآيات [ 106 - 110 ]",
      // "الآيات [ 68 إلى آخر السورة ]" or "الآية [ 228 ]".
      const range = description.match(
        /[\[({]\s*([\d٠-٩۰-۹]+)\s*(?:[-–—]|إلى|الى)\s*([\d٠-٩۰-۹]+|آخر\s+السورة)\s*[\])}]/
      );
      const singleAyah = range ? null : description.match(
        /الآي[ةه]\s*[\[({]\s*([\d٠-٩۰-۹]+)\s*[\])}]/
      );

      let start;
      let end;
      if (range) {
        start = parseArabicNumber(range[1]);
        end = /آخر\s+السورة/.test(range[2])
          ? null
          : parseArabicNumber(range[2]);
      } else if (singleAyah) {
        start = parseArabicNumber(singleAyah[1]);
        end = start;
      } else {
        // A file that covers whole surahs and names them without ayah numbers,
        // e.g. "تفسير سورة الانشقاق" or "تفسير سورتي الهمزة والفيل".
        const wholeSurahs = descriptionSurahs.length
          ? descriptionSurahs
          : (matchingSurahs.length === 1 ? matchingSurahs : []);
        if (!wholeSurahs.length) continue;
        matchingSurahs = wholeSurahs;
        start = 1;
        end = null;
      }
      if (!Number.isInteger(start) || start < 1) continue;

      // A multi-surah file with an ayah range is only attributed when it
      // starts at the first ayah, so every named surah gets its part.
      if (matchingSurahs.length > 1 && range && start !== 1) continue;

      const publisher = item.prepared_by?.find((person) => person.kind === "source");
      for (const surah of matchingSurahs) {
        const segmentEnd = end === null
          ? surah.ayahsHafs
          : Math.min(end, surah.ayahsHafs);
        if (segmentEnd < start) continue;
        segments.push({
          itemId: item.id,
          itemTitle: item.title,
          itemUrl: `https://islamhouse.com/ar/audios/${item.id}/`,
          author: "محمد علي محمد ثاني",
          publisher: publisher?.title || "IslamHouse",
          surah: surah.n,
          surahName: surah.name,
          start,
          end: segmentEnd,
          description,
          audioUrl: attachment.url,
        });
      }
    }
  }

  return segments;
}

function findRecordedTafsirSegment(segments, surah, start, end = start) {
  return segments
    .filter((segment) =>
      segment.surah === surah && segment.start <= start && segment.end >= end
    )
    .sort((first, second) =>
      (first.end - first.start) - (second.end - second.start)
    )[0] || null;
}

async function getIslamHouseTafsirAudioCatalog() {
  if (islamHouseTafsirAudioCatalog &&
      islamHouseTafsirAudioCatalogExpiresAt > Date.now()) {
    return islamHouseTafsirAudioCatalog;
  }
  if (islamHouseTafsirAudioCatalogPending) return islamHouseTafsirAudioCatalogPending;

  islamHouseTafsirAudioCatalogPending = (async () => {
    const cacheKey = "islamhouse:ibn-kathir-audio:v2";
    const persistedCatalog = await getPersistentCache(cacheKey, 6 * 60 * 60 * 1000);
    if (persistedCatalog) return persistedCatalog;

    const items = [];
    for (let pageNumber = 1; pageNumber <= 10; pageNumber += 1) {
      const url = `${islamHouseApiBase}/${islamHousePublicApiKey}/main/get-author-items/${islamHouseTafsirAuthorId}/audios/ar/ar/${pageNumber}/50/json`;
      const response = await fetch(url, { signal: AbortSignal.timeout(15000) });
      if (!response.ok) {
        throw new Error(`تعذر الاتصال بفهرس الصوتيات (HTTP ${response.status}).`);
      }
      const page = await response.json();
      if (!Array.isArray(page.data)) {
        throw new Error("استجابة فهرس الصوتيات غير صالحة.");
      }
      items.push(...page.data);
      if (!page.links?.next) {
        const catalog = parseIslamHouseTafsirAudioItems(items);
        await savePersistentCache(cacheKey, catalog);
        return catalog;
      }
    }
    throw new Error("تجاوز فهرس الصوتيات الحد المتوقع للصفحات.");
  })();

  try {
    islamHouseTafsirAudioCatalog = await islamHouseTafsirAudioCatalogPending;
    islamHouseTafsirAudioCatalogExpiresAt = Date.now() + 6 * 60 * 60 * 1000;
    return islamHouseTafsirAudioCatalog;
  } catch (error) {
    islamHouseTafsirAudioCatalog = null;
    islamHouseTafsirAudioCatalogExpiresAt = 0;
    throw error;
  } finally {
    islamHouseTafsirAudioCatalogPending = null;
  }
}

function parseToolResult(responseText) {
  let envelope;
  try {
    envelope = JSON.parse(responseText);
  } catch {
    const dataLine = responseText
      .split(/\r?\n/)
      .find((line) => line.startsWith("data:"));
    if (!dataLine) throw new Error("تعذر قراءة استجابة الشاملة.");
    envelope = JSON.parse(dataLine.slice(5).trim());
  }

  if (envelope.error) {
    throw new Error("تعذر طلب البيانات من الشاملة.");
  }

  const contentText = envelope.result?.content?.find(
    (item) => typeof item.text === "string"
  )?.text;
  if (!contentText) throw new Error("لم تُرجع الشاملة محتوى قابلًا للقراءة.");

  try {
    const parsed = JSON.parse(contentText);
    if (parsed?.ok === false) {
      throw new Error(parsed.message || "تعذر طلب البيانات من الشاملة.");
    }
    return parsed;
  } catch (error) {
    if (error.message && !error.message.includes("JSON")) throw error;
    throw new Error("تعذر تحليل محتوى الشاملة.");
  }
}

async function callShamela(toolName, args) {
  for (let attempt = 1; attempt <= 3; attempt += 1) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 20000);
    try {
      const response = await fetch("https://mcp.shamela.ws", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          accept: "application/json, text/event-stream",
        },
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: 1,
          method: "tools/call",
          params: { name: toolName, arguments: args },
        }),
        signal: controller.signal,
      });
      if (!response.ok) {
        throw new Error(`تعذر الاتصال بالشاملة (HTTP ${response.status}).`);
      }
      return parseToolResult(await response.text());
    } catch (error) {
      if (error.name === "AbortError") {
        throw new Error("انتهت مهلة الاتصال بالشاملة. حاول مرة أخرى.");
      }
      if (attempt < 3 && /Search workers are busy/i.test(error.message)) {
        await new Promise((resolve) => setTimeout(resolve, attempt * 500));
        continue;
      }
      throw error;
    } finally {
      clearTimeout(timeout);
    }
  }
  throw new Error("تعذر الاتصال بالشاملة. حاول مرة أخرى.");
}

function getCitation(source) {
  const markdown = source.citation?.markdown || "";
  const label = markdown.match(/^\[([^\]]+)\]/)?.[1] || "صفحة المصدر";
  const url = markdown.match(/\]\((https?:\/\/[^)]+)\)/)?.[1];
  if (!url) return null;
  return { label, url };
}

function getAyahMatchingText(ayah) {
  if (!ayah?.hafs) return ayah?.hafsText || "";
  const keys = [];
  for (let verse = ayah.hafs.start; verse <= ayah.hafs.end; verse += 1) {
    keys.push(`${ayah.hafs.surah}:${verse}`);
  }
  const simpleText = keys
    .map((key) => quranSimple[key] || "")
    .filter(Boolean)
    .join(" ");
  return simpleText || ayah.hafsText;
}

function getSearchVariants(verseText) {
  const words = normalizeArabic(verseText).split(" ").filter((word) => word.length > 1);
  const windowSize = 7;
  const verificationSize = 10;
  const windows = [
    {
      queryWords: words.slice(0, windowSize),
      verifyWords: words.slice(0, verificationSize),
    },
    {
      queryWords: words.slice(Math.max(0, words.length - windowSize)),
      verifyWords: words.slice(Math.max(0, words.length - verificationSize)),
    },
  ];
  const seen = new Set();
  return windows
    .map(({ queryWords, verifyWords }) => ({
      query: queryWords.join(" "),
      phraseToVerify: normalizeArabicForMatch(verifyWords.join(" ")),
    }))
    .filter(({ query, phraseToVerify }) => {
      if (query.split(" ").length < 3 || !phraseToVerify || seen.has(query)) return false;
      seen.add(query);
      return true;
    });
}

function escapeXml(value) {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function isValidSpeechText(value) {
  return typeof value === "string" && value.trim().length > 0 &&
    value.trim().length <= 700 && /\p{L}/u.test(value) &&
    !/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/.test(value);
}

function prepareArabicSpeechText(value) {
  return String(value || "")
    .replace(/\uFDFA/g, " صلى الله عليه وسلم ")
    .replace(/\uFD40/g, " رحمه الله ")
    .replace(/[\u06D6-\u06ED\u06DF\u06E0\u06E5\u06E6]/g, " ")
    .replace(/[ۖۗۘۙۚۛۜ۞۩]/g, " ")
    .replace(/\((?:\s*[\d٠-٩۰-۹]+\s*)\)/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

const ARABIC_MARKS_PATTERN = /[\u064B-\u065F\u0670\u06D6-\u06ED]/gu;
const ARABIC_WORD_PATTERN = /[\u0621-\u064A\u064B-\u065F\u0670\u06D6-\u06ED\u0640]+/gu;
const ARABIC_OPTIONAL_MARKS = "[\\u064B-\\u065F\\u0670\\u06D6-\\u06ED\\u0640]*";
const ARABIC_PROPER_NAME_PREFIXES = new Set(["بن", "ابن", "أبو", "أبي", "أبا"]);

function escapeRegularExpression(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function buildArabicPhrasePattern(phrase) {
  const words = phrase
    .trim()
    .split(/\s+/)
    .map((word) =>
      Array.from(word)
        .map((letter) => `${escapeRegularExpression(letter)}${ARABIC_OPTIONAL_MARKS}`)
        .join("")
    );
  return new RegExp(`${words.join("\\s+")}(?![\\u0621-\\u064A])`, "gu");
}

const ARABIC_PRONUNCIATION_PHRASES = [
  ["صلى الله عليه وعلى آله وسلم", "صَلَّى اللَّهُ عَلَيْهِ وَعَلَى آلِهِ وَسَلَّمَ"],
  ["صلى الله عليه وسلم", "صَلَّى اللَّهُ عَلَيْهِ وَسَلَّمَ"],
  ["عليه الصلاة والسلام", "عَلَيْهِ الصَّلَاةُ وَالسَّلَامُ"],
  ["يقول الله تعالى", "يَقُولُ اللَّهُ تَعَالَى"],
  ["قال الله تعالى", "قَالَ اللَّهُ تَعَالَى"],
  ["يقول تعالى", "يَقُولُ تَعَالَى"],
  ["قال تعالى", "قَالَ تَعَالَى"],
  ["سبحانه وتعالى", "سُبْحَانَهُ وَتَعَالَى"],
  ["تبارك وتعالى", "تَبَارَكَ وَتَعَالَى"],
  ["عز وجل", "عَزَّ وَجَلَّ"],
  ["جل جلاله", "جَلَّ جَلَالُهُ"],
  ["رضي الله عنه", "رَضِيَ اللَّهُ عَنْهُ"],
  ["رضي الله عنها", "رَضِيَ اللَّهُ عَنْهَا"],
  ["رضي الله عنهم", "رَضِيَ اللَّهُ عَنْهُمْ"],
  ["رحمه الله", "رَحِمَهُ اللَّهُ"],
  ["رحمهم الله", "رَحِمَهُمُ اللَّهُ"],
  ["عليه السلام", "عَلَيْهِ السَّلَامُ"],
  ["لا إله إلا الله", "لَا إِلَهَ إِلَّا اللَّهُ"],
  ["بسم الله الرحمن الرحيم", "بِسْمِ اللَّهِ الرَّحْمَٰنِ الرَّحِيمِ"],
  ["الحمد لله", "الْحَمْدُ لِلَّهِ"],
  ["سبحان الله", "سُبْحَانَ اللَّهِ"],
  ["الله أكبر", "اللَّهُ أَكْبَرُ"],
  ["لا حول ولا قوة إلا بالله", "لَا حَوْلَ وَلَا قُوَّةَ إِلَّا بِاللَّهِ"],
  ["إنا لله وإنا إليه راجعون", "إِنَّا لِلَّهِ وَإِنَّا إِلَيْهِ رَاجِعُونَ"],
  ["هذا الخطاب", "هَذَا الْخِطَابُ"],
  ["يا أيها", "يَا أَيُّهَا"],
  ["اللهم", "اللَّهُمَّ"],
  ["تعالى", "تَعَالَى"],
]
  .map(([plain, vocalized]) => ({
    plain,
    vocalized,
    pattern: buildArabicPhrasePattern(plain),
  }))
  .sort((first, second) => second.plain.length - first.plain.length);

function stripArabicMarks(value) {
  return String(value || "").replace(ARABIC_MARKS_PATTERN, "").replace(/\u0640/g, "");
}

function correctArabicWordPronunciations(text) {
  let previousWord = "";
  return text.replace(ARABIC_WORD_PATTERN, (word) => {
    const plain = stripArabicMarks(word);
    const isProperNameContext = ARABIC_PROPER_NAME_PREFIXES.has(previousWord);
    previousWord = plain;
    if (isProperNameContext || !plain.endsWith("الخطاب")) return word;

    const letters = [];
    const indices = [];
    for (let index = 0; index < word.length; index += 1) {
      const char = word[index];
      if (/[\u0621-\u064A]/.test(char)) {
        letters.push(char);
        indices.push(index);
      }
    }
    const startIndex = indices[letters.length - 6];
    const endIndex = indices[letters.length - 1] + 1;
    if (startIndex === undefined || endIndex <= startIndex) return word;
    return `${word.slice(0, startIndex)}الْخِطَاب${word.slice(endIndex)}`;
  });
}

function applyArabicPronunciationCorrections(text) {
  if (typeof text !== "string" || !text) return text;
  let corrected = applyPronunciationCorrections(text);
  for (const correction of ARABIC_PRONUNCIATION_PHRASES) {
    corrected = corrected.replace(correction.pattern, correction.vocalized);
  }
  return correctArabicWordPronunciations(corrected);
}

function collectSpeechAudio(audioStream) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let ended = false;
    audioStream.on("data", (chunk) => chunks.push(Buffer.from(chunk)));
    audioStream.once("end", () => {
      ended = true;
      resolve(Buffer.concat(chunks));
    });
    audioStream.once("error", reject);
    audioStream.once("close", () => {
      if (!ended) reject(new Error("انقطع اتصال إنشاء الصوت قبل اكتمال الملف."));
    });
  });
}

function getSetCookieValues(response) {
  if (typeof response.headers.getSetCookie === "function") {
    return response.headers.getSetCookie();
  }
  const cookie = response.headers.get("set-cookie");
  return cookie ? [cookie] : [];
}

function getCookiePair(response, name) {
  const cookie = getSetCookieValues(response)
    .find((value) => value.startsWith(`${name}=`));
  if (!cookie) throw new Error(`تعذر إنشاء إعدادات القارئ (${name}).`);
  return cookie.split(";", 1)[0];
}

async function getGoldenQuranCookies() {
  if (goldenQuranCookiesPromise) return goldenQuranCookiesPromise;

  goldenQuranCookiesPromise = (async () => {
    const headers = {
      "user-agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/133.0.0.0 Safari/537.36 Edg/133.0.0.0",
      referer: `${goldenQuranBase}/surah/4/?view=mushaf`,
    };
    const csrfResponse = await fetch(`${goldenQuranBase}/preferences/csrf/`, {
      headers,
      signal: AbortSignal.timeout(15000),
    });
    if (!csrfResponse.ok) {
      throw new Error(`تعذر الاتصال بمصدر توقيت التلاوة (HTTP ${csrfResponse.status}).`);
    }

    const csrfCookie = getCookiePair(csrfResponse, "csrftoken");
    const csrfToken = csrfCookie.slice(csrfCookie.indexOf("=") + 1);
    const preferenceResponse = await fetch(`${goldenQuranBase}/preferences/`, {
      method: "POST",
      redirect: "manual",
      headers: {
        ...headers,
        origin: goldenQuranBase,
        cookie: csrfCookie,
        "content-type": "application/x-www-form-urlencoded",
        "x-csrftoken": csrfToken,
        "x-requested-with": "XMLHttpRequest",
      },
      body: new URLSearchParams({ reciter_id: String(goldenQuranReciterId), ajax: "1" }),
      signal: AbortSignal.timeout(15000),
    });
    if (!preferenceResponse.ok) {
      throw new Error(`تعذر اختيار القارئ في مصدر التوقيت (HTTP ${preferenceResponse.status}).`);
    }

    const sessionCookie = getCookiePair(preferenceResponse, "sessionid");
    return `${csrfCookie}; ${sessionCookie}`;
  })();

  try {
    return await goldenQuranCookiesPromise;
  } catch (error) {
    goldenQuranCookiesPromise = null;
    throw error;
  }
}

function parseGoldenQuranTimingPage(html, surah) {
  const expectedAudioUrl = `https://cdn.goldenquran.org/recitations/${goldenQuranReciterId}-${surah}.mp3`;
  const player = html.match(/window\.PLAYER\s*=\s*\{([\s\S]*?)\};/);
  const audioUrl = player?.[1].match(/audioUrl:\s*"([^"]+)"/)?.[1];
  const surahNumber = Number(player?.[1].match(/surahNumber:\s*(\d+)/)?.[1]);
  if (audioUrl !== expectedAudioUrl || surahNumber !== surah) {
    throw new Error("لم يطابق مصدر التوقيت تسجيل العيون الكوشي المطلوب.");
  }

  const timingScript = html.match(/<script\s+id="ayah-timings"[^>]*>([\s\S]*?)<\/script>/i);
  if (!timingScript) throw new Error("لم تتوفر توقيتات الآيات لهذا التسجيل.");
  let timings;
  try {
    timings = JSON.parse(timingScript[1].trim());
  } catch {
    throw new Error("تعذر تحليل توقيتات آيات التسجيل.");
  }

  const surahData = quran.surahs.find((item) => item.n === surah);
  if (!surahData || !Array.isArray(timings) || timings.length !== surahData.ayahsHafs) {
    throw new Error("توقيتات آيات التسجيل غير مكتملة.");
  }
  let previousTime = -1;
  for (let index = 0; index < timings.length; index += 1) {
    const row = timings[index];
    if (!Array.isArray(row) || row.length !== 2 || row[0] !== index + 1 ||
        typeof row[1] !== "number" || !Number.isFinite(row[1]) || row[1] <= previousTime) {
      throw new Error("توقيتات آيات التسجيل غير صالحة أو غير مرتبة.");
    }
    previousTime = row[1];
  }

  // Golden Quran publishes each row as [ayahNumber, endTime]. Convert the
  // cumulative end markers into verse start markers so the reader tracks the
  // audio that is currently playing instead of the verse that just finished.
  const normalizedTimings = timings.map((row, index) => [
    row[0],
    index === 0 ? 0 : timings[index - 1][1],
  ]);

  return {
    surah,
    reciterId: goldenQuranReciterId,
    reciterName: "العيون الكوشي",
    audioUrl,
    sourceUrl: `${goldenQuranBase}/reciters/${goldenQuranReciterId}/`,
    timings: normalizedTimings,
  };
}

async function getAlKouchiTimings(surah) {
  const cached = timingCache.get(surah);
  if (cached && cached.expiresAt > Date.now()) return cached.value;

  const pending = cached?.pending;
  if (pending) return pending;

  const request = (async () => {
    const cacheKey = `goldenquran:timings:v2:${surah}`;
    const persistedTimings = await getPersistentCache(cacheKey, 10 * 60 * 1000);
    if (persistedTimings) return persistedTimings;

    const cookies = await getGoldenQuranCookies();
    const response = await fetch(`${goldenQuranBase}/surah/${surah}/?view=mushaf`, {
      headers: {
        cookie: cookies,
        "user-agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/133.0.0.0 Safari/537.36 Edg/133.0.0.0",
      },
      signal: AbortSignal.timeout(20000),
    });
    if (!response.ok) {
      throw new Error(`تعذر تحميل توقيتات الآيات (HTTP ${response.status}).`);
    }
    const timings = parseGoldenQuranTimingPage(await response.text(), surah);
    await savePersistentCache(cacheKey, timings);
    return timings;
  })();
  timingCache.set(surah, { pending: request, expiresAt: 0 });

  try {
    const value = await request;
    timingCache.set(surah, { value, expiresAt: Date.now() + 10 * 60 * 1000 });
    return value;
  } catch (error) {
    timingCache.delete(surah);
    throw error;
  }
}

async function findTafsir(ayah, preferredBook) {
  const startingIndex = bookOrder.indexOf(preferredBook);
  const orderedBooks = [
    ...bookOrder.slice(startingIndex),
    ...bookOrder.slice(0, startingIndex),
  ];
  const searchVariants = getSearchVariants(getAyahMatchingText(ayah));
  if (!searchVariants.length) {
    return { found: false };
  }

  for (const bookKey of orderedBooks) {
    const book = tafsirBooks[bookKey];
    for (const { query, phraseToVerify } of searchVariants) {
      const search = await callShamela("shamela_find_scoped", {
        book_ids: [book.id],
        query,
        limit: 3,
        difficulty: "easy",
      });
      const results = Array.isArray(search.results) ? search.results : [];
      for (const result of results) {
        const opened = await callShamela("shamela_open_many", {
          pages: [{
            book_id: book.id,
            page_id: result.page_id,
            scope: "page",
            max_chars: 16000,
          }],
          max_total_chars: 20000,
        });
        const source = opened.sources?.find(
          (item) => item.book_id === book.id && item.page_id === result.page_id
        );
        if (!source?.text) continue;

        const normalizedSource = normalizeArabicForMatch(source.text);
        if (!normalizedSource.includes(phraseToVerify)) continue;
        const citation = getCitation(source);
        if (!citation) continue;

        return {
          found: true,
          title: book.title,
          author: book.author,
          text: source.text,
          citation,
        };
      }
    }
  }
  return { found: false };
}


async function withDiacritizedTafsir(result) {
  if (!result || !result.text || result.textDiacritized) return result;
  const textDiacritized = await diacritizeArabicShared(result.text);
  return { ...result, textDiacritized, diacriticsRatio: Math.round(diacriticsRatio(textDiacritized) * 1000) / 1000 };
}

app.get("/api/tafsir", async (request, response) => {
  const surah = Number(request.query.s);
  const ayahNumber = Number(request.query.a);
  const requestedBook = request.query.source || "ibn-kathir";
  const ayah = ayahsByKey.get(`${surah}:${ayahNumber}`);

  if (!Number.isInteger(surah) || !Number.isInteger(ayahNumber) || !ayah) {
    response.status(400).json({ error: "رقم السورة أو الآية غير صحيح." });
    return;
  }
  if (!tafsirBooks[requestedBook]) {
    response.status(400).json({ error: "مصدر التفسير المطلوب غير معروف." });
    return;
  }

  try {
    if (databaseReady) {
      try {
        const cached = await pool.query(
          `SELECT result FROM tafsir_cache
           WHERE source_key = $1 AND surah = $2 AND ayah = $3
             AND cached_at > now() - interval '24 hours'`,
          [requestedBook, surah, ayahNumber]
        );
        if (cached.rows[0]?.result) {
          response.json(await withDiacritizedTafsir(cached.rows[0].result));
          return;
        }
      } catch (error) {
        useLocalCatalog(error);
      }
    }

    const result = await findTafsir(ayah, requestedBook);
    if (result.found) {
      if (databaseReady) {
        try {
          await pool.query(
            `INSERT INTO tafsir_cache (source_key, surah, ayah, result, cached_at)
             VALUES ($1, $2, $3, $4::jsonb, now())
             ON CONFLICT (source_key, surah, ayah) DO UPDATE
             SET result = EXCLUDED.result, cached_at = EXCLUDED.cached_at`,
            [requestedBook, surah, ayahNumber, JSON.stringify(result)]
          );
        } catch (error) {
          useLocalCatalog(error);
        }
      }
    }
    response.json(await withDiacritizedTafsir(result));
  } catch (error) {
    console.error("Tafsir database or Shamela request failed:", error.message);
    response.status(502).json({
      error: error.message || "تعذر الوصول إلى مصدر التفسير.",
    });
  }
});

app.get("/api/tafsir-audio", async (request, response) => {
  const surah = Number(request.query.s);
  const start = Number(request.query.a);
  const end = request.query.end === undefined ? start : Number(request.query.end);
  const surahData = quran.surahs.find((item) => item.n === surah);

  if (!Number.isInteger(surah) || !surahData ||
      !Number.isInteger(start) || !Number.isInteger(end) ||
      start < 1 || end < start || end > surahData.ayahsHafs) {
    response.status(400).json({ error: "رقم السورة أو الآية غير صحيح." });
    return;
  }

  try {
    const catalog = await getIslamHouseTafsirAudioCatalog();
    const segment = findRecordedTafsirSegment(catalog, surah, start, end);
    if (!segment) {
      response.json({ found: false });
      return;
    }
    response.json({ found: true, ...segment });
  } catch (error) {
    console.error("IslamHouse tafsir audio lookup failed:", error.message);
    response.status(502).json({
      error: error.message || "تعذر الوصول إلى تسجيل التفسير.",
    });
  }
});

const speechDiacritizationCache = new Map();
const speechDiacritizationCacheLimit = 200;
let arabicDiacritizerPromise = null;

function loadArabicDiacritizer() {
  if (!arabicDiacritizerPromise) {
    arabicDiacritizerPromise = import("ichkil")
      .then((module) => module.diacritize)
      .catch((error) => {
        arabicDiacritizerPromise = null;
        throw error;
      });
  }
  return arabicDiacritizerPromise;
}

async function enhanceArabicForSpeech(text, diacritize) {
  if (process.env.TTS_DIACRITIZATION === "off") return text;
  try {
    return applyArabicPronunciationCorrections(await diacritize(text));
  } catch (error) {
    console.error("Arabic diacritization failed; reading the plain text:", error.message);
    return applyArabicPronunciationCorrections(text);
  }
}

async function diacritizeSpeechText(text) {
  const cached = speechDiacritizationCache.get(text);
  if (cached) return cached;

  let diacritize;
  try {
    diacritize = await loadArabicDiacritizer();
  } catch (error) {
    console.error("Arabic diacritizer unavailable; reading the plain text:", error.message);
    return text;
  }
  const enhanced = await enhanceArabicForSpeech(text, diacritize);
  speechDiacritizationCache.set(text, enhanced);
  if (speechDiacritizationCache.size > speechDiacritizationCacheLimit) {
    speechDiacritizationCache.delete(speechDiacritizationCache.keys().next().value);
  }
  return enhanced;
}

async function synthesizeSpeechAudio(spokenText, attempts = 2) {
  let lastError;
  const { MsEdgeTTS, OUTPUT_FORMAT } = await import("msedge-tts");
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    let tts;
    try {
      tts = new MsEdgeTTS({
        connectionTimeoutMs: 10000,
        synthesisTimeoutMs: 60000,
      });
      await tts.setMetadata(tafsirVoice, OUTPUT_FORMAT.AUDIO_24KHZ_48KBITRATE_MONO_MP3);
      const { audioStream } = tts.toStream(escapeXml(spokenText));
      const audio = await collectSpeechAudio(audioStream);
      if (!audio.length) throw new Error("لم يُنتج مزود الصوت بيانات صوتية.");
      return audio;
    } catch (error) {
      lastError = error;
      if (attempt < attempts) {
        await new Promise((resolve) => setTimeout(resolve, 250));
      }
    } finally {
      try {
        tts?.close();
      } catch (closeError) {
        console.error("Closing speech client failed:", closeError.message);
      }
    }
  }
  throw lastError;
}

app.post("/api/tafsir-speech", express.json({ limit: "8kb" }), async (request, response) => {
  const text = request.body?.text;
  if (!isValidSpeechText(text)) {
    response.status(400).json({ error: "نص القراءة الصوتية غير صحيح أو أطول من الحد المسموح." });
    return;
  }

  try {
    const speechText = prepareArabicSpeechText(text);
    if (!isValidSpeechText(speechText)) {
      response.status(400).json({ error: "نص القراءة الصوتية غير صحيح أو أطول من الحد المسموح." });
      return;
    }
    const spokenText = await diacritizeSpeechText(speechText);
    const audio = await synthesizeSpeechAudio(spokenText);
    response.set({
      "Content-Type": "audio/mpeg",
      "Cache-Control": "no-store",
      "X-Tafsir-Voice": tafsirVoice,
      "X-Tafsir-Diacritized": String(spokenText !== speechText),
    });
    response.send(audio);
  } catch (error) {
    console.error("Arabic tafsir voice request failed:", error.message);
    response.status(502).json({ error: "تعذر إنشاء الصوت العربي للتفسير." });
  }
});

app.get("/api/alkouchi-timings", async (request, response) => {
  const surah = Number(request.query.s);
  if (!Number.isInteger(surah) || surah < 1 || surah > 114) {
    response.status(400).json({ error: "رقم السورة غير صحيح." });
    return;
  }

  try {
    response.json(await getAlKouchiTimings(surah));
  } catch (error) {
    console.error("Al-Kouchi timing request failed:", error.message);
    response.status(502).json({ error: "تعذر التحقق من توقيت آيات القارئ المختار." });
  }
});

app.get("/api/alkouchi-audio", async (request, response) => {
  const surah = Number(request.query.s);
  if (!Number.isInteger(surah) || surah < 1 || surah > 114) {
    response.status(400).json({ error: "رقم السورة غير صحيح." });
    return;
  }

  const range = request.get("range");
  if (range && !/^bytes=(?:\d+-\d*|-\d+)$/.test(range)) {
    response.status(416).json({ error: "نطاق طلب التسجيل غير صحيح." });
    return;
  }

  const controller = new AbortController();
  const abortOnDisconnect = () => {
    if (!response.writableEnded) controller.abort();
  };
  response.on("close", abortOnDisconnect);
  try {
    const audioUrl = `https://cdn.goldenquran.org/recitations/${goldenQuranReciterId}-${surah}.mp3`;
    const upstream = await fetch(audioUrl, {
      headers: range ? { range } : {},
      signal: controller.signal,
    });
    if (upstream.status !== 200 && upstream.status !== 206) {
      throw new Error(`تعذر تحميل تسجيل العيون الكوشي (HTTP ${upstream.status}).`);
    }
    if (!upstream.body) throw new Error("لم يُرجع مصدر القارئ ملفًا صوتيًا.");

    response.status(upstream.status);
    response.set({
      "Content-Type": "audio/mpeg",
      "Accept-Ranges": "bytes",
      "Cache-Control": "public, max-age=3600",
    });
    for (const header of ["content-length", "content-range"]) {
      const value = upstream.headers.get(header);
      if (value) response.set(header, value);
    }
    await pipeline(Readable.fromWeb(upstream.body), response);
  } catch (error) {
    if (controller.signal.aborted) return;
    console.error("Al-Kouchi audio proxy failed:", error.message);
    if (!response.headersSent) {
      response.status(502).json({ error: "تعذر تحميل تسجيل العيون الكوشي." });
    } else {
      response.destroy(error);
    }
  } finally {
    response.off("close", abortOnDisconnect);
  }
});

async function startServer() {
  if (isDatabaseConfigured()) {
    try {
      quran = await initializeDatabase();
      ayahsByKey = new Map(quran.ayahs.map((ayah) => [`${ayah.s}:${ayah.a}`, ayah]));
      databaseReady = true;
      console.log("تم تحميل بيانات المصحف من PostgreSQL.");
    } catch (error) {
      useLocalCatalog(error);
    }
  } else {
    console.warn("PostgreSQL غير مهيأ؛ سيُستخدم ملف المصحف المحلي وتخزين المتصفح.");
  }
  return new Promise((resolve, reject) => {
    const server = app.listen(port, () => {
      console.log(`تفسير القرآن يعمل على http://localhost:${port}`);
      resolve(server);
    });
    server.once("error", reject);
  });
}

if (require.main === module) {
  startServer().catch(async (error) => {
    console.error("تعذر بدء موقع تفسير القرآن:", error.message);
    try {
      await pool.end();
    } catch (closeError) {
      console.error("تعذر إغلاق اتصال قاعدة البيانات:", closeError.message);
    }
    process.exitCode = 1;
  });
}

module.exports = {
  app,
  applyArabicPronunciationCorrections,
  enhanceArabicForSpeech,
  findTafsir,
  findRecordedTafsirSegment,
  isValidSpeechText,
  normalizeArabic,
  parseIslamHouseTafsirAudioItems,
  parseGoldenQuranTimingPage,
  startServer,
  validateReaderStateUpdates,
};
