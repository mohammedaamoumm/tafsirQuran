((root, factory) => {
  const speech = factory();
  if (typeof module === "object" && module.exports) {
    module.exports = speech;
  } else {
    root.TafsirSpeech = speech;
  }
})(globalThis, () => {
  "use strict";

  const MAX_TTS_CHARS = 700;
  const MIN_PARTIAL_RECITATION_WORDS = 8;
  const PAREN_PATTERN = /\(([^()]*)\)/g;
  const indexCache = new WeakMap();

  function normalizeArabic(value) {
    return String(value || "")
      .normalize("NFKC")
      .replace(/\u0648\u0670(?=\u0629|\u0627|\u0653?\u0627)/g, "\u0627")
      .replace(/\u0670/g, "\u0627")
      .replace(/[\u0622\u0623\u0625\u0671]/g, "\u0627")
      .replace(/[\u064B-\u065F\u06D6-\u06ED]/g, "")
      .replace(/\u0640/g, "")
      .replace(/\u0621(?=\p{L})/gu, "\u0627")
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

  function getVerseIndex(data, simpleQuran) {
    let cache = indexCache.get(data);
    if (!cache) {
      cache = new Map();
      indexCache.set(data, cache);
    }
    const cacheKey = simpleQuran || null;
    if (cache.has(cacheKey)) return cache.get(cacheKey);

    const records = [];
    const byKey = new Map();
    const addRecord = (ayah, keys, rawText) => {
      const text = normalizeArabic(rawText || "");
      if (!text) return;
      const record = {
        ayah,
        text,
        words: text.split(" ").filter(Boolean),
        keys,
      };
      records.push(record);
      for (const key of keys) {
        const existing = byKey.get(key);
        if (!existing || existing.text.length < record.text.length) byKey.set(key, record);
      }
    };

    if (simpleQuran) {
      for (const ayah of data.ayahs) {
        for (const key of getHafsKeys(ayah)) {
          const simpleText = simpleQuran[key];
          if (simpleText) {
            addRecord(ayah, [key], simpleText);
          } else if (ayah.hafs.start === ayah.hafs.end) {
            addRecord(ayah, [key], ayah.hafsText);
          }
        }
      }
    }
    if (!records.length) {
      for (const ayah of data.ayahs) {
        addRecord(ayah, getHafsKeys(ayah), ayah.hafsText);
      }
    }

    const longRecords = records
      .filter((record) => record.words.length >= 4 && record.text.length >= 24)
      .sort((first, second) => second.words.length - first.words.length);
    // Longest first, keyed by opening word, so narration scanning only compares
    // verses that could actually start at the current token.
    const longRecordsByFirstWord = new Map();
    for (const record of longRecords) {
      const firstWord = record.words[0];
      const bucket = longRecordsByFirstWord.get(firstWord);
      if (bucket) bucket.push(record);
      else longRecordsByFirstWord.set(firstWord, [record]);
    }

    const index = {
      records,
      byKey,
      longRecordsByFirstWord,
    };
    cache.set(cacheKey, index);
    return index;
  }

  function commonPrefixWords(firstWords, secondWords) {
    const length = Math.min(firstWords.length, secondWords.length);
    let matched = 0;
    while (matched < length && firstWords[matched] === secondWords[matched]) {
      matched += 1;
    }
    return matched;
  }

  function quoteMatchesRecord(normalizedQuote, quoteWords, record, allowTruncatedPrefix) {
    if (normalizedQuote.includes(record.text)) return true;
    if (record.text.includes(normalizedQuote)) return true;
    return Boolean(allowTruncatedPrefix && quoteWords.length >= 6 &&
      commonPrefixWords(quoteWords, record.words) >= 6);
  }

  function getContext(data, selectedAyah, selectedHafsKey, simpleQuran) {
    const selectedKeys = new Set();
    if (selectedHafsKey) selectedKeys.add(selectedHafsKey);
    if (selectedAyah?.hafs) {
      for (const key of getHafsKeys(selectedAyah)) selectedKeys.add(key);
    }
    const selectedSurah = selectedAyah?.hafs?.surah ||
      (selectedHafsKey ? Number(selectedHafsKey.split(":")[0]) : null);
    const selectedVerses = [...selectedKeys]
      .map((key) => Number(key.split(":")[1]))
      .filter(Number.isInteger);
    return {
      data,
      index: getVerseIndex(data, simpleQuran),
      selectedAyah,
      selectedKeys,
      selectedSurah,
      selectedVerses,
    };
  }

  function chooseCandidate(candidates, context) {
    const unique = new Map();
    for (const record of candidates) {
      const signature = record.keys.join(",");
      if (!unique.has(signature)) unique.set(signature, record);
    }
    const records = [...unique.values()];
    if (records.length === 1) return records[0].keys;

    if (context.selectedKeys.size) {
      const selectedMatches = records.filter((record) =>
        record.keys.some((key) => context.selectedKeys.has(key))
      );
      if (selectedMatches.length === 1) return selectedMatches[0].keys;
    }

    if (context.selectedSurah) {
      const sameSurah = records.filter((record) =>
        record.ayah.hafs.surah === context.selectedSurah
      );
      if (sameSurah.length === 1) return sameSurah[0].keys;
      if (sameSurah.length > 1 && context.selectedVerses.length) {
        const ranked = sameSurah
          .map((record) => ({
            record,
            distance: Math.min(...record.keys.map((key) => {
              const verse = Number(key.split(":")[1]);
              return Math.min(...context.selectedVerses.map((selected) =>
                Math.abs(selected - verse)
              ));
            })),
          }))
          .sort((first, second) => first.distance - second.distance);
        if (ranked[0].distance < (ranked[1]?.distance ?? Infinity)) {
          return ranked[0].record.keys;
        }
      }
    }
    return null;
  }

  function referenceMatchesQuote(normalizedQuote, quoteWords, referenceKeys, context, allowTruncatedPrefix) {
    return referenceKeys.every((key) => {
      const record = context.index.byKey.get(key);
      return Boolean(record &&
        quoteMatchesRecord(normalizedQuote, quoteWords, record, allowTruncatedPrefix));
    });
  }

  function findQuotedAyahKeys(quote, context, options = {}) {
    const {
      allowTruncatedPrefix = false,
      reference = null,
      minimumWords = 3,
    } = options;
    const normalizedQuote = normalizeArabic(quote);
    const quoteWords = normalizedQuote.split(" ").filter(Boolean);
    if (quoteWords.length < minimumWords) return null;

    if (reference) {
      const referenceKeys = parseVerseReference(reference, context.data);
      if (referenceKeys?.length &&
          referenceMatchesQuote(normalizedQuote, quoteWords, referenceKeys, context, allowTruncatedPrefix)) {
        return { keys: referenceKeys, fullMatch: true };
      }
    }

    const contained = [];
    for (const record of context.index.records) {
      if (normalizedQuote.includes(record.text)) {
        contained.push({ record, position: normalizedQuote.indexOf(record.text) });
      }
    }
    if (contained.length) {
      contained.sort((first, second) =>
        first.position - second.position ||
        second.record.words.length - first.record.words.length
      );
      return {
        keys: [...new Set(contained.flatMap(({ record }) => record.keys))],
        fullMatch: true,
      };
    }

    const partial = [];
    for (const record of context.index.records) {
      if (record.text.includes(normalizedQuote)) {
        partial.push(record);
      } else if (allowTruncatedPrefix && quoteWords.length >= 6 &&
          commonPrefixWords(quoteWords, record.words) >= 6) {
        partial.push(record);
      }
    }
    if (partial.length) {
      const keys = chooseCandidate(partial, context);
      if (keys?.length) return { keys, fullMatch: false };
    }

    const selectedAyah = context.selectedAyah;
    if (selectedAyah) {
      const selectedVerse = normalizeArabic(selectedAyah.hafsText || "");
      if (selectedVerse && (normalizedQuote.includes(selectedVerse) ||
          selectedVerse.includes(normalizedQuote))) {
        return {
          keys: getHafsKeys(selectedAyah),
          fullMatch: normalizedQuote.includes(selectedVerse),
        };
      }
    }
    return null;
  }

  function getReferenceAfter(text, offset) {
    const suffix = text.slice(offset, offset + 180);
    const match = suffix.match(/^\s*[\[(]\s*([^\]\)\r\n]{1,100}:[^\]\)\r\n]{1,70})[\])]/);
    return match?.[1] || null;
  }

  function isNumberOnly(content) {
    const stripped = String(content || "")
      .replace(/[٠-٩۰-۹\d\s.,،:؛;()\[\]\-–—]/g, "");
    return stripped.length === 0;
  }

  function getArabicWordCount(text) {
    return normalizeArabic(text).split(" ").filter(Boolean).length;
  }

  function shouldReciteQuote(match, wordCount) {
    return Boolean(
      match?.keys?.length &&
      (match.fullMatch || wordCount >= MIN_PARTIAL_RECITATION_WORDS)
    );
  }

  function collectQuoteSpans(text, context) {
    const spans = [];
    let cursor = 0;
    while (cursor < text.length) {
      const char = text[cursor];
      if (char === "﴿" || char === "{") {
        const closeChar = char === "﴿" ? "﴾" : "}";
        const closeIndex = text.indexOf(closeChar, cursor + 1);
        if (closeIndex >= 0) {
          const content = text.slice(cursor + 1, closeIndex);
          const wordCount = getArabicWordCount(content);
          if ((char === "{" && isNumberOnly(content)) || wordCount < 2) {
            if (char === "{" && isNumberOnly(content)) {
              spans.push({ start: cursor, end: closeIndex + 1, kind: "skip" });
            }
            cursor = closeIndex + 1;
            continue;
          }
          const reference = getReferenceAfter(text, closeIndex + 1);
          const match = findQuotedAyahKeys(content, context, {
            reference,
            allowTruncatedPrefix: false,
            minimumWords: 2,
          });
          if (!match?.keys?.length) {
            throw new Error("تعذر ربط آية مقتبسة بموضع موثوق في المصحف؛ أُوقفت القراءة الصوتية.");
          }
          if (shouldReciteQuote(match, wordCount)) {
            spans.push({ start: cursor, end: closeIndex + 1, kind: "quran", keys: match.keys });
          }
          cursor = closeIndex + 1;
          continue;
        }
        const trailing = text.slice(cursor + 1);
        if (trailing.trim()) {
          const wordCount = getArabicWordCount(trailing);
          if (char === "{" && isNumberOnly(trailing)) {
            spans.push({ start: cursor, end: text.length, kind: "skip" });
          } else if (wordCount >= 2) {
            const match = findQuotedAyahKeys(trailing, context, {
              allowTruncatedPrefix: true,
              minimumWords: 2,
            });
            if (!match?.keys?.length) {
              throw new Error("تعذر ربط آية مقتبسة بموضع موثوق في المصحف؛ أُوقفت القراءة الصوتية.");
            }
            if (shouldReciteQuote(match, wordCount)) {
              spans.push({ start: cursor, end: text.length, kind: "quran", keys: match.keys });
            }
          }
        }
        cursor = text.length;
        continue;
      }
      cursor += 1;
    }

    for (const match of text.matchAll(PAREN_PATTERN)) {
      const start = match.index;
      const end = start + match[0].length;
      if (spans.some((span) => start < span.end && end > span.start)) continue;
      const content = match[1];
      if (isNumberOnly(content) || content.trim().length < 4) continue;
      const wordCount = getArabicWordCount(content);
      if (wordCount < 2) continue;
      const reference = getReferenceAfter(text, end);
      const quoteMatch = findQuotedAyahKeys(content, context, {
        reference,
        allowTruncatedPrefix: false,
        minimumWords: 2,
      });
      if (shouldReciteQuote(quoteMatch, wordCount)) {
        spans.push({ start, end, kind: "quran", keys: quoteMatch.keys });
      }
    }
    return spans.sort((first, second) => first.start - second.start);
  }

  function tokenizeForVerseDetection(text) {
    const tokens = [];
    const pattern = /\S+/g;
    let match;
    while ((match = pattern.exec(text))) {
      const normalized = normalizeArabic(match[0]);
      if (!normalized) continue;
      for (const word of normalized.split(" ").filter(Boolean)) {
        tokens.push({
          word,
          rawStart: match.index,
          rawEnd: match.index + match[0].length,
        });
      }
    }
    return tokens;
  }

  function wordsMatchAt(tokens, startIndex, verseWords) {
    if (startIndex + verseWords.length > tokens.length) return false;
    for (let index = 0; index < verseWords.length; index += 1) {
      if (tokens[startIndex + index].word !== verseWords[index]) return false;
    }
    return true;
  }

  function cleanNarrationText(text) {
    return String(text || "")
      .replace(/ﷺ/g, " صلى الله عليه وسلم ")
      .replace(/﵀/g, " رحمه الله ")
      .replace(/[ۖۗۘۙۚۛۜ۞۩﴿﴾{}]/g, " ")
      .replace(/⦗\s*[\d٠-٩۰-۹]+\s*⦘/g, " ")
      .replace(/\((?:\s*[\d٠-٩۰-۹]+\s*)\)/g, " ")
      .replace(/\[(?:\s*[\d٠-٩۰-۹]+\s*)\]/g, " ")
      .replace(/\s+/g, " ")
      .trim();
  }

  function appendSentenceChunks(segments, sentence) {
    const words = sentence.split(/\s+/).filter(Boolean);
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

  function appendTextSegments(segments, text) {
    const cleaned = cleanNarrationText(text);
    if (!cleaned) return;
    const parts = cleaned.match(/[^.!؟?؛;\n]+[.!؟?؛;]*|\n+/g) || [cleaned];
    let pending = "";
    for (const rawPart of parts) {
      const part = rawPart.replace(/\s+/g, " ").trim();
      if (!part) continue;
      if (!pending) {
        pending = part;
      } else if (pending.length + part.length + 1 <= MAX_TTS_CHARS) {
        pending = `${pending} ${part}`;
      } else {
        appendSentenceChunks(segments, pending);
        pending = part;
      }
    }
    if (pending) appendSentenceChunks(segments, pending);
  }

  function appendNarrationWithVerses(segments, rawText, context) {
    if (!rawText) return;
    const tokens = tokenizeForVerseDetection(rawText);
    if (!tokens.length) {
      appendTextSegments(segments, rawText);
      return;
    }
    const matches = [];
    let tokenIndex = 0;
    while (tokenIndex < tokens.length) {
      const match = findLongRecordMatch(context.index, tokens, tokenIndex);
      if (!match) {
        tokenIndex += 1;
        continue;
      }
      matches.push({ tokenIndex, match });
      tokenIndex += match.words.length;
    }
    if (!matches.length) {
      appendTextSegments(segments, rawText);
      return;
    }

    let cursor = 0;
    for (const { tokenIndex: startIndex, match } of matches) {
      const rawStart = tokens[startIndex].rawStart;
      const rawEnd = tokens[startIndex + match.words.length - 1].rawEnd;
      if (rawStart > cursor) appendTextSegments(segments, rawText.slice(cursor, rawStart));
      for (const key of match.keys) segments.push({ type: "quran", key });
      cursor = rawEnd;
    }
    if (cursor < rawText.length) appendTextSegments(segments, rawText.slice(cursor));
  }

  function findLongRecordMatch(index, tokens, tokenIndex) {
    const candidates = index.longRecordsByFirstWord.get(tokens[tokenIndex].word);
    if (!candidates) return null;
    return candidates.find((record) => wordsMatchAt(tokens, tokenIndex, record.words)) || null;
  }

  function buildSpeechPlan(tafsir, data, selectedAyah, selectedHafsKey, simpleQuran = null) {
    const segments = [];
    const sourceText = `المصدر: ${tafsir.title}، المؤلف ${tafsir.author}. ${tafsir.citation.label}.`;
    appendTextSegments(segments, sourceText);

    const context = getContext(data, selectedAyah, selectedHafsKey, simpleQuran);
    const text = tafsir.text || "";
    const spans = collectQuoteSpans(text, context);
    let cursor = 0;
    for (const span of spans) {
      if (span.start < cursor) continue;
      appendNarrationWithVerses(segments, text.slice(cursor, span.start), context);
      if (span.kind === "quran") {
        for (const key of span.keys) segments.push({ type: "quran", key });
      }
      cursor = span.end;
    }
    appendNarrationWithVerses(segments, text.slice(cursor), context);
    return segments;
  }

  return {
    buildSpeechPlan,
    findCurrentTimingIndex,
    normalizeArabic,
    parseVerseReference,
  };
});
