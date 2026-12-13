((root, factory) => {
  const speech = factory();
  if (typeof module === "object" && module.exports) {
    module.exports = speech;
  } else {
    root.TafsirSpeech = speech;
  }
})(globalThis, () => {
  "use strict";

  const QUOTE_PATTERN = /﴿([^﴿﴾]+)﴾|\{([^{}]+)\}/g;
  const MAX_TTS_CHARS = 700;

  function normalizeArabic(value) {
    return value
      .normalize("NFKC")
      .replace(/\u0670/g, "\u0627")
      .replace(/[\u0622\u0623\u0625\u0671]/g, "\u0627")
      .replace(/[\u064B-\u065F\u06D6-\u06ED]/g, "")
      .replace(/\u0640/g, "")
      .replace(/(^|\s)ء(?=\p{L})/gu, "$1ا")
      .replace(/ياا(?=يها)/g, "يا ")
      .replace(/اا/g, "ا")
      .replace(/\u0649/g, "\u064A")
      .replace(/[^\p{L}\p{N}\s]/gu, " ")
      .replace(/يا\s+يها/g, "يا ايها")
      .replace(/\s+/g, " ")
      .trim();
  }

  function toAsciiDigits(value) {
    return String(value)
      .replace(/[٠-٩]/g, (digit) => String("٠١٢٣٤٥٦٧٨٩".indexOf(digit)))
      .replace(/[۰-۹]/g, (digit) => String("۰۱۲۳۴۵۶۷۸۹".indexOf(digit)));
  }

  function findCurrentTimingIndex(timings, currentTime) {
    if (!timings.length) return -1;
    let low = 0;
    let high = timings.length;
    while (low < high) {
      const middle = Math.floor((low + high) / 2);
      if (timings[middle][1] <= currentTime) low = middle + 1;
      else high = middle;
    }
    return Math.max(0, low - 1);
  }

  function keysForSpan(surah, start, end, data) {
    const keys = [];
    for (let verse = start; verse <= end; verse += 1) {
      const exists = data.ayahs.some((ayah) =>
        ayah.hafs.surah === surah && verse >= ayah.hafs.start && verse <= ayah.hafs.end
      );
      if (!exists) return null;
      keys.push(`${surah}:${verse}`);
    }
    return keys;
  }

  function parseVerseReference(reference, data) {
    const separator = reference.lastIndexOf(":");
    if (separator < 0) return null;

    const rawSurah = normalizeArabic(reference.slice(0, separator).replace(/سورة/g, ""));
    const surah = data.surahs.find((item) =>
      normalizeArabic(item.name) === rawSurah
    ) || data.surahs.find((item) => String(item.n) === rawSurah);
    if (!surah) return null;

    const verseNumbers = [];
    const numberPattern = /([\d٠-٩۰-۹]+)(?:\s*[-–]\s*([\d٠-٩۰-۹]+))?/g;
    for (const match of reference.slice(separator + 1).matchAll(numberPattern)) {
      const start = Number(toAsciiDigits(match[1]));
      const end = match[2] ? Number(toAsciiDigits(match[2])) : start;
      if (!Number.isInteger(start) || !Number.isInteger(end) ||
          start < 1 || end < start || end - start > 100) {
        return null;
      }
      for (let verse = start; verse <= end; verse += 1) verseNumbers.push(verse);
    }

    const keys = [];
    for (const verse of verseNumbers) {
      const spanKeys = keysForSpan(surah.n, verse, verse, data);
      if (!spanKeys) return null;
      keys.push(...spanKeys);
    }
    return [...new Set(keys)];
  }

  function getHafsKeys(ayah) {
    const keys = [];
    for (let verse = ayah.hafs.start; verse <= ayah.hafs.end; verse += 1) {
      keys.push(`${ayah.hafs.surah}:${verse}`);
    }
    return keys;
  }

  function findQuotedAyahKeys(quote, data, selectedAyah, selectedHafsKey, allowTruncatedPrefix = false) {
    const normalizedQuote = normalizeArabic(quote);
    const quoteWords = normalizedQuote.split(" ").filter(Boolean);
    if (quoteWords.length < 3) return null;

    const containedVerses = new Map();
    const partialMatches = new Map();
    for (const ayah of data.ayahs) {
      const verse = normalizeArabic(ayah.hafsText || "");
      if (!verse) continue;
      const keys = getHafsKeys(ayah);
      if (normalizedQuote.includes(verse)) {
        keys.forEach((key) => containedVerses.set(key, key));
      } else if (verse.includes(normalizedQuote)) {
        const spanKey = `${ayah.hafs.surah}:${ayah.hafs.start}-${ayah.hafs.end}`;
        partialMatches.set(spanKey, keys);
      } else if (allowTruncatedPrefix) {
        const verseWords = verse.split(" ").filter(Boolean);
        const commonPrefixLength = quoteWords.findIndex((word, index) => word !== verseWords[index]);
        const matchingWords = commonPrefixLength < 0
          ? Math.min(quoteWords.length, verseWords.length)
          : commonPrefixLength;
        if (matchingWords >= 6) {
          const spanKey = `${ayah.hafs.surah}:${ayah.hafs.start}-${ayah.hafs.end}`;
          partialMatches.set(spanKey, keys);
        }
      }
    }
    if (containedVerses.size) return [...containedVerses.keys()];
    if (partialMatches.size === 1) {
      return [...partialMatches.values()][0];
    }

    if (selectedAyah) {
      const selectedVerse = normalizeArabic(selectedAyah.hafsText || "");
      if (selectedVerse && (normalizedQuote.includes(selectedVerse) ||
          selectedVerse.includes(normalizedQuote))) {
        return selectedHafsKey ? [selectedHafsKey] : getHafsKeys(selectedAyah);
      }
    }
    return null;
  }

  function getReferenceAfter(text, offset) {
    const suffix = text.slice(offset, offset + 180);
    const match = suffix.match(/^\s*[\[(]\s*([^\]\)\r\n]{1,100}:[^\]\)\r\n]{1,70})[\])]/);
    return match?.[1] || null;
  }

  function appendTextSegments(segments, text) {
    const words = text.split(/\s+/).filter(Boolean);
    let chunk = "";
    for (const word of words) {
      const next = chunk ? `${chunk} ${word}` : word;
      if (next.length > MAX_TTS_CHARS && chunk) {
        segments.push({ type: "text", text: chunk });
        chunk = word;
      } else {
        chunk = next;
      }
    }
    if (chunk) segments.push({ type: "text", text: chunk });
  }

  function buildSpeechPlan(tafsir, data, selectedAyah, selectedHafsKey) {
    const segments = [];
    const sourceText = `المصدر: ${tafsir.title}، المؤلف ${tafsir.author}. ${tafsir.citation.label}.`;
    appendTextSegments(segments, sourceText);

    const text = tafsir.text || "";
    const openingMarkers = (text.match(/﴿/g) || []).length;
    const closingMarkers = (text.match(/﴾/g) || []).length;
    const openingBraces = (text.match(/\{/g) || []).length;
    const closingBraces = (text.match(/\}/g) || []).length;
    const incompleteQuoteStart = text.lastIndexOf("﴿");
    const hasTruncatedFinalQuote = openingMarkers === closingMarkers + 1 &&
      incompleteQuoteStart > text.lastIndexOf("﴾") &&
      text.slice(incompleteQuoteStart + 1).trim().length > 0;
    if ((!hasTruncatedFinalQuote && openingMarkers !== closingMarkers) ||
        openingMarkers > closingMarkers + 1 || openingBraces !== closingBraces) {
      throw new Error("تعذر تحديد حدود آية قرآنية في نص التفسير؛ أُوقفت القراءة الصوتية.");
    }

    let cursor = 0;
    const quotes = [...text.matchAll(QUOTE_PATTERN)];
    if (hasTruncatedFinalQuote) {
      quotes.push({
        index: incompleteQuoteStart,
        0: text.slice(incompleteQuoteStart),
        1: text.slice(incompleteQuoteStart + 1),
      });
    }
    for (const match of quotes) {
      appendTextSegments(segments, text.slice(cursor, match.index));
      const reference = getReferenceAfter(text, match.index + match[0].length);
      const quote = match[1] || match[2];
      const referenceKeys = reference && parseVerseReference(reference, data);
      const referenceTexts = referenceKeys?.map((key) => {
        const [surah, verse] = key.split(":").map(Number);
        const ayah = data.ayahs.find((item) =>
          item.hafs.surah === surah && verse >= item.hafs.start && verse <= item.hafs.end
        );
        return normalizeArabic(ayah?.hafsText || "");
      }) || [];
      const normalizedQuote = normalizeArabic(quote);
      const referenceMatchesQuote = referenceKeys?.length &&
        referenceTexts.every((verse) => verse && normalizedQuote.includes(verse));
      const keys = (referenceMatchesQuote && referenceKeys) ||
        findQuotedAyahKeys(
          quote,
          data,
          selectedAyah,
          selectedHafsKey,
          hasTruncatedFinalQuote && match.index === incompleteQuoteStart
        );
      if (!keys?.length) {
        throw new Error("تعذر ربط آية مقتبسة بموضع موثوق في المصحف؛ أُوقفت القراءة الصوتية.");
      }
      keys.forEach((key) => segments.push({ type: "quran", key }));
      cursor = match.index + match[0].length;
    }
    appendTextSegments(segments, text.slice(cursor));

    const unmarkedText = hasTruncatedFinalQuote
      ? text.slice(0, incompleteQuoteStart).replace(QUOTE_PATTERN, " ")
      : text.replace(QUOTE_PATTERN, " ");
    const normalizedUnmarkedText = normalizeArabic(unmarkedText);
    const hasUnmarkedVerse = data.ayahs.some((ayah) => {
      const verse = normalizeArabic(ayah.hafsText || "");
      return verse.length >= 24 && normalizedUnmarkedText.includes(verse);
    });
    if (hasUnmarkedVerse) {
      throw new Error("يوجد نص قرآني غير محدد بعلامة اقتباس موثوقة؛ أُوقفت القراءة الصوتية.");
    }

    return segments;
  }

  return {
    buildSpeechPlan,
    findCurrentTimingIndex,
    normalizeArabic,
    parseVerseReference,
  };
});
