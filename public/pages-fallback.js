/* Static-hosting fallback (GitHub Pages): direct Shamela tafsir lookup and
   browser speech synthesis when the Express API is unavailable. */
(() => {
  const BOOKS = {
    "ibn-kathir": {
      id: 23604,
      title: "تفسير القرآن العظيم",
      author: "ابن كثير",
    },
    tabari: {
      id: 7798,
      title: "جامع البيان عن تأويل آي القرآن",
      author: "الطبري",
    },
    saadi: {
      id: 4426,
      title: "تيسير الكريم الرحمن في تفسير كلام المنان",
      author: "السعدي",
    },
  };

  function normalizeArabic(value) {
    return String(value || "")
      .replace(/[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED]/g, "")
      .replace(/[\u0640\u0671]/g, "")
      .replace(/[إأآا]/g, "ا")
      .replace(/ؤ/g, "و")
      .replace(/ئ/g, "ي")
      .replace(/ة/g, "ه")
      .replace(/ى/g, "ي")
      .replace(/[^\u0621-\u064A\s]/g, " ")
      .replace(/\s+/g, " ")
      .trim();
  }

  function normalizeForMatch(value) {
    return normalizeArabic(value).replace(/\s+/g, "");
  }

  function parseToolResult(payload) {
    const text = payload?.result?.content
      ?.map((item) => item.text || "")
      .join("\n")
      .trim();
    if (!text) throw new Error("Empty Shamela response.");
    try {
      return JSON.parse(text);
    } catch {
      return text;
    }
  }

  async function callShamela(tool, args, signal) {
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
        params: { name: tool, arguments: args },
      }),
      signal,
    });
    if (!response.ok) {
      throw new Error(`Shamela request failed with ${response.status}.`);
    }
    const raw = await response.text();
    const dataLine = raw
      .split(/\r?\n/)
      .find((line) => line.startsWith("data:"));
    return parseToolResult(JSON.parse(dataLine ? dataLine.slice(5) : raw));
  }

  function getCitation(book, page) {
    const pageId = page?.page_id || page?.id;
    return {
      book: book.title,
      author: book.author,
      part: page?.part || null,
      page: page?.printed_page || page?.page || null,
      url: pageId
        ? `https://shamela.ws/book/${book.id}/${pageId}`
        : `https://shamela.ws/book/${book.id}`,
    };
  }

  function getSearchVariants(matchingText, surahName) {
    const words = normalizeArabic(matchingText).split(" ").filter(Boolean);
    const variants = [];
    const add = (value) => {
      const query = String(value || "").trim();
      if (query && !variants.includes(query)) variants.push(query);
    };
    add(words.join(" "));
    for (const size of [12, 10, 8, 6, 5, 4, 3]) {
      if (words.length <= size) continue;
      add(words.slice(0, size).join(" "));
      const middle = Math.floor((words.length - size) / 2);
      add(words.slice(middle, middle + size).join(" "));
      add(words.slice(-size).join(" "));
    }
    if (surahName && words.length) {
      add(`${normalizeArabic(surahName)} ${words.slice(0, 6).join(" ")}`);
    }
    return variants.slice(0, 18);
  }

  async function loadTafsirDirect({ source, surah, verse, ayah, surahName, signal }) {
    const book = BOOKS[source] || BOOKS["ibn-kathir"];
    const matchingText = ayah?.hafsText || ayah?.plain || ayah?.text || "";
    const normalizedAyah = normalizeForMatch(matchingText);
    if (!normalizedAyah) throw new Error("Missing ayah text for tafsir lookup.");
    const seen = new Set();
    const candidates = [];
    for (const query of getSearchVariants(matchingText, surahName)) {
      const found = await callShamela(
        "shamela_find_scoped",
        { book_id: book.id, query, limit: 10 },
        signal,
      );
      const results = Array.isArray(found) ? found : found?.results || [];
      for (const item of results) {
        const pageId = item.page_id || item.id;
        if (!pageId || seen.has(pageId)) continue;
        seen.add(pageId);
        const excerpt = String(item.excerpt || item.text || item.snippet || "");
        const normalizedExcerpt = normalizeForMatch(excerpt);
        let score = 0;
        if (normalizedExcerpt.includes(normalizedAyah)) score += 100;
        const words = normalizeArabic(matchingText).split(" ").filter(Boolean);
        const matched = words.filter((word) =>
          normalizedExcerpt.includes(normalizeForMatch(word)),
        ).length;
        score += words.length ? (matched / words.length) * 50 : 0;
        if (/سورة|الآية|قوله تعالى/.test(excerpt)) score += 5;
        candidates.push({ ...item, page_id: pageId, score });
      }
      if (candidates.some((candidate) => candidate.score >= 100)) break;
    }
    candidates.sort((a, b) => b.score - a.score);
    const best = candidates[0];
    if (!best || best.score < 35) {
      throw new Error("لم يتم العثور على تفسير موثّق لهذه الآية في المصدر المختار.");
    }
    const opened = await callShamela(
      "shamela_open_many",
      { book_id: book.id, page_ids: [best.page_id] },
      signal,
    );
    const pages = Array.isArray(opened) ? opened : opened?.pages || [];
    const page = pages[0] || best;
    const text = String(page.text || page.content || best.excerpt || "").trim();
    if (!text) throw new Error("Empty tafsir text from Shamela.");
    return {
      found: true,
      title: book.title,
      author: book.author,
      text,
      citation: getCitation(book, page),
      surah,
      verse,
    };
  }

  let activeUtterance = null;

  function speak(text, { rate = 1, onboundary, onend, onerror } = {}) {
    if (!("speechSynthesis" in window) || typeof SpeechSynthesisUtterance === "undefined") {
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
