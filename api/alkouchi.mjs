/* Proxy gratuit (Vercel Hobby) pour la récitation Warsh du cheikh
   العيون الكوشي : timings par ayah + audio GoldenQuran, même
   algorithme que server.js, afin que la voix IA du tafsir cède la
   place au cheikh choisi sur chaque citation coranique.
   GET /api/alkouchi?kind=timings&s=2 -> {audioUrl, timings:[[verset,début]]}
   GET /api/alkouchi?kind=audio&s=2   -> MP3 (Range accepté) */

const RECITER_ID = 91;
const GOLDEN_QURAN_ORIGIN = "https://goldenquran.org";
const ALLOWED_ORIGINS = new Set([
  "https://mohammedaamoumm.github.io",
  "http://localhost:3000", "http://127.0.0.1:3000",
]);
let sessionCache = null;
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
function cookieHeaderFromResponse(response) {
  const cookies = typeof response.headers.getSetCookie === "function"
    ? response.headers.getSetCookie()
    : [response.headers.get("set-cookie")].filter(Boolean);
  return cookies.map((c) => c.split(";")[0]).join("; ");
}
async function goldenQuranSession() {
  if (sessionCache && Date.now() - sessionCache.createdAt < 10 * 60 * 1000) return sessionCache;
  const csrfResponse = await fetch(`${GOLDEN_QURAN_ORIGIN}/preferences/csrf/`, {
    headers: { Accept: "application/json", "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36", "Accept-Language": "ar,en;q=0.9", Referer: `${GOLDEN_QURAN_ORIGIN}/` },
  });
  if (!csrfResponse.ok) throw new Error(`goldenquran-csrf-${csrfResponse.status}`);
  let cookie = cookieHeaderFromResponse(csrfResponse); const csrfText = await csrfResponse.text(); const csrfToken = (csrfText.match(/"csrfToken"\s*:\s*"([^"]+)"/) || [])[1] || (cookie.match(/csrftoken=([^;]+)/) || [])[1]; if (!csrfToken) throw new Error(`goldenquran-csrf-empty-${csrfResponse.status}`);
  const preferenceResponse = await fetch(`${GOLDEN_QURAN_ORIGIN}/preferences/`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-CSRFToken": csrfToken,
      Referer: `${GOLDEN_QURAN_ORIGIN}/`,
      Cookie: cookie,
    },
    body: JSON.stringify({ reciter_id: RECITER_ID, riwaya: "warsh", theme: "light" }),
  });
  const preferenceCookie = cookieHeaderFromResponse(preferenceResponse);
  if (preferenceCookie) cookie = preferenceCookie;
  sessionCache = { cookie, createdAt: Date.now() };
  return sessionCache;
}
function parsePlayerAudioUrl(html) {
  const match = html.match(/window\.PLAYER\s*=\s*(\{[\s\S]*?\});/);
  if (!match) return null;
  try { return JSON.parse(match[1]).audioUrl || null; } catch (e) { return null; }
}
function parseAyahTimings(html) {
  const match = html.match(/<script[^>]*id=["']ayah-timings["'][^>]*>([\s\S]*?)<\/script>/i);
  if (!match) return null;
  let ends;
  try { ends = JSON.parse(match[1]); } catch (e) { return null; }
  if (!Array.isArray(ends) || !ends.length) return null;
  const timings = [];
  let start = 0;
  for (const row of ends) {
    if (!Array.isArray(row) || row.length < 2) continue;
    const verse = Number(row[0]);
    const end = Number(row[1]);
    if (!Number.isFinite(verse) || !Number.isFinite(end)) continue;
    timings.push([verse, start]);
    start = end;
  }
  return timings.length ? timings : null;
}
async function fetchTimings(surah) {
  const cached = timingsCache.get(surah);
  if (cached && Date.now() - cached.createdAt < 24 * 60 * 60 * 1000) return cached.value;
  const session = await goldenQuranSession();
  const page = await fetch(`${GOLDEN_QURAN_ORIGIN}/surah/${surah}/?view=mushaf`, {
    headers: { Cookie: session.cookie, "User-Agent": "Mozilla/5.0" },
  });
  if (!page.ok) throw new Error(`goldenquran-page-${page.status}`);
  const html = await page.text();
  const timings = parseAyahTimings(html);
  if (!timings) throw new Error("goldenquran-timings-not-found");
  const value = {
    surah,
    reciterId: RECITER_ID,
    audioUrl: `/api/alkouchi?kind=audio&s=${surah}`,
    sourceAudioUrl: parsePlayerAudioUrl(html),
    timings,
  };
  timingsCache.set(surah, { value, createdAt: Date.now() });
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
      const session = await goldenQuranSession();
      const range = request.headers.get("range");
      const upstream = await fetch(`https://cdn.goldenquran.org/recitations/${RECITER_ID}-${surah}.mp3`, {
        headers: { "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36", ...(range ? { Range: range } : {}) },
      });
      if (!upstream.ok && upstream.status !== 206) throw new Error(`goldenquran-audio-${upstream.status}`);
      const rangeMatch = range && range.match(/bytes=(\d+)-(\d*)/); if (rangeMatch && upstream.status === 200 && upstream.body) { const total = Number(upstream.headers.get("content-length")) || 0; const startByte = Number(rangeMatch[1]); const endByte = rangeMatch[2] ? Math.min(Number(rangeMatch[2]), total - 1) : total - 1; if (total > 0 && startByte > 0 && startByte < total) { let skipped = 0; let remaining = endByte - startByte + 1; const reader = upstream.body.getReader(); const stream = new ReadableStream({ async pull(controller) { while (remaining > 0) { const { done, value } = await reader.read(); if (done) { controller.close(); return; } let chunk = value; if (skipped < startByte) { const skip = Math.min(chunk.length, startByte - skipped); skipped += skip; chunk = chunk.subarray(skip); if (!chunk.length) continue; } if (chunk.length > remaining) chunk = chunk.subarray(0, remaining); remaining -= chunk.length; controller.enqueue(chunk); return; } controller.close(); }, cancel() { return reader.cancel(); } }); return new Response(stream, { status: 206, headers: { ...headers, "Content-Type": "audio/mpeg", "Accept-Ranges": "bytes", "Content-Range": `bytes ${startByte}-${endByte}/${total}`, "Content-Length": String(endByte - startByte + 1), "Cache-Control": "public, max-age=86400" } }); } } const out = { ...headers, "Content-Type": "audio/mpeg", "Accept-Ranges": "bytes", "Cache-Control": "public, max-age=86400" };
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
    sessionCache = null;
    return new Response(JSON.stringify({ error: String((error && error.message) || error) }), {
      status: 502, headers: { ...headers, "Content-Type": "application/json" },
    });
  }
}
