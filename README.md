# تفسير القرآن | Quran Tafsir

**[العربية](#العربية) · [English](#english)**

## العربية

واجهة ويب عربية لقراءة صفحات المصحف المغربي برواية ورش أو مصحف المدينة برواية حفص، مع تشغيل التلاوة والبحث عن التفسير في المكتبة الشاملة. صُممت الواجهة لعرض صورة الصفحة بدل إعادة كتابة نص الآيات أو توليد تفسير غير موثق. يوجد فهرس المصحف محليًا في `data/quran.json` ويُزامَن إلى PostgreSQL عند توفره.

## التشغيل

يتطلب Node.js 20 أو أحدث. PostgreSQL اختياري: عند توفره تُخزَّن حالة القراءة المشتركة في قاعدة البيانات؛ وبدونه يعمل القارئ من ملف المصحف المحلي ويحفظ التفضيلات في المتصفح.

```powershell
npm ci
$env:DATABASE_URL = "postgresql://USER:PASSWORD@localhost:5432/tafsirquran"
npm run db:init
npm start
```

ثم افتح [http://localhost:3000](http://localhost:3000).

راجع [POSTGRESQL.md](./POSTGRESQL.md) لشرح الإعداد والجداول والبيانات المخزنة. لا تضع كلمة مرور حقيقية في ملف متعقب بإدارة الإصدارات.

للتشغيل المحلي دون PostgreSQL، يكفي تثبيت الاعتماديات ثم تشغيل الخادم:

```powershell
npm ci
npm start
```

يعرض الخادم رسالة واضحة عند استخدام النسخة المحلية؛ نقطة `/api/health` تُظهر `storage: "local"`.

لتشغيل التطبيق وقاعدة البيانات محليًا عبر Docker Desktop، ثبّت Docker Desktop وشغّله ثم نفّذ من PowerShell داخل المستودع:

```powershell
.\scripts\setup-postgres.ps1
```

يولّد السكربت كلمة مرور محلية في `.env.docker` عند الحاجة، ويشغّل PostgreSQL والتطبيق، وينتظر حتى تنجح نقطة الصحة المرتبطة بقاعدة البيانات. يفتح إصدار Docker على [http://localhost:3001](http://localhost:3001) افتراضيًا، ويحتفظ ببيانات PostgreSQL في volume دائم. تفاصيل الفحص والإيقاف الآمن في [POSTGRESQL.md](./POSTGRESQL.md).

لتشغيل اختبارات التحقق من مطابقة نتيجة الشاملة للآية:

```powershell
npm test
```

لاختبار الاتصال الحي بالشاملة للآية ٤:١٧٥، شغّل الموقع أولًا ثم نفّذ:

```powershell
npm run test:tafsir:live
```

## المتاح حاليًا

- اختيار طبعة ورش المغربية (الصفحات ٣–٦٤٠) أو طبعة المدينة 1441هـ برواية حفص (الصفحات ١–٦٠٤)، مع صور الصفحات وطيّ ورقة ثلاثي الأبعاد باتجاه مختلف عند الانتقال صفحةً للأمام أو للخلف.
- التنقل برقم الصفحة أو السورة أو الجزء أو الحزب، والبحث بصيغة `2:255` للوصول إلى آية. زرا السابق والتالي بارزان وسهلَا اللمس، ويشغّلان طيّ الصفحة؛ يتغير ترتيب الفهرس والقارئ ليتناسب مع الشاشات الصغيرة.
- علامات مرجعية وحفظ آخر موضع ووضع ليلي وتفضيل حجم النص، مشتركة بين الزوار عند استخدام PostgreSQL، ومحفوظة في المتصفح عند التشغيل المحلي الاحتياطي.
- اختيار طريقة عرض الأرقام الغربية أو العربية الشرقية، مع حفظ الاختيار وتطبيقه على التصفح والفهارس.
- نقاط تفاعلية لآيات طبعة ورش وفق الإحداثيات المتوفرة؛ اضغط دائرة رقم الآية على الصفحة لتحديدها مباشرة للتلاوة أو التفسير. تُحافظ الواجهة على أبعاد صور الصفحات المختلفة ومحاذاة النقاط للصورة المعروضة، وتناسب الهاتف أو الحاسوب من دون تمديد الرسم. في طبعة المدينة، تُختار الآية من قائمة الصفحة أو البحث؛ لا تستخدم إحداثيات ورش فوق صورة حفص.
- اختيار آية من الصورة أو القائمة يحدّث الآية المستهدفة للتلاوة والتفسير معًا؛ زر التلاوة يستخدم القارئ المختار، وزر التفسير يستخدم الكتاب المحدد. تغيير الآية أو مصدر التفسير يمحو النتيجة السابقة ويلغي الطلب الجاري حتى لا يُعرض تفسير لآية أخرى.
- تلاوة العفاسي من ملفات EveryAyah برواية حفص، مع مؤشر حي للآية وتقدمها وتمييزها على الصفحة أثناء التشغيل.
- اختيار العيون الكوشي برواية ورش من تسجيل السورة وتوقيتات الآيات المتحققة في المصحف الذهبي؛ يعرض الموقع الآية الحالية، ويتتبع الصفحة تلقائيًا أو يتيح إيقاف المتابعة والانتقال يدويًا. يظل العفاسي وحفص هو الافتراضي.
- طلب التفسير من الشاملة بحسب السورة والآية. لا يعرض الموقع نصًا ما لم يعثر على صفحة مصدر قابلة للفتح ورابطها المباشر؛ وإلا يعرض «التفسير غير متوفر في المصدر».
- فتح التفسير الموثق في نافذة حوارية واسعة قابلة للتمرير والقراءة على الهاتف، مع بقاء إحالة المكتبة الشاملة ظاهرة.
- تشغيل تسجيل حقيقي لبعض مقاطع تفسير ابن كثير من سلسلة إسلام هاوس. يُختار الملف فقط إذا تضمنت بياناته السورة ونطاق الآيات المطابقين للآية المحددة، ويظهر المصدر والناشر والرابط المباشر. التغطية جزئية؛ يبدأ التسجيل من بداية المقطع ولا تتوفر توقيتات داخلية للمزامنة مع كل آية، لذلك لا يدّعي الموقع تظليلًا لحظيًا مطابقًا لكلام المفسر.
- قراءة نص التفسير بصوت عربي اصطناعي واضح `ar-SA-HamedNeural` عبر الخادم، مع إيقاف واستئناف وتغيير السرعة. هذا خيار منفصل عن التسجيل الحقيقي، والآيات القرآنية تُشغّل من تسجيل القارئ المختار ولا تُحوّل إلى كلام اصطناعي.
- تمييز الآيات القرآنية في نص الشاملة وربطها بمراجع المصحف: المقتبسة بين ﴿﴾ أو `{}` أو الأقواس، والمكتوبة داخل الشرح دون علامة اقتباس. تُطابق النصوص مع نسخة مبسطة من المصحف لتجاوز فروق الرسم، وتُحذف أرقام الآيات والكلمات وعلامات الوقف من الشرح المنطوق. يستخدم العفاسي ملفات EveryAyah آيةً آية، ويستخدم العيون الكوشي تسجيل Golden Quran مع توقيتات الآيات المتحققة. إذا تعذر ربط اقتباس صريح بموضع موثوق أو التحقق من توقيت الآية يتوقف الصوت ولا يستبدل قارئًا أو صوتًا آخر.
- نافذة «منهج الموقع» تشرح المنهج والتنبيهات المتعلقة بالمصادر والروايات.

## تنبيهات المصادر والنشر

- صور ورش المحلية مأخوذة من [مجلد الصور في مستودع Zizwar](https://github.com/Zizwar/mushaf-site/tree/master/fahres/page/images/muhammadi)، وهو مصدر غير رسمي. أُضيفت إحالة إلى [بيانات المصحف المحمدي برواية ورش على المنصة الرقمية بإشراف وزارة الأوقاف المغربية](https://almoshaf-almohammadi.ma/masahif/almshf-almhmdy-alshryf-brwayt-wrsh-3) بوصفها مرجعًا رسميًا للتعريف بالطبعة فقط؛ لا تدل الإحالة على أن الصور المحلية مأخوذة من المنصة أو مرخصة لإعادة النشر. لم يُعثر بعد على ترخيص موثق لإعادة استخدام الصور المحلية.
- صور حفص مأخوذة من ملفات Illustrator لمصحف المدينة 1441هـ التي نُشرت على نطاق مجمع الملك فهد الرسمي `dm.qurancomplex.gov.sa`. تعذر الوصول إلى رابط الملف الحالي أثناء الإعداد، لذلك استُخدمت نسخة مؤرشفة من الرابط الرسمي (التقاط ٢ أبريل ٢٠٢٥)، وتُعرض [إحالة المجمع](https://qurancomplex.gov.sa/mushaf-printing) ورابط الملف المؤرشف أسفل المصحف. بصمة SHA-256 للأرشيف المستخدم هي `280c5d71ca16aaeeb3a343be1b92c76fa6df71d0671e202c026fde12402d9eef`. صفحة المجمع الرسمية الحالية تعرض بصمة مختلفة، لذلك لا ندّعي تطابق الأرشيف المستخدم مع ملفها الحالي.
- بيانات الآيات والمواضع مبنية على ملفات المشروع وسكربتات `scripts/build-data.mjs`؛ ويستخدم السكربت بيانات Quran.com للنص الحفصي وبيانات `quran-meta` لمواضع روايتي حفص وورش. تعرض الواجهة صور الصفحات ولا تعيد تركيب نص البيانات على أنها رسم مصحفي.
- تجمع نافذة «مصادر الموقع» داخل الواجهة روابط الصور والبيانات والتلاوات والتفاسير والخطوط وميزة قراءة التفسير الصوتية، وتوضح ما هو رسمي وما هو غير رسمي. وتبقى إحالة الشاملة الدقيقة مرتبطة بنتيجة التفسير نفسها.
- تنبيه توثيق: بيانات نص ورش المحلية لا تتضمن في ملفات المشروع بيانًا بمصدرها الأصلي. لذلك يعرض القارئ صور الصفحات بدل تركيب النص المحلي على صورة مصحف؛ ويلزم توثيق أصل هذه البيانات ومراجعتها قبل اعتمادها أو النشر العام.
- توثيق `quran-meta` يذكر مصادر مقارنة بياناته، ومنها مجمع الملك فهد وTanzil وAlQuran Cloud وQuranpedia. هذه إحالات تحقق لدى الحزمة وليست كلها مصادر يجلب منها الموقع بيانات مباشرة.
- ملف تلاوة العفاسي يطلب من EveryAyah الصوت الموافق لموضع حفص؛ قد يتعذر تشغيله عند انقطاع الشبكة أو تغيّر المصدر. يوضح التنبيه الرواية المختارة للمصحف والقارئ، وينبه عند اختلافهما.
- تلاوة العيون الكوشي العادية وآياته المقتبسة في التفسير تستخدم تسجيلات السورة وتوقيتاتها من [المصحف الذهبي](https://goldenquran.org/reciters/91/)؛ يمر الصوت عبر المسار المحلي الداعم لطلبات HTTP Range، ويستخدم التوقيت لتحديث الآية الحالية والصفحة.
- مقاطع التفسير المسجلة تُفهرس من واجهة [IslamHouse API](https://github.com/IslamHouse-API/multilingual-quran-hadith-islamic-content-database-api-hub)، ويُحتفظ بعنوان المقطع واسم المؤلف/الناشر ورابط المادة. توفر الواجهة مقاطع محددة فقط؛ لا يعرض الموقع تسجيلًا ما لم تتطابق بيانات نطاق الآيات صراحةً.
- صوت الآيات المقتبسة في قراءة التفسير يستخدم تسجيلات العيون الكوشي وتوقيتات الآيات من [المصحف الذهبي](https://goldenquran.org/reciters/91/)؛ يتحقق الخادم من هوية التسجيل واكتمال توقيتات السورة، ويمرر الصوت عبر مسار من النطاق نفسه يدعم طلبات HTTP Range لتشغيل موضع الآية بسلاسة.
- التفسير يجلبه الخادم عند الطلب من واجهة MCP التابعة للشاملة. لا يحتفظ الموقع بتفاسير محلية ولا ينشئ شرحًا بديلًا. صحة مطابقة نتيجة البحث للآية تظل مرهونة بنتيجة المصدر، وتظهر روابط الصفحات لتسهيل المراجعة.
- الصوت العربي الاصطناعي للتفسير يستخدم `ar-SA-HamedNeural` عبر حزمة [msedge-tts](https://www.npmjs.com/package/msedge-tts). يُرسل نص الشرح وبيانات المصدر إلى خدمة Microsoft Edge Read Aloud؛ لا تُرسل إليها الآيات المقتبسة، ولا يقلد الصوت قارئًا معروفًا. قد يتطلب الاتصال بهذه الخدمات اتصالًا بالإنترنت وقد يتعطل المصدر الخارجي.
- الصوت الحقيقي لبعض تفسير ابن كثير يأتي من [سلسلة إسلام هاوس](https://islamhouse.com/ar/audios/2828814/)؛ بيانات المواد ومقاطع الصوت تُنسب إلى محمد علي محمد ثاني والجهة الناشرة كما يعرضها المصدر. التشغيل يطابق نطاق الآيات، لا توقيتًا لحظيًا داخل المقطع.
- الواجهة الحالية أساس عملي قابل للتطوير، وليست اعتمادًا علميًا أو تدقيقًا نهائيًا لمصادر المصحف والصوت والتفسير.

لا تُضمّن صور الصفحات المحلية في المستودع لأن حق إعادة نشرها غير موثق. عند استنساخ المشروع، أضف صورًا لديك إذن باستخدامها إلى `public/pages/` و`public/pages-madani/`؛ يوضح هذا الملف ومجلد الصور داخل الواجهة مصادر النسخ المحلية وحدود توثيقها.

## بنية البيانات

`data/quran.json` هو ملف التهيئة الأولي لبيانات السور والآيات والصفحات والأجزاء والأحزاب، ومواضع صفحات ورش وحفص وربط الآيات بينهما؛ يحمّل الخادم النسخة العاملة من PostgreSQL ويحدّثها عند تغير بصمة ملف التهيئة. مخطط قاعدة البيانات في `db/schema.sql`، وتفاصيل التخزين في [POSTGRESQL.md](./POSTGRESQL.md). صور ورش في `public/pages/` وصور حفص في `public/pages-madani/` كملفات ثابتة، بينما تحفظ قاعدة البيانات البيانات المنظمة وحالة التطبيق وفهارس المصادر الخارجية. ويُستخدم `data/quran-simple.json` (نص حفص المبسط من AlQuran Cloud المبنية على نص Tanzil) لمطابقة اقتباسات التفسير وكشف الآيات غير المؤشرة في القراءة الصوتية فقط، ولا يُعرض في الواجهة.

لإعادة توليد صور حفص من الحزمة الرسمية المؤرشفة، ثبّت PyMuPDF ثم شغّل:

```powershell
New-Item -ItemType Directory -Force .\_downloads
curl.exe -L --fail -o .\_downloads\1441-AI-hafs-official-archive.zip "https://web.archive.org/web/20250402234555id_/https://dm.qurancomplex.gov.sa/Download/1441-AI-hafs.zip"
py -m pip install PyMuPDF
py scripts\render-madani-pages.py .\_downloads\1441-AI-hafs-official-archive.zip
```

يتحقق السكربت من بصمة الأرشيف وترتيب الملفات قبل تحويل صفحات المتجهات إلى PNG. لا تُضمّن الأرشيف الكبير في حزمة الموقع.

## متابعة التطوير

1. الحصول على صور ورش من مصدر يجيز إعادة استخدامها مع ترخيص موثق، أو توثيق الإذن بإعادة نشر الصور المحلية الحالية؛ إحالة المنصة الرسمية الحالية مرجع للطبعة وليست مصدر هذه الملفات.
2. مراجعة مطابقة كل علامة آية وإحداثياتها ورقم الصفحة مع طبعة ورش المعتمدة.
3. تدقيق إحالات الشاملة وبيانات الطبعة لكل كتاب، واختبار نتائج المطابقة آيةً آية.
4. التحقق من بصمة الحزمة الرسمية الحالية لمصحف المدينة عند إتاحة رابطها؛ النسخة الحالية مأخوذة من رابط رسمي مؤرشف.
5. اختبار جودة الصوت العربي وتوافر خدماته الخارجية على المتصفحات والأجهزة المستهدفة.
6. اختبار الواجهة على الهواتف والمتصفحات والأجهزة المساعدة، وإضافة اختبارات آلية لمسارات البحث والتفسير والتلاوة.

## English

### Overview

An Arabic, responsive Quran reader for the Maghribi Warsh edition and the Madani Hafs edition. It displays scanned mushaf pages instead of reconstructing page calligraphy from text. `data/quran.json` provides a complete local catalog. When PostgreSQL is available, the server seeds and loads the database copy and stores shared reader state and validated source-cache data; otherwise it serves the local catalog and uses browser storage for preferences.

This is a research and development project, not a scholarly certification of Quran editions, recitations, or tafsir references. Tafsir results are shown only with a source-page citation and link; the app does not generate substitute explanations when a source result is unavailable.

### Features

- Browse page scans for Maghribi Warsh (pages 3–640) or Madani 1441 Hafs (pages 1–604), with animated 3D page turns.
- Navigate by surah, juz, hizb, page number, or verse reference such as `2:255`; select verses from available page markers or the verse list.
- Play Mishary Alafasy's EveryAyah recordings (Hafs) or Al-Ayoun Al-Koushi's Golden Quran recordings (Warsh), with verse and page tracking where verified timings are available.
- Search Shamela for tafsir from Ibn Kathir, Al-Tabari, or Al-Saadi, show source citations, and open the result in a dialog. Missing results are reported as unavailable rather than replaced with invented content.
- Play selected real Ibn Kathir commentary recordings when IslamHouse metadata explicitly matches the requested verse range. Coverage is partial, and those clips are not synchronized word-by-word.
- Read tafsir aloud with an Arabic synthetic voice. Quran quotations are played using the selected reciter's recording, not synthesized as speech.
- Share bookmarks, last reading location, edition, reciter, theme, number style, and reading-size preference across all visitors when PostgreSQL is available. Without it, Quran browsing still works from the local catalog and preferences are browser-local. There are no user accounts.
- Use the responsive interface on mobile and desktop, with dark mode and adjustable reading size.

### Requirements

- Node.js 20 or later.
- Optional: PostgreSQL 15 or later, or Docker Desktop with Docker Compose, for server-shared reader state.
- Network access for external Quran audio, Shamela tafsir, IslamHouse audio metadata, Golden Quran timings, and optional speech generation.

### Run with an existing PostgreSQL server

Install dependencies, set `DATABASE_URL`, initialize the schema/catalog, and start the app to enable shared PostgreSQL storage:

```powershell
npm ci
$env:DATABASE_URL = "postgresql://USER:PASSWORD@localhost:5432/tafsirquran"
npm run db:init
npm start
```

Open [http://localhost:3000](http://localhost:3000). The server creates the PostgreSQL tables and seeds `data/quran.json` on startup. If PostgreSQL is unavailable, the server explicitly falls back to the local JSON catalog and browser-local preferences. See [POSTGRESQL.md](./POSTGRESQL.md) for schema details and configuration.

### Run with Docker Compose

Install and start Docker Desktop, then run this from PowerShell in the repository:

```powershell
.\scripts\setup-postgres.ps1
```

The script generates a local `.env.docker` password if needed, starts PostgreSQL and the app, and waits until the database-backed health check succeeds. Open [http://localhost:3001](http://localhost:3001). PostgreSQL data is retained in the `postgres_data` volume.

To inspect or stop the services:

```powershell
docker compose --env-file .env.docker ps
docker compose --env-file .env.docker down
```

Stopping the services does not delete the database volume. Do not use `down -v` unless you intend to delete the database. The application health endpoint is `/api/health`.

### Tests

```powershell
npm test
```

The optional live Shamela check requires a running server and an internet connection:

```powershell
npm run test:tafsir:live
```

### Data, sources, and limitations

- `data/quran.json` is the local catalog and PostgreSQL seed for surah/ayah metadata and Warsh/Hafs page mappings. PostgreSQL is the runtime source of truth when connected.
- PostgreSQL stores the shared reader preferences and bookmarks, source-attributed Shamela result cache, IslamHouse tafsir-audio metadata, and validated Golden Quran verse timings.
- Scanned page images are **not included in this repository** because redistribution permission for the local Warsh scans has not been verified. Add properly licensed images locally under `public/pages/` (Warsh) and `public/pages-madani/` (Hafs) before using the page reader. The Hafs image source and archive fingerprint, and the unresolved Warsh image-license issue, are documented in the Arabic source notes above.
- Quran recitation and commentary recordings are streamed from their attributed providers; they are not bundled in the repository. Recordings, service availability, and coverage can change.
- The default mushaf/reciter combination may use different riwayat; the interface displays a warning. Alafasy recordings use Hafs.
- Tafsir matching depends on the upstream Shamela result. Each displayed result includes its source citation and direct link for review.
- Shared state is global to the server and can be changed by any visitor. Do not expose this deployment as a private reading profile or store sensitive information in it.
- If PostgreSQL is missing or unavailable, the server reports local fallback mode instead of blocking the reader; Quran catalog data still comes from `data/quran.json`, while preferences are saved in that browser.
- No project software license is declared. Do not assume that the code, fonts, or external Quran page scans may be redistributed; verify the applicable rights before publishing or reusing them.

For detailed audio behavior and synchronization limitations, see [TAFSIR_AUDIO.md](./TAFSIR_AUDIO.md).
