/* Proxy gratuit (Vercel Hobby) pour la récitation Warsh du cheikh
   العيون الكوشي : timings par ayah + audio GoldenQuran, afin que la
   voix IA du tafsir cède la place au cheikh choisi sur chaque citation
   coranique, même depuis GitHub Pages.
   GET /api/alkouchi?kind=timings&s=2  -> JSON {audioUrl, timings}
   GET /api/alkouchi?kind=audio&s=2    -> MP3 (Range accepté) */

const AYAH_COUNTS = [7,286,200,176,120,165,206,75,129,109,123,111,43,52,99,128,111,110,98,135,112,78,118,64,77,227,93,88,69,60,34,30,73,54,45,83,182,88,75,85,54,53,89,59,44,37,35,38,29,18,45,60,49,62,55,78,96,29,22,24,13,14,11,11,18,12,12,30,52,52,44,28,28,20,56,40,31,50,40,46,42,29,19,36,25,22,17,19,26,30,20,15,21,11,8,8,19,5,8,8,11,11,8,3,9,5,4,7,3,6,3,5,4,5,6];
const ALLOWED_ORIGINS = new Set([
  "https://mohammedaamoumm.github.io",
  "http://localhost:3000", "http://127.0.0.1:3000",
]);
let cookieCache = { value: "", expiresAt: 0 };
const timingsCache = new Map();

function cors(origin) {
  return {
    "Access-Control-Allow-Origin": ALLOWED_ORIGINS.has(origin) ? origin : "https://mohammedaamoumm.github.io",
    "Access-Control-Allow-Methods": "GET, OPTIONS",
    "Access-Control-Allow-Headers": "Range",
    "Access-Control-Expose-Headers": "Content-Length, Content-Range, Accept-Ranges",
    "Vary": "Origin",
  };
}
function parseClock(value) {
  const parts = String(value).split(":").map(Number);
  if (parts.some((p) => !Number.isFinite(p))) return null;
  return parts.reduce((total, part) => total * 60 + part, 0);
}
async function goldenQuranCookies() {
  if (cookieCache.value && cookieCache.expiresAt > Date.now()) return cookieCache.value;
  const response = await fetch("https://goldenquran.org/", { redirect: "manual" });
  const setCookie = response.headers.get("set-cookie") || "";
  const pairs = setCookie.split(/,(?=[^;]+?=)/).map((c) => c.split(";")[0].trim()).filter(Boolean);
  const value = pairs.join("; ");
  cookieCache = { value, expiresAt: Date.now() + 10 * 60 * 1000 };
  return value;
}
function parseTimings(html, ayahCount) {
  const marker = html.match(/var\s+ay\s*=\s*\[([^\]]+)\]/);
  if (!marker) return null;
  const ranges = marker[1].split(",").map((v) => parseClock(v.replace(/['"]/g, "").trim())).filter((v) => v !== null);
  if (!ranges.length) return null;
  const offset = ranges.length > ayahCount ? ranges.length - ayahCount : 0;
  const timings = ranges.slice(offset, offset + ayahCount).map((start, index, list) => ({
    verse: index + 1,
    start,
    end: index + 1 < list.length ? list[index + 1] : null,
  }));
  return timings.length ? timings : null;
}
async function fetchTimings(surah) {
  const cached = timingsCache.get(surah);
  if (cached && cached.expiresAt > Date.now()) return cached.value;
  const cookies = await goldenQuranCookies();
  const page = await fetch(`https://goldenquran.org/recitation/91/${surah}`, {
    headers: { Cookie: cookies, "User-Agent": "Mozilla/5.0" },
  });
  if (!page.ok) throw new Error(`goldenquran-page-${page.status}`);
  const html = await page.text();
  const timings = parseTimings(html, AYAH_COUNTS[surah - 1]);
  if (!timings) throw new Error("goldenquran-timings-not-found");
  const value = { surah, audioUrl: `/api/alkouchi?kind=audio&s=${surah}`, timings };
  timingsCache.set(surah, { value, expiresAt: Date.now() + 24 * 60 * 60 * 1000 });
  return value;
}

export const GET = (request) => handler(request);
export const OPTIONS = (request) => handler(request);

async function handler(request) {
  const origin = request.headers.get("origin") || "";
  const headers = cors(origin);
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers });
  const url = new URL(request.url);
  const surah = Math.min(114, Math.max(1, Number(url.searchParams.get("s")) || 1));
  const kind = url.searchParams.get("kind") || "timings";
  try {
    if (kind === "audio") {
      const cookies = await goldenQuranCookies();
      const range = request.headers.get("range");
      const upstream = await fetch(`https://cdn.goldenquran.org/recitations/91-${surah}.mp3`, {
        headers: { Cookie: cookies, "User-Agent": "Mozilla/5.0", ...(range ? { Range: range } : {}) },
      });
      if (!upstream.ok && upstream.status !== 206) throw new Error(`goldenquran-audio-${upstream.status}`);
      const out = { ...headers, "Content-Type": "audio/mpeg", "Accept-Ranges": "bytes", "Cache-Control": "public, max-age=86400" };
      for (const name of ["content-length", "content-range"]) {
        const value = upstream.headers.get(name);
        if (value) out[name] = value;
      }
      return new Response(upstream.body, { status: upstream.status, headers: out });
    }
    const data = await fetchTimings(surah);
    return new Response(JSON.stringify(data), {
      headers: { ...headers, "Content-Type": "application/json", "Cache-Control": "public, max-age=3600" },
    });
  } catch (error) {
    return new Response(JSON.stringify({ error: String((error && error.message) || error) }), {
      status: 502, headers: { ...headers, "Content-Type": "application/json" },
    });
  }
}
