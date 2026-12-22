(() => {
  "use strict";

  const PAGE_LIMITS = {
    "maghribi-warsh": { min: 3, max: 640 },
    "madani-hafs": { min: 1, max: 604 },
  };
  const STORAGE = {
    page: "tafsir-quran:last-page",
    selected: "tafsir-quran:last-ayah",
    bookmarks: "tafsir-quran:bookmarks",
    theme: "tafsir-quran:theme",
    scale: "tafsir-quran:reading-scale",
    numberStyle: "tafsir-quran:number-style",
    edition: "tafsir-quran:mushaf-edition",
    reciter: "tafsir-quran:reciter",
  };
  const AUDIO_BASE = "https://everyayah.com/data/Alafasy_128kbps/";
  const elements = Object.fromEntries(
    [
      "searchForm", "locationInput", "surahSelect", "juzSelect", "hizbSelect",
      "contentsList", "surahsTab", "juzTab", "bookmarksTab", "lastReadLabel",
      "resumeButton", "bookmarkButton", "bookmarkLabel", "pageSurahLabel",
      "pageTitleLabel", "pageSheet", "pageContent", "pageImage", "verseHotspots", "pageLoading",
      "bookRecitationIndicator", "bookRecitationReader", "bookRecitationReference",
      "bookRecitationText", "bookRecitationProgressFill", "bookRecitationFollowButton",
      "pageInput", "nextPageButton", "previousPageButton", "headerNextPageButton",
      "headerPreviousPageButton", "selectedReference",
      "verseSelect", "ayahActionHint", "playVerseButton", "playPageButton", "playQuranButton", "pauseAudioButton", "stopAudioButton",
      "sourceSelect", "loadTafsirButton", "tafsirResult", "speakTafsirButton",
      "openTafsirDialogButton", "tafsirDialog", "tafsirDialogTitle", "tafsirDialogContent",
      "loadRecordedTafsirButton", "recordedTafsirAudioStatus", "recordedTafsirAudio",
      "recordedTafsirSource", "recordedTafsirFileSource",
      "pauseSpeechButton", "resumeSpeechButton", "stopSpeechButton", "speechRate", "tafsirDiacriticsToggle", "mushafColumn", "fullscreenPageButton", "exitFullscreenButton",
      "speechVoiceNote", "tafsirRecitationSource", "tafsirSpeechTracker",
      "tafsirSpeechNowText", "tafsirSpeechProgressBar", "tafsirSpeechProgressFill",
      "followTafsirSpeechToggle",
      "fontDownButton", "fontUpButton", "themeButton", "themeLabel", "methodButton",
      "methodButtonBottom", "methodDialog", "sourcesButton",
      "sourcesButtonBottom", "sourcesDialog", "readingOptionsButton",
      "settingsDialog", "editionSelect", "numberStyleSelect", "reciterSelect",
      "recitationName", "recitationDescription", "reciterNote", "reciterSource",
      "recitationTracker", "recitationNowPlaying", "recitationProgressBar",
      "recitationProgressFill", "followRecitationToggle",
      "pageTotalLabel", "pageSourceLink", "pageSourceLabel", "pageArchiveReference",
      "warshEditionReference",
      "editionNote", "pageEditionNotice", "ayahClickHint", "pageCount", "editionBrand",
      "riwayaWarning", "methodRiwayaWarning",
      "liveStatus", "audioPlayer",
    ].map((id) => [id, document.getElementById(id)])
  );

  let data;
  let simpleQuran = null;
  let sharedState = Object.create(null);
  let sharedStateReady = false;
  let pendingStateUpdates = Object.create(null);
  let stateSaveTimer = null;
  let stateSaveInProgress = false;
  let stateSyncRetries = 0;
  let readerStorageMode = "postgresql";
  let edition = "maghribi-warsh";
  let page = pageMinimum();
  let selectedAyah = null;
  let selectedHafsKey = null;
  let listMode = "surahs";
  let audioQueue = [];
  let audioQueueIndex = 0;
  let wholeSurahPlayback = false;
  let wholeSurahTimings = [];
  let wholeSurahNumber = null;
  let wholeSurahSeekPending = false;
  let wholeSurahTrackerFrame = null;
  let continuousQuranPlayback = false;
  let continuousSurahQueue = [];
  let continuousSurahIndex = 0;
  let recitationRequestController = null;
  let activeRecitationAyah = null;
  let activeRecitationKey = null;
  let loadedTafsir = null;
  let tafsirDiacriticsEnabled = localStorage.getItem("tafsir-diacritics") !== "off";
  function displayedTafsirText(tafsir) { return tafsirDiacriticsEnabled && tafsir?.textDiacritized ? tafsir.textDiacritized : tafsir?.text || ""; }
  let tafsirRequestController = null;
  let tafsirRequestId = 0;
  let selectedTafsirContext = null;
  let tafsirSpeechQueue = [];
  let tafsirSpeechIndex = 0;
  let tafsirSpeechActive = false;
  let tafsirSpeechPreparing = false;
  let tafsirSpeechSequence = 0;
  let tafsirSpeechRequestController = null;
  let tafsirSpeechObjectUrl = null;
  let activeTafsirSpeechSegment = null;  let browserSpeechController = null;  let browserSpeechFraction = 0;
  let advancingTafsirSpeech = false;
  let tafsirSpeechRanges = [];
  let tafsirSpeechActiveRangeId = null;
  let tafsirSpeechActivePartIndex = -1;
  let recordedTafsirRequestController = null;
  let recordedTafsirRequestId = 0;
  let recordedTafsirDetails = null;
  let recordedTafsirLookupTimer = null;
  let recordedTafsirSelectionKey = null;
  let tafsirAutoLoadTimer = null;
  let readingScale = 1;
  let numberStyle = "western";

  function pageMinimum() {
    return PAGE_LIMITS[edition].min;
  }

  function pageMaximum() {
    return PAGE_LIMITS[edition].max;
  }

  function toArabicDigits(value) {
    const text = String(value);
    return numberStyle === "arabic-indic"
      ? text.replace(/\d/g, (digit) => "٠١٢٣٤٥٦٧٨٩"[Number(digit)])
      : text;
  }

  function toAsciiDigits(value) {
    return String(value)
      .replace(/[٠-٩]/g, (digit) => String("٠١٢٣٤٥٦٧٨٩".indexOf(digit)))
      .replace(/[۰-۹]/g, (digit) => String("۰۱۲۳۴۵۶۷۸۹".indexOf(digit)));
  }

  function showStatus(message, isError = false) {
    elements.liveStatus.textContent = message;
    elements.liveStatus.classList.toggle("is-error", isError);
  }

  function getStoredItem(key) {
    const value = sharedState[key];
    return typeof value === "string" ? value : null;
  }

  function scheduleSharedStateSave(delay = 250) {
    if (!sharedStateReady || stateSaveTimer !== null) return;
    stateSaveTimer = window.setTimeout(() => {
      stateSaveTimer = null;
      void flushSharedState();
    }, delay);
  }

  async function flushSharedState() {
    const keys = Object.keys(pendingStateUpdates);
    if (!sharedStateReady || stateSaveInProgress || !keys.length) return;
    const updates = pendingStateUpdates;
    pendingStateUpdates = Object.create(null);
    if (readerStorageMode === "browser") {
      try {
        persistBrowserState(updates);
        stateSyncRetries = 0;
      } catch (error) {
        pendingStateUpdates = Object.assign(Object.create(null), updates, pendingStateUpdates);
        console.error("Local reader state save failed:", error);
        showStatus("تعذر حفظ إعداد القراءة في هذا المتصفح.", true);
      }
      return;
    }

    stateSaveInProgress = true;
    try {
      let response; try { response = await fetch("/api/reader-state", { headers: { Accept: "application/json" } }); } catch { return { state: readLegacyBrowserState(), storageMode: "browser" }; }
      let result; try { result = await response.json(); } catch { return { state: readLegacyBrowserState(), storageMode: "browser" }; }
      if (!response.ok && result.storage === "browser") {
        readerStorageMode = "browser";
        const allPendingUpdates = Object.assign(Object.create(null), updates, pendingStateUpdates);
        pendingStateUpdates = Object.create(null);
        persistBrowserState(allPendingUpdates);
        stateSyncRetries = 0;
        showStatus("تعذر الاتصال بـPostgreSQL؛ تم التحويل إلى حفظ القراءة في هذا المتصفح.", true);
        return;
      }
      if (!response.ok) throw new Error(result.error || "تعذر حفظ بيانات القراءة.");
      stateSyncRetries = 0;
    } catch (error) {
      pendingStateUpdates = Object.assign(Object.create(null), updates, pendingStateUpdates);
      console.error("Shared reader state save failed:", error);
      showStatus("تعذر حفظ موضع القراءة في قاعدة البيانات؛ ستتم إعادة المحاولة.", true);
      stateSyncRetries += 1;
      if (stateSyncRetries <= 3) scheduleSharedStateSave(5000);
    } finally {
      stateSaveInProgress = false;
      if (Object.keys(pendingStateUpdates).length && stateSyncRetries === 0) {
        scheduleSharedStateSave();
      }
    }
  }

  function setStoredItem(key, value) {
    const text = String(value);
    sharedState[key] = text;
    if (!sharedStateReady) return;
    if (readerStorageMode === "browser") {
      try {
        localStorage.setItem(key, text);
      } catch (error) {
        console.error("Local reader state save failed:", error);
        showStatus("تعذر حفظ إعداد القراءة في هذا المتصفح.", true);
      }
      return;
    }
    pendingStateUpdates[key] = text;
    scheduleSharedStateSave();
  }

  function persistBrowserState(updates) {
    Object.entries(updates).forEach(([key, value]) => localStorage.setItem(key, value));
  }

  function readLegacyBrowserState() {
    const legacy = Object.create(null);
    try {
      Object.values(STORAGE).forEach((key) => {
        const value = localStorage.getItem(key);
        if (value !== null) legacy[key] = value;
      });
    } catch (error) {
      console.warn("تعذرت قراءة بيانات القراءة القديمة من المتصفح:", error);
    }
    return legacy;
  }

  async function loadSharedReaderState() {
    const response = await fetch("/api/reader-state");
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || "تعذر تحميل بيانات القراءة المشتركة.");
    let state = result.state;
    let migrationWarning = "";
    if (!state || typeof state !== "object" || Array.isArray(state)) {
      throw new Error("استجابة بيانات القراءة المشتركة غير صالحة.");
    }

    if (result.storage === "browser") {
      return {
        state: readLegacyBrowserState(),
        storageMode: "browser",
        migrationWarning: "قاعدة PostgreSQL غير متاحة؛ يعمل المصحف من بياناته المحلية وتُحفظ التفضيلات في هذا المتصفح.",
      };
    }

    const legacy = readLegacyBrowserState();
    const missingLegacy = Object.fromEntries(
      Object.entries(legacy).filter(([key]) => !Object.hasOwn(state, key))
    );
    if (Object.keys(missingLegacy).length) {
      try {
        const migrationResponse = await fetch("/api/reader-state", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ updates: missingLegacy }),
        });
        const migrationResult = await migrationResponse.json();
        if (!migrationResponse.ok) {
          throw new Error(migrationResult.error || "تعذر نقل البيانات القديمة.");
        }
        state = migrationResult.state;
      } catch (error) {
        console.error("Legacy reader state migration failed:", error);
        migrationWarning = "تعذر نقل بعض بيانات المتصفح القديمة إلى قاعدة البيانات.";
      }
    }
    return { state, storageMode: "postgresql", migrationWarning };
  }

  function getPageAyahs(pageNumber) {
    const pageData = (edition === "madani-hafs" ? data.hafsPages : data.pages)[String(pageNumber)];
    return pageData ? pageData.ayahs.map((index) => data.ayahs[index]).filter(Boolean) : [];
  }

  function getPageData(pageNumber) {
    return (edition === "madani-hafs" ? data.hafsPages : data.pages)[String(pageNumber)];
  }

  function getAyahPage(ayah) {
    return edition === "madani-hafs" ? ayah.hafs.page : ayah.page;
  }

  function getEditionStarts(field, starts) {
    if (edition !== "madani-hafs") return starts;
    const result = new Map();
    data.ayahs.forEach((ayah) => {
      const number = ayah.hafs[field];
      if (!result.has(number)) {
        result.set(number, {
          n: number,
          page: ayah.hafs.page,
          s: ayah.s,
          a: ayah.a,
        });
      }
    });
    return [...result.values()].sort((first, second) => first.n - second.n);
  }

  function getSurahStartPage(surah) {
    const firstAyah = data.ayahs.find((ayah) => ayah.s === surah.n);
    return firstAyah ? getAyahPage(firstAyah) : surah.startPage;
  }

  function getSurah(surahNumber) {
    return data.surahs.find((surah) => surah.n === surahNumber);
  }

  let hafsAyahLookup = null;

  function getHafsAyahLookup() {
    if (hafsAyahLookup) return hafsAyahLookup;
    hafsAyahLookup = new Map();
    data.ayahs.forEach((ayah) => {
      for (let number = ayah.hafs.start; number <= ayah.hafs.end; number += 1) {
        const key = `${ayah.hafs.surah}:${number}`;
        if (!hafsAyahLookup.has(key)) hafsAyahLookup.set(key, ayah);
      }
    });
    return hafsAyahLookup;
  }

  function getAyahForHafsKey(key) {
    const [surah, number] = key.split(":").map(Number);
    const mapped = getHafsAyahLookup().get(key);
    if (mapped) return mapped;
    if (surah === 1 && number === 1) {
      // Fatiha's basmala is numbered differently in the two datasets.
      return data.ayahs.find((ayah) => ayah.s === 1 && ayah.a === 1) || null;
    }
    return null;
  }

  function getSavedAyah() {
    const savedKey = getStoredItem(STORAGE.selected);
    if (!savedKey) return null;
    if (savedKey.startsWith("hafs:")) {
      const hafsKey = savedKey.slice(5);
      const ayah = getAyahForHafsKey(hafsKey);
      if (edition === "madani-hafs" && data.hafsVersePages[hafsKey]) {
        selectedHafsKey = hafsKey;
      }
      return ayah;
    }
    const warshKey = savedKey.startsWith("warsh:") ? savedKey.slice(6) : savedKey;
    const [surah, number] = warshKey.split(":").map(Number);
    const ayah = data.ayahs.find((item) => item.s === surah && item.a === number) || null;
    if (edition === "madani-hafs" && ayah) {
      selectedHafsKey = `${ayah.hafs.surah}:${ayah.hafs.start}`;
    }
    return ayah;
  }

  function referenceFor(ayah) {
    const key = edition === "madani-hafs"
      ? selectedAyah?.i === ayah.i && selectedHafsKey
        ? selectedHafsKey
        : `${ayah.hafs.surah}:${ayah.hafs.start}`
      : `${ayah.s}:${ayah.a}`;
    return referenceForHafsKey(key);
  }

  function referenceForHafsKey(key) {
    const [surahNumber, ayahNumber] = key.split(":").map(Number);
    return `${getSurah(surahNumber)?.name || "سورة"} · ${toArabicDigits(surahNumber)}:${toArabicDigits(ayahNumber)}`;
  }

  function referenceForReaderHafsKey(key) {
    if (edition === "madani-hafs") return referenceForHafsKey(key);
    const ayah = getAyahForHafsKey(key);
    return ayah
      ? referenceForHafsKey(`${ayah.s}:${ayah.a}`)
      : referenceForHafsKey(key);
  }

  function currentPageLabel(pageNumber) {
    const surahNames = [...new Set(
      getPageAyahs(pageNumber).map((ayah) => getSurah(ayah.s)?.name).filter(Boolean)
    )];
    return surahNames.join("، ") || "صفحة المصحف";
  }

  function saveLocation() {
    setStoredItem(STORAGE.page, String(page));
    if (selectedAyah) {
      const selectedKey = edition === "madani-hafs" && selectedHafsKey
        ? `hafs:${selectedHafsKey}`
        : `warsh:${selectedAyah.s}:${selectedAyah.a}`;
      setStoredItem(STORAGE.selected, selectedKey);
    }
    elements.lastReadLabel.textContent = `صفحة ${toArabicDigits(page)}`;
  }

  function loadBookmarks() {
    try {
      const bookmarks = JSON.parse(getStoredItem(STORAGE.bookmarks) || "[]");
      return Array.isArray(bookmarks) ? bookmarks : [];
    } catch (error) {
      console.warn("تعذر قراءة العلامات المحفوظة:", error);
      return [];
    }
  }

  function saveBookmarks(bookmarks) {
    setStoredItem(STORAGE.bookmarks, JSON.stringify(bookmarks));
  }

  function initializeSelectors() {
    elements.surahSelect.replaceChildren(new Option("السور", ""));
    elements.juzSelect.replaceChildren(new Option("الأجزاء", ""));
    elements.hizbSelect.replaceChildren(new Option("الأحزاب", ""));
    data.surahs.forEach((surah) => {
      const option = document.createElement("option");
      option.value = String(surah.n);
      option.textContent = `${toArabicDigits(surah.n)}. ${surah.name}`;
      elements.surahSelect.append(option);
    });

    getEditionStarts("juz", data.juzStarts).forEach((juz) => {
      const option = document.createElement("option");
      option.value = String(juz.page);
      option.textContent = `الجزء ${toArabicDigits(juz.n)}`;
      elements.juzSelect.append(option);
    });

    getEditionStarts("hizb", data.hizbStarts).forEach((hizb) => {
      const option = document.createElement("option");
      option.value = String(hizb.page);
      option.textContent = `الحزب ${toArabicDigits(hizb.n)}`;
      elements.hizbSelect.append(option);
    });
  }

  function applyNumberStyle() {
    elements.numberStyleSelect.value = numberStyle;
    document.querySelectorAll("[data-number]").forEach((element) => {
      element.textContent = toArabicDigits(element.dataset.number);
    });
    elements.pageTotalLabel.textContent = `من ${toArabicDigits(pageMaximum())}`;
    elements.locationInput.placeholder = numberStyle === "arabic-indic"
      ? "الصفحة ٤٣ أو ٢:٢٥٥"
      : "الصفحة 43 أو 2:255";
    updatePageDescription();
    elements.verseSelect.querySelectorAll("option").forEach((option) => {
      const [surahNumber, ayahNumber] = option.value.split(":").map(Number);
      option.textContent = `${getSurah(surahNumber)?.name || "سورة"} — الآية ${toArabicDigits(ayahNumber)}`;
    });
    renderHotspots();
    if (selectedAyah) {
      elements.selectedReference.textContent = referenceFor(selectedAyah);
    }
    renderContents();
  }

  function updateRiwayaWarning() {
    const mushaf = edition === "madani-hafs" ? "مصحف المدينة برواية حفص" : "المصحف المغربي برواية ورش";
    const reciter = elements.reciterSelect.value === "alkouchi-warsh"
      ? "العيون الكوشي برواية ورش"
      : "مشاري راشد العفاسي برواية حفص";
    const warning = `المصحف المعروض ${mushaf}، والتلاوة ${reciter}.`;
    elements.riwayaWarning.textContent = warning;
    elements.methodRiwayaWarning.textContent = warning;
    if ((edition === "madani-hafs") !== (elements.reciterSelect.value === "alafasy-hafs")) {
      elements.riwayaWarning.textContent += " انتبه لاختلاف الروايتين.";
      elements.methodRiwayaWarning.textContent += " انتبه لاختلاف الروايتين.";
    }
  }

  function updateReciterControls() {
    const warshReader = elements.reciterSelect.value === "alkouchi-warsh";
    elements.recitationName.textContent = warshReader ? "تلاوة السورة" : "تلاوة الآية";
    elements.recitationDescription.textContent = warshReader
      ? "العيون الكوشي · ورش عن نافع"
      : "مشاري راشد العفاسي · حفص";
    elements.reciterNote.textContent = warshReader
      ? "تسجيل السورة مع تتبّع الآية الحالية والانتقال إلى صفحتها أثناء التلاوة."
      : "تلاوة آية بآية من EveryAyah.";
    elements.reciterSource.hidden = !warshReader;
    elements.playVerseButton.innerHTML = warshReader
      ? '<span aria-hidden="true">▶</span> استمع لسورة الآية كاملة'
      : '<span aria-hidden="true">▶</span> استمع للآية المحددة';
    elements.playVerseButton.title = warshReader
      ? "تشغيل سورة الآية المحددة كاملة مع تتبّع موضع التلاوة"
      : "تشغيل الآية المحددة بصوت مشاري راشد العفاسي";
    elements.playPageButton.disabled = warshReader;
    elements.playPageButton.title = warshReader
      ? "ابدأ تلاوة السورة كاملة من زر التلاوة"
      : "تشغيل آيات الصفحة بالتتابع";
    elements.playQuranButton.title = warshReader
      ? "تشغيل القرآن الكريم كاملًا بالتتابع سورةً بعد سورة بصوت العيون الكوشي"
      : "تشغيل القرآن الكريم كاملًا بالتتابع آيةً بعد آية بصوت مشاري راشد العفاسي";
    elements.speechVoiceNote.textContent =
      `قراءة النص بصوت عربي اصطناعي HamedNeural أو صوت المتصفح عند عدم توفر الخادم؛ التسجيل الحقيقي المتاح يظهر في نافذة التفسير. الآيات المقتبسة تُتلى بصوت ${warshReader ? "العيون الكوشي" : "مشاري العفاسي"} المختار.`;
    elements.tafsirRecitationSource.href = warshReader
      ? "https://goldenquran.org/reciters/91/"
      : "https://everyayah.com/data/Alafasy_128kbps/";
    elements.tafsirRecitationSource.textContent = warshReader
      ? "مصدر تسجيل وتوقيت آيات العيون الكوشي ↗"
      : "مصدر تلاوة مشاري العفاسي آيةً آية ↗";
    if (warshReader) {
      elements.reciterSource.href = "https://goldenquran.org/reciters/91/";
      elements.reciterSource.textContent = "مصدر التسجيل وتوقيتات الآيات ↗";
    }
    updateRiwayaWarning();
  }

  function updateContentsTabs() {
    const tabByMode = {
      surahs: elements.surahsTab,
      juz: elements.juzTab,
      bookmarks: elements.bookmarksTab,
    };
    Object.entries(tabByMode).forEach(([mode, tab]) => {
      const active = mode === listMode;
      tab.classList.toggle("is-active", active);
      tab.setAttribute("aria-selected", String(active));
    });
    elements.contentsList.setAttribute(
      "aria-labelledby",
      tabByMode[listMode].id
    );
    renderContents();
  }

  function createContentsItem(title, detail, onClick, current = false) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = `contents-item${current ? " is-current" : ""}`;
    if (current) button.setAttribute("aria-current", "page");
    const strong = document.createElement("strong");
    strong.textContent = title;
    const small = document.createElement("small");
    small.textContent = detail;
    button.append(strong, small);
    button.addEventListener("click", onClick);
    return button;
  }

  function renderContents() {
    const fragment = document.createDocumentFragment();
    if (listMode === "surahs") {
      data.surahs.forEach((surah) => {
        const current = getPageAyahs(page).some((ayah) => ayah.s === surah.n);
        fragment.append(createContentsItem(
          surah.name,
          `صفحة ${toArabicDigits(current ? page : getSurahStartPage(surah))}`,
          () => {
            if (current) {
              navigateTo(page, selectedAyah);
              return;
            }
            const firstAyah = data.ayahs.find((ayah) => ayah.s === surah.n);
            navigateTo(getAyahPage(firstAyah), firstAyah);
          },
          current
        ));
      });
    } else if (listMode === "juz") {
      getEditionStarts("juz", data.juzStarts).forEach((juz) => {
        const current = getPageData(page)?.juz === juz.n;
        fragment.append(createContentsItem(
          `الجزء ${toArabicDigits(juz.n)}`,
          `صفحة ${toArabicDigits(current ? page : juz.page)}`,
          () => {
            if (current) {
              navigateTo(page, selectedAyah);
              return;
            }
            navigateTo(juz.page, data.ayahs.find((ayah) => ayah.s === juz.s && ayah.a === juz.a));
          },
          current
        ));
      });
    } else {
      const bookmarks = loadBookmarks();
      if (bookmarks.length === 0) {
        const empty = document.createElement("p");
        empty.className = "contents-empty";
        empty.textContent = "لم تحفظ علامات بعد. استخدم زر «أضف علامة» لحفظ موضعك.";
        fragment.append(empty);
      }
      bookmarks.forEach((bookmark, index) => {
        const ayah = bookmark.s && bookmark.a
          ? data.ayahs.find((item) => item.s === bookmark.s && item.a === bookmark.a)
          : null;
        const hafsKey = bookmark.hafs || null;
        const button = createContentsItem(
          hafsKey
            ? referenceForHafsKey(hafsKey)
            : ayah ? referenceFor(ayah) : `صفحة ${toArabicDigits(bookmark.page)}`,
          `علامة ${toArabicDigits(index + 1)}`,
          () => {
            if (edition === "madani-hafs" && hafsKey && data.hafsVersePages[hafsKey]) {
              selectedHafsKey = hafsKey;
              navigateTo(data.hafsVersePages[hafsKey], getAyahForHafsKey(hafsKey));
            } else {
              selectedHafsKey = null;
              navigateTo(ayah ? getAyahPage(ayah) : bookmark.page, ayah);
            }
          }
        );
        fragment.append(button);
      });
    }
    elements.contentsList.replaceChildren(fragment);
  }

  function updatePageDescription() {
    const pageAyahs = getPageAyahs(page);
    const surahNames = [...new Set(pageAyahs.map((ayah) => getSurah(ayah.s)?.name).filter(Boolean))];
    elements.pageSurahLabel.textContent = surahNames.join(" · ") || "المصحف الشريف";
    elements.pageTitleLabel.textContent = `الصفحة ${toArabicDigits(page)}`;
    elements.pageInput.value = toArabicDigits(page);
    elements.pageTotalLabel.textContent = `من ${toArabicDigits(pageMaximum())}`;
    elements.pageCount.dataset.number = String(pageMaximum());
    elements.pageCount.textContent = toArabicDigits(pageMaximum());
    elements.editionBrand.textContent = edition === "madani-hafs"
      ? "مصحف المدينة برواية حفص"
      : "مصحف ورش عن نافع";
    document.title = edition === "madani-hafs"
      ? "تفسير القرآن | مصحف المدينة برواية حفص"
      : "تفسير القرآن | مصحف ورش";
    elements.previousPageButton.disabled = page <= pageMinimum();
    elements.nextPageButton.disabled = page >= pageMaximum();
    elements.headerPreviousPageButton.disabled = page <= pageMinimum();
    elements.headerNextPageButton.disabled = page >= pageMaximum();
    const editionName = edition === "madani-hafs" ? "مصحف المدينة برواية حفص" : "المصحف المغربي برواية ورش";
    elements.pageImage.alt = `صفحة ${toArabicDigits(page)} من ${editionName}`;
    const pageData = getPageData(page);
    elements.surahSelect.value = String(pageData?.surah || "");
    const juz = pageData?.juz;
    const juzStart = getEditionStarts("juz", data.juzStarts).find((item) => item.n === juz);
    elements.juzSelect.value = juzStart ? String(juzStart.page) : "";
    const hizb = pageData?.hizb;
    const hizbStart = getEditionStarts("hizb", data.hizbStarts).find((item) => item.n === hizb);
    elements.hizbSelect.value = hizbStart ? String(hizbStart.page) : "";
    elements.pageSourceLink.href = edition === "madani-hafs"
      ? "https://qurancomplex.gov.sa/mushaf-printing"
      : "https://github.com/Zizwar/mushaf-site/tree/master/fahres/page/images/muhammadi";
    elements.pageSourceLabel.textContent = edition === "madani-hafs"
      ? "مجمع الملك فهد · مصحف المدينة 1441هـ (حفص)"
      : "مستودع صور ورش (غير رسمي)";
    elements.pageArchiveReference.hidden = edition !== "madani-hafs";
    elements.warshEditionReference.hidden = edition === "madani-hafs";
    elements.pageEditionNotice.hidden = edition !== "madani-hafs";
    elements.ayahClickHint.hidden = edition === "madani-hafs";
    elements.editionNote.textContent = edition === "madani-hafs"
      ? "الصور من حزمة 1441هـ التي نشرها مجمع الملك فهد رسميًا وأُرشف رابطها في 2 أبريل 2025. صفحة المجمع الحالية تعرض بصمة مختلفة، لذلك لا ندّعي تطابق النسختين."
      : "الطبعة الحالية ورش عن نافع؛ مصدر صورها غير رسمي كما هو موضح أسفل المصحف.";
  }

  function updateVerseSelect() {
    const verses = getPageAyahs(page);
    elements.verseSelect.replaceChildren();
    const hafsVerseList = edition === "madani-hafs"
      ? getPageData(page)?.verses || []
      : null;
    (hafsVerseList || verses).forEach((verse) => {
      const ayah = hafsVerseList
        ? getAyahForHafsKey(`${verse[0]}:${verse[1]}`)
        : verse;
      if (!ayah) return;
      const option = document.createElement("option");
      const key = hafsVerseList ? `${verse[0]}:${verse[1]}` : `${ayah.s}:${ayah.a}`;
      option.value = key;
      const [surahNumber, ayahNumber] = key.split(":").map(Number);
      option.textContent = `${getSurah(surahNumber)?.name || "سورة"} — الآية ${toArabicDigits(ayahNumber)}`;
      elements.verseSelect.append(option);
    });

    if (edition === "madani-hafs") {
      const currentKeyAvailable = hafsVerseList?.some(([surah, number]) =>
        `${surah}:${number}` === selectedHafsKey
      );
      if (!currentKeyAvailable) {
        const saved = getStoredItem(STORAGE.selected) || "";
        const savedHafsKey = saved.startsWith("hafs:") ? saved.slice(5) : "";
        selectedHafsKey = hafsVerseList?.some(([surah, number]) =>
          `${surah}:${number}` === savedHafsKey
        )
          ? saved.slice(5)
          : hafsVerseList?.[0]?.join(":") || null;
      }
      selectedAyah = selectedHafsKey ? getAyahForHafsKey(selectedHafsKey) : null;
    } else if (!selectedAyah || !verses.includes(selectedAyah)) {
      const saved = getStoredItem(STORAGE.selected) || "";
      const savedKey = saved.startsWith("warsh:") ? saved.slice(6) : saved;
      const matching = verses.find((ayah) => `${ayah.s}:${ayah.a}` === savedKey);
      selectedAyah = matching || verses[0] || null;
      selectedHafsKey = null;
    }
    if (edition === "madani-hafs" && selectedHafsKey) {
      elements.verseSelect.value = selectedHafsKey;
    } else if (selectedAyah) {
      elements.verseSelect.value = `${selectedAyah.s}:${selectedAyah.a}`;
    }
    updateSelectedAyah();
  }

  function renderHotspots() {
    if (edition === "madani-hafs") {
      elements.verseHotspots.replaceChildren();
      return;
    }
    if (!data || !elements.pageImage.complete || !elements.pageImage.naturalHeight) return;
    const pageAyahs = getPageAyahs(page);
    const content = elements.pageContent.getBoundingClientRect();
    const imageWidth = elements.pageImage.naturalWidth;
    const imageHeight = elements.pageImage.naturalHeight;
    const scale = Math.min(content.width / imageWidth, content.height / imageHeight);
    const renderedWidth = imageWidth * scale;
    const renderedHeight = imageHeight * scale;
    const offsetX = (content.width - renderedWidth) / 2;
    const offsetY = (content.height - renderedHeight) / 2;
    const verseYScale = imageWidth / imageHeight;
    const fragment = document.createDocumentFragment();
    pageAyahs.forEach((ayah) => {
      const button = document.createElement("button");
      button.type = "button";
      const classes = ["verse-hotspot"];
      if (selectedAyah?.i === ayah.i) classes.push("is-active");
      if (activeRecitationAyah?.i === ayah.i && !elements.audioPlayer.paused) {
        classes.push("is-playing");
      }
      button.className = classes.join(" ");
      button.style.left = `${((offsetX + ayah.x * renderedWidth) / content.width) * 100}%`;
      button.style.top = `${((offsetY + ayah.y * verseYScale * renderedHeight) / content.height) * 100}%`;
      button.setAttribute("aria-label", `سورة ${getSurah(ayah.s)?.name}، الآية ${toArabicDigits(ayah.a)}`);
      button.title = `${getSurah(ayah.s)?.name} ${toArabicDigits(ayah.a)}`;
      button.addEventListener("click", () => selectAyah(ayah));
      fragment.append(button);
    });
    elements.verseHotspots.replaceChildren(fragment); renderMushafFollowHighlight(pageAyahs, offsetX, offsetY, renderedWidth, renderedHeight, verseYScale);
  }

  function setBookmarkState() {
    const saved = loadBookmarks().some((bookmark) =>
      selectedAyah
        ? edition === "madani-hafs" && selectedHafsKey
          ? bookmark.hafs === selectedHafsKey
          : bookmark.s === selectedAyah.s && bookmark.a === selectedAyah.a
        : bookmark.page === page
    );
    elements.bookmarkButton.setAttribute("aria-pressed", String(saved));
    elements.bookmarkLabel.textContent = saved ? "إزالة العلامة" : "أضف علامة";
    elements.bookmarkButton.querySelector("span").textContent = saved ? "★" : "☆";
  }

  function updateSelectedAyah() {
    const tafsirContext = getTafsirContextKey();
    if (tafsirContext !== selectedTafsirContext) {
      selectedTafsirContext = tafsirContext;
      resetTafsirContext();
    }

    if (selectedAyah) {
      elements.selectedReference.textContent = referenceFor(selectedAyah);
      elements.verseSelect.value = edition === "madani-hafs" && selectedHafsKey
        ? selectedHafsKey
        : `${selectedAyah.s}:${selectedAyah.a}`;
      elements.ayahActionHint.textContent =
        "التلاوة بالقارئ المحدد أدناه، والتفسير من المصدر المختار.";
    } else {
      elements.selectedReference.textContent = "لا توجد آية في هذه الصفحة";
      elements.ayahActionHint.textContent = "اختر آية من الصورة أو القائمة لتفعيل التلاوة والتفسير.";
    }
    elements.playVerseButton.disabled = !selectedAyah;
    renderHotspots();
    setBookmarkState();
    saveLocation();
    updateBookRecitationFollowButton();
  }

  function getTafsirContextKey() {
    if (!selectedAyah) return null;
    const ayahKey = edition === "madani-hafs" && selectedHafsKey
      ? selectedHafsKey
      : `${selectedAyah.s}:${selectedAyah.a}`;
    return `${edition}:${ayahKey}:${elements.sourceSelect.value}`;
  }

  function setTafsirPrompt(message, busy = false) {
    const empty = document.createElement("div");
    empty.className = "empty-tafsir";
    const mark = document.createElement("span");
    mark.setAttribute("aria-hidden", "true");
    mark.textContent = "۞";
    const text = document.createElement("p");
    text.textContent = message;
    empty.append(mark, text);
    elements.tafsirResult.replaceChildren(empty);
    elements.tafsirResult.setAttribute("aria-busy", String(busy));
  }

  function updateTafsirButton(loading = false) {
    elements.loadTafsirButton.disabled = loading || !selectedAyah;
    elements.loadTafsirButton.innerHTML = loading
      ? '<span aria-hidden="true">…</span> جارٍ التحقق من المصدر'
      : '<span aria-hidden="true">⌕</span> اعرض تفسير الآية المحددة';
  }

  function resetTafsirContext() {
    tafsirRequestId += 1;
    stopTafsirSpeech(false);
    if (tafsirRequestController) {
      tafsirRequestController.abort();
      tafsirRequestController = null;
    }
    loadedTafsir = null;
    elements.openTafsirDialogButton.disabled = true;
    if (elements.tafsirDialog.open) elements.tafsirDialog.close();
    const selectionKey = recordedAyahKey();
    if (selectionKey !== recordedTafsirSelectionKey) {
      recordedTafsirSelectionKey = selectionKey;
      resetRecordedTafsirAudio();
      scheduleRecordedTafsirLookup();
    }
    setSpeechControls(false);
    updateTafsirButton();
    setTafsirPrompt(selectedAyah
      ? `سيظهر هنا تفسير ${referenceFor(selectedAyah)} من المصدر المختار.`
      : "اختر آية، ثم اطلب تفسيرها من الشاملة.");
    window.clearTimeout(tafsirAutoLoadTimer);
    if (selectedAyah) {
      tafsirAutoLoadTimer = window.setTimeout(() => {
        if (selectedAyah) void loadTafsir();
      }, 900);
    }
  }

  function selectAyah(ayah) {
    selectedAyah = ayah;
    selectedHafsKey = edition === "madani-hafs"
      ? `${ayah.hafs.surah}:${ayah.hafs.start}`
      : null;
    const ayahPage = getAyahPage(ayah);
    if (ayahPage !== page) {
      navigateTo(ayahPage, ayah);
      return;
    }
    updateSelectedAyah();
    showStatus(`تم تحديد ${referenceFor(ayah)}.`);
  }

  function animatePageTurn(direction) {
    const currentImage = elements.pageImage.currentSrc || elements.pageImage.src;
    if (!currentImage || !elements.pageImage.naturalHeight) return;

    const activeTurn = elements.pageSheet.querySelector(".page-turn-leaf");
    if (activeTurn) activeTurn.remove();

    const leaf = document.createElement("div");
    leaf.className = `page-turn-leaf ${direction < 0 ? "is-backward" : "is-forward"}`;
    leaf.setAttribute("aria-hidden", "true");

    const front = document.createElement("div");
    front.className = "page-turn-face page-turn-front";
    const frontImage = document.createElement("img");
    frontImage.src = currentImage;
    frontImage.alt = "";
    frontImage.draggable = false;
    front.append(frontImage);

    const back = document.createElement("div");
    back.className = "page-turn-face page-turn-back";
    leaf.append(front, back);
    leaf.addEventListener("animationend", () => leaf.remove(), { once: true });
    elements.pageSheet.append(leaf);
    window.setTimeout(() => leaf.remove(), 900);
  }

  function navigateTo(pageNumber, ayah = null, direction = 0) {
    const targetPage = Math.max(pageMinimum(), Math.min(pageMaximum(), Number(pageNumber)));
    if (!Number.isInteger(targetPage)) {
      showStatus(`أدخل رقم صفحة صحيحًا بين ${toArabicDigits(pageMinimum())} و${toArabicDigits(pageMaximum())}.`, true);
      return;
    }
    if (page !== targetPage) {
      const pageDelta = targetPage - page;
      if (Math.abs(pageDelta) === 1) animatePageTurn(direction || pageDelta);
      page = targetPage;
    }
    selectedAyah = ayah && getPageAyahs(targetPage).includes(ayah) ? ayah : null;
    if (!selectedAyah) selectedHafsKey = null;
    elements.pageLoading.classList.remove("is-hidden");
    const imageFolder = edition === "madani-hafs" ? "pages-madani" : "pages";
    elements.pageImage.src = `${imageFolder}/${String(targetPage).padStart(3, "0")}.png`;
    updatePageDescription();
    updateVerseSelect();
    updateContentsTabs();
    saveLocation();
    updateBookRecitationFollowButton();
    showStatus(`الصفحة ${toArabicDigits(targetPage)} · ${currentPageLabel(targetPage)}`);
  }

  function selectAyahByKey(key) {
    if (edition === "madani-hafs") {
      const ayah = getAyahForHafsKey(key);
      if (!ayah || !data.hafsVersePages[key]) {
        showStatus("لم يُعثر على هذه الآية في فهرس مصحف المدينة.", true);
        return;
      }
      selectedAyah = ayah;
      selectedHafsKey = key;
      const targetPage = data.hafsVersePages[key];
      navigateTo(targetPage, ayah, Math.sign(targetPage - page));
      return;
    }
    const ayah = data.ayahs.find((item) => `${item.s}:${item.a}` === key);
    if (ayah) navigateTo(getAyahPage(ayah), ayah, Math.sign(getAyahPage(ayah) - page));
  }

  function searchLocation(rawValue) {
    const value = toAsciiDigits(rawValue).trim();
    const ayahMatch = value.match(/^(\d{1,3})\s*[:/]\s*(\d{1,3})$/);
    if (ayahMatch) {
      const hafsKey = `${ayahMatch[1]}:${ayahMatch[2]}`;
      const ayah = edition === "madani-hafs"
        ? getAyahForHafsKey(hafsKey)
        : data.ayahs.find((item) =>
          item.s === Number(ayahMatch[1]) && item.a === Number(ayahMatch[2])
        );
      if (!ayah) {
        showStatus(`لم يُعثر على هذه السورة والآية في فهرس ${edition === "madani-hafs" ? "حفص" : "ورش"}.`, true);
        return;
      }
      const targetPage = edition === "madani-hafs"
        ? data.hafsVersePages[hafsKey]
        : getAyahPage(ayah);
      if (edition === "madani-hafs") selectedHafsKey = hafsKey;
      selectedAyah = ayah;
      navigateTo(targetPage, ayah, Math.sign(targetPage - page));
      return;
    }

    const pageMatch = value.match(/^(?:p(?:age)?\s*)?(\d{1,3})$/i);
    if (pageMatch) {
      const target = Number(pageMatch[1]);
      if (target < pageMinimum() || target > pageMaximum()) {
        showStatus(`رقم الصفحة يجب أن يكون بين ${toArabicDigits(pageMinimum())} و${toArabicDigits(pageMaximum())}.`, true);
        return;
      }
      navigateTo(target, null, Math.sign(target - page));
      return;
    }

    const normalizedName = value.replace(/^سورة\s*/u, "").toLowerCase();
    const surah = data.surahs.find((item) =>
      item.name.toLowerCase() === normalizedName ||
      item.english.toLowerCase() === normalizedName
    );
    if (surah) {
      navigateTo(getSurahStartPage(surah), data.ayahs.find((ayah) => ayah.s === surah.n));
      return;
    }
    showStatus("اكتب رقم صفحة أو رقم سورة وآية مثل ٢:٢٥٥.", true);
  }

  function changePage(delta) {
    navigateTo(page + delta, null, delta);
  }

  function toggleBookmark() {
    const bookmarks = loadBookmarks();
    const existingIndex = bookmarks.findIndex((bookmark) =>
      selectedAyah
        ? edition === "madani-hafs" && selectedHafsKey
          ? bookmark.hafs === selectedHafsKey
          : bookmark.s === selectedAyah.s && bookmark.a === selectedAyah.a
        : bookmark.page === page
    );
    if (existingIndex >= 0) {
      bookmarks.splice(existingIndex, 1);
      showStatus("أزيلت العلامة المرجعية.");
    } else {
      bookmarks.unshift({
        page,
        s: selectedAyah?.s || null,
        a: selectedAyah?.a || null,
        hafs: edition === "madani-hafs" ? selectedHafsKey : null,
      });
      showStatus("حُفظ الموضع في علاماتك المرجعية.");
    }
    saveBookmarks(bookmarks);
    setBookmarkState();
    if (listMode === "bookmarks") renderContents();
  }

  function audioUrl(surah, ayah) {
    return `${AUDIO_BASE}${String(surah).padStart(3, "0")}${String(ayah).padStart(3, "0")}.mp3`;
  }

  function setRecitationProgress(progress) {
    const value = Math.max(0, Math.min(1, Number.isFinite(progress) ? progress : 0));
    const percent = Math.round(value * 100);
    const width = `${(value * 100).toFixed(2)}%`;
    elements.recitationProgressFill.style.width = width;
    elements.recitationProgressBar.setAttribute("aria-valuenow", String(percent));
    elements.bookRecitationProgressFill.style.width = width;     lastRecitationProgress = value;     updateRecitationWordHighlight(value);     updateMushafFollowCursor(value);
  }

  let lastRecitationProgress = 0; let recitationWordSpans = []; let recitationWordWeights = []; let activeRecitationWordIndex = -1; let mushafFollowBands = []; let mushafFollowCursor = null; let lastFollowScrollKey = ""; let queueTrackerFrame = 0; function renderRecitationWords(text) { const words = String(text || "").trim().split(/\s+/).filter(Boolean); recitationWordSpans = []; recitationWordWeights = []; activeRecitationWordIndex = -1; elements.bookRecitationText.textContent = ""; words.forEach((word, index) => { const span = document.createElement("span"); span.className = "recitation-word"; span.textContent = word; span.dataset.wordIndex = String(index); elements.bookRecitationText.appendChild(span); elements.bookRecitationText.appendChild(document.createTextNode(" ")); recitationWordSpans.push(span); const letters = word.replace(/[\u064b-\u065f\u0670\u06d6-\u06ed]/g, "").length; recitationWordWeights.push(Math.max(2, letters + 1)); }); updateRecitationWordHighlight(lastRecitationProgress); } function updateRecitationWordHighlight(progress) { if (!recitationWordSpans.length) return; const total = recitationWordWeights.reduce((sum, weight) => sum + weight, 0); let target = Math.min(0.999999, Math.max(0, progress || 0)) * total; let index = recitationWordSpans.length - 1; for (let i = 0; i < recitationWordWeights.length; i += 1) { if (target < recitationWordWeights[i]) { index = i; break; } target -= recitationWordWeights[i]; } if (index === activeRecitationWordIndex) return; activeRecitationWordIndex = index; recitationWordSpans.forEach((span, i) => { span.classList.toggle("is-read", i < index); span.classList.toggle("is-current-word", i === index); if (i === index) span.setAttribute("aria-current", "true"); else span.removeAttribute("aria-current"); }); } function ayahFollowGeometry(ayah, pageAyahs) { const ornamental = ayah.page === 3 || ayah.page === 4;
    const LEFT = ornamental ? 0.185 : 0.032;
    const RIGHT = ornamental ? 0.815 : 0.968;
    const clampX = (x) => Math.min(RIGHT, Math.max(LEFT, x)); const ys = Array.from(new Set(pageAyahs.map((item) => item.y))).sort((a, b) => a - b); const gaps = []; for (let i = 1; i < ys.length; i += 1) { const gap = ys[i] - ys[i - 1]; if (gap > 0.04 && gap < 0.16) gaps.push(gap); } gaps.sort((a, b) => a - b); const step = gaps.length ? gaps[Math.floor(gaps.length / 2)] : 0.092; /* Hafs 1:1 is the basmala, one line above Warsh 1:1 (al-Hamd) on page 3. */ if (ayah.s === 1 && ayah.a === 1 && activeRecitationKey === "1:1") return { bands: [{ left: LEFT, right: RIGHT, y: ayah.y - step }], step }; /* Hafs 1:7 spans Warsh 1:6 and 1:7, two lines. */ if (ayah.s === 1 && ayah.a === 7 && activeRecitationKey === "1:7") return { bands: [{ left: LEFT, right: clampX(data.ayahs[ayah.i - 2].x), y: ayah.y - step * 2 }, { left: LEFT, right: RIGHT, y: ayah.y - step }, { left: LEFT, right: RIGHT, y: ayah.y }], step }; const previous = data.ayahs[ayah.i - 1]; const start = previous && previous.s === ayah.s && previous.page === ayah.page ? previous : null; const bands = []; if (start && ayah.y - start.y < step * 0.6) { bands.push({ left: clampX(Math.min(ayah.x, start.x)), right: clampX(Math.max(ayah.x, start.x)), y: ayah.y }); return { bands, step }; } let firstY; if (start) firstY = start.y; else if (previous && previous.s === ayah.s && previous.page < ayah.page) firstY = 0.082; else firstY = ayah.y; const lines = Math.max(0, Math.round((ayah.y - firstY) / step)); for (let line = 0; line <= lines; line += 1) { const y = line === lines ? ayah.y : firstY + line * step; const left = line === lines ? clampX(ayah.x) : LEFT; const right = line === 0 && start ? clampX(start.x) : RIGHT; if (right - left >= 0.035 || lines === 0) bands.push({ left: Math.min(left, right - 0.02), right, y }); } return { bands, step }; } function renderMushafFollowHighlight(pageAyahs, offsetX, offsetY, renderedWidth, renderedHeight, verseYScale) { mushafFollowBands = []; mushafFollowCursor = null; if (edition === "madani-hafs" || !activeRecitationAyah) return; if (activeRecitationAyah.page !== page) return; const geometry = ayahFollowGeometry(activeRecitationAyah, pageAyahs); const bandHeight = geometry.step * verseYScale * renderedHeight * 0.94; geometry.bands.forEach((band) => { const element = document.createElement("div"); element.className = "ayah-follow-band"; element.setAttribute("aria-hidden", "true"); const leftPx = offsetX + band.left * renderedWidth; const rightPx = offsetX + band.right * renderedWidth; const topPx = offsetY + band.y * verseYScale * renderedHeight - bandHeight / 2; element.style.left = leftPx + "px"; element.style.top = topPx + "px"; element.style.width = Math.max(8, rightPx - leftPx) + "px"; element.style.height = bandHeight + "px"; elements.verseHotspots.appendChild(element); mushafFollowBands.push({ element, leftPx, rightPx, topPx, heightPx: bandHeight, lengthPx: Math.max(8, rightPx - leftPx) }); }); const label = document.createElement("div"); label.className = "ayah-follow-label"; label.textContent = activeRecitationAyah.s + ":" + activeRecitationAyah.a; label.style.left = offsetX + activeRecitationAyah.x * renderedWidth + "px"; label.style.top = offsetY + activeRecitationAyah.y * verseYScale * renderedHeight - bandHeight + "px"; elements.verseHotspots.appendChild(label); mushafFollowCursor = document.createElement("div"); mushafFollowCursor.className = "ayah-follow-cursor"; mushafFollowCursor.setAttribute("aria-hidden", "true"); elements.verseHotspots.appendChild(mushafFollowCursor); updateMushafFollowCursor(lastRecitationProgress); } function updateMushafFollowCursor(progress) { if (!mushafFollowCursor || !mushafFollowBands.length) return; const total = mushafFollowBands.reduce((sum, band) => sum + band.lengthPx, 0); let distance = Math.min(1, Math.max(0, progress || 0)) * total; let activeBand = mushafFollowBands[mushafFollowBands.length - 1]; let within = activeBand.lengthPx; for (const band of mushafFollowBands) { if (distance <= band.lengthPx) { activeBand = band; within = distance; break; } distance -= band.lengthPx; } mushafFollowBands.forEach((band) => { const read = band === activeBand ? within / band.lengthPx : (mushafFollowBands.indexOf(band) < mushafFollowBands.indexOf(activeBand) ? 1 : 0); band.element.style.setProperty("--ayah-read", String(Math.round(read * 100)) + "%"); }); mushafFollowCursor.style.left = activeBand.rightPx - within + "px"; mushafFollowCursor.style.top = activeBand.topPx + "px"; mushafFollowCursor.style.height = activeBand.heightPx + "px"; const follow = elements.followRecitationToggle; if (follow && follow.checked && !elements.audioPlayer.paused) { const rect = mushafFollowCursor.getBoundingClientRect(); const key = activeRecitationKey + ":" + mushafFollowBands.indexOf(activeBand); if ((rect.top < 110 || rect.bottom > window.innerHeight - 150) && key !== lastFollowScrollKey) { lastFollowScrollKey = key; window.scrollBy({ top: rect.top - window.innerHeight * 0.42, behavior: "smooth" }); } } } function scrollMushafToRecitation() { window.setTimeout(() => { const target = elements.verseHotspots.querySelector(".verse-hotspot.is-playing") || elements.pageSheet; if (!target) return; const rect = target.getBoundingClientRect(); if (rect.top < 90 || rect.bottom > window.innerHeight - 90) target.scrollIntoView({ block: "center", behavior: "smooth" }); }, 80); } function startQueueTrackerLoop() { if (queueTrackerFrame) return; const tick = () => { queueTrackerFrame = 0; if (elements.audioPlayer.paused || wholeSurahPlayback || !audioQueue.length) return; const duration = elements.audioPlayer.duration; if (Number.isFinite(duration) && duration > 0) setRecitationProgress(elements.audioPlayer.currentTime / duration); queueTrackerFrame = window.requestAnimationFrame(tick); }; queueTrackerFrame = window.requestAnimationFrame(tick); } function activeReciterDisplayName() {
    return elements.reciterSelect.value === "alkouchi-warsh"
      ? "العيون الكوشي · ورش"
      : "مشاري راشد العفاسي · حفص";
  }

  function getRecitationTargetPage(ayah, key) {
    return edition === "madani-hafs"
      ? data.hafsVersePages[key] || getAyahPage(ayah)
      : getAyahPage(ayah);
  }

  function updateBookRecitationPlaybackState() {
    const active = Boolean(activeRecitationAyah);
    const playing = active && !elements.audioPlayer.paused;
    elements.pageSheet.classList.toggle("has-recitation", active);
    elements.pageSheet.classList.toggle("is-reciting", playing);
    elements.bookRecitationIndicator.classList.toggle("is-paused", active && !playing);
  }

  function updateBookRecitationFollowButton() {
    if (!activeRecitationAyah || !activeRecitationKey) return;
    const targetPage = getRecitationTargetPage(activeRecitationAyah, activeRecitationKey);
    const sameSelection = selectedAyah?.i === activeRecitationAyah.i &&
      (edition !== "madani-hafs" || selectedHafsKey === activeRecitationKey);
    elements.bookRecitationFollowButton.hidden = targetPage === page && sameSelection;
  }

  function updateBookRecitationIndicator(ayah, reference) {
    elements.bookRecitationIndicator.hidden = false;
    elements.bookRecitationReader.textContent = activeReciterDisplayName();
    elements.bookRecitationReference.textContent = reference;
    let text = "";
    if (edition === "madani-hafs") {
      if (ayah.hafs.start === ayah.hafs.end) text = (ayah.hafsText || "").trim();
    } else {
      text = (ayah.text || ayah.plain || "").trim();
    }
    renderRecitationWords(text);
    elements.bookRecitationText.hidden = !text;
    updateBookRecitationFollowButton();
    updateBookRecitationPlaybackState();
  }

  function clearRecitationTracker() {
    activeRecitationAyah = null;
    activeRecitationKey = null;
    elements.recitationTracker.hidden = true;
    elements.recitationNowPlaying.textContent = "";
    elements.bookRecitationIndicator.hidden = true;
    elements.bookRecitationReference.textContent = "";
    elements.bookRecitationText.textContent = "";
    elements.bookRecitationFollowButton.hidden = true;
    updateBookRecitationPlaybackState();
    setRecitationProgress(0);
    renderHotspots();
  }

  function updateRecitationButtons() {
    const audio = elements.audioPlayer;
    const hasSource = Boolean(audio.currentSrc || audio.getAttribute("src"));
    const hasActivePlayback = audioQueue.length > 0 || wholeSurahPlayback || tafsirSpeechActive;
    const canPause = (hasSource || Boolean(browserSpeechController)) && hasActivePlayback && !audio.ended;
    const tafsirOnly = tafsirSpeechActive && !audioQueue.length && !wholeSurahPlayback;
    elements.pauseAudioButton.disabled = !canPause;
    const paused = canPause && (browserSpeechController ? browserSpeechController.paused : audio.paused);
    const pauseLabel = tafsirOnly ? "القراءة الصوتية للتفسير" : "التلاوة";
    const pauseTarget = tafsirOnly ? "للقراءة الصوتية للتفسير" : "للتلاوة";
    elements.pauseAudioButton.textContent = paused
      ? tafsirOnly ? "▶ متابعة القراءة" : "▶ متابعة التلاوة"
      : "⏸ إيقاف مؤقت";
    elements.pauseAudioButton.setAttribute(
      "aria-label",
      paused ? `متابعة ${pauseLabel}` : `إيقاف مؤقت ${pauseTarget}`
    );
    elements.pauseAudioButton.title = paused
      ? `متابعة ${pauseLabel} من نفس الموضع`
      : `إيقاف ${pauseLabel} مؤقتًا دون فقدان الموضع`;
  }

  function followCurrentRecitation() {
    if (!activeRecitationAyah || !activeRecitationKey) return;
    const targetPage = getRecitationTargetPage(activeRecitationAyah, activeRecitationKey);
    const selectionChanged = selectedAyah?.i !== activeRecitationAyah.i ||
      (edition === "madani-hafs" && selectedHafsKey !== activeRecitationKey);
    selectedAyah = activeRecitationAyah;
    selectedHafsKey = edition === "madani-hafs" ? activeRecitationKey : null;
    if (targetPage !== page) {
      navigateTo(targetPage, activeRecitationAyah, Math.sign(targetPage - page));
    } else if (selectionChanged) {
      updateSelectedAyah();
    } else {
      renderHotspots();
    }
    updateBookRecitationFollowButton();
  }

  function updateRecitationTracker(ayah, key, progress, follow = true) {
    const changed = activeRecitationKey !== key;
    activeRecitationAyah = ayah;
    activeRecitationKey = key;
    elements.recitationTracker.hidden = false;
    const [keySurah, keyVerse] = key.split(":").map(Number);
    const surahName = getSurah(ayah.s)?.name || "سورة";
    const verseNumber = edition === "madani-hafs" ? keyVerse : ayah.a;
    const reference = `سورة ${surahName} — الآية ${toArabicDigits(verseNumber)}`;
    elements.recitationNowPlaying.textContent = reference;
    elements.recitationNowPlaying.setAttribute("aria-label", `انتقل إلى ${reference}`);
    setRecitationProgress(progress);
    updateBookRecitationIndicator(ayah, reference);
    if (changed) {
      renderHotspots();
      if (follow && elements.followRecitationToggle.checked) { followCurrentRecitation(); scrollMushafToRecitation(); }
    }
  }

  function stopWholeSurahTrackerLoop() {
    if (wholeSurahTrackerFrame !== null) {
      cancelAnimationFrame(wholeSurahTrackerFrame);
      wholeSurahTrackerFrame = null;
    }
  }

  function startWholeSurahTrackerLoop() {
    if (wholeSurahTrackerFrame !== null) return;
    const tick = () => {
      wholeSurahTrackerFrame = null;
      if (!wholeSurahPlayback || elements.audioPlayer.paused || elements.audioPlayer.ended) return;
      if (!wholeSurahSeekPending && !elements.audioPlayer.seeking) updateWholeSurahTracker();
      wholeSurahTrackerFrame = requestAnimationFrame(tick);
    };
    wholeSurahTrackerFrame = requestAnimationFrame(tick);
  }

  function waitForAudioSeek(targetSeconds, signal) {
    const audio = elements.audioPlayer;
    if (!Number.isFinite(targetSeconds) || targetSeconds <= 0) return Promise.resolve();
    return new Promise((resolve) => {
      let settled = false;
      const finish = () => {
        if (settled) return;
        settled = true;
        clearTimeout(timeout);
        audio.removeEventListener("seeked", check);
        audio.removeEventListener("timeupdate", check);
        signal?.removeEventListener("abort", finish);
        resolve();
      };
      const check = () => {
        if (!audio.seeking && window.TafsirSpeech.hasReachedSeekTarget(audio.currentTime, targetSeconds)) finish();
      };
      const timeout = setTimeout(finish, 8000);
      audio.addEventListener("seeked", check);
      audio.addEventListener("timeupdate", check);
      signal?.addEventListener("abort", finish, { once: true });
      check();
    });
  }

  function updateWholeSurahTracker() {
    if (wholeSurahSeekPending || elements.audioPlayer.seeking) return;
    const audio = elements.audioPlayer;
    const timingIndex = window.TafsirSpeech.findCurrentTimingIndex(
      wholeSurahTimings,
      audio.currentTime
    );
    if (timingIndex < 0) return;

    const [verse, start] = wholeSurahTimings[timingIndex];
    const key = `${wholeSurahNumber}:${verse}`;
    const ayah = getAyahForHafsKey(key);
    if (!ayah) {
      audio.pause();
      wholeSurahPlayback = false;
      wholeSurahTimings = [];
      wholeSurahNumber = null;
      continuousQuranPlayback = false;
      continuousSurahQueue = [];
      continuousSurahIndex = 0;
      clearRecitationTracker();
      updateRecitationButtons();
      showStatus("تعذر مطابقة توقيت التلاوة مع آيات المصحف.", true);
      return;
    }

    let progressStart = start;
    let progressEnd = wholeSurahTimings[timingIndex + 1]?.[1] ?? audio.duration;
    if (edition !== "madani-hafs" && ayah.hafs.start !== ayah.hafs.end) {
      const firstIndex = wholeSurahTimings.findIndex((row) => row[0] === ayah.hafs.start);
      const lastIndex = wholeSurahTimings.findIndex((row) => row[0] === ayah.hafs.end);
      if (firstIndex >= 0 && lastIndex >= 0) {
        progressStart = wholeSurahTimings[firstIndex][1];
        progressEnd = wholeSurahTimings[lastIndex + 1]?.[1] ?? audio.duration;
      }
    }
    const progress = Number.isFinite(progressEnd) && progressEnd > progressStart
      ? window.TafsirSpeech.progressBetween(progressStart, progressEnd, audio.currentTime)
      : 0;
    updateRecitationTracker(ayah, key, progress);
  }

  function startAudioQueue(queue, options = {}) {
    stopTafsirSpeech(false);
    if (recitationRequestController) recitationRequestController.abort();
    recitationRequestController = null;
    elements.recordedTafsirAudio.pause();
    wholeSurahPlayback = false;
    wholeSurahTimings = [];
    wholeSurahNumber = null;
    continuousQuranPlayback = Boolean(options.continuous);
    if (!options.continuous) {
      continuousSurahQueue = [];
      continuousSurahIndex = 0;
    }
    if (!queue.length) {
      clearRecitationTracker();
      showStatus("لا توجد آيات متاحة للتلاوة في هذا الموضع.", true);
      return;
    }
    audioQueue = queue.flatMap((ayah) => {
      const span = ayah.hafs;
      const segments = [];
      for (let number = span.start; number <= span.end; number += 1) {
        segments.push({ ayah, surah: span.surah, number });
      }
      return segments;
    });
    audioQueueIndex = 0;
    playCurrentAudioSegment();
  }

  function startHafsAudioQueue(keys, options = {}) {
    stopTafsirSpeech(false);
    if (recitationRequestController) recitationRequestController.abort();
    recitationRequestController = null;
    elements.recordedTafsirAudio.pause();
    wholeSurahPlayback = false;
    wholeSurahTimings = [];
    wholeSurahNumber = null;
    continuousQuranPlayback = Boolean(options.continuous);
    if (!options.continuous) {
      continuousSurahQueue = [];
      continuousSurahIndex = 0;
    }
    const queue = keys.map((key) => {
      const ayah = getAyahForHafsKey(key);
      if (!ayah) return null;
      const [surah, number] = key.split(":").map(Number);
      return { ayah, surah, number, hafsKey: key };
    }).filter(Boolean);
    if (!queue.length) {
      clearRecitationTracker();
      showStatus("لا توجد آيات حفص متاحة للتلاوة في هذا الموضع.", true);
      return;
    }
    audioQueue = queue;
    audioQueueIndex = 0;
    playCurrentAudioSegment();
  }

  function getHafsKeysFrom(startKey) {
    const keys = [];
    let started = !startKey;
    for (const surah of data.surahs) {
      for (let verse = 1; verse <= surah.ayahsHafs; verse += 1) {
        const key = `${surah.n}:${verse}`;
        if (!started) {
          if (key === startKey) started = true;
          else continue;
        }
        if (data.hafsVersePages[key]) keys.push(key);
      }
    }
    if (!keys.length) {
      for (const surah of data.surahs) {
        for (let verse = 1; verse <= surah.ayahsHafs; verse += 1) {
          const key = `${surah.n}:${verse}`;
          if (data.hafsVersePages[key]) keys.push(key);
        }
      }
    }
    return keys;
  }

  function playAllQuran() {
    stopTafsirSpeech(false);
    if (elements.reciterSelect.value === "alkouchi-warsh") {
      const startKey = edition === "madani-hafs" && selectedHafsKey
        ? selectedHafsKey
        : selectedAyah?.hafs
          ? `${selectedAyah.hafs.surah}:${selectedAyah.hafs.start}`
          : "1:1";
      const [startSurah, startVerse] = startKey.split(":").map(Number);
      showStatus(`يبدأ تشغيل القرآن كاملًا تلقائيًا من ${referenceForHafsKey(startKey)} بصوت العيون الكوشي.`);
      void startAlKouchiSurah(startSurah, { continuous: true, startVerse });
      return;
    }

    const startKey = edition === "madani-hafs" && selectedHafsKey
      ? selectedHafsKey
      : selectedAyah?.hafs
        ? `${selectedAyah.hafs.surah}:${selectedAyah.hafs.start}`
        : "1:1";
    const keys = getHafsKeysFrom(startKey);
    if (!keys.length) {
      showStatus("تعذر تجهيز قائمة آيات القرآن للتشغيل التلقائي.", true);
      return;
    }
    showStatus(`يبدأ تشغيل القرآن كاملًا تلقائيًا من ${referenceForHafsKey(keys[0])} بصوت مشاري راشد العفاسي.`);
    startHafsAudioQueue(keys, { continuous: true });
  }

  function playSelectedRecitation() {
    stopTafsirSpeech(false);
    if (!selectedAyah) {
      showStatus("حدد آية أو سورة قبل تشغيل التلاوة.", true);
      return;
    }
    if (elements.reciterSelect.value !== "alkouchi-warsh") {
      if (edition === "madani-hafs" && selectedHafsKey) {
        startHafsAudioQueue([selectedHafsKey]);
      } else {
        startAudioQueue([selectedAyah]);
      }
      return;
    }

    const recitationKey = edition === "madani-hafs" && selectedHafsKey
      ? selectedHafsKey
      : `${selectedAyah.hafs.surah}:${selectedAyah.hafs.start}`;
    const [recitationSurah, recitationVerse] = recitationKey.split(":").map(Number);
    void startAlKouchiSurah(recitationSurah, { startVerse: recitationVerse });
  }

  async function startAlKouchiSurah(surah, options = {}) { if (window.location.hostname.endsWith("github.io") && false) { const pagesStartVerse = Number(surah) === 1 && (Number(options.startVerse) || 1) <= 2 ? 1 : (Number(options.startVerse) || 1); const pagesStartKey = `${surah}:${pagesStartVerse}`; const pagesKeys = options.continuous ? getHafsKeysFrom(pagesStartKey) : getHafsKeysFrom(pagesStartKey).filter((key) => key.startsWith(`${surah}:`)); wholeSurahPlayback = false; wholeSurahTimings = []; elements.audioPlayer.muted = false; showStatus("تعذر توقيت القارئ؛ تُتلى الآيات بصوت مشاري راشد العفاسي."); startHafsAudioQueue(pagesKeys, { continuous: Boolean(options.continuous) }); return; }
    if (recitationRequestController) recitationRequestController.abort();
    elements.recordedTafsirAudio.pause();
    const controller = new AbortController();
    recitationRequestController = controller;
    wholeSurahPlayback = false;
    wholeSurahTimings = [];
    wholeSurahNumber = null;
    continuousQuranPlayback = Boolean(options.continuous);
    if (!options.keepContinuousQueue) {
      continuousSurahQueue = options.continuous
        ? Array.from({ length: 114 - surah + 1 }, (_, index) => surah + index)
        : [];
      continuousSurahIndex = 0;
    }
    audioQueue = [];
    const directAudioUrl = window.location.hostname.endsWith("github.io") ? `https://tafsir-quran-nine.vercel.app/api/alkouchi?kind=audio&s=${surah}` : `https://cdn.goldenquran.org/recitations/91-${surah}.mp3`;
    elements.audioPlayer.pause();
    elements.audioPlayer.playsInline = true;
    elements.audioPlayer.preload = "auto"; elements.audioPlayer.referrerPolicy = "no-referrer"; elements.audioPlayer.volume = 1;
    const fromSurahStart = !(Number(options.startVerse) > 1);
    // Keep the unlock playback silent until the seek to the selected ayah
    // has landed; otherwise the surah opening is heard (and tracked) while
    // the tracker already shows the selected ayah. This must also apply on
    // GitHub Pages, where the tracker/audio mismatch was reported.
    wholeSurahSeekPending = !fromSurahStart;
    elements.audioPlayer.muted = !fromSurahStart;
    elements.audioPlayer.src = directAudioUrl;
    const unlockPromise = elements.audioPlayer.play().catch(() => null);
    clearRecitationTracker();
    showStatus("يجري التحقق من توقيت الآيات وتجهيز التلاوة…");

    try {
      const response = await fetch(window.location.hostname.endsWith("github.io") ? `https://tafsir-quran-nine.vercel.app/api/alkouchi?kind=timings&s=${surah}` : `/api/alkouchi-timings?s=${surah}`, {
        signal: controller.signal,
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "تعذر التحقق من توقيتات القارئ.");
      if (controller.signal.aborted) return;
      if (!Array.isArray(result.timings) || !result.timings.length) {
        throw new Error("توقيتات آيات السورة غير متوفرة للقارئ المختار.");
      }

      const requestedStartIndex = Number.isInteger(options.startVerse)
        ? result.timings.findIndex((row) => row[0] === options.startVerse)
        : 0;
      if (Number.isInteger(options.startVerse) && requestedStartIndex < 0) {
        throw new Error("توقيت الآية المختارة غير متوفر للقارئ المختار.");
      }
      const startTimingIndex = Math.max(0, requestedStartIndex);
      const [firstVerse, startSeconds] = result.timings[startTimingIndex];
      const firstKey = `${surah}:${firstVerse}`;
      const firstAyah = getAyahForHafsKey(firstKey);
      if (!firstAyah) throw new Error("تعذر مطابقة تسجيل القارئ مع آيات المصحف.");

      wholeSurahTimings = window.TafsirSpeech.calibrateAlkouchiTimings(surah, result.timings);
      wholeSurahNumber = surah;
      wholeSurahPlayback = true;
      updateRecitationTracker(firstAyah, firstKey, 0);

      elements.audioPlayer.playbackRate = 1;
      await unlockPromise;
      updateRecitationButtons();
      await waitForAudioMetadata(null, controller.signal);
      if (controller.signal.aborted) return;
      if (Number.isFinite(startSeconds) && startSeconds > 0) {
        // GoldenQuran timings are Hafs-numbered verse starts (converted from
        // verse end times by the alkouchi proxy); startVerse is already the
        // Hafs verse for the selected Warsh ayah. Seek while still muted and
        // wait until currentTime has actually reached that start, retrying
        // once if the browser landed before it, so the first audible words,
        // the highlighted ayah and the progress bar all agree.
        wholeSurahSeekPending = true;
        for (let seekAttempt = 0; seekAttempt < 2; seekAttempt += 1) {
          elements.audioPlayer.currentTime = startSeconds;
          await waitForAudioSeek(startSeconds, controller.signal);
          if (controller.signal.aborted) return;
          if (elements.audioPlayer.currentTime >= startSeconds - 0.35) break;
        }
      }
      wholeSurahSeekPending = false;
      elements.audioPlayer.muted = false;
      for (let attempt = 0; ; attempt += 1) { try { await elements.audioPlayer.play(); break; } catch (playError) { if (!playError || playError.name !== "AbortError" || attempt >= 6) throw playError; await new Promise((resolve) => setTimeout(resolve, 600)); } }
      if (controller.signal.aborted) return;
      updateRecitationButtons();
      updateWholeSurahTracker();
      startWholeSurahTrackerLoop();
      const progressNote = continuousQuranPlayback
        ? ` (${toArabicDigits(continuousSurahIndex + 1)} من ${toArabicDigits(continuousSurahQueue.length)})`
        : "";
      showStatus(`تُتلى سورة ${getSurah(surah)?.name} برواية ورش بصوت العيون الكوشي${progressNote}؛ يتتبع المصحف الآية الحالية.`);
    } catch (error) {
      wholeSurahSeekPending = false;
      stopWholeSurahTrackerLoop();
      if (error.name === "AbortError" || controller.signal.aborted) return;
      elements.audioPlayer.muted = false;
      const fallbackStartVerse = Number(options.startVerse) || 1;
      if (true) {
        wholeSurahPlayback = true;
        wholeSurahTimings = [];
        wholeSurahNumber = surah;
        const firstAyah = getAyahForHafsKey(`${surah}:1`);
        if (firstAyah) updateRecitationTracker(firstAyah, `${surah}:1`, 0);
        updateRecitationButtons();
        try {
          wholeSurahSeekPending = false;
      elements.audioPlayer.muted = false;
      for (let attempt = 0; ; attempt += 1) { try { await elements.audioPlayer.play(); break; } catch (playError) { if (!playError || playError.name !== "AbortError" || attempt >= 6) throw playError; await new Promise((resolve) => setTimeout(resolve, 600)); } }
          showStatus(`تُتلى سورة ${getSurah(surah)?.name} برواية ورش بصوت العيون الكوشي.`);
          return;
        } catch {}
      } else {
        wholeSurahPlayback = false;
        wholeSurahTimings = [];
        wholeSurahNumber = null;
        const startKey = `${surah}:${fallbackStartVerse}`;
        audioQueue = options.continuous ? getHafsKeysFrom(startKey) : getHafsKeysFrom(startKey).filter((key) => key.startsWith(`${surah}:`));
        audioQueueIndex = 0;
        continuousQuranPlayback = Boolean(options.continuous);
        showStatus("تعذر توقيت القارئ؛ تُتلى الآيات بصوت مشاري راشد العفاسي.");
        playCurrentAudioSegment();
        return;
      }
      wholeSurahPlayback = false;
      wholeSurahTimings = [];
      wholeSurahNumber = null;
      continuousQuranPlayback = false;
      continuousSurahQueue = [];
      continuousSurahIndex = 0;
      clearRecitationTracker();
      updateRecitationButtons();
      console.error("Al-Kouchi tracked playback failed:", error);
      showStatus(error.message || "تعذر تشغيل التلاوة مع تتبع الآيات.", true);
    } finally {
      if (recitationRequestController === controller) recitationRequestController = null;
    }
  }

  function playCurrentAudioSegment() {
    elements.audioPlayer.muted = false;
    const segment = audioQueue[audioQueueIndex];
    if (!segment) {
      const wasContinuous = continuousQuranPlayback;
      audioQueue = [];
      audioQueueIndex = 0;
      continuousQuranPlayback = false;
      continuousSurahQueue = [];
      continuousSurahIndex = 0;
      clearRecitationTracker();
      updateRecitationButtons();
      showStatus(wasContinuous ? "اكتملت تلاوة القرآن الكريم كاملًا." : "انتهت التلاوة.");
      return;
    }
    const selectionChanged = selectedAyah?.i !== segment.ayah.i ||
      (segment.hafsKey && selectedHafsKey !== segment.hafsKey);
    if (segment.hafsKey) selectedHafsKey = segment.hafsKey;
    if (selectionChanged) {
      selectedAyah = segment.ayah;
      updateSelectedAyah();
    }
    updateRecitationTracker(segment.ayah, `${segment.surah}:${segment.number}`, 0);
    elements.audioPlayer.src = audioUrl(segment.surah, segment.number);
    elements.audioPlayer.playbackRate = 1;
    updateRecitationButtons();
    elements.audioPlayer.play()
      .then(() => {
        updateRecitationButtons();
        showStatus(continuousQuranPlayback
          ? `تُتلى ${referenceFor(segment.ayah)} برواية حفص ضمن التشغيل التلقائي للقرآن كاملًا.`
          : `تُتلى ${referenceFor(segment.ayah)} برواية حفص.`);
      })
      .catch((error) => {
        if (error.name === "AbortError") return;
        console.error("Audio playback failed:", error);
        audioQueue = [];
        audioQueueIndex = 0;
        continuousQuranPlayback = false;
        continuousSurahQueue = [];
        continuousSurahIndex = 0;
        clearRecitationTracker();
        updateRecitationButtons();
        showStatus("تعذر تشغيل التلاوة. تحقق من اتصال الإنترنت أو إعدادات الصوت.", true);
      });
  }

  function stopAudio() {
    wholeSurahSeekPending = false;
    stopWholeSurahTrackerLoop();
    elements.audioPlayer.muted = false;
    stopTafsirSpeech(false);
    if (recitationRequestController) recitationRequestController.abort();
    recitationRequestController = null;
    elements.audioPlayer.pause();
    elements.audioPlayer.currentTime = 0;
    elements.audioPlayer.playbackRate = 1;
    audioQueue = [];
    wholeSurahPlayback = false;
    wholeSurahTimings = [];
    wholeSurahNumber = null;
    continuousQuranPlayback = false;
    continuousSurahQueue = [];
    continuousSurahIndex = 0;
    clearRecitationTracker();
    updateRecitationButtons();
    showStatus("أُوقفت التلاوة والقراءة الصوتية.");
    setSpeechControls(Boolean(loadedTafsir));
  }

  function stopMainAudioForRecordedTafsir() {
    const mainWasActive = !elements.audioPlayer.paused || tafsirSpeechActive ||
      tafsirSpeechPreparing || audioQueue.length > 0 || wholeSurahPlayback;
    if (!mainWasActive) return false;
    stopTafsirSpeech(false);
    if (recitationRequestController) {
      recitationRequestController.abort();
      recitationRequestController = null;
    }
    elements.audioPlayer.pause();
    elements.audioPlayer.playbackRate = 1;
    audioQueue = [];
    wholeSurahPlayback = false;
    wholeSurahTimings = [];
    wholeSurahNumber = null;
    continuousQuranPlayback = false;
    continuousSurahQueue = [];
    continuousSurahIndex = 0;
    clearRecitationTracker();
    updateRecitationButtons();
    setSpeechControls(Boolean(loadedTafsir));
    return true;
  }

  function setSpeechControls(enabled) {
    elements.speakTafsirButton.disabled = !selectedAyah || tafsirSpeechPreparing || tafsirSpeechActive;
    elements.pauseSpeechButton.disabled = !tafsirSpeechActive || (browserSpeechController ? browserSpeechController.paused : elements.audioPlayer.paused);
    elements.resumeSpeechButton.disabled = !tafsirSpeechActive || !(browserSpeechController ? browserSpeechController.paused : elements.audioPlayer.paused);
    elements.stopSpeechButton.disabled = !tafsirSpeechActive && !tafsirSpeechPreparing;
  }

  function tafsirRangeId(start, end) {
    return `${start}:${end}`;
  }

  function collectTafsirSpeechRanges(segments) {
    const ranges = new Map();
    const addRange = (target, start, end) => {
      if (!Number.isInteger(start) || !Number.isInteger(end) || end <= start) return null;
      const id = tafsirRangeId(start, end);
      target.sourceRangeId = id;
      if (!ranges.has(id)) ranges.set(id, { id, start, end });
      return id;
    };
    for (const segment of segments) {
      if (segment.type === "text" && Array.isArray(segment.parts) && segment.parts.length) {
        for (const part of segment.parts) {
          addRange(part, part.sourceStart, part.sourceEnd);
        }
      } else {
        addRange(segment, segment.sourceStart, segment.sourceEnd);
      }
    }
    return [...ranges.values()].sort((first, second) =>
      first.start - second.start || first.end - second.end
    );
  }

  function renderTafsirSpeechText(container, text, ranges) {
    if (!container) return;
    if (!ranges.length) {
      container.textContent = text;
      return;
    }
    const fragment = document.createDocumentFragment();
    let cursor = 0;
    for (const range of ranges) {
      const start = Math.max(0, Math.min(text.length, range.start));
      const end = Math.max(start, Math.min(text.length, range.end));
      if (end <= start || start < cursor) continue;
      if (start > cursor) fragment.append(document.createTextNode(text.slice(cursor, start)));
      const span = document.createElement("span");
      span.className = "tafsir-reading-segment";
      span.dataset.tafsirRangeId = range.id;
      span.textContent = text.slice(start, end);
      fragment.append(span);
      cursor = end;
    }
    if (cursor < text.length) fragment.append(document.createTextNode(text.slice(cursor)));
    container.replaceChildren(fragment);
  }

  function applyTafsirSpeechRanges(segments) {
    tafsirSpeechRanges = collectTafsirSpeechRanges(segments);
    if (!loadedTafsir?.found || typeof loadedTafsir.text !== "string") return;
    renderTafsirSpeechText(
      elements.tafsirResult.querySelector(".tafsir-text"),
      displayedTafsirText(loadedTafsir),
      tafsirSpeechRanges
    );
    if (elements.tafsirDialog.open) {
      renderTafsirSpeechText(
        elements.tafsirDialogContent.querySelector(".tafsir-text"),
        displayedTafsirText(loadedTafsir),
        tafsirSpeechRanges
      );
    }
  }

  function findTafsirRangeElement(rangeId, preferDialog) {
    const matches = Array.from(document.querySelectorAll(".tafsir-reading-segment"))
      .filter((element) => element.dataset.tafsirRangeId === rangeId);
    if (!matches.length) return null;
    if (preferDialog) {
      return matches.find((element) => element.closest(".tafsir-dialog-content")) || null;
    }
    return matches.find((element) => element.closest(".tafsir-result")) || matches[0];
  }

  function scrollTafsirSegmentIntoView(element) {
    if (!element) return;
    const container = element.closest(".tafsir-dialog-content") ||
      element.closest(".tafsir-result");
    if (!container) return;
    const containerRect = container.getBoundingClientRect();
    const elementRect = element.getBoundingClientRect();
    const margin = 18;
    if (elementRect.top >= containerRect.top + margin &&
        elementRect.bottom <= containerRect.bottom - margin) {
      return;
    }
    const targetTop = container.scrollTop +
      (elementRect.top - containerRect.top) -
      Math.max(margin, container.clientHeight * 0.28);
    container.scrollTo({ top: Math.max(0, targetTop), behavior: "smooth" });
  }

  function setTafsirSpeechHighlight(rangeId, snippet = null, force = false) {
    if (snippet !== null) {
      const normalized = String(snippet || "").replace(/\s+/g, " ").trim();
      const displayText = normalized.length > 90 ? `${normalized.slice(0, 88)}…` : normalized;
      if (elements.tafsirSpeechNowText.textContent !== displayText) {
        elements.tafsirSpeechNowText.textContent = displayText;
      }
    }
    const nextRangeId = rangeId || null;
    if (!force && nextRangeId === tafsirSpeechActiveRangeId) return;
    document.querySelectorAll(".tafsir-reading-segment.is-reading").forEach((element) => {
      element.classList.remove("is-reading");
      element.removeAttribute("aria-current");
    });
    if (nextRangeId) {
      document.querySelectorAll(".tafsir-reading-segment").forEach((element) => {
        if (element.dataset.tafsirRangeId === nextRangeId) {
          element.classList.add("is-reading");
          element.setAttribute("aria-current", "true");
        }
      });
      if (elements.followTafsirSpeechToggle.checked) {
        const target = findTafsirRangeElement(nextRangeId, elements.tafsirDialog.open);
        scrollTafsirSegmentIntoView(target);
      }
    }
    tafsirSpeechActiveRangeId = nextRangeId;
  }

  function setTafsirSpeechProgress(fraction) {
    const value = Math.max(0, Math.min(1, Number.isFinite(fraction) ? fraction : 0));
    const percent = Math.round(value * 100);
    elements.tafsirSpeechProgressFill.style.width = `${(value * 100).toFixed(2)}%`;
    elements.tafsirSpeechProgressBar.setAttribute("aria-valuenow", String(percent));
  }

  function clearTafsirSpeechTracking() {
    document.querySelectorAll(".tafsir-reading-segment.is-reading").forEach((element) => {
      element.classList.remove("is-reading");
      element.removeAttribute("aria-current");
    });
    tafsirSpeechRanges = [];
    tafsirSpeechActiveRangeId = null;
    tafsirSpeechActivePartIndex = -1;
    elements.tafsirSpeechTracker.hidden = true;
    elements.tafsirSpeechNowText.textContent = "";
    setTafsirSpeechProgress(0);
  }

  function updateTafsirSpeechTracking() {
    if (!tafsirSpeechActive || !activeTafsirSpeechSegment) return;
    const segment = activeTafsirSpeechSegment;
    const audio = elements.audioPlayer;
    const duration = Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration : 0;
    let fraction = browserSpeechController ? browserSpeechFraction : duration ? Math.min(1, Math.max(0, audio.currentTime / duration)) : 0;
    if (segment.type === "quran" &&
        Number.isFinite(segment.startSeconds) &&
        Number.isFinite(segment.endSeconds) &&
        segment.endSeconds > segment.startSeconds) {
      fraction = Math.min(1, Math.max(0,
        (audio.currentTime - segment.startSeconds) / (segment.endSeconds - segment.startSeconds)
      ));
    }
    setTafsirSpeechProgress(fraction);
    if (segment.type === "quran") {
      tafsirSpeechActivePartIndex = -1;
      setTafsirSpeechHighlight(
        segment.sourceRangeId || null,
        `تلاوة ${referenceForReaderHafsKey(segment.key)}`
      );
      return;
    }
    const parts = Array.isArray(segment.parts)
      ? segment.parts.filter((part) => part.sourceRangeId)
      : [];
    if (!parts.length) {
      setTafsirSpeechHighlight(null, segment.text);
      return;
    }
    const totalWeight = parts.reduce((sum, part) => sum + Math.max(1, part.text.length), 0);
    const target = fraction * totalWeight;
    let activeIndex = parts.length - 1;
    let accumulated = 0;
    for (let index = 0; index < parts.length; index += 1) {
      const weight = Math.max(1, parts[index].text.length);
      if (target < accumulated + weight) {
        activeIndex = index;
        break;
      }
      accumulated += weight;
    }
    tafsirSpeechActivePartIndex = activeIndex;
    setTafsirSpeechHighlight(parts[activeIndex].sourceRangeId, parts[activeIndex].text);
  }

  function releaseTafsirSpeechObjectUrl() {
    if (!tafsirSpeechObjectUrl) return;
    if (elements.audioPlayer.src === tafsirSpeechObjectUrl) {
      elements.audioPlayer.pause();
      elements.audioPlayer.removeAttribute("src");
    }
    URL.revokeObjectURL(tafsirSpeechObjectUrl);
    tafsirSpeechObjectUrl = null;
  }

  function stopTafsirSpeech(report = false) {    if (browserSpeechController) {      browserSpeechController.cancel();      browserSpeechController = null;    }    browserSpeechFraction = 0;
    const wasActive = tafsirSpeechActive || tafsirSpeechPreparing;
    tafsirSpeechSequence += 1;
    if (tafsirSpeechRequestController) {
      tafsirSpeechRequestController.abort();
      tafsirSpeechRequestController = null;
    }
    if (wasActive) {
      elements.audioPlayer.pause();
      elements.audioPlayer.currentTime = 0;
      elements.audioPlayer.playbackRate = 1;
    }
    releaseTafsirSpeechObjectUrl();
    tafsirSpeechQueue = [];
    tafsirSpeechIndex = 0;
    tafsirSpeechActive = false;
    tafsirSpeechPreparing = false;
    activeTafsirSpeechSegment = null;
    advancingTafsirSpeech = false;
    clearTafsirSpeechTracking();
    setSpeechControls(Boolean(loadedTafsir));
    updateRecitationButtons();
    if (report && wasActive) showStatus("أُوقفت القراءة الصوتية للتفسير.");
  }

  function waitForAudioMetadata(sequence, signal) {
    const audio = elements.audioPlayer;
    if (audio.readyState >= 1) return Promise.resolve();
    return new Promise((resolve, reject) => {
      const timeout = setTimeout(() => {
        cleanup();
        reject(new Error("انتهت مهلة تحميل التسجيل الصوتي."));
      }, 20000);
      const cleanup = () => {
        clearTimeout(timeout);
        audio.removeEventListener("loadedmetadata", onLoaded);
        audio.removeEventListener("error", onError);
        signal?.removeEventListener("abort", onAbort);
      };
      const onLoaded = () => {
        cleanup();
        resolve();
      };
      const onError = () => {
        cleanup();
        reject(new Error("تعذر تحميل التسجيل الصوتي للآية."));
      };
      const onAbort = () => {
        cleanup();
        reject(new DOMException("تم إيقاف القراءة الصوتية.", "AbortError"));
      };
      audio.addEventListener("loadedmetadata", onLoaded, { once: true });
      audio.addEventListener("error", onError, { once: true });
      signal?.addEventListener("abort", onAbort, { once: true });
      if (sequence !== null && sequence !== undefined && sequence !== tafsirSpeechSequence) {
        onAbort();
      }
    });
  }

  async function prepareTafsirSpeechSegments(segments, signal) {
    const warshReader = elements.reciterSelect.value === "alkouchi-warsh";
    if (!warshReader) {
      return segments.map((segment) => {
        if (segment.type !== "quran") return segment;
        const [surah, verse] = segment.key.split(":").map(Number);
        return { ...segment, audioUrl: audioUrl(surah, verse) };
      });
    }

    const surahs = [...new Set(segments
      .filter((segment) => segment.type === "quran")
      .map((segment) => Number(segment.key.split(":")[0])))];
    const timingsBySurah = new Map();
    try {
      await Promise.all(surahs.map(async (surah) => {
        const response = await fetch(window.location.hostname.endsWith("github.io") ? `https://tafsir-quran-nine.vercel.app/api/alkouchi?kind=timings&s=${surah}` : `/api/alkouchi-timings?s=${surah}`, { signal });
        const result = await response.json();
        if (!response.ok) throw new Error(result.error || "تعذر التحقق من توقيت القارئ.");
        timingsBySurah.set(surah, result);
      }));
    } catch (error) {
      if (error.name === "AbortError") throw error;
      return segments.map((segment) => {
        if (segment.type !== "quran") return segment;
        const [surah, verse] = segment.key.split(":").map(Number);
        return { ...segment, audioUrl: audioUrl(surah, verse) };
      });
    }

    return segments.map((segment) => {
      if (segment.type !== "quran") return segment;
      const [surah, verse] = segment.key.split(":").map(Number);
      const timingData = timingsBySurah.get(surah);
      const timingIndex = timingData?.timings.findIndex((row) => row[0] === verse);
      if (!timingData || timingIndex < 0) {
        throw new Error("توقيت الآية غير متوفر للقارئ المختار؛ لم يُستخدم بديل صوتي.");
      }
      return {
        ...segment,
        audioUrl: window.location.hostname.endsWith("github.io") ? `https://tafsir-quran-nine.vercel.app/api/alkouchi?kind=audio&s=${surah}` : `/api/alkouchi-audio?s=${surah}`,
        startSeconds: timingData.timings[timingIndex][1],
        endSeconds: timingData.timings[timingIndex + 1]?.[1] ?? null,
      };
    });
  }

  function failTafsirSpeech(error, sequence) {
    if (sequence !== tafsirSpeechSequence || (!tafsirSpeechActive && !tafsirSpeechPreparing)) return;
    stopTafsirSpeech(false);
    console.error("Tafsir voice playback failed:", error);
    showStatus(error.message || "تعذرت القراءة الصوتية للتفسير.", true);
  }

  function speakTafsirWithBrowserVoice(segment, sequence) { advancingTafsirSpeech = false;     browserSpeechFraction = 0;     try {       browserSpeechController = window.TafsirPagesFallback.speak(segment.text, {         rate: Number(elements.speechRate.value) || 1,         onboundary: (charIndex, length) => {           if (sequence !== tafsirSpeechSequence) return;           browserSpeechFraction = length > 0 ? Math.min(1, charIndex / length) : 0;           updateTafsirSpeechTracking();         },         onend: () => {           if (sequence !== tafsirSpeechSequence || !tafsirSpeechActive) return;           browserSpeechController = null;           browserSpeechFraction = 1;           updateTafsirSpeechTracking();           advanceTafsirSpeech(sequence);         },         onerror: (error) => {           if (sequence !== tafsirSpeechSequence || !tafsirSpeechActive) return;           browserSpeechController = null;           failTafsirSpeech(error, sequence);         },       });     } catch (error) {       browserSpeechController = null;       failTafsirSpeech(error, sequence);       return;     }     elements.speechVoiceNote.textContent =       "يُقرأ التفسير الآن بصوت المتصفح لأن صوت الخادم غير متاح في هذا الاستضافة.";     showStatus("جارٍ قراءة التفسير بصوت المتصفح…");     setSpeechControls(Boolean(loadedTafsir));     updateRecitationButtons();   }    function finishTafsirSpeech() {     browserSpeechController = null;     browserSpeechFraction = 0;
    releaseTafsirSpeechObjectUrl();
    elements.audioPlayer.playbackRate = 1;
    tafsirSpeechQueue = [];
    tafsirSpeechIndex = 0;
    tafsirSpeechActive = false;
    tafsirSpeechPreparing = false;
    activeTafsirSpeechSegment = null;
    advancingTafsirSpeech = false;
    clearTafsirSpeechTracking();
    setSpeechControls(Boolean(loadedTafsir));
    updateRecitationButtons();
    showStatus("اكتملت القراءة الصوتية للتفسير.");
  }

  function advanceTafsirSpeech() {
    if (!tafsirSpeechActive || advancingTafsirSpeech) return;
    advancingTafsirSpeech = true;
    activeTafsirSpeechSegment = null;
    tafsirSpeechIndex += 1;
    if (tafsirSpeechIndex >= tafsirSpeechQueue.length) {
      finishTafsirSpeech();
      return;
    }
    void playTafsirSpeechSegment(tafsirSpeechSequence);
  }

  async function playTafsirSpeechSegment(sequence) {
    if (sequence !== tafsirSpeechSequence || !tafsirSpeechActive) return;
    const segment = tafsirSpeechQueue[tafsirSpeechIndex];
    if (!segment) {
      finishTafsirSpeech();
      return;
    }
    activeTafsirSpeechSegment = segment;
    try {
      let source;
      if (segment.type === "text") {
        updateRecitationButtons();
        if (tafsirSpeechIndex > 0) {
          showStatus("يجري تجهيز المقطع التالي من القراءة الصوتية…");
        }
        const controller = new AbortController();
        tafsirSpeechRequestController = controller;
        const response = await fetch("/api/tafsir-speech", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ text: segment.text }),
          signal: controller.signal,
        });
        if (!response.ok) {
          const result = await response.json();
          throw new Error(result.error || "تعذر إنشاء الصوت العربي للتفسير.");
        }
        if (!response.headers.get("content-type")?.startsWith("audio/")) {
          throw new Error("استجابة الصوت العربي غير صالحة.");
        }
        const blob = await response.blob();
        if (!blob.size) throw new Error("لم يصل ملف صوت للتفسير.");
        source = URL.createObjectURL(blob);
        if (sequence !== tafsirSpeechSequence) {
          URL.revokeObjectURL(source);
          return;
        }
        const previousObjectUrl = tafsirSpeechObjectUrl;
        tafsirSpeechObjectUrl = source;
        elements.audioPlayer.src = source;
        elements.audioPlayer.load();
        if (previousObjectUrl) URL.revokeObjectURL(previousObjectUrl);
        tafsirSpeechRequestController = null;
      } else {
        source = segment.audioUrl;
        const currentSource = elements.audioPlayer.currentSrc || elements.audioPlayer.src;
        if (currentSource !== source) {
          const previousObjectUrl = tafsirSpeechObjectUrl;
          tafsirSpeechObjectUrl = null;
          const controller = new AbortController();
          tafsirSpeechRequestController = controller;
          elements.audioPlayer.src = source;
          elements.audioPlayer.load();
          if (previousObjectUrl) URL.revokeObjectURL(previousObjectUrl);
          await waitForAudioMetadata(sequence, controller.signal);
          tafsirSpeechRequestController = null;
        }
        if (segment.startSeconds !== undefined) {
          elements.audioPlayer.currentTime = segment.startSeconds; if (segment.startSeconds > 0) await new Promise((resolve) => { const done = () => resolve(); elements.audioPlayer.addEventListener("seeked", done, { once: true }); elements.audioPlayer.addEventListener("canplay", done, { once: true }); setTimeout(done, 8000); });
        }
      }
      if (sequence !== tafsirSpeechSequence || !tafsirSpeechActive) return;
      elements.audioPlayer.playbackRate = segment.type === "text"
        ? Number(elements.speechRate.value)
        : 1;
      tafsirSpeechActivePartIndex = -1;
      updateTafsirSpeechTracking();
      wholeSurahSeekPending = false;
      elements.audioPlayer.muted = false;
      for (let attempt = 0; ; attempt += 1) { try { await elements.audioPlayer.play(); break; } catch (playError) { if (!playError || playError.name !== "AbortError" || attempt >= 6) throw playError; await new Promise((resolve) => setTimeout(resolve, 600)); } }
      advancingTafsirSpeech = false;
      setSpeechControls(Boolean(loadedTafsir));
      if (segment.type === "quran") {
        showStatus(`تُتلى آية ${referenceForReaderHafsKey(segment.key)} بصوت القارئ المختار.`);
      } else {
        showStatus("يُقرأ نص التفسير بصوت عربي اصطناعي واضح.");
      }
    } catch (error) {
      if (error.name === "AbortError" || sequence !== tafsirSpeechSequence) return;
      if (activeTafsirSpeechSegment?.type === "text" && window.TafsirPagesFallback) {
        speakTafsirWithBrowserVoice(activeTafsirSpeechSegment, sequence); return; return; return;
        return;
      }
      failTafsirSpeech(error, sequence);
    }
  }

  function showTafsirUnavailable() {
    const message = document.createElement("p");
    message.className = "tafsir-unavailable";
    message.textContent = "التفسير غير متوفر في المصدر";
    elements.tafsirResult.replaceChildren(message);
    elements.tafsirResult.setAttribute("aria-busy", "false");
  }

  function recordedAyahKey() {
    if (!selectedAyah) return null;
    return edition === "madani-hafs" && selectedHafsKey
      ? `${edition}:${selectedHafsKey}`
      : `${edition}:${selectedAyah.s}:${selectedAyah.a}`;
  }

  function canLoadRecordedTafsir() {
    return Boolean(selectedAyah?.hafs);
  }

  function setRecordedTafsirButton(label, disabled = false) {
    elements.loadRecordedTafsirButton.textContent = label;
    elements.loadRecordedTafsirButton.disabled = disabled;
  }

  function resetRecordedTafsirAudio() {
    window.clearTimeout(recordedTafsirLookupTimer);
    recordedTafsirRequestId += 1;
    if (recordedTafsirRequestController) {
      recordedTafsirRequestController.abort();
      recordedTafsirRequestController = null;
    }
    delete elements.loadRecordedTafsirButton.dataset.speechFallback; recordedTafsirDetails = null;
    elements.recordedTafsirAudio.pause();
    elements.recordedTafsirAudio.removeAttribute("src");
    elements.recordedTafsirAudio.load();
    elements.recordedTafsirAudio.hidden = true;
    elements.recordedTafsirSource.removeAttribute("href");
    elements.recordedTafsirSource.hidden = true;
    elements.recordedTafsirFileSource.removeAttribute("href");
    elements.recordedTafsirFileSource.hidden = true;
    setRecordedTafsirButton("▶ استمع لتسجيل ابن كثير", true);
    elements.recordedTafsirAudioStatus.textContent = canLoadRecordedTafsir()
      ? "يجري البحث عن تسجيل يغطي الآية المختارة…"
      : "اختر آية ليُبحث عن تسجيل يغطيها.";
  }

  function scheduleRecordedTafsirLookup() {
    window.clearTimeout(recordedTafsirLookupTimer);
    if (!canLoadRecordedTafsir()) return;
    recordedTafsirLookupTimer = window.setTimeout(() => {
      void loadRecordedTafsirAudio({ autoPlay: false });
    }, 350);
  }

  function openTafsirDialog() {
    if (!loadedTafsir?.found) return;
    elements.tafsirDialogTitle.textContent = selectedAyah
      ? `تفسير ${referenceFor(selectedAyah)}`
      : "تفسير الآية";
    elements.tafsirDialogContent.replaceChildren(
      ...Array.from(elements.tafsirResult.children, (node) => node.cloneNode(true))
    );
    elements.tafsirDialog.showModal();
    if (tafsirSpeechActive && tafsirSpeechActiveRangeId) {
      setTafsirSpeechHighlight(tafsirSpeechActiveRangeId, null, true);
    }
  }

  async function loadRecordedTafsirAudio({ autoPlay = true } = {}) {
    if (!canLoadRecordedTafsir() || !selectedAyah?.hafs) {
      elements.recordedTafsirAudioStatus.textContent =
        "التسجيل المسجل غير متاح لهذه الآية.";
      return;
    }

    if (recordedTafsirDetails) {
      if (!autoPlay) return;
      stopAudio();
      try {
        await elements.recordedTafsirAudio.play();
        showStatus("بدأ تشغيل تسجيل تفسير ابن كثير.");
        return;
      } catch (error) {
        if (error.name !== "NotAllowedError") {
          console.error("Recorded tafsir playback failed:", error);
          elements.recordedTafsirAudioStatus.textContent =
            "تعذر تشغيل التسجيل. استخدم زر التشغيل في مشغل الصوت.";
        }
        return;
      }
    }

    window.clearTimeout(recordedTafsirLookupTimer);
    if (autoPlay) stopAudio();
    const requestId = ++recordedTafsirRequestId;
    const requestContext = getTafsirContextKey();
    const controller = new AbortController();
    recordedTafsirRequestController = controller;
    setRecordedTafsirButton("… جارٍ البحث", true);
    elements.recordedTafsirAudioStatus.textContent =
      "يجري البحث عن تسجيل موثق يشمل الآية…";

    try {
      const params = new URLSearchParams({
        s: String(selectedAyah.hafs.surah),
        a: String(selectedAyah.hafs.start),
        end: String(selectedAyah.hafs.end),
      });
      let result; if (window.location.hostname.endsWith("github.io") && window.TafsirPagesFallback?.findRecordedTafsir) { result = await window.TafsirPagesFallback.findRecordedTafsir(selectedAyah.hafs.surah, selectedAyah.hafs.start, selectedAyah.hafs.end, data?.surahs || []); } else { const response = await fetch(`/api/tafsir-audio?${params}`, {
        signal: controller.signal,
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "تعذر البحث عن تسجيل التفسير."); }
      if (requestId !== recordedTafsirRequestId ||
          requestContext !== getTafsirContextKey()) return;
      if (!result.found) {
        elements.recordedTafsirAudioStatus.textContent =
          "التسجيل غير متوفر في المصدر لهذه الآية؛ يمكنك الاستماع بصوت عربي اصطناعي.";
        elements.loadRecordedTafsirButton.dataset.speechFallback = "true"; setRecordedTafsirButton("▶ استمع بصوت عربي اصطناعي", false);
        return;
      }

      const audioUrl = new URL(result.audioUrl);
      if (audioUrl.protocol !== "https:" || audioUrl.hostname !== "d1.islamhouse.com") {
        throw new Error("رابط التسجيل الصوتي غير موثوق.");
      }

      const verseRange = `${toArabicDigits(result.start)}–${toArabicDigits(result.end)}`;
      const status = `تسجيل بصوت ${result.author} · ${result.surahName}، الآيات ${verseRange}. يبدأ الملف من بداية هذا المقطع؛ لا تتوفر توقيتات داخلية لكل آية.`;
      delete elements.loadRecordedTafsirButton.dataset.speechFallback; recordedTafsirDetails = { status };
      elements.recordedTafsirAudio.src = audioUrl.href;
      elements.recordedTafsirAudio.hidden = false;
      elements.recordedTafsirAudio.load();
      elements.recordedTafsirSource.href = result.itemUrl;
      elements.recordedTafsirSource.textContent =
        `المصدر: إسلام هاوس · ${result.itemTitle} · ${result.publisher} ↗`;
      elements.recordedTafsirSource.hidden = false;
      elements.recordedTafsirFileSource.href = audioUrl.href;
      elements.recordedTafsirFileSource.hidden = false;
      elements.recordedTafsirAudioStatus.textContent = status;
      setRecordedTafsirButton("▶ استمع للتسجيل");

      if (autoPlay) {
        try {
          await elements.recordedTafsirAudio.play();
          showStatus(`بدأ تسجيل تفسير ابن كثير للآيات ${verseRange}.`);
        } catch (error) {
          if (error.name === "NotAllowedError") {
            elements.recordedTafsirAudioStatus.textContent += " اضغط تشغيل في مشغل الصوت للبدء.";
            return;
          }
          throw error;
        }
      }
    } catch (error) {
      if (error.name === "AbortError" || requestId !== recordedTafsirRequestId) return;
      console.error("Recorded tafsir lookup failed:", error);
      elements.recordedTafsirAudioStatus.textContent =
        error.message || "تعذر الاتصال بمصدر تسجيل التفسير.";
      setRecordedTafsirButton("أعد البحث عن التسجيل");
      showStatus(error.message || "تعذر الاتصال بمصدر تسجيل التفسير.", true);
    } finally {
      if (requestId === recordedTafsirRequestId) {
        recordedTafsirRequestController = null;
      }
    }
  }

  function displayTafsir(result) {
    clearTafsirSpeechTracking();
    elements.tafsirResult.setAttribute("aria-busy", "false");
    if (!result.found) {
      loadedTafsir = null;
      elements.openTafsirDialogButton.disabled = true;
      setSpeechControls(false);
      showTafsirUnavailable();
      return;
    }

    loadedTafsir = result;
    const sourceBlock = document.createElement("div");
    sourceBlock.className = "tafsir-sources";
    const title = document.createElement("strong");
    title.textContent = `${result.title} · ${result.author}`;
    const citation = document.createElement("small");
    citation.textContent = `المصدر: ${result.citation.label}`;
    const link = document.createElement("a");
    link.href = result.citation.url;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    link.textContent = "افتح موضع التفسير في المكتبة الشاملة ↗";
    sourceBlock.append(title, citation, link);

    const text = document.createElement("div");
    text.className = "tafsir-text";
    text.textContent = displayedTafsirText(result);
    text.dir = "rtl"; text.lang = "ar";
    elements.tafsirResult.replaceChildren(sourceBlock, text);
    elements.openTafsirDialogButton.disabled = false;
    setSpeechControls(true);
    showStatus(`عُثر على مصدر للتفسير: ${result.citation.label}.`);
  }

  async function loadTafsir() {
    if (!selectedAyah) {
      showStatus("حدد آية قبل طلب التفسير.", true);
      return;
    }
    window.clearTimeout(tafsirAutoLoadTimer);
    stopTafsirSpeech(false);
    const requestId = ++tafsirRequestId;
    const requestContext = getTafsirContextKey();
    const requestController = new AbortController();
    tafsirRequestController = requestController;
    const selectedSurah = edition === "madani-hafs" && selectedHafsKey
      ? Number(selectedHafsKey.split(":")[0])
      : selectedAyah.s;
    const selectedVerse = edition === "madani-hafs" && selectedHafsKey
      ? Number(selectedHafsKey.split(":")[1])
      : selectedAyah.a;
    const selectedReference = referenceFor(selectedAyah);
    const source = elements.sourceSelect.value;
    updateTafsirButton(true);
    setTafsirPrompt(`يجري البحث عن تفسير ${selectedReference} في المكتبة الشاملة…`, true);
    elements.openTafsirDialogButton.disabled = true;
    loadedTafsir = null;
    if (elements.tafsirDialog.open) elements.tafsirDialog.close();
    setSpeechControls(false);
    try {
      const params = new URLSearchParams({
        s: String(selectedSurah),
        a: String(selectedVerse),
        source,
      });
      let result;
      try {
        const response = await fetch(`/api/tafsir?${params}`, {
          signal: requestController.signal,
        });
        result = await response.json();
        if (!response.ok) throw new Error(result.error || "تعذر الوصول إلى مصدر التفسير.");
      } catch (serverError) {
        if (serverError.name === "AbortError" || !window.TafsirPagesFallback) throw serverError;
        await ensureSimpleQuran(requestController.signal);
        const matchingParts = [];
        if (edition === "madani-hafs") {
          matchingParts.push(simpleQuran[`${selectedSurah}:${selectedVerse}`] || "");
        } else if (selectedAyah.hafs) {
          for (let verse = selectedAyah.hafs.start; verse <= selectedAyah.hafs.end; verse += 1) {
            matchingParts.push(simpleQuran[`${selectedAyah.hafs.surah}:${verse}`] || "");
          }
        }
        result = await window.TafsirPagesFallback.loadTafsirDirect({
          source,
          matchingText: matchingParts.join(" ") || selectedAyah.plain || selectedAyah.text,           hafsSurah: edition === "madani-hafs" ? selectedSurah : selectedAyah.hafs?.surah,           hafsVerse: edition === "madani-hafs" ? selectedVerse : selectedAyah.hafs?.start,
          signal: requestController.signal,
        });
        if (!result.found) throw new Error("لم يُعثر على تفسير مطابق لهذه الآية في الكتب المختارة.");
      }
      if (requestId !== tafsirRequestId || requestContext !== getTafsirContextKey()) return;
      displayTafsir(result);
    } catch (error) {
      if (error.name === "AbortError" || requestId !== tafsirRequestId) return;
      console.error("Tafsir request failed:", error);
      elements.tafsirResult.replaceChildren();
      const message = document.createElement("p");
      message.className = "tafsir-unavailable";
      message.textContent = error.message || "تعذر الاتصال بمصدر التفسير.";
      elements.tafsirResult.append(message);
      elements.tafsirResult.setAttribute("aria-busy", "false");
      elements.openTafsirDialogButton.disabled = true;
      showStatus(error.message || "تعذر الاتصال بمصدر التفسير.", true);
    } finally {
      if (requestId === tafsirRequestId) {
        tafsirRequestController = null;
        updateTafsirButton();
      }
    }
  }

  async function ensureSimpleQuran(signal) {
    if (simpleQuran) return simpleQuran;
    try {
      const response = await fetch("/data/quran-simple.json", { signal });
      if (!response.ok) return null;
      simpleQuran = await response.json();
      return simpleQuran;
    } catch (error) {
      if (error.name === "AbortError") throw error;
      return null;
    }
  }

  async function speakTafsir() {
    if (!loadedTafsir && selectedAyah) await loadTafsir();
    if (!loadedTafsir || !window.TafsirSpeech) {
      showStatus("ميزة القراءة الصوتية غير متاحة.", true);
      return;
    }
    stopTafsirSpeech(false);
    if (recitationRequestController) {
      recitationRequestController.abort();
      recitationRequestController = null;
    }
    elements.recordedTafsirAudio.pause();
    elements.audioPlayer.pause();
    elements.audioPlayer.currentTime = 0;
    elements.audioPlayer.playbackRate = 1;
    audioQueue = [];
    audioQueueIndex = 0;
    wholeSurahPlayback = false;
    wholeSurahTimings = [];
    wholeSurahNumber = null;
    continuousQuranPlayback = false;
    continuousSurahQueue = [];
    continuousSurahIndex = 0;
    clearRecitationTracker();
    updateRecitationButtons();
    const sequence = ++tafsirSpeechSequence;
    const controller = new AbortController();
    tafsirSpeechRequestController = controller;
    tafsirSpeechPreparing = true;
    setSpeechControls(Boolean(loadedTafsir));
    showStatus("يجري تجهيز الصوت العربي وربط الآيات بتلاوة القارئ المختار…");
    try {
      const simpleMap = await ensureSimpleQuran(controller.signal);
      if (sequence !== tafsirSpeechSequence) return;
      const plan = window.TafsirSpeech.buildSpeechPlan({ ...loadedTafsir, text: displayedTafsirText(loadedTafsir) },
        data,
        selectedAyah,
        selectedHafsKey,
        simpleMap
      );
      if (!plan.length) throw new Error("لا يوجد نص متاح للقراءة الصوتية.");
      const queue = await prepareTafsirSpeechSegments(plan, controller.signal);
      if (sequence !== tafsirSpeechSequence) return;
      tafsirSpeechRequestController = null;
      applyTafsirSpeechRanges(queue);
      elements.tafsirSpeechTracker.hidden = false;
      setTafsirSpeechProgress(0);
      tafsirSpeechQueue = queue;
      tafsirSpeechIndex = 0;
      tafsirSpeechPreparing = false;
      tafsirSpeechActive = true;
      audioQueue = [];
      wholeSurahPlayback = false;
      setSpeechControls(Boolean(loadedTafsir));
      await playTafsirSpeechSegment(sequence);
    } catch (error) {
      if (error.name === "AbortError" || sequence !== tafsirSpeechSequence) return;
      if (activeTafsirSpeechSegment?.type === "text" && window.TafsirPagesFallback) {
        speakTafsirWithBrowserVoice(activeTafsirSpeechSegment, sequence);
        return;
      }
      failTafsirSpeech(error, sequence);
    }
  }

  function changeReadingScale(delta) {
    readingScale = Math.max(0.85, Math.min(1.6, readingScale + delta));
    document.documentElement.style.setProperty("--reading-scale", String(readingScale));
    setStoredItem(STORAGE.scale, String(readingScale));
  }

  function applyTheme() {
    const isDark = getStoredItem(STORAGE.theme) === "dark";
    document.body.classList.toggle("is-dark", isDark);
    elements.themeButton.setAttribute("aria-pressed", String(isDark));
    elements.themeButton.setAttribute("aria-label", isDark ? "تفعيل الوضع النهاري" : "تفعيل الوضع الليلي");
    elements.themeButton.title = isDark ? "تفعيل الوضع النهاري" : "تفعيل الوضع الليلي";
    elements.themeLabel.textContent = isDark ? "الوضع النهاري" : "الوضع الليلي";
  }

  function bindEvents() {
    elements.searchForm.addEventListener("submit", (event) => {
      event.preventDefault();
      searchLocation(elements.locationInput.value);
    });
    elements.surahSelect.addEventListener("change", () => {
      const surah = getSurah(Number(elements.surahSelect.value));
      if (surah) navigateTo(getSurahStartPage(surah), data.ayahs.find((ayah) => ayah.s === surah.n));
    });
    elements.juzSelect.addEventListener("change", () => {
      if (elements.juzSelect.value) navigateTo(Number(elements.juzSelect.value));
    });
    elements.hizbSelect.addEventListener("change", () => {
      if (elements.hizbSelect.value) navigateTo(Number(elements.hizbSelect.value));
    });
    elements.verseSelect.addEventListener("change", () => selectAyahByKey(elements.verseSelect.value));
    elements.previousPageButton.addEventListener("click", () => changePage(-1));
    elements.nextPageButton.addEventListener("click", () => changePage(1));
    elements.headerPreviousPageButton.addEventListener("click", () => changePage(-1));
    elements.headerNextPageButton.addEventListener("click", () => changePage(1));
    elements.pageInput.addEventListener("change", () => {
      const target = Number(toAsciiDigits(elements.pageInput.value));
      if (target < pageMinimum() || target > pageMaximum()) {
        elements.pageInput.value = toArabicDigits(page);
        showStatus(`رقم الصفحة يجب أن يكون بين ${toArabicDigits(pageMinimum())} و${toArabicDigits(pageMaximum())}.`, true);
      } else {
        navigateTo(target, null, Math.sign(target - page));
      }
    });
    elements.bookmarkButton.addEventListener("click", toggleBookmark);
    elements.resumeButton.addEventListener("click", () => {
      const savedAyah = getSavedAyah();
      const savedPage = Number(getStoredItem(STORAGE.page)) || pageMinimum();
      const targetPage = edition === "madani-hafs" && selectedHafsKey && data.hafsVersePages[selectedHafsKey]
        ? data.hafsVersePages[selectedHafsKey]
        : savedAyah ? getAyahPage(savedAyah) : savedPage;
      navigateTo(targetPage, savedAyah);
    });
    elements.playVerseButton.addEventListener("click", playSelectedRecitation);
    elements.recitationNowPlaying.addEventListener("click", followCurrentRecitation);
    elements.bookRecitationFollowButton.addEventListener("click", followCurrentRecitation);
    elements.followRecitationToggle.addEventListener("change", () => {
      if (elements.followRecitationToggle.checked) followCurrentRecitation();
    });
    elements.playPageButton.addEventListener("click", () => {
      if (edition === "madani-hafs") {
        startHafsAudioQueue((getPageData(page)?.verses || []).map(([surah, number]) => `${surah}:${number}`));
      } else {
        startAudioQueue(getPageAyahs(page));
      }
    });
    elements.playQuranButton.addEventListener("click", playAllQuran);
    elements.pauseAudioButton.addEventListener("click", () => {
      const audio = elements.audioPlayer;
      const tafsirOnly = tafsirSpeechActive && !audioQueue.length && !wholeSurahPlayback;
      if (browserSpeechController) {
        if (browserSpeechController.paused) {
          browserSpeechController.resume();
          showStatus("تم استئناف القراءة الصوتية للتفسير من نفس الموضع.");
        } else {
          browserSpeechController.pause();
          showStatus("أُوقفت القراءة الصوتية للتفسير مؤقتًا. اضغط «متابعة القراءة» للاستئناف من نفس الموضع.");
        }
        setSpeechControls(Boolean(loadedTafsir));
        updateRecitationButtons();
        return;
      }
      if (audio.paused) {
        audio.play()
          .then(() => {
            updateRecitationButtons();
            showStatus(tafsirOnly
              ? "تم استئناف القراءة الصوتية للتفسير من نفس الموضع."
              : "تم استئناف التلاوة من نفس الموضع.");
          })
          .catch((error) => {
            if (error.name === "NotAllowedError") {
              showStatus("اضغط زر التشغيل للاستماع إلى التلاوة.", true);
              return;
            }
            console.error("Audio resume failed:", error);
            showStatus("تعذر استئناف التلاوة.", true);
          });
      } else {
        audio.pause();
        updateRecitationButtons();
        showStatus(tafsirOnly
          ? "أُوقفت القراءة الصوتية للتفسير مؤقتًا. اضغط «متابعة القراءة» للاستئناف من نفس الموضع."
          : "أُوقفت التلاوة مؤقتًا. اضغط «متابعة التلاوة» للاستئناف من نفس الموضع.");
      }
    });
    elements.reciterSelect.addEventListener("change", () => {
      stopAudio();
      setStoredItem(STORAGE.reciter, elements.reciterSelect.value);
      updateReciterControls();
    });
    elements.stopAudioButton.addEventListener("click", stopAudio);
    elements.audioPlayer.addEventListener("play", () => {
      if (wholeSurahPlayback) startWholeSurahTrackerLoop(); startQueueTrackerLoop();
      renderHotspots();
      updateBookRecitationPlaybackState();
      updateRecitationButtons();
      if (tafsirSpeechActive) {
        setSpeechControls(Boolean(loadedTafsir));
        updateTafsirSpeechTracking();
      }
    });
    elements.audioPlayer.addEventListener("pause", () => {
      stopWholeSurahTrackerLoop();
      if (wholeSurahPlayback && !wholeSurahSeekPending) updateWholeSurahTracker();
      renderHotspots();
      updateBookRecitationPlaybackState();
      updateRecitationButtons();
      if (tafsirSpeechActive) setSpeechControls(Boolean(loadedTafsir));
    });
    elements.audioPlayer.addEventListener("timeupdate", () => {
      if (wholeSurahPlayback) {
        updateWholeSurahTracker();
      } else if (audioQueue.length && Number.isFinite(elements.audioPlayer.duration)) {
        setRecitationProgress(elements.audioPlayer.currentTime / elements.audioPlayer.duration);
      }
      if (tafsirSpeechActive) updateTafsirSpeechTracking();
      const segment = activeTafsirSpeechSegment;
      if (!tafsirSpeechActive || segment?.type !== "quran" ||
          segment.endSeconds === null || segment.endSeconds === undefined) return;
      if (elements.audioPlayer.currentTime >= segment.endSeconds - 0.04) {
        elements.audioPlayer.pause();
        advanceTafsirSpeech();
      }
    });
    elements.audioPlayer.addEventListener("ended", () => {
      if (tafsirSpeechActive) {
        advanceTafsirSpeech();
        return;
      }
      if (wholeSurahPlayback) {
        wholeSurahPlayback = false;
        wholeSurahTimings = [];
        wholeSurahNumber = null;
        if (continuousQuranPlayback) {
          continuousSurahIndex += 1;
          if (continuousSurahIndex < continuousSurahQueue.length) {
            const nextSurah = continuousSurahQueue[continuousSurahIndex];
            showStatus(`انتقل التشغيل التلقائي إلى سورة ${getSurah(nextSurah)?.name || nextSurah}.`);
            void startAlKouchiSurah(nextSurah, {
              continuous: true,
              keepContinuousQueue: true,
            });
            return;
          }
          continuousQuranPlayback = false;
          continuousSurahQueue = [];
          continuousSurahIndex = 0;
          clearRecitationTracker();
          updateRecitationButtons();
          showStatus("اكتملت تلاوة القرآن الكريم كاملًا.");
          return;
        }
        clearRecitationTracker();
        updateRecitationButtons();
        showStatus("انتهت تلاوة السورة.");
        return;
      }
      audioQueueIndex += 1;
      playCurrentAudioSegment();
    });
    elements.audioPlayer.addEventListener("error", () => {
    if (tafsirSpeechActive && !browserSpeechController && !advancingTafsirSpeech) {
        failTafsirSpeech(new Error("تعذر تحميل صوت التفسير أو تلاوة الآية."), tafsirSpeechSequence);
        return;
      }
      if (wholeSurahPlayback) {
        wholeSurahPlayback = false;
        wholeSurahTimings = [];
        wholeSurahNumber = null;
        continuousQuranPlayback = false;
        continuousSurahQueue = [];
        continuousSurahIndex = 0;
        clearRecitationTracker();
        updateRecitationButtons();
        showStatus("تعذر تحميل ملف تلاوة العيون الكوشي مع توقيتاته.", true);
        return;
      }
      if (audioQueue.length) {
        audioQueue = [];
        continuousQuranPlayback = false;
        continuousSurahQueue = [];
        continuousSurahIndex = 0;
        clearRecitationTracker();
        updateRecitationButtons();
        showStatus("تعذر تحميل ملف التلاوة من EveryAyah.", true);
      }
    });
    elements.loadTafsirButton.addEventListener("click", loadTafsir);
    elements.openTafsirDialogButton.addEventListener("click", openTafsirDialog);
    elements.loadRecordedTafsirButton.addEventListener("click", () => {
      if (elements.loadRecordedTafsirButton.dataset.speechFallback === "true") { void speakTafsir(); } else { void loadRecordedTafsirAudio({ autoPlay: true }); }
    });
    elements.audioPlayer.addEventListener("play", () => {
      if (wholeSurahPlayback) startWholeSurahTrackerLoop(); startQueueTrackerLoop();
      elements.recordedTafsirAudio.pause();
    });
    elements.recordedTafsirAudio.addEventListener("play", () => {
      if (stopMainAudioForRecordedTafsir()) {
        showStatus("بدأ تشغيل تسجيل تفسير ابن كثير.");
      }
    });
    elements.tafsirDialog.addEventListener("click", (event) => {
      if (event.target === elements.tafsirDialog) elements.tafsirDialog.close();
    });
    elements.recordedTafsirAudio.addEventListener("error", () => {
      if (!elements.recordedTafsirAudio.getAttribute("src")) return;
      const message = "تعذر تحميل ملف تسجيل التفسير من المصدر الخارجي.";
      elements.recordedTafsirAudioStatus.textContent = message;
      showStatus(message, true);
    });
    elements.sourceSelect.addEventListener("change", () => {
      selectedTafsirContext = getTafsirContextKey();
      resetTafsirContext();
      showStatus("تغير مصدر التفسير؛ اطلب التفسير مجددًا لعرضه من المصدر المختار.");
    });
    elements.speakTafsirButton.addEventListener("click", speakTafsir);
    elements.pauseSpeechButton.addEventListener("click", () => { if (browserSpeechController) browserSpeechController.pause(); else elements.audioPlayer.pause(); setSpeechControls(Boolean(loadedTafsir)); updateRecitationButtons(); });
    elements.resumeSpeechButton.addEventListener("click", () => {
    if (browserSpeechController) browserSpeechController.resume();
    else elements.audioPlayer.play().catch((error) => failTafsirSpeech(error, tafsirSpeechSequence));
    setSpeechControls(Boolean(loadedTafsir));
    updateRecitationButtons();
  });
    elements.stopSpeechButton.addEventListener("click", () => stopTafsirSpeech(true));
    elements.followTafsirSpeechToggle.addEventListener("change", () => {
      if (!elements.followTafsirSpeechToggle.checked || !tafsirSpeechActive) return;
      updateTafsirSpeechTracking();
      if (tafsirSpeechActiveRangeId) {
        setTafsirSpeechHighlight(tafsirSpeechActiveRangeId, null, true);
      }
    });
    elements.speechRate.addEventListener("change", () => {
      if (tafsirSpeechActive && activeTafsirSpeechSegment?.type === "text") {
        elements.audioPlayer.playbackRate = Number(elements.speechRate.value);
      }
    });
    if (elements.tafsirDiacriticsToggle) {
    elements.tafsirDiacriticsToggle.checked = tafsirDiacriticsEnabled;
    elements.tafsirDiacriticsToggle.addEventListener("change", () => {
      tafsirDiacriticsEnabled = elements.tafsirDiacriticsToggle.checked;
      localStorage.setItem("tafsir-diacritics", tafsirDiacriticsEnabled ? "on" : "off");
      if (loadedTafsir) displayTafsir(loadedTafsir);
    });
  }
  // Mobile fullscreen for the mushaf page. Native Fullscreen API first
  // (Android/desktop); iOS Safari has no element fullscreen, so fall back
  // to an immersive fixed overlay. Swipe (page-swipe.js) and the tracker
  // band live inside the panel/page sheet, so both keep working; the band
  // is re-rendered after resize because its geometry is in pixels.
  function isMushafFullscreen() {
    return Boolean(document.fullscreenElement || document.webkitFullscreenElement)
      || elements.mushafColumn?.classList.contains("mushaf-immersive");
  }
  function refreshFollowBandSoon() {
    window.requestAnimationFrame(() => {
      if (typeof renderMushafFollowHighlight === "function") renderMushafFollowHighlight();
    });
  }
  function enterImmersiveFallback() {
    elements.mushafColumn.classList.add("mushaf-immersive");
    document.body.classList.add("mushaf-immersive-lock");
    refreshFollowBandSoon();
  }
  async function enterMushafFullscreen() {
    const panel = elements.mushafColumn;
    if (!panel) return;
    try {
      if (panel.requestFullscreen) {
        await panel.requestFullscreen({ navigationUI: "hide" });
      } else if (panel.webkitRequestFullscreen) {
        panel.webkitRequestFullscreen();
      } else {
        enterImmersiveFallback();
      }
    } catch {
      enterImmersiveFallback();
    }
    refreshFollowBandSoon();
  }
  async function exitMushafFullscreen() {
    elements.mushafColumn?.classList.remove("mushaf-immersive");
    document.body.classList.remove("mushaf-immersive-lock");
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else if (document.webkitFullscreenElement) document.webkitExitFullscreen();
    } catch { /* already exited */ }
    refreshFollowBandSoon();
  }
  elements.fullscreenPageButton?.addEventListener("click", () => {
    if (isMushafFullscreen()) exitMushafFullscreen();
    else enterMushafFullscreen();
  });
  elements.exitFullscreenButton?.addEventListener("click", exitMushafFullscreen);
  document.addEventListener("fullscreenchange", refreshFollowBandSoon);
  document.addEventListener("webkitfullscreenchange", refreshFollowBandSoon);
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && elements.mushafColumn?.classList.contains("mushaf-immersive")) exitMushafFullscreen();
  });
  window.addEventListener("resize", refreshFollowBandSoon);
  elements.fontDownButton.addEventListener("click", () => changeReadingScale(-0.1));
    elements.fontUpButton.addEventListener("click", () => changeReadingScale(0.1));
    elements.themeButton.addEventListener("click", () => {
      const nextTheme = document.body.classList.contains("is-dark") ? "light" : "dark";
      setStoredItem(STORAGE.theme, nextTheme);
      applyTheme();
    });
    [elements.surahsTab, elements.juzTab, elements.bookmarksTab].forEach((tab) => {
      tab.addEventListener("click", () => {
        listMode = tab.dataset.list;
        updateContentsTabs();
      });
    });
    [elements.methodButton, elements.methodButtonBottom].forEach((button) => {
      button.addEventListener("click", () => elements.methodDialog.showModal());
    });
    [elements.sourcesButton, elements.sourcesButtonBottom].forEach((button) => {
      button.addEventListener("click", () => elements.sourcesDialog.showModal());
    });
    elements.readingOptionsButton.addEventListener("click", () => elements.settingsDialog.showModal());
    elements.settingsDialog.addEventListener("click", (event) => {
      if (event.target === elements.settingsDialog) elements.settingsDialog.close();
    });
    elements.numberStyleSelect.addEventListener("change", () => {
      numberStyle = elements.numberStyleSelect.value;
      setStoredItem(STORAGE.numberStyle, numberStyle);
      applyNumberStyle();
    });
    elements.editionSelect.value = edition;
    elements.editionSelect.addEventListener("change", () => {
      const nextEdition = elements.editionSelect.value;
      const currentAyah = selectedAyah;
      const previousPage = page;
      stopAudio();
      edition = nextEdition;
      setStoredItem(STORAGE.edition, edition);
      if (!getStoredItem(STORAGE.reciter)) {
        elements.reciterSelect.value = edition === "maghribi-warsh"
          ? "alkouchi-warsh"
          : "alafasy-hafs";
      }
      selectedHafsKey = edition === "madani-hafs" && currentAyah
        ? `${currentAyah.hafs.surah}:${currentAyah.hafs.start}`
        : null;
      initializeSelectors();
      updateReciterControls();
      const targetPage = currentAyah
        ? getAyahPage(currentAyah)
        : Math.max(pageMinimum(), Math.min(pageMaximum(), previousPage));
      navigateTo(targetPage, currentAyah, Math.sign(targetPage - previousPage));
    });
    elements.methodDialog.addEventListener("click", (event) => {
      if (event.target === elements.methodDialog) elements.methodDialog.close();
    });
    elements.sourcesDialog.addEventListener("click", (event) => {
      if (event.target === elements.sourcesDialog) elements.sourcesDialog.close();
    });
    elements.pageImage.addEventListener("load", () => {
      elements.pageLoading.classList.add("is-hidden");
      renderHotspots();
    });
    elements.pageImage.addEventListener("error", () => {
      elements.pageLoading.textContent = "تعذر تحميل صورة الصفحة.";
      elements.pageLoading.classList.remove("is-hidden");
      showStatus("تعذر تحميل صورة الصفحة من ملفات المشروع.", true);
    });
    window.addEventListener("keydown", (event) => {
      if (event.altKey || event.ctrlKey || event.metaKey) return;
      if (event.target instanceof HTMLElement &&
          event.target.matches("input, select, textarea, button, [contenteditable='true']")) return;
      if (event.key === "ArrowLeft") changePage(1);
      if (event.key === "ArrowRight") changePage(-1);
    });
  }

  async function initialize() {
    try {
      const readerStateResult = await loadSharedReaderState();
      sharedState = readerStateResult.state;
      readerStorageMode = readerStateResult.storageMode;
      const savedEdition = getStoredItem(STORAGE.edition);
      edition = savedEdition === "madani-hafs" ? savedEdition : "maghribi-warsh";
      const savedPage = Number(getStoredItem(STORAGE.page));
      page = Number.isInteger(savedPage) ? savedPage : pageMinimum();
      const savedScale = Number(getStoredItem(STORAGE.scale));
      readingScale = Number.isFinite(savedScale) && savedScale >= 0.85 && savedScale <= 1.6
        ? savedScale
        : 1;
      numberStyle = getStoredItem(STORAGE.numberStyle) === "arabic-indic" ? "arabic-indic" : "western";

      const response = await fetch("/data/quran.json");
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      data = await response.json();
      elements.editionSelect.value = edition;
      const savedReciter = getStoredItem(STORAGE.reciter);
      if (savedReciter === "alkouchi-warsh" || savedReciter === "alafasy-hafs") {
        elements.reciterSelect.value = savedReciter;
      } else {
        elements.reciterSelect.value = edition === "maghribi-warsh"
          ? "alkouchi-warsh"
          : "alafasy-hafs";
      }
      initializeSelectors();
      applyTheme();
      applyNumberStyle();
      updateReciterControls();
      document.documentElement.style.setProperty("--reading-scale", String(readingScale));
      setSpeechControls(false);
      bindEvents();
      const savedAyah = getSavedAyah();
      const targetPage = savedAyah
        ? edition === "madani-hafs" && selectedHafsKey && data.hafsVersePages[selectedHafsKey]
          ? data.hafsVersePages[selectedHafsKey]
          : getAyahPage(savedAyah)
        : Math.max(pageMinimum(), Math.min(pageMaximum(), savedPage));
      sharedStateReady = true;
      initializeSelectors();
      updateReciterControls();
      navigateTo(targetPage, savedAyah);
      if (readerStateResult.migrationWarning) {
        showStatus(
          readerStateResult.migrationWarning,
          readerStateResult.storageMode !== "browser"
        );
      }
    } catch (error) {
      console.error("Failed to initialize the Quran reader:", error);
      elements.pageLoading.textContent = "تعذر تحميل بيانات المصحف المحلية أو من قاعدة البيانات. تحقق من اتصال الموقع وحاول مجددًا.";
      showStatus(error.message || "تعذر تحميل بيانات الموقع.", true);
    }
  }

  initialize();
})();
