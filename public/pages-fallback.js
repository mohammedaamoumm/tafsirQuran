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
    const response = await fetch("https://mcp.shamela.ws", {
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
      signal,
    });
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

  async function loadTafsirFromQuranCom({ source, hafsSurah, hafsVerse, signal }) {     const book = TAFSIR_BOOKS[source] || TAFSIR_BOOKS["ibn-kathir"];     if (!hafsSurah || !hafsVerse) return { found: false };     const response = await fetch(       `https://api.quran.com/api/v4/tafsirs/${book.quranComId}/by_ayah/${hafsSurah}:${hafsVerse}`,       { signal },     );     if (!response.ok) throw new Error("تعذر الوصول إلى مصدر التفسير.");     const data = await response.json();     const html = data?.tafsir?.text || "";     const doc = new DOMParser().parseFromString(html, "text/html");     const text = (doc.body.textContent || "").replace(/\s+/g, " ").trim();     if (!text) return { found: false };     return {       found: true,       title: book.title,       author: book.author,       text,       citation: {         label: `${book.title} — ${book.author} (Quran.com)`,         url: `https://quran.com/${hafsSurah}:${hafsVerse}/tafsirs/${book.quranComSlug}`,       },     };   }    async function loadTafsirDirect({ source, matchingText, hafsSurah, hafsVerse, signal }) {     try {       const result = await loadTafsirFromShamela({ source, matchingText, signal });       if (result.found) return result;     } catch (error) {       if (error.name === "AbortError") throw error;     }     return loadTafsirFromQuranCom({ source, hafsSurah, hafsVerse, signal });   }    async function loadTafsirFromShamela({ source, matchingText, signal }) {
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

  function splitSpeechText(text) {
    const chunks = [];
    let current = "";
    for (const word of text.split(" ")) {
      if (current && current.length + word.length + 1 > 180) {
        chunks.push(current);
        current = word;
      } else {
        current = current ? `${current} ${word}` : word;
      }
    }
    if (current) chunks.push(current);
    return chunks;
  }

  function speakWithGoogleTts(cleanText, { rate, onboundary, onend, onerror }) {
    const chunks = splitSpeechText(cleanText);
    const offsets = [];
    let offset = 0;
    for (const chunk of chunks) { offsets.push(offset); offset += chunk.length + 1; }
    let index = 0;
    let canceled = false;
    const audio = new Audio(); audio.referrerPolicy = "no-referrer"; audio.playsInline = true; audio.preload = "auto";
    audio.playbackRate = Math.min(2, Math.max(0.5, Number(rate) || 1));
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
      audio.src = `https://translate.googleapis.com/translate_tts?ie=UTF-8&client=gtx&tl=ar&q=${encodeURIComponent(chunk)}`;
      audio.playbackRate = Math.min(2, Math.max(0.5, Number(rate) || 1));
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
      voices.find((voice) => /^ar[-_]/i.test(voice.lang) && /sa/i.test(voice.lang)) ||
      voices.find((voice) => /^ar[-_]/i.test(voice.lang)) ||
      null;
    if (!arabicVoice || typeof SpeechSynthesisUtterance === "undefined") {
      return speakWithGoogleTts(cleanText, { rate, onboundary, onend, onerror });
    }
    const utterance = new SpeechSynthesisUtterance(cleanText);
    utterance.lang = arabicVoice.lang || "ar-SA";
    utterance.voice = arabicVoice;
    utterance.rate = Math.min(2, Math.max(0.5, Number(rate) || 1));
    utterance.pitch = 1;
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
      delegate = speakWithGoogleTts(cleanText, { rate, onboundary, onend, onerror });
      if (controller.paused) delegate.pause();
    };
    activeUtterance = utterance;
    window.speechSynthesis.cancel();
    window.speechSynthesis.speak(utterance);
    return controller;
  }

  window.TafsirPagesFallback = { loadTafsirDirect, speak };
})();
