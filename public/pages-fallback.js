/* Static-hosting fallback (GitHub Pages): direct Shamela tafsir lookup and
   browser speech synthesis when the Express API is unavailable.
   The tafsir lookup mirrors findTafsir() in server.js. */
(() => {
  const TAFSIR_BOOKS = {
    "ibn-kathir": {
      id: 8473, quranComId: 14, quranComSlug: "ar-tafsir-ibn-kathir",
      title: "تفسير ابن كثير",
      author: "إسماعيل بن عمر بن كثير",
    },
    tabari: {
      id: 7798, quranComId: 15, quranComSlug: "ar-tafsir-al-tabari",
      title: "جامع البيان عن تأويل آي القرآن",
      author: "محمد بن جرير الطبري",
    },
    saadi: {
      id: 42, quranComId: 91, quranComSlug: "ar-tafseer-al-saddi",
      title: "تيسير الكريم الرحمن في تفسير كلام المنان",
      author: "عبد الرحمن بن ناصر السعدي",
    },
  };

  async function fetchWithRetry(url, options = {}, { signal, timeoutMs = 15000, attempts = 3 } = {}) {
    let lastError;
    for (let attempt = 0; attempt < attempts; attempt += 1) {
      const controller = new AbortController();
      const onAbort = () => controller.abort(signal?.reason);
      if (signal?.aborted) throw signal.reason || new DOMException("Aborted", "AbortError");
      signal?.addEventListener("abort", onAbort, { once: true });
      const timer = setTimeout(() => controller.abort(new Error("timeout")), timeoutMs);
      try {
        const response = await fetch(url, { ...options, signal: controller.signal });
        if (response.ok || response.status < 500 || attempt === attempts - 1) return response;
        lastError = new Error(`HTTP ${response.status}`);
      } catch (error) {
        if (signal?.aborted) throw error;
        lastError = error;
        if (attempt === attempts - 1) throw error;
      } finally {
        clearTimeout(timer);
        signal?.removeEventListener("abort", onAbort);
      }
      await new Promise((resolve) => setTimeout(resolve, 400 * (attempt + 1)));
    }
    throw lastError || new Error("fetch failed");
  }

  function normalizeArabic(value) {
    return String(value || "")
      .normalize("NFKC")
      .replace(/[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED\u0640]/g, "")
      .replace(/[إأآٱ]/g, "ا")
      .replace(/ؤ/g, "و")
      .replace(/ئ/g, "ي")
      .replace(/ى/g, "ي")
      .replace(/ة/g, "ه")
      .replace(/[^\u0621-\u064A0-9\s]/g, " ")
      .replace(/\s+/g, " ")
      .trim();
  }

  function normalizeArabicForMatch(value) {
    return normalizeArabic(value).replace(/\s+/g, "");
  }

  function parseToolResult(payload) {
    if (payload.error) {
      throw new Error(payload.error.message || "تعذر الاتصال بالمكتبة الشاملة.");
    }
    const text = payload.result?.content?.find(
      (item) => item.type === "text",
    )?.text;
    if (!text) throw new Error("لم ترجع المكتبة الشاملة نصاً صالحاً.");
    return JSON.parse(text);
  }

  async function callShamela(name, args, signal) {
    const response = await fetchWithRetry("https://mcp.shamela.ws", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json, text/event-stream",
      },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: Date.now(),
        method: "tools/call",
        params: { name, arguments: args },
      }),
      }, { signal, timeoutMs: 10000, attempts: 2 });
    if (!response.ok) {
      throw new Error("تعذر الاتصال بالمكتبة الشاملة.");
    }
    const body = await response.text();
    const dataLines = body
      .split(/\r?\n/)
      .filter((line) => line.startsWith("data:"))
      .map((line) => line.slice(5).trim())
      .filter(Boolean);
    return parseToolResult(
      JSON.parse(dataLines.length ? dataLines[dataLines.length - 1] : body),
    );
  }

  function getSearchVariants(matchingText) {
    const words = normalizeArabic(matchingText).split(" ").filter(Boolean);
    const variants = [];
    const seen = new Set();
    const add = (phrase) => {
      const key = normalizeArabicForMatch(phrase);
      if (phrase.length >= 8 && !seen.has(key)) {
        seen.add(key);
        variants.push(phrase);
      }
    };
    for (const size of [8, 6, 5, 4, 3]) {
      for (let index = 0; index + size <= words.length; index += 1) {
        add(words.slice(index, index + size).join(" "));
      }
    }
    add(words.join(" "));
    return variants.slice(0, 18);
  }

  function pageContainsAyah(text, matchingText) {
    const normalizedPage = normalizeArabicForMatch(text);
    const words = normalizeArabic(matchingText).split(" ").filter(Boolean);
    if (!words.length) return false;
    const size = Math.min(6, words.length);
    for (let index = 0; index + size <= words.length; index += 1) {
      const phrase = normalizeArabicForMatch(
        words.slice(index, index + size).join(" "),
      );
      if (normalizedPage.includes(phrase)) return true;
    }
    return false;
  }

  function getCitation(markdown, book) {
    const match = String(markdown || "").match(
      /\[([^\]]+)\]\((https?:\/\/[^)]+)\)/,
    );
    return {
      label: match?.[1]?.trim() || `${book.title} — ${book.author}`,
      url: match?.[2] || `https://shamela.ws/book/${book.id}`,
    };
  }

  async function loadTafsirFromQuranCom({ source, hafsSurah, hafsVerse, signal }) {     const book = TAFSIR_BOOKS[source] || TAFSIR_BOOKS["ibn-kathir"];     if (!hafsSurah || !hafsVerse) return { found: false };     const response = await fetchWithRetry(       `https://api.quran.com/api/v4/tafsirs/${book.quranComId}/by_ayah/${hafsSurah}:${hafsVerse}`,       {}, { signal, timeoutMs: 10000, attempts: 3 },     );     if (!response.ok) throw new Error("تعذر الوصول إلى مصدر التفسير.");     const data = await response.json();     const html = data?.tafsir?.text || "";     const doc = new DOMParser().parseFromString(html, "text/html");     const text = (doc.body.textContent || "").replace(/\s+/g, " ").trim();     if (!text) return { found: false };     return {       found: true,       title: book.title,       author: book.author,       text,       citation: {         label: `${book.title} — ${book.author} (Quran.com)`,         url: `https://quran.com/${hafsSurah}:${hafsVerse}/tafsirs/${book.quranComSlug}`,       },     };   }    async function loadTafsirDirect({ source, matchingText, hafsSurah, hafsVerse, signal }) {     try {       const result = await loadTafsirFromShamela({ source, matchingText, signal });       if (result.found) return result;     } catch (error) {       if (error.name === "AbortError") throw error;     }     return loadTafsirFromQuranCom({ source, hafsSurah, hafsVerse, signal });   }    async function loadTafsirFromShamela({ source, matchingText, signal }) {
    const keys = Object.keys(TAFSIR_BOOKS);
    const start = Math.max(0, keys.indexOf(source));
    const orderedKeys = [...keys.slice(start), ...keys.slice(0, start)];
    const variants = getSearchVariants(matchingText);
    for (const key of orderedKeys) {
      const book = TAFSIR_BOOKS[key];
      for (const query of variants) {
        const found = await callShamela(
          "shamela_find_scoped",
          {
            book_ids: [book.id],
            difficulty: "easy",
            limit: 3,
            query,
          },
          signal,
        );
        const pageIds = (found.results || [])
          .map((result) => result.page_id)
          .filter(Boolean);
        if (!pageIds.length) continue;
        const opened = await callShamela(
          "shamela_open_many",
          {
            pages: pageIds.map((pageId) => ({
              book_id: book.id,
              page_id: pageId,
              scope: "page",
              max_chars: 12000,
            })),
          },
          signal,
        );
        const pages = opened.pages || [];
        const sources = opened.sources || [];
        for (let index = 0; index < pages.length; index += 1) {
          const page = pages[index];
          if (!pageContainsAyah(page.text, matchingText)) continue;
          return {
            found: true,
            title: book.title,
            author: book.author,
            text: page.text.trim(),
            citation: getCitation(sources[index]?.citation?.markdown, book),
          };
        }
      }
    }
    return { found: false };
  }

  let activeUtterance = null;

  function splitSpeechText(text, maxLength = 180) {
    const chunks = [];
    let current = "";
    for (const word of text.split(" ")) {
      if (current && current.length + word.length + 1 > maxLength) {
        chunks.push(current);
        current = word;
      } else {
        current = current ? `${current} ${word}` : word;
      }
    }
    if (current) chunks.push(current);
    return chunks;
  }

  async function edgeTtsAudioUrl(text, rate) {   const token = "6A5AA1D4EAFF4E9FB37E23D68491D6F4";   let ticks = (BigInt(Math.floor(Date.now() / 1000)) + 11644473600n) * 10000000n;   ticks -= ticks % 3000000000n;   const gec = window.EdgeGecV2.generate(ticks, token);   void 0;   const url = `wss://speech.platform.bing.com/consumer/speech/synthesize/readaloud/edge/v1?TrustedClientToken=${token}&Sec-MS-GEC=${gec}&Sec-MS-GEC-Version=2-143.0.3650.75`;   const escapeXml = (value) => value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");   const ratePercent = `${rate >= 1 ? "+" : ""}${Math.round((rate - 1) * 100)}%`;   const requestId = crypto.randomUUID().replace(/-/g, "");   const timestamp = new Date().toISOString();   return await new Promise((resolve, reject) => {     const socket = new WebSocket(url);     const parts = [];     const timer = setTimeout(() => { try { socket.close(); } catch {} reject(new Error("edge-tts-timeout")); }, 30000);     socket.binaryType = "arraybuffer";     socket.onerror = () => { clearTimeout(timer); reject(new Error("edge-tts-error")); };     socket.onopen = () => {       socket.send(`X-Timestamp:${timestamp}
Content-Type:application/json; charset=utf-8
Path:speech.config

{"context":{"synthesis":{"audio":{"metadataoptions":{"sentenceBoundaryEnabled":"false","wordBoundaryEnabled":"false"},"outputFormat":"audio-24khz-48kbitrate-mono-mp3"}}}}`);       socket.send(`X-RequestId:${requestId}
Content-Type:application/ssml+xml
X-Timestamp:${timestamp}Z
Path:ssml

<speak version='1.0' xmlns='http://www.w3.org/2001/10/synthesis' xml:lang='ar-SA'><voice name='ar-SA-HamedNeural'><prosody pitch='+0Hz' rate='${ratePercent}' volume='+0%'>${escapeXml(text)}</prosody></voice></speak>`);     };     socket.onmessage = (event) => {       if (typeof event.data === "string") {         if (event.data.includes("Path:turn.end")) {           clearTimeout(timer);           try { socket.close(); } catch {}           if (parts.length) resolve(URL.createObjectURL(new Blob(parts, { type: "audio/mpeg" })));           else reject(new Error("edge-tts-empty"));         }         return;       }       const view = new DataView(event.data);       const headerLength = view.getUint16(0);       parts.push(event.data.slice(2 + headerLength));     };   }); } function speakWithEdgeTts(cleanText, { rate, onboundary, onend, onerror }) {   const chunks = splitSpeechText(cleanText, 350);   const offsets = [];   let total = 0;   for (const chunk of chunks) { offsets.push(total); total += chunk.length + 1; }   const audio = new Audio();   audio.playsInline = true;   audio.preload = "auto";   let index = 0;   let canceled = false;   let started = false;   let objectUrl = null; audio.muted = true; audio.src = "data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAIA+AAACABAAZGF0YQAAAAA="; window.__tafsirSpeechAudio = audio; void audio.play().catch(() => {}); const prefetched = new Map(); const chunkUrl = (i) => { if (!prefetched.has(i)) { const p = fetch(`https://tafsir-quran-nine.vercel.app/api/tts?voice=ar-SA-HamedNeural&rate=${Math.round(((Number(rate) || 1) - 1) * 100)}&text=${encodeURIComponent(chunks[i])}`).then(async (r) => { if (!r.ok) throw new Error("tts-proxy-" + r.status); return URL.createObjectURL(await r.blob()); }); p.catch(() => prefetched.delete(i)); prefetched.set(i, p); } return prefetched.get(i); };   async function playChunk() {     if (canceled) return;     if (index >= chunks.length) { onend?.(); return; }     try {       objectUrl = await chunkUrl(index);       if (canceled) { URL.revokeObjectURL(objectUrl); return; }       audio.muted = false; audio.src = objectUrl;       await audio.play();       if (index + 1 < chunks.length) void chunkUrl(index + 1).catch(() => {}); started = true; if (index + 1 < chunks.length) void chunkUrl(index + 1).catch(() => {});     } catch (error) {       if (!canceled && error && error.name === "AbortError" && (playChunk.aborts = (playChunk.aborts || 0) + 1) <= 4) { setTimeout(() => void playChunk(), 400); return; } if (!canceled && !started && index === 0 && !playChunk.retried) { playChunk.retried = true; void playChunk(); return; } if (!canceled && !started && index === 0) { speakWithGoogleTts(cleanText, { rate, onboundary, onend, onerror }); return; }       if (!canceled) onerror?.(error);     }   }   audio.ontimeupdate = () => {     if (audio.duration > 0) onboundary?.(offsets[index] + Math.floor((audio.currentTime / audio.duration) * chunks[index].length));   };   audio.onended = () => {     objectUrl = null;     index += 1;     void playChunk();   };   void playChunk();   return {     pause: () => audio.pause(),     resume: () => { void audio.play().catch(() => {}); },     cancel: () => { canceled = true; audio.pause(); audio.removeAttribute("src"); },   }; } function speakWithGoogleTts(cleanText, { rate, onboundary, onend, onerror }) {
    const chunks = splitSpeechText(cleanText);
    const offsets = [];
    let offset = 0;
    for (const chunk of chunks) { offsets.push(offset); offset += chunk.length + 1; }
    let index = 0;
    let canceled = false;
    const audio = window.__tafsirSpeechAudio || (window.__tafsirSpeechAudio = new Audio()); audio.muted = false; audio.referrerPolicy = "no-referrer"; audio.playsInline = true; audio.preload = "auto";
    audio.preservesPitch = false; audio.playbackRate = Math.min(2, Math.max(0.5, (Number(rate) || 1) * 0.85));
    const controller = {
      paused: false,
      pause() { controller.paused = true; audio.pause(); },
      resume() { controller.paused = false; audio.play().catch((error) => { if (!canceled) onerror?.(error); }); },
      cancel() { canceled = true; controller.paused = false; audio.pause(); audio.removeAttribute("src"); },
    };
    const playNext = () => {
      if (canceled) return;
      if (index >= chunks.length) { onend?.(); return; }
      const chunk = chunks[index];
      audio.src = `https://translate.google.com/translate_tts?ie=UTF-8&client=tw-ob&tl=ar&q=${encodeURIComponent(chunk)}`;
      audio.preservesPitch = false; audio.playbackRate = Math.min(2, Math.max(0.5, (Number(rate) || 1) * 0.85));
      audio.play().catch((error) => { if (!canceled) onerror?.(error); });
    };
    audio.addEventListener("timeupdate", () => {
      if (canceled || !audio.duration) return;
      const fraction = Math.min(1, audio.currentTime / audio.duration);
      onboundary?.(offsets[index] + fraction * chunks[index].length, cleanText.length);
    });
    audio.addEventListener("ended", () => { index += 1; playNext(); });
    audio.addEventListener("error", () => {
      if (!canceled && audio.getAttribute("src")) onerror?.(new Error("Browser speech failed: audio"));
    });
    playNext();
    return controller;
  }

  function speak(text, { rate = 1, onboundary, onend, onerror } = {}) {
    const cleanText = String(text || "")
      .replace(/\u0640/g, "")
      .replace(/ﷺ/g, "صلى الله عليه وسلم")
      .replace(/\s+/g, " ")
      .trim();
    if (!cleanText) throw new Error("Aucun texte à lire.");
    const voices = "speechSynthesis" in window ? window.speechSynthesis.getVoices() : [];
    const arabicVoice =
      voices.find((voice) => /^ar[-_]/i.test(voice.lang) && /majed|hamed|tarik|naayf|shakir|bassam|maged|male|رجل/i.test(voice.name)) ||
      voices.find((voice) => /^ar[-_]/i.test(voice.lang) && /majed|hamed|tarik|naayf|shakir|bassam|maged|male/i.test(voice.name)) ||
      null;
    if (true) { // Voix neuronale masculine professionnelle ar-SA-HamedNeural en priorité
      return speakWithEdgeTts(cleanText, { rate, onboundary, onend, onerror });
    }
    const utterance = new SpeechSynthesisUtterance(cleanText);
    utterance.lang = arabicVoice.lang || "ar-SA";
    utterance.voice = arabicVoice;
    utterance.rate = Math.min(2, Math.max(0.5, Number(rate) || 1));
    utterance.pitch = 0.85;
    let canceled = false;
    let delegate = null;
    const controller = {
      paused: false,
      pause() { controller.paused = true; if (delegate) delegate.pause(); else window.speechSynthesis.pause(); },
      resume() { controller.paused = false; if (delegate) delegate.resume(); else window.speechSynthesis.resume(); },
      cancel() { canceled = true; controller.paused = false; if (delegate) delegate.cancel(); if (activeUtterance === utterance) activeUtterance = null; window.speechSynthesis.cancel(); },
    };
    utterance.onboundary = (event) => {
      if (!canceled && typeof event.charIndex === "number") onboundary?.(event.charIndex, cleanText.length);
    };
    utterance.onend = () => {
      if (activeUtterance === utterance) activeUtterance = null;
      if (!canceled && !delegate) onend?.();
    };
    utterance.onerror = (event) => {
      if (activeUtterance === utterance) activeUtterance = null;
      if (canceled || event.error === "canceled" || event.error === "interrupted") return;
      delegate = speakWithEdgeTts(cleanText, { rate, onboundary, onend, onerror });
      if (controller.paused) delegate.pause();
    };
    activeUtterance = utterance;
    window.speechSynthesis.cancel();
    window.speechSynthesis.speak(utterance);
    return controller;
  }

  let islamHouseItemsPromise = null;

  function loadIslamHouseItems() {
    if (!islamHouseItemsPromise) {
      islamHouseItemsPromise = (async () => {
        const pageUrl = (pageNumber) => `https://api3.islamhouse.com/v3/paV29H2gm56kvLPy/main/get-author-items/2827792/audios/ar/ar/${pageNumber}/50/json`;
        const loadPage = async (pageNumber) => {
          const response = await fetchWithRetry(pageUrl(pageNumber), {}, { timeoutMs: 12000, attempts: 3 });
          if (!response.ok) throw new Error("تعذر الاتصال بمكتبة IslamHouse.");
          return response.json();
        };
        const first = await loadPage(1);
        const items = [...(first.data || [])];
        if (first.links?.next) {
          const rest = await Promise.allSettled(
            Array.from({ length: 9 }, (_, index) => loadPage(index + 2)),
          );
          for (const page of rest) {
            if (page.status === "fulfilled") items.push(...(page.value.data || []));
          }
        }
        if (!items.length) throw new Error("تعذر الاتصال بمكتبة IslamHouse.");
        return items;
      })().catch((error) => {
        islamHouseItemsPromise = null;
        throw error;
      });
    }
    return islamHouseItemsPromise;
  }

  async function findRecordedTafsir(surahNumber, startVerse, endVerse, surahs) {   const normalizeDigits = (value) => String(value || "").replace(/[٠-٩]/g, (d) => "٠١٢٣٤٥٦٧٨٩".indexOf(d));   const parseRange = (title) => {     const match = normalizeDigits(title).match(/(\d+)\s*(?:-|إلى|الى)\s*(\d+)/);     return match ? { start: Number(match[1]), end: Number(match[2]) } : null;   };   const surahNames = (surahs || []).map((surah) => normalizeArabic(surah.name));   const identifySurah = (title) => {     const normalized = normalizeArabic(normalizeDigits(title));     const byNumber = normalized.match(/سورة\s*(\d{1,3})/);     if (byNumber && Number(byNumber[1]) >= 1 && Number(byNumber[1]) <= 114) return Number(byNumber[1]);     for (let i = 0; i < surahNames.length; i += 1) {       if (surahNames[i] && normalized.includes(surahNames[i])) return i + 1;     }     return null;   };   const items = await loadIslamHouseItems();   const surahData = (surahs || []).find((surah) => surah.n === surahNumber);   const segments = [];   for (const item of items) {     if (!normalizeArabic(item.title || "").includes(normalizeArabic("تفسير ابن كثير"))) continue;     for (const attachment of item.attachments || []) {       if (attachment.extension_type?.toUpperCase() !== "MP3" || !/^https:\/\/d1\.islamhouse\.com\/data\/ar\/ih_sounds\//.test(attachment.url || "")) continue;       const description = String(attachment.description || "");       const matchedSurah = identifySurah(description) || identifySurah(item.title);       if (matchedSurah !== surahNumber) continue;       const range = description.match(/[\[({]\s*([\d٠-٩۰-۹]+)\s*(?:[-–—]|إلى|الى)\s*([\d٠-٩۰-۹]+|آخر\s+السورة)\s*[\])}]/);       const single = range ? null : description.match(/الآي[ةه]\s*[\[({]\s*([\d٠-٩۰-۹]+)\s*[\])}]/);       let start;       let end;       if (range) { start = Number(normalizeDigits(range[1])); end = /آخر\s+السورة/.test(range[2]) ? (surahData?.ayahsHafs || start) : Number(normalizeDigits(range[2])); }       else if (single) { start = Number(normalizeDigits(single[1])); end = start; }       else { start = 1; end = surahData?.ayahsHafs || 1; }       if (!Number.isInteger(start) || start < 1 || end < start) continue;       const publisher = item.prepared_by?.find((person) => person.kind === "source");       segments.push({ itemId: item.id, itemTitle: item.title, itemUrl: `https://islamhouse.com/ar/audios/${item.id}/`, author: "محمد علي محمد ثاني", publisher: publisher?.title || "IslamHouse", surah: surahNumber, surahName: surahData?.name || "", start, end, description, audioUrl: attachment.url });     }   }   const segment = segments.filter((item) => item.start <= endVerse && item.end >= startVerse).sort((a, b) => Number(!(a.start <= startVerse && a.end >= endVerse)) - Number(!(b.start <= startVerse && b.end >= endVerse)) || (a.end - a.start) - (b.end - b.start))[0];   return segment ? { found: true, ...segment } : { found: false }; } window.TafsirPagesFallback = { loadTafsirDirect, speak, findRecordedTafsir };
})();
