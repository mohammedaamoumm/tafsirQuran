const assert = require("node:assert/strict");
const { afterEach, test } = require("node:test");
const quran = require("../data/quran.json");
const {
  applyArabicPronunciationCorrections,
  enhanceArabicForSpeech,
  findRecordedTafsirSegment,
  findTafsir,
  normalizeArabic,
  parseIslamHouseTafsirAudioItems,
} = require("../server");

const originalFetch = global.fetch;

afterEach(() => {
  global.fetch = originalFetch;
});

function shamelaResponse(result) {
  return {
    ok: true,
    text: async () => JSON.stringify({
      result: {
        content: [{ text: JSON.stringify(result) }],
      },
    }),
  };
}

test("Arabic normalization preserves dagger alif for verse matching", () => {
  assert.equal(normalizeArabic("صِرَٰطَ"), "صراط");
});

test("matches Shamela text when Quran text contains tatweel", async () => {
  const ayah = quran.ayahs.find((item) => item.s === 1 && item.a === 3);
  global.fetch = async (_url, options) => {
    const request = JSON.parse(options.body);
    const { name, arguments: args } = request.params;
    if (name === "shamela_find_scoped") {
      return shamelaResponse({
        results: args.book_ids.includes(42) ? [{ page_id: 30 }] : [],
      });
    }

    const page = args.pages[0];
    return shamelaResponse({
      sources: [{
        book_id: page.book_id,
        page_id: page.page_id,
        text: "{مَالِكِ يَوْمِ الدِّينِ} المالك: هو من اتصف بصفة الملك.",
        citation: {
          markdown: "[تفسير السعدي (ص ٣٩)](https://shamela.ws/book/42/30)",
        },
      }],
    });
  };

  const result = await findTafsir(ayah, "saadi");

  assert.equal(result.found, true);
  assert.equal(result.citation.url, "https://shamela.ws/book/42/30");
});

test("does not search Shamela with fewer than three words", async (t) => {
  const ayah = { hafsText: "الم" };
  let fetchCount = 0;
  global.fetch = async () => {
    fetchCount += 1;
    throw new Error("Unexpected Shamela request");
  };

  const result = await findTafsir(ayah, "ibn-kathir");

  assert.deepEqual(result, { found: false });
  assert.equal(fetchCount, 0);
});

test("searches the ending of a verse when its opening phrase misses", async () => {
  const ayah = quran.ayahs.find((item) => item.s === 4 && item.a === 175);
  const queries = [];
  global.fetch = async (_url, options) => {
    const request = JSON.parse(options.body);
    const { name, arguments: args } = request.params;
    if (name === "shamela_find_scoped") {
      queries.push(args.query);
      return shamelaResponse({
        results: [{ page_id: queries.length === 1 ? 100 : 1263 }],
      });
    }

    const page = args.pages[0];
    return shamelaResponse({
      sources: [{
        book_id: page.book_id,
        page_id: page.page_id,
        text: page.page_id === 1263 ? ayah.hafsText : "نص لا يحتوي على الآية المطلوبة",
        citation: {
          markdown: "[تفسير ابن كثير (٢/ ٤٨١)](https://shamela.ws/book/8473/1263)",
        },
      }],
    });
  };

  const result = await findTafsir(ayah, "ibn-kathir");

  assert.equal(queries.length, 2);
  assert.notEqual(queries[0], queries[1]);
  assert.equal(result.found, true);
  assert.equal(result.citation.url, "https://shamela.ws/book/8473/1263");
});

test("does not return a result when no source page contains the verse", async () => {
  const ayah = quran.ayahs.find((item) => item.s === 4 && item.a === 175);
  global.fetch = async (_url, options) => {
    const request = JSON.parse(options.body);
    if (request.params.name === "shamela_find_scoped") {
      return shamelaResponse({ results: [{ page_id: 100 }] });
    }

    const page = request.params.arguments.pages[0];
    return shamelaResponse({
      sources: [{
        book_id: page.book_id,
        page_id: page.page_id,
        text: "نص لا يحتوي على الآية المطلوبة",
        citation: {
          markdown: "[صفحة غير مطابقة](https://shamela.ws/book/8473/100)",
        },
      }],
    });
  };

  const result = await findTafsir(ayah, "ibn-kathir");

  assert.deepEqual(result, { found: false });
});

function audioAttachment(description, url) {
  return { extension_type: "MP3", description, url };
}

function tafsirAudioItem(id, title, attachments) {
  return {
    id,
    title,
    prepared_by: [{ kind: "source", title: "الرئاسة العامة لشؤون المسجد الحرام" }],
    attachments,
  };
}

const islamHouseAudioUrl = (name) =>
  `https://d1.islamhouse.com/data/ar/ih_sounds/group/tafseer/${name}.mp3`;

test("recorded tafsir catalog splits a file that names two surahs", () => {
  const segments = parseIslamHouseTafsirAudioItems([
    tafsirAudioItem(101, "تفسير ابن كثير [ 01 - 02 ] سورة الفاتحة والبقرة", [
      audioAttachment(
        "تفسير سورة الفاتحة، وتفسير سورة البقرة [ 01 ] الآيات [ 1 - 20 ]",
        islamHouseAudioUrl("ar-001")
      ),
    ]),
  ]);

  const fatiha = segments.find((segment) => segment.surah === 1);
  const baqarah = segments.find((segment) => segment.surah === 2);
  assert.equal(fatiha.start, 1);
  assert.equal(fatiha.end, 7);
  assert.equal(baqarah.start, 1);
  assert.equal(baqarah.end, 20);
});

test("recorded tafsir catalog reads open-ended, single-ayah and whole-surah files", () => {
  const yasin = quran.surahs.find((surah) => surah.n === 36);
  const inshiqaq = quran.surahs.find((surah) => surah.n === 84);
  const segments = parseIslamHouseTafsirAudioItems([
    tafsirAudioItem(102, "تفسير ابن كثير [ 36 ] سورة يس", [
      audioAttachment(
        "تفسير سورة يس [ 04 ] الآيات [ 68 إلى آخر السورة ]",
        islamHouseAudioUrl("yasin-04")
      ),
    ]),
    tafsirAudioItem(103, "تفسير ابن كثير [ 02 ] سورة البقرة", [
      audioAttachment(
        "تفسير سورة البقرة [ 06 ] الآية [ 228 ]",
        islamHouseAudioUrl("baqarah-228")
      ),
    ]),
    tafsirAudioItem(104, "تفسير ابن كثير [ 30 ] جزء عم", [
      audioAttachment("تفسير سورة الانشقاق", islamHouseAudioUrl("inshiqaq")),
      audioAttachment("تفسير سورتي الهمزة والفيل", islamHouseAudioUrl("humaza-fil")),
    ]),
  ]);

  const yasinSegment = segments.find((segment) => segment.surah === 36);
  assert.equal(yasinSegment.start, 68);
  assert.equal(yasinSegment.end, yasin.ayahsHafs);

  const baqarahSegment = segments.find((segment) => segment.surah === 2);
  assert.equal(baqarahSegment.start, 228);
  assert.equal(baqarahSegment.end, 228);

  const inshiqaqSegment = segments.find((segment) => segment.surah === 84);
  assert.equal(inshiqaqSegment.start, 1);
  assert.equal(inshiqaqSegment.end, inshiqaq.ayahsHafs);

  const humaza = quran.surahs.find((surah) => surah.n === 104);
  const fil = quran.surahs.find((surah) => surah.n === 105);
  const humazaSegment = segments.find((segment) => segment.surah === 104);
  const filSegment = segments.find((segment) => segment.surah === 105);
  assert.equal(humazaSegment.start, 1);
  assert.equal(humazaSegment.end, humaza.ayahsHafs);
  assert.equal(filSegment.start, 1);
  assert.equal(filSegment.end, fil.ayahsHafs);
});

test("recorded tafsir catalog ignores other books and untrusted audio URLs", () => {
  const segments = parseIslamHouseTafsirAudioItems([
    tafsirAudioItem(105, "تفسير البغوي [ 01 ] سورة الفاتحة", [
      audioAttachment("تفسير سورة الفاتحة", islamHouseAudioUrl("fatiha")),
    ]),
    tafsirAudioItem(106, "تفسير ابن كثير [ 01 ] سورة الفاتحة", [
      audioAttachment("تفسير سورة الفاتحة", "https://example.com/fatiha.mp3"),
    ]),
  ]);

  assert.deepEqual(segments, []);
});

test("recorded tafsir lookup prefers the smallest segment covering the ayah", () => {
  const segments = [
    { surah: 2, start: 1, end: 20 },
    { surah: 2, start: 10, end: 12 },
  ];

  assert.equal(findRecordedTafsirSegment(segments, 2, 11).start, 10);
  assert.equal(findRecordedTafsirSegment(segments, 2, 30), null);
});

test("speech enhancement keeps corrected text when diacritization fails", async () => {
  const fallback = await enhanceArabicForSpeech("نص التفسير", async () => {
    throw new Error("diacritizer offline");
  });
  assert.match(fallback, /\u0651/); assert.notEqual(fallback, "من ربهم");

  const enhanced = await enhanceArabicForSpeech("نص التفسير", async () => "نَصُّ التَّفْسِيرِ");
  assert.equal(enhanced, "نَصُّ التَّفْسِيرِ");
});

test("speech enhancement can be switched off with TTS_DIACRITIZATION=off", async () => {
  const original = process.env.TTS_DIACRITIZATION;
  process.env.TTS_DIACRITIZATION = "off";
  try {
    const result = await enhanceArabicForSpeech("نص", async () => "نَصّ");
    assert.equal(result, "نص");
  } finally {
    if (original === undefined) {
      delete process.env.TTS_DIACRITIZATION;
    } else {
      process.env.TTS_DIACRITIZATION = original;
    }
  }
});

test("speech pronunciation corrections enforce correct Arabic tashkeel for common phrases", () => {
  const corrected = applyArabicPronunciationCorrections(
    "يَقُول تَعَالَى وَقَال تَعَالَى وَقَالَ الله تَعَالَى وَالْخَطَّابُ وَهَذَا الْخَطَّابِ " +
    "وَصَلَّى الله عَلَيْهِ وَسَلَّم وَعَلَيْهِ الصَّلَاةُ وَالسَّلَام"
  );

  assert.match(corrected, /يَقُولُ تَعَالَى/);
  assert.match(corrected, /وَقَالَ تَعَالَى/);
  assert.match(corrected, /وَقَالَ اللَّهُ تَعَالَى/);
  assert.match(corrected, /وَالْخِطَابُ/);
  assert.match(corrected, /وَهَذَا الْخِطَابُ/);
  assert.match(corrected, /وَصَلَّى اللَّهُ عَلَيْهِ وَسَلَّمَ/);
  assert.match(corrected, /وَعَلَيْهِ الصَّلَاةُ وَالسَّلَامُ/);

  assert.equal(
    applyArabicPronunciationCorrections("عُمَرُ بْنُ الْخَطَّابِ"),
    "عُمَرُ بْنُ الْخَطَّابِ"
  );
});

test("speech enhancement applies pronunciation corrections after diacritization and on fallback", async () => {
  const enhanced = await enhanceArabicForSpeech(
    "يقول تعالى",
    async () => "يَقُول تَعَالَى"
  );
  assert.equal(enhanced, "يَقُولُ تَعَالَى");

  const fallback = await enhanceArabicForSpeech("يقول تعالى", async () => {
    throw new Error("diacritizer offline");
  });
  assert.equal(fallback, "يَقُولُ تَعَالَى");

  const khattab = await enhanceArabicForSpeech(
    "هذا الخطاب",
    async () => "هَذَا الْخَطَّابِ"
  );
  assert.equal(khattab, "هَذَا الْخِطَابُ");
});
