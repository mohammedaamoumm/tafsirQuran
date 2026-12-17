import fs from 'fs';
import path from 'path';
import { fileURLToPath, pathToFileURL } from 'url';
import * as warshMeta from 'quran-meta/warsh';
import * as hafsMeta from 'quran-meta/hafs';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const SRC = path.join(ROOT, '_sources');
const OUT = path.join(ROOT, 'data');
fs.mkdirSync(SRC, { recursive: true });
fs.mkdirSync(OUT, { recursive: true });

const { textwarsh } = await import(pathToFileURL(path.join(SRC, 'textwarsh.mjs')).href);
const indexPage = JSON.parse(fs.readFileSync(path.join(SRC, 'indexPage.json'), 'utf8'));

// Hafs text (official Quran.com API) cached
let hafsData;
const hafsCache = path.join(SRC, 'hafs.json');
if (fs.existsSync(hafsCache)) {
  hafsData = JSON.parse(fs.readFileSync(hafsCache, 'utf8'));
} else {
  const r = await fetch('https://api.quran.com/api/v4/quran/verses/uthmani');
  hafsData = await r.json();
  fs.writeFileSync(hafsCache, JSON.stringify(hafsData));
}
let chaptersData;
const chaptersCache = path.join(SRC, 'chapters.json');
if (fs.existsSync(chaptersCache)) {
  chaptersData = JSON.parse(fs.readFileSync(chaptersCache, 'utf8'));
} else {
  const r = await fetch('https://api.quran.com/api/v4/chapters?language=ar');
  chaptersData = await r.json();
  fs.writeFileSync(chaptersCache, JSON.stringify(chaptersData));
}

const hafsByKey = new Map();
for (const v of hafsData.verses) hafsByKey.set(v.verse_key, v.text_uthmani);
const chapters = new Map();
for (const c of chaptersData.chapters) chapters.set(c.id, c);

function stripMarkers(t) {
  return t.replace(/﴿\s*\d+\s*﴾/g, '').replace(/\s+/g, ' ').trim();
}
function stripBasmala(t) {
  if (!t.startsWith('بِسْمِ')) return t;
  const parts = t.split(/\s+/);
  // basmala is the first four words
  return parts.slice(4).join(' ').trim();
}
function normalizeHafsSpan(span) {
  if (Array.isArray(span[1])) return { surah: span[0], start: span[1][0], end: span[1][1] };
  return { surah: span[0], start: span[1], end: span[1] };
}

const surahs = [];
for (let s = 1; s <= 114; s++) {
  const c = chapters.get(s);
  surahs.push({
    n: s,
    name: c.name_arabic,
    english: c.name_simple,
    type: c.revelation_place === 'makkah' ? 'مكية' : 'مدنية',
    ayahsHafs: c.verses_count,
    ayahsWarsh: 0,
    startPage: null,
  });
}

const ayahs = [];
for (let i = 0; i < indexPage.length; i++) {
  const ix = indexPage[i];
  const pair = textwarsh[i];
  if (!pair) throw new Error('missing warsh text at ' + i);
  let text = stripMarkers(pair[0]);
  let plain = stripMarkers(pair[1]);
  if (ix.a === 1) {
    text = stripBasmala(text);
    plain = stripBasmala(plain);
  }
  const page = ix.p + 1; // indexPage p is 0-based (mushaf page - 1)
  const span = normalizeHafsSpan(warshMeta.convertAyahSpanTo(ix.s, ix.a, 'Hafs'));
  const hafsText = [];
  for (let a = span.start; a <= span.end; a++) {
    const t = hafsByKey.get(`${span.surah}:${a}`);
    if (!t) throw new Error(`missing hafs ${span.surah}:${a}`);
    hafsText.push(t);
  }
  const meta = warshMeta.getAyahMeta(warshMeta.findAyahIdBySurah(ix.s, ix.a));
  const hafsPage = hafsMeta.findPage(span.surah, span.start);
  const hafsJuz = hafsMeta.findJuz(span.surah, span.start);
  const hafsRub = hafsMeta.findRubAlHizb(span.surah, span.start);
  const surah = surahs[ix.s - 1];
  surah.ayahsWarsh++;
  if (surah.startPage === null) surah.startPage = page;
  ayahs.push({
    i,
    s: ix.s,
    a: ix.a,
    page,
    text,
    plain,
    hafs: {
      ...span,
      page: hafsPage,
      juz: hafsJuz,
      hizb: Math.ceil(hafsRub / 4),
      rub: hafsRub,
    },
    hafsText: hafsText.join(' '),
    juz: meta.juz,
    hizb: meta.hizbId,
    rub: meta.rubAlHizbId,
    sajda: meta.isSajdahAyah,
    x: ix.X,
    y: ix.Y,
  });
}

// pages
const pages = {};
for (let p = 3; p <= 640; p++) pages[p] = { n: p, ayahs: [], surah: null, juz: null, hizb: null, rub: null };
for (const a of ayahs) {
  const pg = pages[a.page];
  if (!pg) throw new Error('bad page ' + a.page);
  pg.ayahs.push(a.i);
  if (pg.surah === null) pg.surah = a.s;
  if (pg.juz === null) pg.juz = a.juz;
  if (pg.hizb === null) pg.hizb = a.hizb;
  if (pg.rub === null) pg.rub = a.rub;
}

const hafsPages = {};
const hafsVersePages = {};
for (let p = 1; p <= 604; p++) {
  const meta = hafsMeta.getPageMeta(p);
  const [surah, ayah] = meta.first;
  const rub = hafsMeta.findRubAlHizb(surah, ayah);
  const verses = [...hafsMeta.ayahsInPage(p)];
  hafsPages[p] = {
    n: p,
    ayahs: [],
    verses,
    surah,
    juz: hafsMeta.findJuz(surah, ayah),
    hizb: Math.ceil(rub / 4),
    rub,
  };
  verses.forEach(([verseSurah, verseAyah]) => {
    hafsVersePages[`${verseSurah}:${verseAyah}`] = p;
  });
}
for (const ayah of ayahs) {
  const firstPage = hafsMeta.findPage(ayah.hafs.surah, ayah.hafs.start);
  const lastPage = hafsMeta.findPage(ayah.hafs.surah, ayah.hafs.end);
  for (let p = firstPage; p <= lastPage; p++) hafsPages[p].ayahs.push(ayah.i);
}
// surah start pages (verify)
for (const s of surahs) {
  const first = ayahs.find(a => a.s === s.n);
  if (!first) throw new Error('no ayah for surah ' + s.n);
  if (s.startPage !== first.page) s.startPage = first.page;
}

// juz / hizb / rub starts
function startsBy(field) {
  const map = new Map();
  for (const a of ayahs) if (!map.has(a[field])) map.set(a[field], { page: a.page, s: a.s, a: a.a });
  return [...map.entries()].sort((x, y) => x[0] - y[0]).map(([n, v]) => ({ n, ...v }));
}
const juzStarts = startsBy('juz');
const hizbStarts = startsBy('hizb');
const rubStarts = startsBy('rub');

// TOC from shamela (cached earlier)
const toc = JSON.parse(fs.readFileSync(path.join(SRC, 'tocs.json'), 'utf8'));

const result = {
  meta: {
    totalAyahs: ayahs.length,
    totalPages: Object.keys(pages).length,
    firstPage: 3,
    lastPage: 640,
    totalSurahs: 114,
    riwaya: 'ورش عن نافع',
    generatedAt: new Date().toISOString(),
  },
  surahs,
  ayahs,
  pages,
  hafsPages,
  hafsVersePages,
  juzStarts,
  hizbStarts,
  rubStarts,
  toc,
};
fs.writeFileSync(path.join(OUT, 'quran.json'), JSON.stringify(result));
console.log('ayahs', ayahs.length, 'pages', Object.keys(pages).length);
console.log('surahs', surahs.length, 'sample', surahs[0], surahs[1]);
console.log('first ayahs', ayahs.slice(0, 3));
console.log('2:255', ayahs.find(a => a.s === 2 && a.a === 255));
console.log('juz starts', juzStarts.slice(0, 5));
console.log('hizb starts', hizbStarts.slice(0, 3));
console.log('file MB', (fs.statSync(path.join(OUT, 'quran.json')).size / 1024 / 1024).toFixed(2));

// Simple (imla'i) Quran text, used only to match tafsir quotations and detect
// unmarked verses in speech plans. Source: AlQuran Cloud "quran-simple" (Tanzil).
const simpleCache = path.join(SRC, 'quran-simple.json');
let simpleText;
if (fs.existsSync(simpleCache)) {
  simpleText = JSON.parse(fs.readFileSync(simpleCache, 'utf8'));
} else {
  const response = await fetch('https://api.alquran.cloud/v1/quran/quran-simple');
  if (!response.ok) throw new Error('failed to fetch quran-simple text: ' + response.status);
  const json = await response.json();
  simpleText = {};
  for (const surah of json.data.surahs) {
    for (const ayah of surah.ayahs) {
      simpleText[`${surah.number}:${ayah.numberInSurah}`] = ayah.text.replace(/^\uFEFF/, '').trim();
    }
  }
  fs.writeFileSync(simpleCache, JSON.stringify(simpleText));
}
fs.writeFileSync(path.join(OUT, 'quran-simple.json'), JSON.stringify(simpleText));
console.log('simple ayahs', Object.keys(simpleText).length);
