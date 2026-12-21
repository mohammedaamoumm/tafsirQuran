/* Proxy TTS gratuit pour tafsirQuran (Cloudflare Worker, plan gratuit).
   Voix masculine arabe professionnelle ar-SA-HamedNeural via Microsoft
   Edge read-aloud, appelé côté serveur avec le jeton Sec-MS-GEC v2.
   Usage : GET /?text=...&voice=ar-SA-HamedNeural&rate=0  -> MP3 (CORS). */

export const TRUSTED_CLIENT_TOKEN = "6A5AA1D4EAFF4E9FB37E23D68491D6F4";
export const GEC_VERSION = "2-143.0.3650.75";
const ALLOWED_VOICES = new Set([
  "ar-SA-HamedNeural",
  "ar-EG-ShakirNeural",
  "ar-QA-MoazNeural",
  "ar-AE-HamdanNeural",
  "ar-KW-FahedNeural",
  "ar-MA-JamalNeural",
  "ar-DZ-IsmaelNeural",
  "ar-TN-HediNeural",
]);
const ALLOWED_ORIGINS = new Set([
  "https://mohammedaamoumm.github.io",
  "http://localhost:3000",
  "http://127.0.0.1:3000",
]);

function corsHeaders(origin) {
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

/* ---- Sec-MS-GEC v2 (CS64 + SHA-256 salé) ---- */
const K = [0x428a2f98,0x71374491,0xb5c0fbcf,0xe9b5dba5,0x3956c25b,0x59f111f1,0x923f82a4,0xab1c5ed5,0xd807aa98,0x12835b01,0x243185be,0x550c7dc3,0x72be5d74,0x80deb1fe,0x9bdc06a7,0xc19bf174,0xe49b69c1,0xefbe4786,0x0fc19dc6,0x240ca1cc,0x2de92c6f,0x4a7484aa,0x5cb0a9dc,0x76f988da,0x983e5152,0xa831c66d,0xb00327c8,0xbf597fc7,0xc6e00bf3,0xd5a79147,0x06ca6351,0x14292967,0x27b70a85,0x2e1b2138,0x4d2c6dfc,0x53380d13,0x650a7354,0x766a0abb,0x81c2c92e,0x92722c85,0xa2bfe8a1,0xa81a664b,0xc24b8b70,0xc76c51a3,0xd192e819,0xd6990624,0xf40e3585,0x106aa070,0x19a4c116,0x1e376c08,0x2748774c,0x34b0bcb5,0x391c0cb3,0x4ed8aa4a,0x5b9cca4f,0x682e6ff3,0x748f82ee,0x78a5636f,0x84c87814,0x8cc70208,0x90befffa,0xa4506ceb,0xbef9a3f7,0xc67178f2];
const INIT = [0x6a09e667,0xbb67ae85,0x3c6ef372,0xa54ff53a,0x510e527f,0x9b05688c,0x1f83d9ab,0x5be0cd19];
const STATE = [0xfd9fbea2,0x91243ce7,0xbe499094,0xcd2e1e0a,0x6c006f49,0x04bd35ab,0xfeb0a7e4,0x03effbd2];
const SCHED = [0xeb24bf9e,0x1558691f,0xa0c09ee2,0x0cfa32ba,0xa622ee8c,0xd1dd9491,0xc0dd25a0,0xf9e70ab6,0xf0c31573,0x7058ce4e,0x7188e606,0x00e5ab33,0xd258b060,0x72766564];
const COEFF = [[0xe82e91b1,0xb32700d0],[0x44de24c6,0x88dff51d],[0x3beb65bc,0x29514038],[0xc89c5933,0xb328cbdf],[0x8d1ec211,0xd405b4d5],[0x314ef5d5,0x26e55f3c],[0xe92491b1,0x607801c6],[0xf0a5b9d5,0x82b2c1fb],[0x06064cf3,0xfa51a3da],[0xda79fa60,0x207cc464],[0xbed20560,0x3c3c74f3],[0x89f9c9f8,0xd2d14b61],[0x35fa38c6,0xbb04a2c1],[0xcb49e3c6,0xc5626167]];
const u32 = (x) => x >>> 0;
const rol16 = (v) => u32((v << 16) | (v >>> 16));
const rotr = (v, n) => u32((v >>> n) | (v << (32 - n)));
const sigma0 = (v) => u32(rotr(v, 7) ^ rotr(v, 18) ^ (v >>> 3));
const sigma1 = (v) => u32(rotr(v, 17) ^ rotr(v, 19) ^ (v >>> 10));
const mul = (a, b) => u32(Math.imul(a, b));
function expand(words, first) {
  for (let i = first; i < 64; i += 1) {
    words[i] = u32(sigma1(words[i - 2]) + words[i - 7] + sigma0(words[i - 15]) + words[i - 16]);
  }
}
function rounds(state, words, first) {
  let [a, b, c, d, e, f, g, h] = state;
  const constants = first === 14 ? [...K.slice(0, 14), 0xc9dc06a7, ...K.slice(15)] : K;
  for (let i = first; i < 64; i += 1) {
    const s1 = u32(rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25));
    const ch = u32((e & f) ^ (~e & g));
    const t1 = u32(h + s1 + ch + constants[i] + words[i]);
    const s0 = u32(rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22));
    const maj = u32((a & b) ^ (a & c) ^ (b & c));
    const t2 = u32(s0 + maj);
    h = g; g = f; f = e; e = u32(d + t1); d = c; c = b; b = a; a = u32(t1 + t2);
  }
  return [a, b, c, d, e, f, g, h].map(u32);
}
function shaInit(data) {
  const words = new Array(14).fill(0);
  words.push((data[0] << 16) | (data[1] << 8) | data[2]);
  words.push(u32((data[3] << 24) | (data[4] << 16) | (data[5] << 8) | data[6]));
  for (let i = 16; i < 30; i += 1) {
    let value = SCHED[i - 16];
    if (i - 2 >= 14) value += i === 16 ? u32(sigma1(words[i - 2]) ^ 0x000b92c0) : sigma1(words[i - 2]);
    if (i - 7 >= 14) value += words[i - 7];
    if (i - 15 >= 14) value += i === 29 ? u32(sigma0(words[i - 15]) ^ 0x059c0b80) : sigma0(words[i - 15]);
    words.push(u32(value));
  }
  words.push(u32(sigma1(words[28]) + words[23] + sigma0(words[15]) + words[14] + 0xc9dc06a7 - 0xc19bf174));
  expand(words, 31);
  const working = rounds(STATE, words, 14);
  return INIT.map((x, i) => u32(x + working[i]));
}
function shaDigest(data) {
  const length = 57 + data.length;
  const zeros = ((55 - length) % 64 + 64) % 64;
  const padded = [...data.slice(7), 0x80, ...new Array(zeros).fill(0)];
  const bitLength = length * 8;
  for (let shift = 56; shift >= 0; shift -= 8) padded.push(Math.floor(bitLength / 2 ** shift) % 256);
  let state = shaInit(data.slice(0, 7));
  for (let offset = 0; offset < padded.length; offset += 64) {
    const words = [];
    for (let i = 0; i < 16; i += 1) {
      const j = offset + i * 4;
      words.push(u32((padded[j] << 24) | (padded[j + 1] << 16) | (padded[j + 2] << 8) | padded[j + 3]));
    }
    expand(words, 16);
    const working = rounds(state, words, 0);
    state = state.map((x, i) => u32(x + working[i]));
  }
  return state.flatMap((w) => [w >>> 24, (w >>> 16) & 255, (w >>> 8) & 255, w & 255]);
}
function cs64(data, digest) {
  const le = (o) => u32(digest[o] | (digest[o + 1] << 8) | (digest[o + 2] << 16) | (digest[o + 3] << 24));
  const keyA = u32(le(0) | 1);
  const keyB = u32(le(4) | 1);
  const factors = [mul(keyA, 0x82893933), mul(keyB, 0x82893933)];
  const terms = COEFF.map(([coef], i) => mul(coef, factors[i % 2]));
  const offsets = COEFF.map(([, off]) => off);
  const input = [0, ...data];
  while (input.length % 4) input.push(0);
  const words = [];
  for (let i = 0; i < input.length; i += 4) {
    words.push(u32(input[i] | (input[i + 1] << 8) | (input[i + 2] << 16) | (input[i + 3] << 24)));
  }
  if (words.length % 2) words.push(0);
  words.forEach((word, index) => {
    let term = Math.imul(word, index % 2 ? keyB : keyA);
    let offset = Math.imul(rol16(word), index % 2 ? 0xc31713db : 0xef0569fb);
    if (index === 0) { term += Math.imul(0xf2f90b1a, factors[0]); offset += 0x0b1a0000; }
    terms.push(u32(term));
    offsets.push(u32(offset));
  });
  let swapAcc = 0, swapLast = 0, state = 0, acc = 0;
  for (let i = 0; i < terms.length; i += 2) {
    const x = terms[i], y = terms[i + 1];
    let t = rol16(u32(offsets[i] + x));
    let q = mul(t, 0x76f50f34);
    swapAcc = u32(swapAcc + u32(Math.imul(rol16(q), 0xc3efea97) + q));
    t = rol16(u32(offsets[i + 1] + y));
    q = mul(t, 0x1881ce3c);
    swapLast = u32(Math.imul(rol16(q), 0x35bd1ec9) + q);
    swapAcc = u32(swapAcc + swapLast);
    state = u32(Math.imul(state, keyA) + x);
    state = mul(rol16(state), 0xcf98b111);
    state = mul(rol16(state), 0x87085b9f);
    state = mul(rol16(state), 0x12ceb96d);
    state = mul(rol16(state), 0x257e1d83);
    acc = u32(acc + state);
    t = u32(Math.imul(state, keyB) + y);
    t = mul(rol16(t), 0xa27416f5);
    t = mul(rol16(t), 0xd38396ff);
    state = mul(rol16(mul(rol16(t), 0x7c932b89)), 0xbfa49f69);
    acc = u32(acc + state);
  }
  return [u32(swapLast ^ state), u32(swapAcc ^ acc)];
}
export function generateGec() {
  let ticks = (BigInt(Math.floor(Date.now() / 1000)) + 11644473600n) * 10000000n;
  ticks -= ticks % 3000000000n;
  const data = [...`${ticks}${TRUSTED_CLIENT_TOKEN}`].map((c) => c.charCodeAt(0));
  const digest = shaDigest(data);
  const hex = (bytes) => bytes.map((b) => b.toString(16).padStart(2, "0")).join("").toUpperCase();
  const csHex = cs64(data, digest).map((w) => hex([w & 255, (w >>> 8) & 255, (w >>> 16) & 255, w >>> 24])).join("");
  return `${csHex}-${hex(digest)}`;
}

async function synthesize(text, voice, ratePercent) {
  const connectionId = crypto.randomUUID().replace(/-/g, "");
  const url = "https://speech.platform.bing.com/consumer/speech/synthesize/readaloud/edge/v1"
    + `?TrustedClientToken=${TRUSTED_CLIENT_TOKEN}&ConnectionId=${connectionId}`
    + `&Sec-MS-GEC=${generateGec()}&Sec-MS-GEC-Version=${GEC_VERSION}`;
  const resp = await fetch(url, {
    headers: {
      "Upgrade": "websocket",
      "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36 Edg/143.0.0.0",
      "Origin": "chrome-extension://jdiccldimpdaibmpdkjnbmckianbfold",
    },
  });
  const ws = resp.webSocket;
  if (!ws) throw new Error(`edge-handshake-${resp.status}`);
  ws.accept();
  const chunks = [];
  const done = new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("edge-timeout")), 25000);
    ws.addEventListener("message", (event) => {
      if (typeof event.data === "string") {
        if (event.data.includes("Path:turn.end")) { clearTimeout(timer); resolve(); }
        return;
      }
      const buf = new Uint8Array(event.data);
      if (buf.length < 2) return;
      const headerLen = (buf[0] << 8) | buf[1];
      const header = new TextDecoder().decode(buf.slice(2, 2 + headerLen));
      if (header.includes("Path:audio")) chunks.push(buf.slice(2 + headerLen));
    });
    ws.addEventListener("error", () => { clearTimeout(timer); reject(new Error("edge-ws-error")); });
    ws.addEventListener("close", () => { clearTimeout(timer); resolve(); });
  });
  const timestamp = new Date().toISOString();
  ws.send(`X-Timestamp:${timestamp}\r\nContent-Type:application/json; charset=utf-8\r\nPath:speech.config\r\n\r\n`
    + JSON.stringify({ context: { synthesis: { audio: { metadataoptions: { sentenceBoundaryEnabled: "false", wordBoundaryEnabled: "false" }, outputFormat: "audio-24khz-48kbitrate-mono-mp3" } } } }));
  const rate = `${ratePercent >= 0 ? "+" : ""}${ratePercent}%`;
  const ssml = `<speak version='1.0' xmlns='http://www.w3.org/2001/10/synthesis' xml:lang='ar-SA'>`
    + `<voice name='${voice}'><prosody pitch='+0Hz' rate='${rate}' volume='+0%'>${escapeXml(text)}</prosody></voice></speak>`;
  ws.send(`X-RequestId:${connectionId}\r\nContent-Type:application/ssml+xml\r\nX-Timestamp:${timestamp}Z\r\nPath:ssml\r\n\r\n${ssml}`);
  await done;
  try { ws.close(); } catch (e) { /* ignore */ }
  if (!chunks.length) throw new Error("edge-no-audio");
  const total = chunks.reduce((n, c) => n + c.length, 0);
  const out = new Uint8Array(total);
  let pos = 0;
  for (const c of chunks) { out.set(c, pos); pos += c.length; }
  return out;
}

export default {
  async fetch(request) {
    const origin = request.headers.get("Origin") || "";
    const cors = corsHeaders(origin);
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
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
    if (!text) return new Response(JSON.stringify({ ok: true, service: "tafsir-tts", voice: "ar-SA-HamedNeural" }), { headers: { ...cors, "Content-Type": "application/json" } });
    if (!ALLOWED_VOICES.has(voice)) voice = "ar-SA-HamedNeural";
    rate = Math.max(-50, Math.min(100, Number.isFinite(rate) ? rate : 0));
    try {
      const audio = await synthesize(text, voice, rate);
      return new Response(audio, { headers: { ...cors, "Content-Type": "audio/mpeg", "Cache-Control": "public, max-age=86400" } });
    } catch (error) {
      return new Response(JSON.stringify({ error: String(error && error.message || error) }), { status: 502, headers: { ...cors, "Content-Type": "application/json" } });
    }
  },
};
