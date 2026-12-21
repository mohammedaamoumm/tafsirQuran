/* Proxy TTS gratuit (fonction Vercel Hobby) : voix masculine arabe
   professionnelle ar-SA-HamedNeural via Microsoft Edge read-aloud,
   appelé côté serveur avec le jeton Sec-MS-GEC v2.
   GET /api/tts?text=...&voice=ar-SA-HamedNeural&rate=0 -> MP3 (CORS). */
import WebSocket from "ws"; import { generateGec, TRUSTED_CLIENT_TOKEN, GEC_VERSION } from "../cloudflare/tts-worker.js";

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

function synthesize(text, voice, ratePercent) {
  return new Promise((resolve, reject) => {
    const connectionId = crypto.randomUUID().replace(/-/g, "");
    const url = "wss://speech.platform.bing.com/consumer/speech/synthesize/readaloud/edge/v1"
      + `?TrustedClientToken=${TRUSTED_CLIENT_TOKEN}&ConnectionId=${connectionId}`
      + `&Sec-MS-GEC=${generateGec()}&Sec-MS-GEC-Version=${GEC_VERSION}`;
    const ws = new WebSocket(url, { headers: { "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36 Edg/143.0.0.0", "Origin": "chrome-extension://jdiccldimpdaibmpdkjnbmckianbfold" } });
    ws.binaryType = "arraybuffer";
    const chunks = [];
    const timer = setTimeout(() => { try { ws.close(); } catch (e) {} reject(new Error("edge-timeout")); }, 25000);
    ws.onopen = () => {
      const timestamp = new Date().toISOString();
      ws.send(`X-Timestamp:${timestamp}\r\nContent-Type:application/json; charset=utf-8\r\nPath:speech.config\r\n\r\n`
        + JSON.stringify({ context: { synthesis: { audio: { metadataoptions: { sentenceBoundaryEnabled: "false", wordBoundaryEnabled: "false" }, outputFormat: "audio-24khz-48kbitrate-mono-mp3" } } } }));
      const rate = `${ratePercent >= 0 ? "+" : ""}${ratePercent}%`;
      const ssml = `<speak version='1.0' xmlns='http://www.w3.org/2001/10/synthesis' xml:lang='ar-SA'>`
        + `<voice name='${voice}'><prosody pitch='+0Hz' rate='${rate}' volume='+0%'>${escapeXml(text)}</prosody></voice></speak>`;
      ws.send(`X-RequestId:${connectionId}\r\nContent-Type:application/ssml+xml\r\nX-Timestamp:${timestamp}Z\r\nPath:ssml\r\n\r\n${ssml}`);
    };
    ws.onmessage = (event) => {
      if (typeof event.data === "string") {
        if (event.data.includes("Path:turn.end")) { clearTimeout(timer); try { ws.close(); } catch (e) {} finish(); }
        return;
      }
      const buf = new Uint8Array(event.data);
      if (buf.length < 2) return;
      const headerLen = (buf[0] << 8) | buf[1];
      const header = new TextDecoder().decode(buf.slice(2, 2 + headerLen));
      if (header.includes("Path:audio")) chunks.push(buf.slice(2 + headerLen));
    };
    ws.onerror = () => { clearTimeout(timer); reject(new Error("edge-ws-error")); };
    ws.onclose = () => { clearTimeout(timer); finish(); };
    let finished = false;
    function finish() {
      if (finished) return;
      finished = true;
      if (!chunks.length) { reject(new Error("edge-no-audio")); return; }
      const total = chunks.reduce((n, c) => n + c.length, 0);
      const out = new Uint8Array(total);
      let pos = 0;
      for (const c of chunks) { out.set(c, pos); pos += c.length; }
      resolve(out);
    }
  });
}

export const GET = (request) => handler(request); export const POST = (request) => handler(request); export const OPTIONS = (request) => handler(request); async function handler(request) {
  const origin = request.headers.get("origin") || "";
  const headers = cors(origin);
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers });
  const url = new URL(request.url);
  let text = url.searchParams.get("text") || "";
  let voice = url.searchParams.get("voice") || "ar-SA-HamedNeural";
  let rate = Number(url.searchParams.get("rate") || 0);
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
  rate = Math.max(-50, Math.min(100, Number.isFinite(rate) ? rate : 0));
  try {
    const audio = await synthesize(text, voice, rate);
    return new Response(audio, { headers: { ...headers, "Content-Type": "audio/mpeg", "Cache-Control": "public, max-age=86400" } });
  } catch (error) {
    return new Response(JSON.stringify({ error: String((error && error.message) || error) }),
      { status: 502, headers: { ...headers, "Content-Type": "application/json" } });
  }
}
