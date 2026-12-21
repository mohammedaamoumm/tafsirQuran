"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { calibrateAlkouchiTimings } = require("../public/tafsir-speech.js");
const { applyPronunciationCorrections, diacriticsRatio, stripDiacritics } = require("../lib/arabic-diacritize.cjs");

test("Al-Fatiha timings are calibrated to the measured audio starts", () => {
  const golden = [[1, 0], [2, 3.21], [3, 7.15], [4, 10.54], [5, 13.05], [6, 17.69], [7, 21.39]];
  assert.deepEqual(calibrateAlkouchiTimings(1, golden), [
    [1, 2.96], [2, 6.22], [3, 10.36], [4, 13.5], [5, 15.8], [6, 20.2], [7, 23.7],
  ]);
});

test("Al-Baqara page 5 timings are calibrated and stay increasing", () => {
  const golden = [[5, 42.89], [6, 53.73], [7, 66.57], [8, 78.91], [9, 89.97], [13, 131.27], [14, 150.19]];
  const calibrated = calibrateAlkouchiTimings(2, golden);
  assert.deepEqual(calibrated.slice(0, 5), [[5, 36.34], [6, 53.56], [7, 74.14], [8, 88.84], [9, 99.3]]);
  assert.equal(calibrated[5][1], 142.06);
  assert.ok(calibrated[6][1] > calibrated[5][1]);
});

test("other surahs get the measured isti'adha offset", () => {
  assert.deepEqual(calibrateAlkouchiTimings(112, [[1, 0], [2, 4.14]]), [[1, 2.9], [2, 7.04]]);
});

test("pronunciation corrections force the common tafsir readings", () => {
  const corrected = applyPronunciationCorrections("قال النبي صلى الله عليه وسلم في تفسير القرآن");
  assert.ok(diacriticsRatio(corrected) > 0.3);
  assert.match(corrected, /\u0651/);
});

test("diacritics ratio distinguishes vocalized from plain text", () => {
  assert.equal(diacriticsRatio("الحمد لله"), 0);
  assert.ok(diacriticsRatio("الْحَمْدُ لِلَّهِ رَبِّ الْعَالَمِينَ") > 0.6);
});
