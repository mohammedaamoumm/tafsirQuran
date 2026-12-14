const assert = require("node:assert/strict");
const { afterEach, test } = require("node:test");
const quran = require("../data/quran.json");
const { findTafsir, normalizeArabic } = require("../server");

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
