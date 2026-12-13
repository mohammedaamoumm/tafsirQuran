const assert = require("node:assert/strict");
const quran = require("../data/quran.json");
const { normalizeArabic } = require("../server");
const { buildSpeechPlan } = require("../public/tafsir-speech");

const ayah = quran.ayahs.find((item) => item.s === 4 && item.a === 175);
const expectedWords = normalizeArabic(ayah.hafsText)
  .split(" ")
  .filter((word) => word.length > 1);
const expectedPhrases = [
  expectedWords.slice(0, 4).join(" "),
  expectedWords.slice(-7, -3).join(" "),
].filter(Boolean);
const endpoint = process.env.BASE_URL || "http://localhost:3000";

async function main() {
  for (let attempt = 1; attempt <= 3; attempt += 1) {
    const response = await fetch(
      `${endpoint}/api/tafsir?s=4&a=175&source=ibn-kathir`
    );
    const result = await response.json();
    assert.equal(response.ok, true, `Tafsir API returned HTTP ${response.status}`);
    assert.equal(result.found, true, `Tafsir was not found on attempt ${attempt}`);
    assert.ok(result.text, `Tafsir text is empty on attempt ${attempt}`);
    assert.match(result.citation?.url || "", /^https:\/\/shamela\.ws\//);

    const sourceText = normalizeArabic(result.text);
    assert.ok(
      expectedPhrases.some((phrase) => sourceText.includes(phrase)),
      `No verified verse text found in source on attempt ${attempt}`
    );
    const speechPlan = buildSpeechPlan(result, quran, ayah, null);
    const recitedVerses = speechPlan
      .filter((segment) => segment.type === "quran")
      .map((segment) => segment.key);
    assert.ok(
      recitedVerses.includes("4:175"),
      `The speech plan did not include the requested verse on attempt ${attempt}`
    );
    console.log(`Tafsir live check ${attempt}/3 passed: ${result.citation.label}`);
  }
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
