/* Static-hosting fallback (GitHub Pages): direct Shamela tafsir lookup and
   browser speech synthesis when the Express API is unavailable.
   The tafsir lookup mirrors findTafsir() in server.js. */
(() => {
  const TAFSIR_BOOKS = {
    "ibn-kathir": {
      key: "ibn-kathir",
      bookId: 8473,
      title: "تفسير ابن كثير — ط ابن الجوزي",
      author: "ابن كثير",
    },
    tabari: {
      key: "tabari",
      bookId: 43,
      title: "تفسير الطبري — ط شاكر",
      author: "الطبري",
    },
    saadi: {
      key: "saadi",
      bookId: 42,
      title: "تفسير السعدي — تيسير الكريم الرحمن",
      author: "السعدي",
    },
  };

  function normalizeArabic(value) {
    return String(value || "")
      .normalize("NFKD")
      .replace(/[\u064B-\u065F\u0670\u0640\u06D6-\u06ED]/g, "")
      .replace(/[إأآٱ]/g, "ا")
      .replace(/ؤ/g, "و")
      .replace(/ئ/g, "ي")
      .replace(/ى/g, "ي")
      .replace(/ة/g, "ه")
      .replace(/[^\u0627-\u064A0-9\s]/g, " ")
      .replace(/\s+/g, " ")
      .trim();
  }

  function parseToolResult(payload) {
    const content = payload?.result?.content || [];
    const text = content.find((item) => item.type === "text")?.text;
    if (!text) throw new Error("لم تُرجع المكتبة الشاملة نتيجة صالحة.");
    try {
      return JSON.parse(text);
    } catch {
      return text;
    }
  }

  async function callShamela(name, args, signal) {
    const response = await fetch("https://mcp.shamela.ws", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        accept: "application/json, text/event-stream",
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
      throw new Error("تعذر الاتصال بالمكتبة الشاملة الآن.");
    }
    const body = await response.text();
    const dataLine = body
      .split(/\r?\n/)
      .find((line) => line.startsWith("data:"));
    return parseToolResult(JSON.parse(dataLine ? dataLine.slice(5).trim() : body));
  }

  function orderedBooks(source) {
    const preferred = TAFSIR_BOOKS[source] || TAFSIR_BOOKS["ibn-kathir"];
    return [
      preferred,
      ...Object.values(TAFSIR_BOOKS).filter((book) => book.key !== preferred.key),
    ];
  }

  function getSearchVariants(matchingText) {
    const normalized = normalizeArabic(matchingText);
    const words = normalized.split(" ").filter(Boolean);
    const variants = [normalized];
    for (const length of [14, 10, 8, 6, 4]) {
      if (words.length > length) {
        variants.push(words.slice(0, length).join(" "));
        variants.push(words.slice(-length).join(" "));
      }
    }
    return [...new Set(variants.filter((value) => value.length >= 8))];
  }

  function pageContainsAyah(text, matchingText) {
    const normalizedPage = normalizeArabic(text);
    const words = normalizeArabic(matchingText).split(" ").filter(Boolean);
    if (!words.length) return false;
    const phraseLength = Math.min(words.length, 10);
    for (let start = 0; start + phraseLength <= words.length; start += 1) {
      if (normalizedPage.includes(words.slice(start, start + phraseLength).join(" "))) {
        return true;
      }
    }
    if (words.length <= 10) {
      return normalizedPage.includes(words.join(" "));
    }
    return false;
  }

  function cleanTafsirText(text) {
    return String(text || "")
      .replace(/\[\[.*?\]\]/g, "")
      .replace(/\n{3,}/g, "\n\n")
      .trim()
      .slice(0, 14000);
  }

  async function loadTafsirDirect({ source, surah, verse, matchingText, signal }) {
    const variants = getSearchVariants(matchingText);
    for (const book of orderedBooks(source)) {
      for (const query of variants) {
        const found = await callShamela(
          "shamela_find_scoped",
          {
            book_ids: [book.bookId],
            difficulty: "easy",
            limit: 3,
            query,
          },
          signal,
        );
        const results = found?.results || [];
        if (!results.length) continue;
        const pageIds = results.map((result) => result.page_id).filter(Boolean);
        if (!pageIds.length) continue;
        const opened = await callShamela(
          "shamela_open_many",
          { book_id: book.bookId, page_ids: pageIds },
          signal,
        );
        const pages = opened?.pages || [];
        for (const page of pages) {
          if (!pageContainsAyah(page.text, matchingText)) continue;
          return {
            found: true,
            surah,
            verse,
            source: book.key,
            preferredSource: source,
            book: book.title,
            author: book.author,
            text: cleanTafsirText(page.text),
            citation: page.citation_markdown || "",
            pageId: page.page_id,
          };
        }
      }
    }
    throw new Error("لم يُعثر على تفسير مطابق لهذه الآية في الكتب المختارة.");
  }

  let activeUtterance = null;

  function speak(text, { rate = 1, onboundary, onend, onerror } = {}) {
    if (
      !("speechSynthesis" in window) ||
      typeof SpeechSynthesisUtterance === "undefined"
    ) {
      throw new Error("La synthèse vocale du navigateur n’est pas disponible.");
    }
    const cleanText = String(text || "")
      .replace(/\u0640/g, "")
      .replace(/ﷺ/g, "صلى الله عليه وسلم")
      .replace(/\s+/g, " ")
      .trim();
    if (!cleanText) throw new Error("Aucun texte à lire.");
    const utterance = new SpeechSynthesisUtterance(cleanText);
    utterance.lang = "ar-SA";
    utterance.rate = Math.min(2, Math.max(0.5, Number(rate) || 1));
    utterance.pitch = 1;
    const voices = window.speechSynthesis.getVoices();
    utterance.voice =
      voices.find((voice) => /^ar[-_]/i.test(voice.lang) && /sa/i.test(voice.lang)) ||
      voices.find((voice) => /^ar[-_]/i.test(voice.lang)) ||
      null;
    let canceled = false;
    const controller = {
      paused: false,
      pause() {
        controller.paused = true;
        window.speechSynthesis.pause();
      },
      resume() {
        controller.paused = false;
        window.speechSynthesis.resume();
      },
      cancel() {
        canceled = true;
        controller.paused = false;
        if (activeUtterance === utterance) activeUtterance = null;
        window.speechSynthesis.cancel();
      },
    };
    utterance.onboundary = (event) => {
      if (!canceled && typeof event.charIndex === "number") {
        onboundary?.(event.charIndex, cleanText.length);
      }
    };
    utterance.onend = () => {
      if (activeUtterance === utterance) activeUtterance = null;
      if (!canceled) onend?.();
    };
    utterance.onerror = (event) => {
      if (activeUtterance === utterance) activeUtterance = null;
      if (!canceled && event.error !== "canceled" && event.error !== "interrupted") {
        onerror?.(new Error(`Browser speech failed: ${event.error || "unknown"}`));
      }
    };
    activeUtterance = utterance;
    window.speechSynthesis.cancel();
    window.speechSynthesis.speak(utterance);
    return controller;
  }

  window.TafsirPagesFallback = { loadTafsirDirect, speak };
})();
