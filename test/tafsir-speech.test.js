const assert = require("node:assert/strict");
const http = require("node:http");
const { test } = require("node:test");
const quran = require("../data/quran.json");
const {
  app,
  findRecordedTafsirSegment,
  isValidSpeechText,
  parseIslamHouseTafsirAudioItems,
  parseGoldenQuranTimingPage,
  validateReaderStateUpdates,
} = require("../server");
const {
  buildSpeechPlan,
  findCurrentTimingIndex,
  hasReachedSeekTarget,
  progressBetween,
  parseVerseReference,
} = require("../public/tafsir-speech");

function getHafsAyah(surah, verse) {
  return quran.ayahs.find((ayah) =>
    ayah.hafs.surah === surah && ayah.hafs.start === verse && ayah.hafs.end === verse
  );
}

test("tracks Al-Baqara Warsh ayah 7 at its Hafs-numbered GoldenQuran start", () => {
  // Warsh 2:7 (page 5) is Hafs 2:8; the alkouchi timings proxy converts
  // GoldenQuran verse end times to Hafs-numbered starts: 78.91s-89.97s.
  const timings = [[7, 66.57], [8, 78.91], [9, 89.97]];
  assert.equal(findCurrentTimingIndex(timings, 78.9), 0);
  assert.equal(findCurrentTimingIndex(timings, 78.91), 1);
  assert.equal(findCurrentTimingIndex(timings, 89.97), 2);
  assert.equal(progressBetween(78.91, 89.97, 78.91), 0);
  assert.ok(Math.abs(progressBetween(78.91, 89.97, 84.44) - 0.5) < 1e-9);
  assert.equal(progressBetween(78.91, 89.97, 89.97), 1);
  assert.equal(progressBetween(78.91, 89.97, 70), 0);
  assert.equal(progressBetween(89.97, 78.91, 84.44), 0);
  assert.equal(hasReachedSeekTarget(0, 78.91), false);
  assert.equal(hasReachedSeekTarget(78.5, 78.91), false);
  assert.equal(hasReachedSeekTarget(78.91, 78.91), true);
  assert.equal(hasReachedSeekTarget(79.2, 78.91), true);
});

function tafsirWithText(text) {
  return {
    title: "تفسير تجريبي",
    author: "مؤلف تجريبي",
    citation: { label: "صفحة المصدر" },
    text,
  };
}

test("resolves Arabic verse references and queues recorded Quran audio separately", () => {
  const first = getHafsAyah(4, 69);
  const second = getHafsAyah(4, 70);
  const quote = `${first.hafsText} ${second.hafsText}`;
  const plan = buildSpeechPlan(
    tafsirWithText(`شرح: ﴿${quote}﴾ [النساء: ٦٩، ٧٠] ثم شرح آخر.`),
    quran,
    first,
    "4:69"
  );

  assert.deepEqual(
    plan.filter((segment) => segment.type === "quran").map((segment) => segment.key),
    ["4:69", "4:70"]
  );
  assert.equal(
    plan.filter((segment) => segment.type === "text").some((segment) => segment.text.includes(first.hafsText)),
    false
  );
  assert.deepEqual(parseVerseReference("النساء: ٦٩-٧٠", quran), ["4:69", "4:70"]);
});

test("stops on an unmatched quote and recites an unmarked Quran verse instead of synthesizing it", () => {
  const target = getHafsAyah(4, 69);
  assert.throws(
    () => buildSpeechPlan(tafsirWithText("﴿آية غير معروفة﴾"), quran, target, "4:69"),
    /تعذر ربط آية مقتبسة/
  );
  const plan = buildSpeechPlan(
    tafsirWithText(`نص غير محدد ${target.hafsText}`),
    quran,
    target,
    "4:69"
  );
  assert.deepEqual(
    plan.filter((segment) => segment.type === "quran").map((segment) => segment.key),
    ["4:69"]
  );
  assert.equal(
    plan.filter((segment) => segment.type === "text")
      .some((segment) => segment.text.includes(target.hafsText)),
    false
  );
});

test("handles parenthesized Quran quotes and Saadi word-number markers", () => {
  const simpleQuran = require("../data/quran-simple.json");
  const target = getHafsAyah(4, 176);
  const plan = buildSpeechPlan(
    tafsirWithText(
      `{١٧٦} {يستفتونك قل الله يفتيكم في الكلالة} (${target.hafsText}) {وَهُوَ} شرح.`
    ),
    quran,
    target,
    "4:176",
    simpleQuran
  );

  assert.equal(plan.some((segment) => segment.type === "quran" && segment.key === "4:176"), true);
  assert.equal(
    plan.filter((segment) => segment.type === "text")
      .some((segment) => segment.text.includes("١٧٦")),
    false
  );
  assert.equal(
    plan.filter((segment) => segment.type === "text")
      .some((segment) => segment.text.includes("وَهُوَ")),
    true
  );
});

test("recites an unmarked verse written in simple orthography and drops word-number markers", () => {
  const simpleQuran = require("../data/quran-simple.json");
  const target = getHafsAyah(4, 69);
  const plan = buildSpeechPlan(
    tafsirWithText(`{٦٩} شرح تمهيدي ثم ${simpleQuran["4:69"]} ثم {٧٠} شرح لاحق.`),
    quran,
    target,
    "4:69",
    simpleQuran
  );

  assert.deepEqual(
    plan.filter((segment) => segment.type === "quran").map((segment) => segment.key),
    ["4:69"]
  );
  const spoken = plan
    .filter((segment) => segment.type === "text")
    .map((segment) => segment.text)
    .join(" ");
  assert.equal(spoken.includes(simpleQuran["4:69"]), false);
  assert.equal(spoken.includes("٦٩"), false);
  assert.equal(spoken.includes("٧٠"), false);
});

test("does not trust a verse reference that disagrees with the quoted Quran text", () => {
  const first = getHafsAyah(4, 69);
  const second = getHafsAyah(4, 70);
  const plan = buildSpeechPlan(
    tafsirWithText(`﴿${second.hafsText}﴾ [النساء: ٦٩]`),
    quran,
    first,
    "4:69"
  );

  assert.deepEqual(
    plan.filter((segment) => segment.type === "quran").map((segment) => segment.key),
    ["4:70"]
  );
});

test("resolves a Quran verse clipped at the end of a Shamela source page", () => {
  const finalVerse = getHafsAyah(4, 176);
  const clippedQuote = finalVerse.hafsText.split(" ").slice(0, 12).join(" ");
  const plan = buildSpeechPlan(
    tafsirWithText(`شرح سابق. ﴿${clippedQuote}`),
    quran,
    null,
    null
  );

  assert.deepEqual(
    plan.filter((segment) => segment.type === "quran").map((segment) => segment.key),
    ["4:176"]
  );
});

test("resolves a clipped Quran verse when later orthography differs from the local text", () => {
  const finalVerse = getHafsAyah(4, 176);
  const words = finalVerse.hafsText.split(" ").slice(0, 18);
  words[12] = "مختلف";
  const plan = buildSpeechPlan(
    tafsirWithText(`﴿${words.join(" ")}`),
    quran,
    null,
    null
  );

  assert.deepEqual(
    plan.filter((segment) => segment.type === "quran").map((segment) => segment.key),
    ["4:176"]
  );
});

test("matches Quran text across imla'i alif and hamza-seat differences", () => {
  const simpleQuran = require("../data/quran-simple.json");
  const target = getHafsAyah(2, 255);
  const quote = simpleQuran["2:255"]
    .replace("إِلَٰهَ", "إِلَهَ")
    .replace("يَئُودُهُ", "يُؤُودُهُ");
  const plan = buildSpeechPlan(
    tafsirWithText(`﴿${quote}﴾ [البقرة: ٢٥٥]`),
    quran,
    target,
    "2:255",
    simpleQuran
  );

  assert.deepEqual(
    plan.filter((segment) => segment.type === "quran").map((segment) => segment.key),
    ["2:255"]
  );
});

test("splits long narration into bounded text-to-speech chunks", () => {
  const narration = Array.from({ length: 220 }, () => "شرح").join(" ");
  const plan = buildSpeechPlan(tafsirWithText(narration), quran, null, null);
  const chunks = plan.filter((segment) => segment.type === "text");

  assert.ok(chunks.length > 1);
  assert.ok(chunks.every((segment) => segment.text.length <= 700));
});

test("skips punctuation-only narration chunks around Quran quotes", () => {
  const simpleQuran = require("../data/quran-simple.json");
  const target = getHafsAyah(4, 69);
  const plan = buildSpeechPlan(
    tafsirWithText(`﴿${target.hafsText}﴾.`),
    quran,
    target,
    "4:69",
    simpleQuran
  );
  const textChunks = plan.filter((segment) => segment.type === "text").map((segment) => segment.text);

  assert.ok(textChunks.length > 0);
  assert.equal(textChunks.includes("."), false);
  assert.equal(textChunks.some((text) => !/[\p{L}]/u.test(text)), false);
});

test("attaches source ranges and sentence parts to narration segments for text tracking", () => {
  const simpleQuran = require("../data/quran-simple.json");
  const target = getHafsAyah(4, 69);
  const verse = simpleQuran["4:69"];
  const text = `يقول تعالى: ${verse} ثم قال تعالى: خاتمة التفسير.`;
  const plan = buildSpeechPlan(tafsirWithText(text), quran, target, "4:69", simpleQuran);
  const quranSegment = plan.find((segment) => segment.type === "quran");
  assert.ok(quranSegment);
  assert.equal(Number.isInteger(quranSegment.sourceStart), true);
  assert.ok(text.slice(quranSegment.sourceStart, quranSegment.sourceEnd).includes(verse));

  const textSegments = plan.filter((segment) => segment.type === "text" && segment.parts?.length);
  assert.ok(textSegments.length >= 2);
  const first = textSegments.find((segment) => segment.text.includes("يقول تعالى"));
  assert.ok(first);
  assert.equal(first.parts[0].sourceStart, text.indexOf("يقول تعالى"));
  assert.ok(text.slice(first.parts[0].sourceStart, first.parts[0].sourceEnd).includes("يقول تعالى"));

  const last = textSegments.find((segment) => segment.text.includes("خاتمة التفسير"));
  assert.ok(last);
  assert.ok(text.slice(last.parts[0].sourceStart, last.parts[0].sourceEnd).includes("خاتمة التفسير"));
  assert.equal(plan[0].sourceStart, undefined);
});

test("matches multi-verse quotes with embedded ayah numbers and separators", () => {
  const simpleQuran = require("../data/quran-simple.json");
  const firstWords = simpleQuran["35:27"].split(/\s+/);
  const secondWords = simpleQuran["35:28"].split(/\s+/);
  const quote = `${firstWords.slice(14).join(" ")} * (٢٨) ${secondWords.slice(0, 14).join(" ")}`;
  const plan = buildSpeechPlan(
    tafsirWithText(`﴿${quote}﴾ [فاطر: ٢٧، ٢٨]`),
    quran,
    null,
    null,
    simpleQuran
  );

  assert.deepEqual(
    plan.filter((segment) => segment.type === "quran").map((segment) => segment.key),
    ["35:27", "35:28"]
  );
});

test("matches surah-opening quotes without mistaking the basmala for Al-Fatiha", () => {
  const simpleQuran = require("../data/quran-simple.json");
  const plan = buildSpeechPlan(
    tafsirWithText("﴿بِسْمِ اللَّهِ الرَّحْمَٰنِ الرَّحِيمِ يس * وَالْقُرْآنِ الْحَكِيمِ﴾"),
    quran,
    null,
    null,
    simpleQuran
  );

  assert.deepEqual(
    plan.filter((segment) => segment.type === "quran").map((segment) => segment.key),
    ["36:1", "36:2"]
  );
});

test("narrates unmatched non-Quran brace quotes while stopping on Quran-like ones", () => {
  const hadith = "من سن سنة حسنة فله أجرها وأجر من عمل بها إلى يوم القيامة، ومن سن سنة سيئة فعليه وزرها ووزر من عمل بها إلى يوم القيامة";
  const plan = buildSpeechPlan(
    tafsirWithText(`ولهذا: {${hadith}} وهذا الموضع بينه علو مرتبة الدعوة.`),
    quran,
    null,
    null
  );
  const spoken = plan
    .filter((segment) => segment.type === "text")
    .map((segment) => segment.text)
    .join(" ");

  assert.equal(plan.some((segment) => segment.type === "quran"), false);
  assert.equal(spoken.includes("من سن سنة حسنة"), true);

  const target = getHafsAyah(4, 69);
  const targetWords = target.hafsText.split(/\s+/);
  targetWords[Math.floor(targetWords.length / 2)] = "كلمة";
  const alteredVerse = targetWords.join(" ");
  assert.throws(
    () => buildSpeechPlan(
      tafsirWithText(`{${alteredVerse}}`),
      quran,
      target,
      "4:69",
      require("../data/quran-simple.json")
    ),
    /تعذر ربط آية مقتبسة/
  );
});

test("validates the selected reader's audio identity and complete verse timings", () => {
  const endTimings = Array.from({ length: 7 }, (_unused, index) => [index + 1, (index + 1) * 3.5]);
  const html = `<script>window.PLAYER = { audioUrl: "https://cdn.goldenquran.org/recitations/91-1.mp3", surahNumber: 1 };</script><script id="ayah-timings" type="application/json">${JSON.stringify(endTimings)}</script>`;

  const result = parseGoldenQuranTimingPage(html, 1);

  assert.equal(result.audioUrl, "https://cdn.goldenquran.org/recitations/91-1.mp3");
  assert.equal(result.timings.length, 7);
  assert.deepEqual(result.timings, [
    [1, 0],
    [2, 3.5],
    [3, 7],
    [4, 10.5],
    [5, 14],
    [6, 17.5],
    [7, 21],
  ]);
  assert.throws(
    () => parseGoldenQuranTimingPage(html.replace("91-1.mp3", "341-1.mp3"), 1),
    /لم يطابق مصدر التوقيت/
  );
  assert.throws(
    () => parseGoldenQuranTimingPage(html.replace(JSON.stringify(endTimings), "[]"), 1),
    /غير مكتملة/
  );
});

test("tracks the verse whose start time contains the current recording position", () => {
  const timings = [[1, 0], [2, 4.5], [3, 9]];

  assert.equal(findCurrentTimingIndex([], 0), -1);
  assert.equal(findCurrentTimingIndex(timings, 4.49), 0);
  assert.equal(findCurrentTimingIndex(timings, 4.5), 1);
  assert.equal(findCurrentTimingIndex(timings, 100), 2);
});

test("maps only trusted recorded tafsir clips with an explicit matching ayah range", () => {
  const items = [{
    id: 2828818,
    title: "تفسير ابن كثير [ 04 ] سورة النساء",
    prepared_by: [{ kind: "source", title: "جهة النشر" }],
    attachments: [
      {
        extension_type: "MP3",
        description: "تفسير سورة النساء [ ١ - ٤ ]",
        url: "https://d1.islamhouse.com/data/ar/ih_sounds/group/tafseer/first.mp3",
      },
      {
        extension_type: "MP3",
        description: "تفسير سورة النساء [ 4 - 10 ]",
        url: "https://d1.islamhouse.com/data/ar/ih_sounds/group/tafseer/second.mp3",
      },
      {
        extension_type: "MP3",
        description: "تفسير سورة النساء [ 11 - 12 ]",
        url: "https://untrusted.example/audio.mp3",
      },
    ],
  }, {
    id: 2828868,
    title: "تفسير البغوي [ 02 ] سورة النساء",
    attachments: [{
      extension_type: "MP3",
      description: "تفسير سورة النساء [ 1 - 4 ]",
      url: "https://d1.islamhouse.com/data/ar/ih_sounds/group/tafseer/not-ibn-kathir.mp3",
    }],
  }];
  const segments = parseIslamHouseTafsirAudioItems(items);

  assert.equal(segments.length, 2);
  assert.equal(segments[0].surah, 4);
  assert.equal(segments[0].start, 1);
  assert.equal(segments[0].end, 4);
  assert.equal(segments[0].publisher, "جهة النشر");
  assert.equal(findRecordedTafsirSegment(segments, 4, 3).audioUrl, segments[0].audioUrl);
  assert.equal(findRecordedTafsirSegment(segments, 4, 5).audioUrl, segments[1].audioUrl);
  assert.equal(findRecordedTafsirSegment(segments, 4, 3, 5), null);
});

test("rejects empty, punctuation-only, numeric-only and oversized TTS inputs", () => {
  assert.equal(isValidSpeechText("نص عربي."), true);
  assert.equal(isValidSpeechText("  "), false);
  assert.equal(isValidSpeechText("."), false);
  assert.equal(isValidSpeechText("١٢٣"), false);
  assert.equal(isValidSpeechText("ا".repeat(701)), false);
});

test("validates shared reader preferences and bookmarks before persistence", () => {
  assert.equal(validateReaderStateUpdates({
    "tafsir-quran:last-page": "604",
    "tafsir-quran:last-ayah": "hafs:2:255",
    "tafsir-quran:bookmarks": JSON.stringify([
      { page: 4, s: 2, a: 1, hafs: "2:1" },
      { page: 20, s: null, a: null, hafs: null },
    ]),
    "tafsir-quran:theme": "dark",
    "tafsir-quran:reading-scale": "1.2",
    "tafsir-quran:number-style": "western",
    "tafsir-quran:mushaf-edition": "madani-hafs",
    "tafsir-quran:reciter": "alkouchi-warsh",
  }), null);

  assert.match(
    validateReaderStateUpdates({ "tafsir-quran:last-page": "641" }),
    /رقم صفحة القراءة غير صحيح/
  );
  assert.match(
    validateReaderStateUpdates({ "tafsir-quran:last-ayah": "hafs:2:287" }),
    /مرجع الآية المحفوظ غير صحيح/
  );
  assert.match(
    validateReaderStateUpdates({
      "tafsir-quran:bookmarks": JSON.stringify([{ page: 4, s: 2, a: 0, hafs: null }]),
    }),
    /موضعًا غير صحيح/
  );
  assert.match(
    validateReaderStateUpdates({ "tafsir-quran:unknown": "value" }),
    /مفتاحًا غير مسموح/
  );
});

test("speech, timing, and audio endpoints reject invalid input without calling providers", async (t) => {
  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const address = server.address();
  const baseUrl = `http://127.0.0.1:${address.port}`;

  const speechResponse = await fetch(`${baseUrl}/api/tafsir-speech`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ text: "" }),
  });
  const punctuationSpeechResponse = await fetch(`${baseUrl}/api/tafsir-speech`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ text: "." }),
  });
  const timingResponse = await fetch(`${baseUrl}/api/alkouchi-timings?s=115`);
  const invalidTafsirAudioResponse = await fetch(`${baseUrl}/api/tafsir-audio?s=1&a=8`);
  const invalidSurahAudioResponse = await fetch(`${baseUrl}/api/alkouchi-audio?s=0`);
  const localHealthResponse = await fetch(`${baseUrl}/api/health`);
  const localReaderStateResponse = await fetch(`${baseUrl}/api/reader-state`);
  const localQuranCatalogResponse = await fetch(`${baseUrl}/data/quran.json`);
  const simpleQuranCatalogResponse = await fetch(`${baseUrl}/data/quran-simple.json`);
  const invalidRangeAudioResponse = await fetch(`${baseUrl}/api/alkouchi-audio?s=1`, {
    headers: { range: "bytes=0-1,2-3" },
  });

  assert.equal(speechResponse.status, 400);
  assert.equal(punctuationSpeechResponse.status, 400);
  assert.equal(timingResponse.status, 400);
  assert.equal(invalidTafsirAudioResponse.status, 400);
  assert.equal(invalidSurahAudioResponse.status, 400);
  assert.equal(localHealthResponse.status, 200);
  assert.equal(localReaderStateResponse.status, 200);
  assert.equal(localQuranCatalogResponse.status, 200);
  assert.deepEqual(await localHealthResponse.json(), { status: "degraded", storage: "local" });
  assert.deepEqual(await localReaderStateResponse.json(), { state: {}, storage: "browser" });
  const localCatalog = await localQuranCatalogResponse.json();
  assert.equal(localCatalog.meta.totalAyahs, quran.meta.totalAyahs);
  assert.equal(localQuranCatalogResponse.headers.get("x-quran-storage"), "local");
  const simpleCatalog = await simpleQuranCatalogResponse.json();
  assert.equal(simpleQuranCatalogResponse.status, 200);
  assert.equal(Object.keys(simpleCatalog).length, 6236);
  assert.equal(invalidRangeAudioResponse.status, 416);
});

test("proxies Al-Kouchi audio as a same-origin byte-range response", async (t) => {
  let upstreamUrl;
  let upstreamRange;
  const fetchMock = t.mock.method(globalThis, "fetch", async (url, options) => {
    upstreamUrl = String(url);
    upstreamRange = options.headers.range;
    return new Response(Buffer.from("audio"), {
      status: 206,
      headers: {
        "content-type": "audio/mpeg",
        "content-length": "5",
        "content-range": "bytes 0-4/10",
      },
    });
  });
  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => new Promise((resolve) => server.close(resolve)));

  const response = await new Promise((resolve, reject) => {
    const request = http.get(
      `http://127.0.0.1:${server.address().port}/api/alkouchi-audio?s=4`,
      { headers: { range: "bytes=0-4" } },
      (incoming) => {
        const chunks = [];
        incoming.on("data", (chunk) => chunks.push(chunk));
        incoming.on("end", () => resolve({
          status: incoming.statusCode,
          headers: incoming.headers,
          body: Buffer.concat(chunks).toString(),
        }));
      }
    );
    request.on("error", reject);
  });

  assert.equal(response.status, 206);
  assert.equal(response.headers["content-type"], "audio/mpeg");
  assert.equal(response.headers["content-range"], "bytes 0-4/10");
  assert.equal(response.headers["accept-ranges"], "bytes");
  assert.equal(response.body, "audio");
  assert.equal(upstreamUrl, "https://cdn.goldenquran.org/recitations/91-4.mp3");
  assert.equal(upstreamRange, "bytes=0-4");
  assert.equal(fetchMock.mock.callCount(), 1);
});
