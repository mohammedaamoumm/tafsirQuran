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

  function normalizeArabicForMatch(value) {
    return normalizeArabic(value)
      .replace(/\u0627/g, "")
      .replace(/[\u0624\u0626]/g, "\u0621")
      .replace(/\u0629/g, "\u0647")
      .replace(/\s+/g, " ")
      .trim();
  }

  const BASMALA_MATCH_TEXT = normalizeArabicForMatch("بِسْمِ اللَّهِ الرَّحْمَٰنِ الرَّحِيمِ");

  function stripLeadingBasmala(normalizedText) {
    if (!normalizedText || normalizedText === BASMALA_MATCH_TEXT) return normalizedText;
    const prefix = `${BASMALA_MATCH_TEXT} `;
    return normalizedText.startsWith(prefix)
      ? normalizedText.slice(prefix.length).trim()
      : normalizedText;
  }

  function stripEmbeddedAyahNumbers(value) {
    return String(value || "").replace(
      /[\(\[\{]\s*[\d٠-٩۰-۹]+(?:\s*[-–—،,]\s*[\d٠-٩۰-۹]+)*\s*[\)\]\}]/g,
      " "
    );
  }

  function containsPhrase(text, phrase) {
    if (!text || !phrase) return false;
    return ` ${text} `.includes(` ${phrase} `);
  }

  function toAsciiDigits(value) {
    return String(value)
      .replace(/[٠-٩]/g, (digit) => String("٠١٢٣٤٥٦٧٨٩".indexOf(digit)))
      .replace(/[۰-۹]/g, (digit) => String("۰۱۲۳۴۵۶۷۸۹".indexOf(digit)));
  }

  function progressBetween(startSeconds, endSeconds, currentSeconds) {
    const start = Number(startSeconds);
    const end = Number(endSeconds);
    const current = Number(currentSeconds);
    if (!Number.isFinite(start) || !Number.isFinite(end) || !Number.isFinite(current) || end <= start) return 0;
    return Math.max(0, Math.min(1, (current - start) / (end - start)));
  }

  function hasReachedSeekTarget(currentSeconds, targetSeconds, toleranceSeconds = 0.05) {
    const current = Number(currentSeconds);
    const target = Number(targetSeconds);
    const tolerance = Number(toleranceSeconds);
    if (!Number.isFinite(current) || !Number.isFinite(target)) return false;
    return current >= target - (Number.isFinite(tolerance) ? Math.max(0, tolerance) : 0);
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


  // GoldenQuran verse timings are Hafs-numbered and start at the basmala,
  // while Sheikh Al-Kouchi's audio files open with the isti'adha and the
  // sheikh repeats phrases (waqf/ibtida'), so raw timings drift seconds
  // away from the voice. The anchors below are the measured first-word
  // starts in the actual audio (word-level transcription + silence
  // detection, 2026-12-21) for Al-Fatiha (page 3) and the start of
  // Al-Baqara through page 5. Later verses keep the last measured offset,
  // and other surahs get the measured isti'adha offset only.
  const ALKOUCHI_MEASURED_STARTS = {
    1: { 1: 2.96, 2: 6.22, 3: 10.36, 4: 13.5, 5: 15.8, 6: 20.2, 7: 23.7 },
    2: {
      1: 3.79, 2: 13.36, 3: 17.2, 4: 23.12, 5: 36.34, 6: 53.56,
      7: 74.14, 8: 88.84, 9: 99.3, 10: 112.26, 11: 125.24, 12: 134.84,
      13: 142.06,
    },
  };
  const ALKOUCHI_INTRO_OFFSET_SECONDS = 2.9;

  function calibrateAlkouchiTimings(surah, timings) {
    if (!Array.isArray(timings) || !timings.length) return timings;
    const measured = ALKOUCHI_MEASURED_STARTS[Number(surah)];
    if (!measured) {
      return timings.map(([verse, start]) => [verse, Math.round((start + ALKOUCHI_INTRO_OFFSET_SECONDS) * 100) / 100]);
    }
    const measuredVerses = Object.keys(measured).map(Number).sort((a, b) => a - b);
    const lastMeasured = measuredVerses[measuredVerses.length - 1];
    const lastTiming = timings.find(([verse]) => verse === lastMeasured);
    const tailOffset = lastTiming ? measured[lastMeasured] - lastTiming[1] : ALKOUCHI_INTRO_OFFSET_SECONDS;
    let previousStart = 0;
    return timings.map(([verse, start]) => {
      const calibrated = measured[verse] !== undefined
        ? measured[verse]
        : start + tailOffset;
      // Keep starts strictly increasing even if a source timing changes.
      const value = Math.max(calibrated, previousStart + 0.05);
      previousStart = value;
      return [verse, Math.round(value * 100) / 100];
    });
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
    const addRecord = (ayah, keys, rawText, stripBasmala = false) => {
      let text = normalizeArabicForMatch(rawText || "");
      if (stripBasmala) text = stripLeadingBasmala(text);
      if (!text) return;
      const record = {
        ayah,
        text,
        words: text.split(" ").filter(Boolean),
        keys,
      };
      records.push(record);
      for (const key of keys) {
        if (byKey.has(key)) continue;
        byKey.set(key, record);
      }
    };

    if (simpleQuran) {
      const indexedKeys = new Set();
      for (const ayah of data.ayahs) {
        for (const key of getHafsKeys(ayah)) {
          if (indexedKeys.has(key)) continue;
          indexedKeys.add(key);
          const simpleText = simpleQuran[key];
          const surahNumber = Number(key.split(":")[0]);
          if (simpleText) {
            addRecord(ayah, [key], simpleText, surahNumber !== 1);
          } else if (ayah.hafs.start === ayah.hafs.end) {
            addRecord(ayah, [key], ayah.hafsText, false);
          }
        }
      }
      // The local Mushaf uses Warsh verse groupings, so a Hafs key such as
      // 1:1 can be absent from data.ayahs even though the simple index has it.
      for (const [key, simpleText] of Object.entries(simpleQuran)) {
        if (indexedKeys.has(key) || !simpleText) continue;
        const [surahNumber, verseNumber] = key.split(":").map(Number);
        const fallbackAyah = data.ayahs.find((ayah) =>
          ayah.hafs.surah === surahNumber &&
          verseNumber >= ayah.hafs.start &&
          verseNumber <= ayah.hafs.end
        ) || data.ayahs.find((ayah) => ayah.s === surahNumber && ayah.a === verseNumber);
        if (!fallbackAyah) continue;
        indexedKeys.add(key);
        addRecord(
          {
            ...fallbackAyah,
            hafs: { ...fallbackAyah.hafs, surah: surahNumber, start: verseNumber, end: verseNumber },
          },
          [key],
          simpleText,
          surahNumber !== 1
        );
      }
    }
    if (!records.length) {
      for (const ayah of data.ayahs) {
        addRecord(ayah, getHafsKeys(ayah), ayah.hafsText, false);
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
    if (containsPhrase(normalizedQuote, record.text)) return true;
    if (containsPhrase(record.text, normalizedQuote)) return true;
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

  function findContainedMatch(normalizedText, context) {
    const contained = [];
    const seen = new Set();
    for (const record of context.index.records) {
      if (!record.text || !containsPhrase(normalizedText, record.text)) continue;
      const signature = record.keys.join(",");
      if (seen.has(signature)) continue;
      seen.add(signature);
      contained.push({
        record,
        position: normalizedText.indexOf(record.text),
      });
    }
    if (!contained.length) return null;

    // A short verse text can be a literal substring of a longer verse (for
    // example Al-Fatiha 1:3 inside the basmala or another quoted verse). Keep
    // the longest text when one matched record strictly contains another.
    contained.sort((first, second) =>
      second.record.text.length - first.record.text.length ||
      first.position - second.position
    );
    const nonNested = [];
    for (const match of contained) {
      const nested = nonNested.some(({ record }) =>
        record.text !== match.record.text &&
        containsPhrase(record.text, match.record.text)
      );
      if (!nested) nonNested.push(match);
    }

    const byText = new Map();
    for (const match of nonNested) {
      const group = byText.get(match.record.text);
      if (group) group.push(match);
      else byText.set(match.record.text, [match]);
    }
    const selected = [];
    for (const group of byText.values()) {
      if (group.length === 1) {
        selected.push(group[0]);
        continue;
      }
      const keys = chooseCandidate(group.map(({ record }) => record), context);
      if (!keys?.length) return null;
      selected.push({ ...group[0], record: { ...group[0].record, keys } });
    }
    if (!selected.length) return null;
    selected.sort((first, second) => first.position - second.position);
    return {
      keys: [...new Set(selected.flatMap(({ record }) => record.keys))],
      fullMatch: true,
    };
  }

  function findPartialMatch(normalizedText, context, allowTruncatedPrefix) {
    const words = normalizedText.split(" ").filter(Boolean);
    const partial = [];
    for (const record of context.index.records) {
      if (containsPhrase(record.text, normalizedText)) {
        partial.push(record);
      } else if (allowTruncatedPrefix && words.length >= 6 &&
          commonPrefixWords(words, record.words) >= 6) {
        partial.push(record);
      }
    }
    if (!partial.length) return null;
    const keys = chooseCandidate(partial, context);
    return keys?.length ? { keys, fullMatch: false } : null;
  }

  function splitQuoteFragments(quote) {
    return stripEmbeddedAyahNumbers(quote)
      .split(/\s*\*\s*|\n+/)
      .map((part) => stripLeadingBasmala(normalizeArabicForMatch(part)))
      .filter((part) => part && /[\p{L}]/u.test(part));
  }

  function findQuotedAyahKeys(quote, context, options = {}) {
    const {
      allowTruncatedPrefix = false,
      reference = null,
      minimumWords = 3,
    } = options;
    const fullNormalized = normalizeArabicForMatch(stripEmbeddedAyahNumbers(quote));
    const fullWords = fullNormalized.split(" ").filter(Boolean);
    if (fullWords.length < minimumWords) return null;
    const normalizedQuote = stripLeadingBasmala(fullNormalized);
    const quoteWords = normalizedQuote.split(" ").filter(Boolean);

    if (reference) {
      const referenceKeys = parseVerseReference(reference, context.data);
      if (referenceKeys?.length &&
          referenceMatchesQuote(normalizedQuote, quoteWords, referenceKeys, context, allowTruncatedPrefix)) {
        return { keys: referenceKeys, fullMatch: true };
      }
    }

    const contained = findContainedMatch(normalizedQuote, context);
    if (contained) return contained;

    // A Shamela quote may join the tail of one verse and the beginning of the
    // next, separated by "*". Match each fragment against the Quran text.
    const fragments = splitQuoteFragments(quote);
    if (fragments.length > 1) {
      const keys = [];
      let allMatched = true;
      for (const fragment of fragments) {
        const fragmentMatch = findContainedMatch(fragment, context) ||
          findPartialMatch(fragment, context, false);
        if (!fragmentMatch?.keys?.length) {
          allMatched = false;
          break;
        }
        keys.push(...fragmentMatch.keys);
      }
      if (allMatched && keys.length) {
        return { keys: [...new Set(keys)], fullMatch: false };
      }
    }

    const partial = findPartialMatch(normalizedQuote, context, allowTruncatedPrefix);
    if (partial) return partial;

    const selectedAyah = context.selectedAyah;
    if (selectedAyah) {
      const selectedVerse = normalizeArabicForMatch(selectedAyah.hafsText || "");
      if (selectedVerse && (containsPhrase(normalizedQuote, selectedVerse) ||
          containsPhrase(selectedVerse, normalizedQuote))) {
        return {
          keys: getHafsKeys(selectedAyah),
          fullMatch: containsPhrase(normalizedQuote, selectedVerse),
        };
      }
    }
    return null;
  }

  function isLikelyQuranFragment(text, context) {
    const normalized = stripLeadingBasmala(
      normalizeArabicForMatch(stripEmbeddedAyahNumbers(text))
    );
    const words = normalized.split(" ").filter(Boolean);
    if (words.length < 4) return false;
    const runLength = 4;
    for (let start = 0; start + runLength <= words.length; start += 1) {
      const phrase = words.slice(start, start + runLength).join(" ");
      if (context.index.records.some((record) => containsPhrase(record.text, phrase))) {
        return true;
      }
    }
    return false;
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
            if (char === "﴿" || isLikelyQuranFragment(content, context)) {
              throw new Error("تعذر ربط آية مقتبسة بموضع موثوق في المصحف؛ أُوقفت القراءة الصوتية.");
            }
            cursor = closeIndex + 1;
            continue;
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
              if (char === "﴿" || isLikelyQuranFragment(trailing, context)) {
                throw new Error("تعذر ربط آية مقتبسة بموضع موثوق في المصحف؛ أُوقفت القراءة الصوتية.");
              }
              cursor = text.length;
              continue;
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
      const normalized = normalizeArabicForMatch(match[0]);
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

  function pushTextChunk(segments, chunk, parts = []) {
    const text = String(chunk || "").trim();
    if (!text || !/[\p{L}]/u.test(text)) return;
    const segment = { type: "text", text };
    const rangedParts = parts
      .filter((part) =>
        Number.isInteger(part.sourceStart) &&
        Number.isInteger(part.sourceEnd) &&
        part.sourceEnd > part.sourceStart
      )
      .map((part) => ({
        text: part.text,
        sourceStart: part.sourceStart,
        sourceEnd: part.sourceEnd,
      }));
    if (rangedParts.length) {
      segment.parts = rangedParts;
      segment.sourceStart = rangedParts[0].sourceStart;
      segment.sourceEnd = rangedParts[rangedParts.length - 1].sourceEnd;
    }
    segments.push(segment);
  }

  function appendSentenceChunks(segments, sentence) {
    const words = sentence.text.split(/\s+/).filter(Boolean);
    let chunk = "";
    const flush = () => {
      if (!chunk) return;
      pushTextChunk(
        segments,
        chunk,
        Number.isInteger(sentence.sourceStart) && Number.isInteger(sentence.sourceEnd)
          ? [{ text: chunk, sourceStart: sentence.sourceStart, sourceEnd: sentence.sourceEnd }]
          : []
      );
      chunk = "";
    };
    for (const word of words) {
      const next = chunk ? `${chunk} ${word}` : word;
      if (next.length > MAX_TTS_CHARS && chunk) {
        flush();
        chunk = word;
      } else {
        chunk = next;
      }
    }
    flush();
  }

  function getNarrationParts(rawText, sourceOffset) {
    const parts = [];
    const pattern = /[^.!؟?؛;\n]+[.!؟?؛;]*|\n+/g;
    let match;
    while ((match = pattern.exec(rawText))) {
      const cleaned = cleanNarrationText(match[0]).replace(/\s+/g, " ").trim();
      if (!cleaned || !/[\p{L}]/u.test(cleaned)) continue;
      const hasSource = Number.isInteger(sourceOffset);
      parts.push({
        text: cleaned,
        sourceStart: hasSource ? sourceOffset + match.index : null,
        sourceEnd: hasSource ? sourceOffset + match.index + match[0].length : null,
      });
    }
    return parts;
  }

  function appendTextSegments(segments, text, sourceOffset = null) {
    if (!text) return;
    const parts = getNarrationParts(text, sourceOffset);
    if (!parts.length) return;
    let pending = [];
    let pendingLength = 0;
    const flush = () => {
      if (!pending.length) return;
      pushTextChunk(segments, pending.map((part) => part.text).join(" "), pending);
      pending = [];
      pendingLength = 0;
    };
    for (const part of parts) {
      if (part.text.length > MAX_TTS_CHARS) {
        flush();
        appendSentenceChunks(segments, part);
        continue;
      }
      const nextLength = pendingLength ? pendingLength + 1 + part.text.length : part.text.length;
      if (nextLength > MAX_TTS_CHARS) flush();
      pending.push(part);
      pendingLength = pendingLength ? pendingLength + 1 + part.text.length : part.text.length;
    }
    flush();
  }

  function appendNarrationWithVerses(segments, rawText, context, sourceOffset = null) {
    if (!rawText) return;
    const tokens = tokenizeForVerseDetection(rawText);
    if (!tokens.length) {
      appendTextSegments(segments, rawText, sourceOffset);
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
      appendTextSegments(segments, rawText, sourceOffset);
      return;
    }

    let cursor = 0;
    for (const { tokenIndex: startIndex, match } of matches) {
      const rawStart = tokens[startIndex].rawStart;
      const rawEnd = tokens[startIndex + match.words.length - 1].rawEnd;
      if (rawStart > cursor) {
        appendTextSegments(
          segments,
          rawText.slice(cursor, rawStart),
          Number.isInteger(sourceOffset) ? sourceOffset + cursor : null
        );
      }
      for (const key of match.keys) {
        const segment = { type: "quran", key };
        if (Number.isInteger(sourceOffset)) {
          segment.sourceStart = sourceOffset + rawStart;
          segment.sourceEnd = sourceOffset + rawEnd;
        }
        segments.push(segment);
      }
      cursor = rawEnd;
    }
    if (cursor < rawText.length) {
      appendTextSegments(
        segments,
        rawText.slice(cursor),
        Number.isInteger(sourceOffset) ? sourceOffset + cursor : null
      );
    }
  }

  function findLongRecordMatch(index, tokens, tokenIndex) {
    const candidates = index.longRecordsByFirstWord.get(tokens[tokenIndex].word);
    if (!candidates) return null;
    return candidates.find((record) => wordsMatchAt(tokens, tokenIndex, record.words)) || null;
  }

  // الشكل contract: the caller passes the fully diacritized tafsir text
  // (app.js displayedTafsirText -> textDiacritized), so every commentary
  // segment below carries the vocalized text into the TTS input
  // (/api/tafsir-speech, re-diacritized + pronunciation-corrected on the
  // server; api/tts.mjs diacritizes before Edge TTS as well).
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
      appendNarrationWithVerses(segments, text.slice(cursor, span.start), context, cursor);
      if (span.kind === "quran") {
        for (const key of span.keys) {
          segments.push({
            type: "quran",
            key,
            sourceStart: span.start,
            sourceEnd: span.end,
          });
        }
      }
      cursor = span.end;
    }
    appendNarrationWithVerses(segments, text.slice(cursor), context, cursor);
    return segments;
  }

  return {
    buildSpeechPlan,
    findCurrentTimingIndex,
    calibrateAlkouchiTimings,
    progressBetween,
    hasReachedSeekTarget,
    normalizeArabic,
    parseVerseReference,
  };
});
