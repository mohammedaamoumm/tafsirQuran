/* Proxy TTS gratuit (fonction Vercel Hobby) : voix masculine arabe
   professionnelle ar-SA-HamedNeural via Microsoft Edge read-aloud,
   bibliothèque msedge-tts (signature Sec-MS-GEC v2) côté serveur.
   GET /api/tts?text=...&voice=ar-SA-HamedNeural&rate=0 -> MP3 (CORS). */
import { MsEdgeTTS, OUTPUT_FORMAT } from "msedge-tts";
import diacritizeModule from "../lib/arabic-diacritize.cjs";

const { diacritizeArabic } = diacritizeModule;

const ALLOWED_VOICES = new Set([
  "ar-SA-HamedNeural", "ar-EG-ShakirNeural", "ar-QA-MoazNeural",
  "ar-AE-HamdanNeural", "ar-KW-FahedNeural", "ar-MA-JamalNeural",
  "ar-DZ-IsmaelNeural", "ar-TN-HediNeural",
]);
const ALLOWED_ORIGINS = new Set([
  "https://mohammedaamoumm.github.io",
  "http://localhost:3000", "http://127.0.0.1:3000",
]);

function cors(origin) {
  return {
    "Access-Control-Allow-Origin": ALLOWED_ORIGINS.has(origin) ? origin : "https://mohammedaamoumm.github.io",
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
    "Vary": "Origin",
  };
}
function escapeXml(s) {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;").replace(/'/g, "&apos;");
}

async function synthesize(text, voice, ratePercent) {
  const tts = new MsEdgeTTS();
  await tts.setMetadata(voice, OUTPUT_FORMAT.AUDIO_24KHZ_48KBITRATE_MONO_MP3);
  const rate = `${ratePercent >= 0 ? "+" : ""}${ratePercent}%`;
  const { audioStream } = tts.toStream(escapeXml(text), { rate, pitch: "-2Hz", volume: "+0%" });
  const chunks = [];
  for await (const chunk of audioStream) chunks.push(chunk);
  const audio = Buffer.concat(chunks);
  if (!audio.length) throw new Error("edge-no-audio");
  return audio;
}

export const GET = (request) => handler(request);
export const POST = (request) => handler(request);
export const OPTIONS = (request) => handler(request);

async function handler(request) {
  const origin = request.headers.get("origin") || "";
  const headers = cors(origin);
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers });
  const url = new URL(request.url);
  let text = url.searchParams.get("text") || "";
  let voice = url.searchParams.get("voice") || "ar-SA-HamedNeural";
  let rate = Number(url.searchParams.get("rate") ?? -12);
  if (request.method === "POST") {
    const body = await request.json().catch(() => ({}));
    text = body.text || text;
    voice = body.voice || voice;
    rate = Number(body.rate ?? rate);
  }
  text = String(text).trim().slice(0, 1000);
  if (!text) {
    return new Response(JSON.stringify({ ok: true, service: "tafsir-tts", voice: "ar-SA-HamedNeural" }),
      { headers: { ...headers, "Content-Type": "application/json" } });
  }
  if (!ALLOWED_VOICES.has(voice)) voice = "ar-SA-HamedNeural";
  rate = Math.max(-50, Math.min(100, Number.isFinite(rate) ? rate : -12));
  try {
    const vocalized = await diacritizeArabic(text);
    const audio = await synthesize(vocalized, voice, rate);
    return new Response(audio, { headers: { ...headers, "Content-Type": "audio/mpeg", "Cache-Control": "public, max-age=86400" } });
  } catch (error) {
    return new Response(JSON.stringify({ error: String((error && error.message) || error) }),
      { status: 502, headers: { ...headers, "Content-Type": "application/json" } });
  }
}
