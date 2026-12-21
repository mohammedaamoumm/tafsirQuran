"use strict";
// Full Arabic diacritization (الشكل) shared by the tafsir display and the
// AI voice. ichkil (a local ONNX model) does the diacritization; a curated
// correction pass then fixes the words it (and Edge TTS) most often get
// wrong in tafsir text: divine names, Quranic terms and book titles.
const DIACRITICS = /[\u064B-\u065F\u0670\u06D6-\u06ED]/g;
const ARABIC_LETTER = /[\u0621-\u064A\u066E-\u06D3]/;

function stripDiacritics(text) {
  return String(text || "").replace(DIACRITICS, "");
}

// Share of Arabic letters that carry a diacritic (0..1). Used to verify
// that a text really is fully vocalized before display / speech.
function diacriticsRatio(text) {
  const value = String(text || "");
  let letters = 0;
  let marks = 0;
  for (const ch of value) {
    if (ARABIC_LETTER.test(ch)) letters += 1;
    else if (/[\u064B-\u0652\u0670]/.test(ch)) marks += 1;
  }
  return letters ? Math.min(1, marks / letters) : 0;
}

// Corrections are matched on the undiacritized skeleton of each word so
// they apply whatever ichkil produced. Only unambiguous, context-free
// readings are forced; everything else keeps the model's choice.
const WORD_CORRECTIONS = new Map(Object.entries({
  "الله": "اللَّهِ", "لله": "لِلَّهِ", "بالله": "بِاللَّهِ", "والله": "وَاللَّهِ",
  "اللهم": "اللَّهُمَّ", "الرحمن": "الرَّحْمَٰنِ", "الرحيم": "الرَّحِيمِ",
  "القرآن": "الْقُرْآنِ", "القران": "الْقُرْآنِ", "قرآن": "قُرْآنٌ",
  "النبي": "النَّبِيِّ", "نبي": "نَبِيٌّ", "الرسول": "الرَّسُولِ",
  "محمد": "مُحَمَّدٍ", "الصحابة": "الصَّحَابَةِ", "صحابة": "صَحَابَةٌ",
  "التفسير": "التَّفْسِيرِ", "تفسير": "تَفْسِيرٌ", "المفسر": "الْمُفَسِّرِ",
  "الآية": "الْآيَةِ", "آية": "آيَةٌ", "السورة": "السُّورَةِ", "سورة": "سُورَةٌ",
  "الحديث": "الْحَدِيثِ", "حديث": "حَدِيثٌ", "السنة": "السُّنَّةِ",
  "الصلاة": "الصَّلَاةِ", "الزكاة": "الزَّكَاةِ", "الصيام": "الصِّيَامِ",
  "الحج": "الْحَجِّ", "الإيمان": "الْإِيمَانِ", "الكفر": "الْكُفْرِ",
  "الجنة": "الْجَنَّةِ", "النار": "النَّارِ", "القيامة": "الْقِيَامَةِ",
  "الشيطان": "الشَّيْطَانِ", "الملائكة": "الْمَلَائِكَةِ", "جبريل": "جِبْرِيلُ",
  "إبراهيم": "إِبْرَاهِيمَ", "موسى": "مُوسَى", "عيسى": "عِيسَى",
  "آدم": "آدَمَ", "نوح": "نُوحٍ", "يوسف": "يُوسُفَ", "يعقوب": "يَعْقُوبَ",
  "إسماعيل": "إِسْمَاعِيلَ", "إسحاق": "إِسْحَاقَ", "داود": "دَاوُدَ",
  "سليمان": "سُلَيْمَانَ", "أيوب": "أَيُّوبَ", "يونس": "يُونُسَ",
  "مريم": "مَرْيَمَ", "فرعون": "فِرْعَوْنَ", "قريش": "قُرَيْشٍ",
  "المؤمنين": "الْمُؤْمِنِينَ", "المؤمنون": "الْمُؤْمِنُونَ",
  "الكافرين": "الْكَافِرِينَ", "المنافقين": "الْمُنَافِقِينَ",
  "المتقين": "الْمُتَّقِينَ", "الصالحين": "الصَّالِحِينَ",
  "العالمين": "الْعَالَمِينَ", "المسلمين": "الْمُسْلِمِينَ",
  "رب": "رَبِّ", "ربنا": "رَبَّنَا", "ربه": "رَبِّهِ", "ربهم": "رَبِّهِمْ",
  "سبحانه": "سُبْحَانَهُ", "تعالى": "تَعَالَى", "عز": "عَزَّ", "وجل": "وَجَلَّ",
  "إن": "إِنَّ", "أن": "أَنَّ", "لكن": "لَٰكِنَّ", "كأن": "كَأَنَّ",
  "ليت": "لَيْتَ", "لعل": "لَعَلَّ", "كل": "كُلُّ", "كلها": "كُلُّهَا",
  "أي": "أَيْ", "أيضا": "أَيْضًا", "أيضاً": "أَيْضًا",
  "ابن": "ابْنُ", "بن": "بْنُ", "أبو": "أَبُو", "أبي": "أَبِي",
  "الشيخ": "الشَّيْخِ", "الإمام": "الْإِمَامِ", "العلماء": "الْعُلَمَاءِ",
  "الفقه": "الْفِقْهِ", "العقيدة": "الْعَقِيدَةِ", "التوحيد": "التَّوْحِيدِ",
  "الشرك": "الشِّرْكِ", "البدعة": "الْبِدْعَةِ", "الحق": "الْحَقِّ",
  "الباطل": "الْبَاطِلِ", "الهدى": "الْهُدَى", "الضلال": "الضَّلَالِ",
  "الدنيا": "الدُّنْيَا", "الآخرة": "الْآخِرَةِ", "الحياة": "الْحَيَاةِ",
  "الموت": "الْمَوْتِ", "البعث": "الْبَعْثِ", "الحساب": "الْحِسَابِ",
  "الجزاء": "الْجَزَاءِ", "الثواب": "الثَّوَابِ", "العقاب": "الْعِقَابِ",
  "الرحمة": "الرَّحْمَةِ", "المغفرة": "الْمَغْفِرَةِ", "التوبة": "التَّوْبَةِ",
  "الذنوب": "الذُّنُوبِ", "المعصية": "الْمَعْصِيَةِ", "الطاعة": "الطَّاعَةِ",
  "العبادة": "الْعِبَادَةِ", "الدعاء": "الدُّعَاءِ", "الذكر": "الذِّكْرِ",
  "الحمد": "الْحَمْدُ", "الشكر": "الشُّكْرِ", "الصبر": "الصَّبْرِ",
}));

const PHRASE_CORRECTIONS = [
  [/بسم الله الرحمن الرحيم/g, "بِسْمِ اللَّهِ الرَّحْمَٰنِ الرَّحِيمِ"],
  [/الحمد لله رب العالمين/g, "الْحَمْدُ لِلَّهِ رَبِّ الْعَالَمِينَ"],
  [/صلى الله عليه وسلم/g, "صَلَّى اللَّهُ عَلَيْهِ وَسَلَّمَ"],
  [/رضي الله عنه/g, "رَضِيَ اللَّهُ عَنْهُ"],
  [/رضي الله عنها/g, "رَضِيَ اللَّهُ عَنْهَا"],
  [/رضي الله عنهم/g, "رَضِيَ اللَّهُ عَنْهُمْ"],
  [/سبحانه وتعالى/g, "سُبْحَانَهُ وَتَعَالَى"],
  [/عز وجل/g, "عَزَّ وَجَلَّ"],
  [/إن شاء الله/g, "إِنْ شَاءَ اللَّهُ"],
  [/ما شاء الله/g, "مَا شَاءَ اللَّهُ"],
];

function applyPronunciationCorrections(text) {
  let value = String(text || "");
  // Phrase fixes run on the skeleton so they win over word-level output.
  for (const [pattern, replacement] of PHRASE_CORRECTIONS) {
    value = value.replace(pattern, replacement);
  }
  value = value.replace(/[\u0621-\u064A\u066E-\u06D3][\u0621-\u064A\u066E-\u06D3\u064B-\u065F\u0670]*/g, (word) => {
    const fixed = WORD_CORRECTIONS.get(stripDiacritics(word));
    return fixed || word;
  });
  return value;
}

let diacritizerPromise = null;
function loadDiacritizer() {
  if (!diacritizerPromise) {
    diacritizerPromise = import("ichkil").then((mod) => {
      const fn = mod.diacritize || mod.default?.diacritize || mod.default;
      if (typeof fn !== "function") throw new Error("ichkil: diacritize introuvable");
      return fn;
    });
    diacritizerPromise.catch(() => { diacritizerPromise = null; });
  }
  return diacritizerPromise;
}

// Split into sentence-sized chunks: ichkil is far more accurate on short
// spans, and a failure then only affects one sentence.
function splitChunks(text, maxLength = 420) {
  const parts = String(text).match(/[^.!؟?\n]+[.!؟?\n]*/g) || [String(text)];
  const chunks = [];
  let current = "";
  for (const part of parts) {
    if (current && (current + part).length > maxLength) {
      chunks.push(current);
      current = part;
    } else {
      current += part;
    }
    while (current.length > maxLength * 2) {
      chunks.push(current.slice(0, maxLength));
      current = current.slice(maxLength);
    }
  }
  if (current) chunks.push(current);
  return chunks;
}

const cache = new Map();
const CACHE_LIMIT = 240;

async function diacritizeArabic(text) {
  const input = String(text || "");
  if (!input.trim() || !ARABIC_LETTER.test(input)) return input;
  if (process.env.TAFSIR_DIACRITIZATION === "off") return applyPronunciationCorrections(input);
  const cached = cache.get(input);
  if (cached) return cached;
  let output;
  try {
    const diacritize = await loadDiacritizer();
    const pieces = [];
    for (const chunk of splitChunks(stripDiacritics(input))) {
      pieces.push(ARABIC_LETTER.test(chunk) ? await diacritize(chunk) : chunk);
    }
    output = applyPronunciationCorrections(pieces.join(""));
    // Never hand back something less vocalized than the input.
    if (diacriticsRatio(output) < diacriticsRatio(input)) output = applyPronunciationCorrections(input);
  } catch (error) {
    console.error("Diacritisation arabe indisponible, texte brut conservé:", error.message);
    output = applyPronunciationCorrections(input);
  }
  if (cache.size >= CACHE_LIMIT) cache.delete(cache.keys().next().value);
  cache.set(input, output);
  return output;
}

module.exports = {
  diacritizeArabic,
  applyPronunciationCorrections,
  stripDiacritics,
  diacriticsRatio,
  splitChunks,
};
