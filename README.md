# تفسير القرآن — دليل المشروع | Quran Tafsir Reader

<div align="center">

قارئ قرآن عربي متجاوب يعرض صفحات المصحف، ويتابع التلاوة، ويجلب التفسير من مصدره، ويقرأ شرح التفسير بصوت عربي واضح مع تلاوة الآيات المقتبسة بصوت القارئ المختار.

[![Node.js](https://img.shields.io/badge/Node.js-20%2B-3c873a?logo=node.js&logoColor=white)](https://nodejs.org/)
[![Express](https://img.shields.io/badge/Express-5-000000?logo=express&logoColor=white)](https://expressjs.com/)
[![PostgreSQL](https://img.shields.io/badge/PostgreSQL-optional-4169e1?logo=postgresql&logoColor=white)](https://www.postgresql.org/)
[![Tests](https://img.shields.io/badge/tests-node%3A%20test-2ea44f)](https://nodejs.org/api/test.html)

**[العربية](#العربية) · [English](#english)**

**محتويات الدليل:** [نظرة عامة](#نظرة-عامة) · [المزايا](#المزايا) · [التشغيل السريع](#التشغيل-السريع) · [قاعدة البيانات](#التخزين-وقاعدة-البيانات) · [الإعدادات](#الإعدادات) · [الصوت](#كيف-يعمل-الصوت) · [API](#واجهات-api) · [المصادر](#البيانات-والمصادر) · [النشر على GitHub](#النشر-على-github)

</div>

---

## العربية

### نظرة عامة

**تفسير القرآن** تطبيق ويب عربي لعرض المصحف كصور صفحات أصلية بدل إعادة تركيب رسم المصحف من النص. يدعم طبعتين:

- **المصحف المغربي برواية ورش عن نافع** — الصفحات ٣–٦٤٠.
- **مصحف المدينة النبوية ١٤٤١هـ برواية حفص عن عاصم** — الصفحات ١–٦٠٤.

يجمع التطبيق بين القراءة والاستماع والتفسير في واجهة واحدة: تنقّل بالسورة أو الجزء أو الحزب أو رقم الصفحة أو مرجع آية مثل `2:255`، وتلاوة آية أو صفحة أو القرآن كاملًا بالتتابع، وتتبّع الآية الجارية على الصفحة، وطلب التفسير من المكتبة الشاملة مع إحالة مباشرة إلى صفحة المصدر.

المشروع **قيد التطوير**، وليس اعتمادًا علميًا أو تدقيقًا نهائيًا لروايات المصحف أو التسجيلات أو التفاسير. لا يعرض الموقع تفسيرًا مولّدًا بديلًا عند غياب نتيجة موثقة.

> [!IMPORTANT]
> **صور صفحات المصحف مضمّنة في المستودع مع بيان مصدرها.** لا يعني وجودها أن ترخيص إعادة نشرها موثق، خصوصًا صور ورش؛ راجع قسم «البيانات والمصادر» قبل إعادة الاستخدام أو النشر المستقل. تعمل الصور مباشرة في وضع القراءة المحلي، ويبقى PostgreSQL اختياريًا.
>
> **مرجع مصدر الصور:** صور ورش المحلية من [Zizwar/mushaf-site](https://github.com/Zizwar/mushaf-site/tree/master/fahres/page/images/muhammadi) (مصدر غير رسمي، وإعادة نشره غير موثقة الترخيص)، ومرجع الطبعة [المصحف المحمدي الرسمي](https://almoshaf-almohammadi.ma/masahif/almshf-almhmdy-alshryf-brwayt-wrsh-3). وصور مصحف المدينة ١٤٤١هـ من [مجمع الملك فهد](https://qurancomplex.gov.sa/mushaf-printing) عبر [الملف المؤرشف](https://web.archive.org/web/20250402234555id_/https://dm.qurancomplex.gov.sa/Download/1441-AI-hafs.zip) ببصمة SHA-256: `280c5d71ca16aaeeb3a343be1b92c76fa6df71d0671e202c026fde12402d9eef`.

### المزايا

#### المصحف والقراءة

- عرض صفحات المصحف كصور، مع الحفاظ على أبعادها وعدم تركيب النص عليها.
- طيّ ورقة ثلاثي الأبعاد باتجاه مختلف عند الانتقال إلى الصفحة التالية أو السابقة.
- التنقل بالسورة أو الجزء أو الحزب أو رقم الصفحة أو مرجع آية.
- نقاط تفاعلية لآيات طبعة ورش حسب الإحداثيات المتاحة؛ وفي طبعة المدينة تُختار الآية من قائمة الصفحة أو البحث.
- اختيار الآية من الصورة أو القائمة يحدّث هدف التلاوة والتفسير معًا.
- علامات مرجعية، وحفظ آخر موضع، ووضع ليلي، وحجم قراءة قابل للتغيير، والأرقام العربية الغربية (0123456789) أو الأرقام العربية الشرقية (٠١٢٣٤٥٦٧٨٩).
- واجهة متجاوبة للحاسوب والهاتف، مع دعم لوحة المفاتيح وقارئ الشاشة في العناصر الأساسية.

#### التلاوة والتتبّع

- **مشاري راشد العفاسي برواية حفص** من ملفات EveryAyah، آيةً آية.
- **العيون الكوشي برواية ورش** من تسجيل السورة في المصحف الذهبي، مع توقيتات بدايات الآيات.
- تشغيل الآية المحددة، أو آيات الصفحة بالتتابع، أو **القرآن كاملًا تلقائيًا** بدءًا من الموضع الحالي.
- مؤشر حي للآية الجارية وتقدمها، وتمييزها على الصفحة، وشريط تزامن أسفل المصحف يعرض القارئ ومرجع الآية ونصها وتقدمها عند توفره، مع خيار متابعة الصفحة تلقائيًا أو إيقاف المتابعة والتنقل يدويًا وزر للعودة إلى موضع التلاوة.
- انتقال تلقائي بين السور في وضع التشغيل الكامل.
- أزرار واضحة: **إيقاف مؤقت للتلاوة**، **إيقاف التلاوة**، و**متابعة**، مع تمييزها عن أزرار صوت التفسير.
- سرعة التفسير الاصطناعي لا تؤثر على التلاوة؛ تلاوة القرآن تعمل دائمًا بالسرعة الطبيعية `1x`.
- اختيار القارئ الافتراضي يوافق رواية الطبعة المعروضة ما لم يحفظ المستخدم اختيارًا صريحًا.

#### التفسير والصوت

- طلب التفسير من **المكتبة الشاملة** عبر واجهة MCP، من: تفسير ابن كثير، تفسير الطبري، تفسير السعدي.
- عرض النص فقط مع إحالة إلى الكتاب والمؤلف والجزء والصفحة ورابط موضع المصدر.
- عند عدم العثور على صفحة مصدر مطابقة تظهر رسالة **«التفسير غير متوفر في المصدر»**، ولا يُستبدل النص بتفسير مولّد.
- إعادة المحاولة عند انشغال عمال بحث الشاملة، وإلغاء الطلبات القديمة عند تغيير الآية أو المصدر.
- تشغيل تسجيلات حقيقية لبعض مقاطع **تفسير ابن كثير** من سلسلة إسلام هاوس، عندما يطابق وصف المقطع السورة ونطاق الآيات صراحةً. التغطية جزئية، والتشغيل يبدأ من بداية المقطع.
- قراءة نص الشرح بصوت عربي اصطناعي واضح `ar-SA-HamedNeural` عبر `msedge-tts`، مع تشكيل تلقائي بواسطة `ichkil` وتصحيحات نطق ثابتة للعبارات الشائعة مثل «يقول تعالى» و«قال تعالى» و«صلى الله عليه وسلم».
- مزامنة صوت الشرح مع النص المعروض: تظليل الجملة أو الآية الجارية قراءتها، وعرض تقدّم المقطع، والتمرير التلقائي داخل صندوق التفسير مع إمكانية تعطيل المتابعة.
- الآيات القرآنية داخل التفسير تُشغّل من **تسجيل القارئ المختار**، لا من الصوت الاصطناعي.
- التعرف على الاقتباسات القرآنية بين `﴿...﴾` و`{...}` والأقواس، وكذلك الآيات المكتوبة دون علامة اقتباس، ومطابقتها مع نص مبسط من المصحف.
- دعم الاقتباسات المتعددة والآيات ذات أرقام مدمجة مثل `(٢١)`، وتجاهل بسم الله عند فتح السورة حتى لا تُطابق خطأً مع الفاتحة.
- إذا تعذر ربط اقتباس قرآني صريح بموضع موثوق، يتوقف الصوت بدل تلفيق إسناد أو استبدال القارئ.
- رفض مقاطع الصوت الفارغة أو التي تحتوي على ترقيم فقط، وإعادة محاولة توليد الصوت عند فشل الخدمة.

#### التخزين والنشر

- **PostgreSQL اختياري**: عند توفره تُخزَّن حالة القراءة المشتركة وذاكرة التفسير وبيانات التلاوة والتحقق من التوقيتات.
- **وضع احتياطي محلي**: عند غياب PostgreSQL يعمل القارئ من `data/quran.json` وتُحفظ التفضيلات في `localStorage`.
- لا توجد حسابات مستخدمين. الحالة المشتركة عامة لكل زوار الخادم في وضع PostgreSQL.
- دعم Docker Compose مع PostgreSQL 17، وفحص صحة، وvolume دائم.
- ملفات ثابتة بلا خطوة بناء للواجهة؛ الخادم يقدّم `public/` مباشرة.

### التشغيل السريع

#### المتطلبات

- **Node.js 20 أو أحدث** و`npm`.
- **PostgreSQL 15 أو أحدث** اختياريًا، أو **Docker Desktop** مع Docker Compose.
- اتصال بالإنترنت للتلاوات، وتفسير الشاملة، وبيانات إسلام هاوس، وتوقيتات المصحف الذهبي، وتوليد الصوت.
- صور صفحات المصحف في المسارين المذكورين أعلاه.

#### تشغيل بنقرة واحدة على Windows

انقر نقرًا مزدوجًا على `Start-TafsirQuran.cmd` في جذر المشروع. يتحقق المشغّل من توفر Node.js 20 أو أحدث (ويحاول تثبيت إصدار LTS تلقائيًا عبر `winget` عند غيابه)، ويثبّت اعتماديات npm عند أول تشغيل أو بعد تغيّر `package.json` أو `package-lock.json`، ثم يشغّل الخادم المحلي على المنفذ 3000 ويفتح `http://localhost:3000` تلقائيًا في المتصفح. إذا كان التطبيق يعمل مسبقًا على المنفذ نفسه اكتفى المشغّل بفتحه، وإن كان المنفذ مشغولًا ببرنامج آخر أظهر رسالة واضحة. لا يحتاج هذا الوضع إلى Docker أو PostgreSQL، ويستخدم `data/quran.json` وتخزين المتصفح المحلي.

يمكن تشغيل المشغّل مباشرة من PowerShell أيضًا:

```powershell
.\Start-TafsirQuran.ps1
.\Start-TafsirQuran.ps1 -NoBrowser
.\Start-TafsirQuran.ps1 -Port 3010
.\Start-TafsirQuran.ps1 -DatabaseUrl "postgresql://USER:PASSWORD@localhost:5432/tafsirquran"
.\Start-TafsirQuran.ps1 -UseDocker
```

أوقف الخادم المحلي بـ`Ctrl+C` في النافذة أو بإغلاقها. يستدعي خيار `-UseDocker` السكربت `scripts\setup-postgres.ps1` لتشغيل Docker Compose مع PostgreSQL على المنفذ 3001 افتراضيًا. إذا منعت سياسة التنفيذ تشغيل ملف `.ps1` مباشرة فاستخدم `Start-TafsirQuran.cmd` أو:

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\Start-TafsirQuran.ps1
```

#### ١. تشغيل محلي بدون PostgreSQL

هذا هو أسرع طريق، ويستخدم المصحف المحلي وحالة المتصفح:

```bash
npm ci
npm start
```

ثم افتح [http://localhost:3000](http://localhost:3000).

ستظهر نقطة الصحة بالشكل التالي:

```json
{ "status": "degraded", "storage": "local" }
```

هذا طبيعي في وضع التشغيل المحلي، وليس خطأً يمنع القراءة.

#### ٢. تشغيل محلي مع PostgreSQL

أنشئ قاعدة بيانات باسم `tafsirquran`، ثم عيّن `DATABASE_URL` وشغّل التهيئة:

**PowerShell:**

```powershell
npm ci
$env:DATABASE_URL = "postgresql://USER:PASSWORD@localhost:5432/tafsirquran"
npm run db:init
npm start
```

**Bash / macOS / Linux:**

```bash
npm ci
export DATABASE_URL="postgresql://USER:PASSWORD@localhost:5432/tafsirquran"
npm run db:init
npm start
```

يفحص الخادم الاتصال، وينشئ الجداول، ويزرع فهرس القرآن من `data/quran.json` عند أول تشغيل أو عند تغيّر بصمة الملف. راجع قسم [التخزين وقاعدة البيانات](#التخزين-وقاعدة-البيانات) أدناه لتفاصيل المخطط والجداول.

> لا تضع كلمة مرور حقيقية في ملف متعقب بإدارة الإصدارات. لا يحمّل الخادم `.env` تلقائيًا؛ عيّن المتغير في الطرفية أو مدير الخدمة أو بيئة الاستضافة.

#### ٣. Docker Compose

**Windows PowerShell:**

```powershell
.\scripts\setup-postgres.ps1
```

يولّد السكربت كلمة مرور محلية في `.env.docker` عند الحاجة، ويشغّل PostgreSQL والتطبيق، وينتظر حتى ينجح فحص الصحة المرتبط بقاعدة البيانات. يفتح إصدار Docker على [http://localhost:3001](http://localhost:3001) افتراضيًا، حتى يعمل بجانب خادم محلي على المنفذ 3000.

**Linux / macOS:**

```bash
cp .env.docker.example .env.docker
# عدّل POSTGRES_PASSWORD في .env.docker قبل المتابعة
docker compose --env-file .env.docker up --build -d
```

ثم افتح [http://localhost:3001](http://localhost:3001).

لفحص الخدمات أو إيقافها:

```bash
docker compose --env-file .env.docker ps
docker compose --env-file .env.docker down
```

إيقاف الخدمات لا يحذف قاعدة البيانات. لا تستخدم `down -v` إلا إذا أردت حذف volume قاعدة البيانات بالكامل.

### التخزين وقاعدة البيانات

يعمل التطبيق في وضعين:

- **وضع PostgreSQL**: عند ضبط `DATABASE_URL` والاتصال بنجاح، يصبح فهرس القرآن والحالة المشتركة وذاكرة المصادر في قاعدة البيانات.
- **الوضع المحلي**: عند غياب PostgreSQL أو تعذر الاتصال، يقرأ الخادم `data/quran.json` ويحفظ تفضيلات القارئ في `localStorage` داخل المتصفح.

عند بدء التشغيل يتحقق الخادم من الاتصال، وينشئ المخطط من `db/schema.sql`، ويزرع `data/quran.json` أو يحدّثه عند تغيّر بصمة SHA-256 للملف. ويمكن تشغيل التهيئة يدويًا عبر `npm run db:init`.

| الجدول | المحتوى |
|---|---|
| `quran_catalog` | فهرس القرآن الكامل: السور والآيات والصفحات والأجزاء والأحزاب وربط روايتي ورش وحفص، مخزّنًا كـ JSONB مع بصمة إصدار. |
| `shared_reader_state` | مستند JSONB واحد لحالة القراءة المشتركة: آخر صفحة وآية، والعلامات المرجعية، والطبعة، والقارئ، والمظهر، وحجم القراءة. |
| `tafsir_cache` | نتائج الشاملة المنسوبة إلى مصدرها، مع صلاحية افتراضية 24 ساعة. |
| `external_catalog_cache` | بيانات إسلام هاوس وتوقيتات المصحف الذهبي التي جرى التحقق منها، مع صلاحية مناسبة لكل مصدر. |

صور المصحف تبقى ملفات ثابتة في `public/pages/` و`public/pages-madani/`، والتسجيلات الصوتية تُبث من مزوديها. لا تخزّن قاعدة البيانات صورًا أو صوتًا، بل البيانات المنظمة وبيانات المصادر المؤقتة.

في وضع PostgreSQL تكون الحالة مشتركة بين كل الزوار، ويمكن لأول متصفح أن ينقل إعداداته المحفوظة سابقًا من `localStorage`. لا توجد حسابات ولا تخزين خاص لكل مستخدم. في الوضع المحلي تعيد `/api/reader-state` القيمة `storage: "browser"`، وترفض الكتابة المشتركة بالرمز `503`.

### الإعدادات

| المتغير | القيمة الافتراضية | الوظيفة |
|---|---|---|
| `PORT` | `3000` | منفذ خادم Express. |
| `DATABASE_URL` | غير مضبوط | رابط PostgreSQL الكامل. عند غيابه يعمل التطبيق محليًا. |
| `PGPOOL_MAX` | `10` | أقصى عدد اتصالات في مجمع PostgreSQL. |
| `TTS_DIACRITIZATION` | مفعّل | اضبطه على `off` لتعطيل التشكيل التلقائي قبل توليد الصوت. |
| `POSTGRES_USER` | `tafsirquran` | مستخدم PostgreSQL في Docker Compose. |
| `POSTGRES_PASSWORD` | مطلوب | كلمة مرور PostgreSQL في Docker Compose. |
| `POSTGRES_DB` | `tafsirquran` | اسم قاعدة البيانات في Docker Compose. |
| `BASE_URL` | `http://localhost:3000` | عنوان الخادم لاختبار الشاملة الحي فقط. |

### كيف يعمل الصوت؟

1. عند طلب قراءة التفسير، يحلّل الخادم النص إلى أجزاء: شرح عادي، واقتباسات قرآنية.
2. يُرسل الشرح فقط إلى خدمة الصوت، بعد تنظيف علامات الوقف والأرقام، ثم يُشكَّل النص العربي محليًا إن أمكن.
3. تُطابق الاقتباسات القرآنية مع `data/quran-simple.json`، ثم تُشغّل من تسجيل القارئ المختار:
   - **العفاسي / حفص**: ملف MP3 مستقل لكل آية من EveryAyah.
   - **العيون الكوشي / ورش**: تسجيل السورة كاملة من المصحف الذهبي، مع الانتقال إلى توقيت الآية المطلوبة.
4. تُعرض الآية الجارية في شريط التتبع وأسفل المصحف، وتتحول الصفحة تلقائيًا إلى موضعها مع تمييز الموضع عند توفره.
5. عند التشغيل الكامل، ينتقل التطبيق بين الآيات والسور تلقائيًا حتى نهاية القرآن أو حتى الإيقاف.

قيود مهمة:

- يحتاج الصوت إلى اتصال بالإنترنت، وقد تتغير الخدمات الخارجية أو تنقطع.
- صوت التفسير الاصطناعي لا يقلّد قارئًا معروفًا، ولا يُرسل إليه نص القرآن.
- تسجيلات ابن كثير المسجلة مقاطع طويلة، ولا توجد توقيتات داخلية موثقة لمزامنة كل آية مع كلام المفسر.
- في وضع ورش، تُعرض مراجع ورش بينما تُستخدم تسجيلات حفص المقابلة عند الحاجة؛ يوضح التنبيه داخل الواجهة الفرق بين الروايتين.

#### التحقق من الصوت والحدود

- **العيون الكوشي**: يتحقق الخادم من أن التسجيل للقارئ رقم 91، وأن توقيتات السورة كاملة ومرتبة، ثم يمرر الصوت عبر مسار محلي يدعم `Range` لتشغيل الموضع المطلوب بسلاسة. يرفض النطاقات غير الصالحة، ولا يسمح بتمرير ملفات خارج سور القرآن.
- **العفاسي**: يُطلب ملف الآية المقابلة من EveryAyah حسب موضع حفص؛ لا يُستخدم ملف آية أخرى عند تعذر المصدر.
- **الصوت الاصطناعي**: يرفض الخادم النص الفارغ أو الذي يتكون من ترقيم أو أرقام فقط، ويعيد المحاولة مرتين عند فشل التوليد. التشكيل يعمل محليًا عبر `ichkil`، ثم يطبّق الخادم تصحيحات نطق ثابتة للعبارات الشائعة مثل «يقول تعالى» و«الخطاب» مع مراعاة الأسماء مثل «عمر بن الخطاب». يمكن تعطيل التشكيل بـ `TTS_DIACRITIZATION=off`.
- **الاقتباسات القرآنية**: إذا تعذر ربط اقتباس صريح بموضع موثوق، يتوقف الصوت. أما الاقتباس غير القرآني بين الأقواس، مثل حديث، فيُقرأ بالصوت الاصطناعي بدل إيقاف القراءة.
- **تسجيلات ابن كثير**: لا تُعرض إلا إذا كانت بيانات إسلام هاوس تحمل رابط MP3 موثوقًا ونطاق آيات صريحًا يطابق الطلب. تُختار أصغر تغطية مناسبة، ويبدأ التشغيل من أول المقطع، ولا يُدَّعى وجود مزامنة داخلية غير موثقة.
- **التحكم**: أزرار التلاوة منفصلة عن أزرار التفسير، وتسميات الإيقاف المؤقت والإيقاف صريحة. سرعة التفسير لا تغيّر سرعة تلاوة القرآن.

### واجهات API

| الطريقة | المسار | الوصف |
|---|---|---|
| `GET` | `/api/health` | حالة الخادم والتخزين: `ok` / `degraded` و`postgresql` / `local`. |
| `GET` | `/api/reader-state` | حالة القارئ المشتركة، أو `storage: "browser"` في الوضع المحلي. |
| `POST` | `/api/reader-state` | تحديث مفاتيح معروفة من حالة القارئ: `{ "updates": { ... } }`. |
| `GET` | `/data/quran.json` | فهرس القرآن الكامل، من PostgreSQL عند توفره أو من الملف المحلي. |
| `GET` | `/data/quran-simple.json` | نص حفص المبسط المستخدم لمطابقة الاقتباسات فقط. |
| `GET` | `/api/tafsir?s=2&a=255&source=ibn-kathir` | طلب تفسير آية من الشاملة. المصادر: `ibn-kathir`, `tabari`, `saadi`. |
| `GET` | `/api/tafsir-audio?s=2&a=255&end=257` | البحث عن مقطع ابن كثير المسجل الذي يغطي نطاق الآيات. |
| `POST` | `/api/tafsir-speech` | توليد MP3 لنص شرح عربي: `{ "text": "..." }`. |
| `GET` | `/api/alkouchi-timings?s=2` | توقيتات آيات سورة بصوت العيون الكوشي. |
| `GET` | `/api/alkouchi-audio?s=2` | تمرير صوت السورة من المصحف الذهبي مع دعم `Range`. |

مثال فحص سريع:

```bash
curl http://localhost:3000/api/health
curl "http://localhost:3000/api/tafsir?s=2&a=255&source=ibn-kathir"
```

استجابة التفسير عند النجاح تتضمن عادةً `found`, `title`, `author`, `text`, `citation`، وعند غياب النتيجة تكون `found: false`.

### بنية المشروع

```text
.
├─ server.js                 # خادم Express، واجهات API، التفسير، الصوت، الوسائط
├─ database.js               # تهيئة PostgreSQL وزرع فهرس القرآن
├─ db/
│  └─ schema.sql             # جداول الفهرس والحالة والذاكرة
├─ data/
│  ├─ quran.json             # فهرس القرآن وبيانات الصفحات والروايات
│  └─ quran-simple.json      # نص مبسط لمطابقة الاقتباسات (6236 آية)
├─ public/
│  ├─ index.html             # واجهة القارئ
│  ├─ app.js                 # التنقل، التلاوة، التتبع، التفسير، الصوت
│  ├─ tafsir-speech.js       # تحليل نص التفسير وبناء خطة الصوت
│  ├─ styles.css             # التصميم المتجاوب والوضع الليلي
│  ├─ pages/                 # صور ورش — مضمّنة مع مرجع المصدر
│  └─ pages-madani/          # صور حفص — مضمّنة مع مرجع المصدر
├─ scripts/
│  ├─ build-data.mjs         # إعادة بناء فهرس القرآن (متقدم)
│  ├─ fetch-pages.mjs        # تنزيل صور ورش من المصدر غير الرسمي
│  ├─ render-madani-pages.py # تحويل صفحات حفص من حزمة المجمع
│  ├─ init-db.js             # تهيئة قاعدة البيانات
│  ├─ check-tafsir-live.js   # اختبار حي للشاملة
│  └─ setup-postgres.ps1     # تشغيل Docker على Windows
├─ Start-TafsirQuran.cmd      # تشغيل بنقرة واحدة على Windows
├─ Start-TafsirQuran.ps1      # مشغّل PowerShell مع الإعداد التلقائي
├─ test/                     # اختبارات node:test
├─ Dockerfile
├─ docker-compose.yml
├─ LICENSE
└─ README.md
```

### البيانات والمصادر

| المصدر | الاستخدام | ملاحظات |
|---|---|---|
| **صور ورش** من [Zizwar/mushaf-site](https://github.com/Zizwar/mushaf-site/tree/master/fahres/page/images/muhammadi) | صفحات المصحف المغربي | مصدر غير رسمي، ولا يوجد ترخيص موثق لإعادة النشر. الصور مضمّنة مع مرجع المصدر؛ راجع الحقوق قبل إعادة الاستخدام. |
| [المصحف المحمدي الرسمي](https://almoshaf-almohammadi.ma/masahif/almshf-almhmdy-alshryf-brwayt-wrsh-3) | مرجع تعريفي بطبعة ورش | إحالة للطبعة فقط، وليست مصدر الصور المحلية. |
| [مجمع الملك فهد](https://qurancomplex.gov.sa/mushaf-printing) | صور مصحف المدينة ١٤٤١هـ | استُخدم أرشيف رسمي مؤرشف. بصمة SHA-256 للأرشيف: `280c5d71ca16aaeeb3a343be1b92c76fa6df71d0671e202c026fde12402d9eef`. |
| [Quran.com](https://quran.com/) و[quran-meta](https://www.npmjs.com/package/quran-meta) | نص حفص وأسماء السور ومواضع الصفحات والروايات | بيانات مشروع، وليست بديلًا عن صورة المصحف. |
| [AlQuran Cloud](https://alquran.cloud/api) / Tanzil | `data/quran-simple.json` | لمطابقة الاقتباسات وكشف الآيات غير المؤشرة فقط. |
| [المكتبة الشاملة](https://mcp.shamela.ws) | نصوص التفسير | تُجلب عند الطلب، وتُعرض مع إحالة المصدر. |
| [EveryAyah](https://everyayah.com/data/Alafasy_128kbps/) | تلاوة العفاسي برواية حفص | ملفات آيةً آية. |
| [المصحف الذهبي](https://goldenquran.org/reciters/91/) | تلاوة العيون الكوشي وتوقيتات الآيات | يتحقق الخادم من هوية التسجيل واكتمال التوقيتات. |
| [إسلام هاوس](https://islamhouse.com/ar/audios/2828814/) | مقاطع تفسير ابن كثير المسجلة | تغطية جزئية، وتشغيل من بداية المقطع. |
| [`msedge-tts`](https://www.npmjs.com/package/msedge-tts) | الصوت الاصطناعي `ar-SA-HamedNeural` | يُرسل نص الشرح فقط إلى خدمة الصوت. |
| [`ichkil`](https://github.com/masry/ichkil) | التشكيل التلقائي قبل النطق | يعمل محليًا، مع قاموس نطق ثابت للعبارات الشائعة، ويمكن تعطيله. |
| [Amiri](https://fonts.google.com/specimen/Amiri) و[IBM Plex Sans Arabic](https://fonts.google.com/specimen/IBM+Plex+Sans+Arabic) | خطوط الواجهة | تُحمّل من Google Fonts. |

تفاصيل إضافية عن الصور والبيانات في قسم «مصادر الموقع» داخل الواجهة، وفي قسم «كيف يعمل الصوت؟» أعلاه.

#### إعادة توليد صور حفص

يتطلب السكربت Python وPyMuPDF:

```powershell
New-Item -ItemType Directory -Force .\_downloads
curl.exe -L --fail -o .\_downloads\1441-AI-hafs-official-archive.zip "https://web.archive.org/web/20250402234555id_/https://dm.qurancomplex.gov.sa/Download/1441-AI-hafs.zip"
py -m pip install PyMuPDF
py scripts\render-madani-pages.py .\_downloads\1441-AI-hafs-official-archive.zip
```

يتحقق السكربت من بصمة الأرشيف وترتيب الملفات قبل التحويل. لا تُضمّن الأرشيف الكبير في المستودع.

### الاختبارات

```bash
npm run check
npm test
```

يفحص `npm run check` صحة صياغة ملفات JavaScript الأساسية، ثم تشغّل `npm test` مجموعة الاختبارات.

تغطي الاختبارات:

- فصل الآيات عن الشرح ومطابقة الاقتباسات والآيات غير المؤشرة.
- معالجة الأرقام العربية، والاقتباسات المتعددة، والبسملة، والاقتباسات غير القرآنية بين الأقواس.
- تصحيحات نطق العبارات الشائعة مثل «يقول تعالى» و«الخطاب»، مع الحفاظ على الأسماء مثل «عمر بن الخطاب».
- تقسيم النص إلى أجزاء صوتية محدودة، ورفض المدخلات الفارغة أو التي تحتوي ترقيمًا فقط.
- التحقق من هوية تسجيل العيون الكوشي واكتمال توقيتاته وتحديد الآية عند حدود التوقيت.
- تمرير صوت العيون الكوشي كاستجابة `Range` من نفس النطاق.
- التحقق من حالة القارئ والعلامات المرجعية قبل حفظها.
- رفض المدخلات غير الصالحة في واجهات الصوت والتوقيتات والتفسير دون استدعاء مزودي الخدمة.

لاختبار الاتصال الحي بالمكتبة الشاملة، شغّل الخادم أولًا ثم:

```bash
npm run test:tafsir:live
```

يمكن تغيير العنوان عبر `BASE_URL`، مثلًا:

```powershell
$env:BASE_URL = "http://localhost:3001"
npm run test:tafsir:live
```

### النشر على GitHub

المستودع مهيأ للرفع بعد إضافة الصور المرخصة ومراجعة الملفات غير المتعقبة. من داخل مجلد المشروع:

```bash
git status
git add .
git commit -m "Prepare Quran tafsir reader for GitHub"
git branch -M main
git remote add origin https://github.com/USERNAME/REPOSITORY.git
git push -u origin main
```

أو باستخدام GitHub CLI:

```bash
gh repo create REPOSITORY --public --source=. --remote=origin --push
```

قبل النشر العام:

- تأكد أن `.env` و`.env.docker` غير متعقبين، وأن كلمات المرور ليست داخل أي ملف.
- أضف صور الصفحات التي تملك حق نشرها، أو اتركها خارج المستودع ووثّق ذلك في README.
- راجع حقوق الصور والخطوط والتسجيلات والتفاسير؛ ترخيص الكود (`ISC`) لا يمنح حقوق الأصول الخارجية.
- شغّل `npm test` قبل الرفع.
- أضف لقطة شاشة أو شعارًا إن رغبت، لكن لا تضع روابط صور مفقودة في README.

### استكشاف الأخطاء

| المشكلة | السبب المحتمل | الحل |
|---|---|---|
| تظهر «التفسير غير متوفر في المصدر» | نتيجة الشاملة لا تحتوي صفحة مطابقة، أو المصدر مشغول. | أعد المحاولة، وجرّب مصدرًا آخر، وتأكد من الاتصال بالشاملة. |
| فشل صوت التفسير `502` | تعذر الاتصال بخدمة الصوت أو انقطاع الشبكة. | أعد المحاولة، وتأكد من الاتصال، وجرّب تعطيل التشكيل مؤقتًا. |
| لا تعمل التلاوة | تعذر الوصول إلى EveryAyah أو المصحف الذهبي. | تحقق من الشبكة وحدود الخدمة الخارجية، وأعد المحاولة. |
| صفحات المصحف لا تظهر | الصور غير موجودة محليًا. | أضف الصور إلى `public/pages/` و`public/pages-madani/`. |
| `/api/health` يعرض `storage: "local"` | PostgreSQL غير مضبوط أو غير متاح. | هذا وضع احتياطي مقصود؛ اضبط `DATABASE_URL` إن أردت الحالة المشتركة. |
| فشل Docker في البدء | Docker غير مشغّل أو `POSTGRES_PASSWORD` غير مضبوط. | شغّل Docker Desktop، ثم أعد تشغيل السكربت أو عدّل `.env.docker`. |
| تغيّر الصوت أو التوقيت | تغيّر مصدر خارجي. | راجع التنبيهات في الواجهة، وأعد الاختبار، ولا تعتمد على مصدر غير موثق. |

### حدود المشروع

- ليس اعتمادًا علميًا نهائيًا للمصحف أو القراءات أو التفاسير.
- صور ورش المحلية مضمّنة مع مرجع المصدر، لكن ترخيص إعادة نشرها غير موثق؛ راجع الحقوق قبل إعادة الاستخدام أو النشر المستقل.
- تغطية تسجيلات ابن كثير جزئية، ولا تدّعي مزامنة لحظية لكل آية.
- التفسير يعتمد على نتيجة الشاملة؛ صحة المطابقة النهائية مسؤولية المصدر.
- الحالة المشتركة عامة لكل الزوار في وضع PostgreSQL، ولا توجد حسابات أو خصوصية لكل مستخدم.
- الخدمات الخارجية قد تتوقف أو تتغير، وقد تحتاج بعض المزايا إلى إنترنت.
- الكود مرخص بموجب `ISC` عبر ملف `LICENSE`، لكن ذلك لا يغطي صور المصحف أو الخطوط أو التسجيلات أو نصوص التفاسير. راجع الحقوق قبل أي نشر عام.

### المساهمة

المساهمات مرحّب بها عبر Issues وPull Requests. قبل إرسال تغيير:

1. شغّل `npm test` وتأكد من نجاح الاختبارات.
2. حافظ على السلوك القائم: لا تُنشئ تفسيرًا بديلًا، ولا تُحوّل الآيات القرآنية إلى صوت اصطناعي، ولا تستبدل قارئًا عند فشل التحقق.
3. لا تُضف صورًا أو تسجيلات أو نصوصًا بلا مصدر وحق استخدام واضح.
4. اشرح في وصف التغيير ما الذي تغيّر، وكيف اختبرته.
5. لا تُضمّن أسرارًا أو كلمات مرور أو ملفات `.env` في الـ commit.

### الترخيص

الكود مرخص بموجب `ISC` كما في ملف `LICENSE` و`package.json`. الأصول الخارجية — صور المصحف، والخطوط، والتسجيلات الصوتية، ونصوص التفاسير — لها حقوق ومصادر مستقلة، ولا يمنحها ترخيص الكود. راجع حقوق كل أصل على حدة قبل النشر العام.

---

## English

### Overview

**Quran Tafsir Reader** is an Arabic-first, responsive web application for reading the Quran from page scans, listening to recitation, and retrieving tafsir from its published source. It supports:

- **Maghribi Warsh edition** — pages 3–640.
- **Madani 1441 H Hafs edition** — pages 1–604.

The app displays the mushaf as page images instead of reconstructing the calligraphy from text. It combines reading, audio, and tafsir in one interface: navigate by surah, juz, hizb, page, or a verse reference such as `2:255`; play a verse, a page, or the whole Quran continuously; follow the current verse on the page; and request tafsir from Shamela with a direct source citation.

This is a development project, not a scholarly certification of Quran editions, recitations, or tafsir references. It does not generate a substitute explanation when no verified source result is available.

> [!IMPORTANT]
> **Mushaf page scans are included in this repository with their source references.** Their presence does not confirm redistribution permission, especially for the Warsh scans; review the “Data and sources” section before independent reuse or publication. The images work directly in local reader mode, and PostgreSQL remains optional.
>
> **Image source reference:** Local Warsh scans come from [Zizwar/mushaf-site](https://github.com/Zizwar/mushaf-site/tree/master/fahres/page/images/muhammadi) (unofficial source; redistribution permission is not documented), with the [Official Mohammadi Mushaf](https://almoshaf-almohammadi.ma/masahif/almshf-almhmdy-alshryf-brwayt-wrsh-3) as the edition reference. Madani 1441 H scans come from [King Fahd Complex](https://qurancomplex.gov.sa/mushaf-printing) via the [archived official package](https://web.archive.org/web/20250402234555id_/https://dm.qurancomplex.gov.sa/Download/1441-AI-hafs.zip), SHA-256: `280c5d71ca16aaeeb3a343be1b92c76fa6df71d0671e202c026fde12402d9eef`.

### Features

#### Reader

- Page-scan mushaf with preserved image proportions and no text reconstruction over the page.
- Animated 3D page turns in both directions.
- Navigation by surah, juz, hizb, page number, or verse reference.
- Interactive Warsh verse hotspots where coordinates are available; in the Madani edition, select a verse from the page list or search.
- Selecting a verse updates both the recitation and tafsir targets.
- Bookmarks, last-read position, dark mode, adjustable reading size, and Western Arabic numerals (0123456789) or Eastern Arabic numerals (٠١٢٣٤٥٦٧٨٩).
- Responsive layout for desktop and mobile, with keyboard and screen-reader support for core controls.

#### Recitation and tracking

- **Mishary Alafasy (Hafs)** from EveryAyah, verse by verse.
- **Al-Ayoun Al-Koushi (Warsh)** from Golden Quran whole-surah recordings with verse timings.
- Play the selected verse, all verses on the current page, or **the entire Quran continuously** from the current position.
- Live verse tracker with progress, page highlighting, and a book-sync bar under the mushaf showing the reciter, verse reference, verse text when exact, and progress, with automatic page following, a manual-browse option, and a button to jump back to the recitation position.
- Automatic movement between surahs during continuous playback.
- Explicit controls for **pause Quran audio**, **stop Quran audio**, and **resume**, kept distinct from tafsir narration controls.
- Tafsir playback speed affects only synthetic narration; Quran recitation always plays at `1x`.
- The default reciter follows the selected mushaf edition unless the user has saved an explicit choice.

#### Tafsir and audio

- Retrieves tafsir from **Shamela** through its MCP endpoint: Ibn Kathir, Al-Tabari, and Al-Saadi.
- Displays the text only with the book, author, volume, page, and a direct source link.
- Shows **"Tafsir is not available at the source"** when no matching source page is found; it never replaces the result with generated commentary.
- Retries when Shamela search workers are busy and cancels stale requests when the verse or source changes.
- Plays selected real Ibn Kathir commentary recordings from IslamHouse when the item metadata explicitly matches the requested surah and verse range. Coverage is partial, and playback starts at the beginning of the clip.
- Reads tafsir commentary aloud with `ar-SA-HamedNeural` through `msedge-tts`, with local Arabic diacritization via `ichkil` and fixed pronunciation corrections for common phrases such as “yaqūlu taʿālā”, “qāla taʿālā”, and “ṣallā Allāhu ʿalayhi wa-sallam”.
- Synchronizes synthetic narration with the displayed tafsir text: the sentence or quoted verse being spoken is highlighted, segment progress is shown, and the reading pane scrolls automatically with a toggle to turn following off.
- Plays Quran quotations inside tafsir using the **selected reciter**, not synthetic speech.
- Recognizes quotations in `﴿...﴾`, `{...}`, parentheses, and unmarked Quranic text, then matches them against a simplified Quran text.
- Handles multi-verse quotations, embedded verse numbers such as `(٢١)`, and basmala-prefixed surah openings without falsely matching Al-Fatiha.
- Stops on an explicit Quran quotation that cannot be mapped reliably instead of inventing a reference or substituting another reciter.
- Rejects empty or punctuation-only speech input and retries failed speech synthesis.

#### Storage and deployment

- **PostgreSQL optional**: when available, stores shared reader state, tafsir cache, and validated recitation metadata/timings.
- **Local fallback**: without PostgreSQL, the reader uses `data/quran.json` and browser `localStorage`.
- No user accounts. Shared state is global to all visitors in PostgreSQL mode.
- Docker Compose with PostgreSQL 17, health checks, and a persistent volume.
- No frontend build step; Express serves the static `public/` directory.

### Quick start

#### Requirements

- **Node.js 20+** and `npm`.
- **PostgreSQL 15+** optional, or **Docker Desktop** with Docker Compose.
- Internet access for recitations, Shamela tafsir, IslamHouse metadata, Golden Quran timings, and speech generation.
- Mushaf page images in the two directories described above.

#### One-click launch on Windows

Double-click `Start-TafsirQuran.cmd` in the project root. The PowerShell launcher checks for Node.js 20+ (and tries to install the current LTS release through `winget` when it is missing), installs npm dependencies on first run or after `package.json`/`package-lock.json` changes, starts the local server on port 3000, and opens `http://localhost:3000` automatically in the default browser. If the app is already running on that port it simply opens it; if another program owns the port it shows a clear message. This mode needs neither Docker nor PostgreSQL and uses `data/quran.json` plus browser `localStorage`.

You can also run the launcher directly from PowerShell:

```powershell
.\Start-TafsirQuran.ps1
.\Start-TafsirQuran.ps1 -NoBrowser
.\Start-TafsirQuran.ps1 -Port 3010
.\Start-TafsirQuran.ps1 -DatabaseUrl "postgresql://USER:PASSWORD@localhost:5432/tafsirquran"
.\Start-TafsirQuran.ps1 -UseDocker
```

Stop the local server with `Ctrl+C` in its window or by closing the window. `-UseDocker` delegates to `scripts\setup-postgres.ps1`, starting the Docker Compose stack with PostgreSQL on port 3001 by default. If execution policy blocks the `.ps1` directly, use `Start-TafsirQuran.cmd` or:

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\Start-TafsirQuran.ps1
```

#### 1. Run locally without PostgreSQL

```bash
npm ci
npm start
```

Open [http://localhost:3000](http://localhost:3000).

The health endpoint will report:

```json
{ "status": "degraded", "storage": "local" }
```

This is expected local fallback mode, not a startup failure.

#### 2. Run locally with PostgreSQL

Create a database named `tafsirquran`, set `DATABASE_URL`, and initialize the schema:

**PowerShell:**

```powershell
npm ci
$env:DATABASE_URL = "postgresql://USER:PASSWORD@localhost:5432/tafsirquran"
npm run db:init
npm start
```

**Bash / macOS / Linux:**

```bash
npm ci
export DATABASE_URL="postgresql://USER:PASSWORD@localhost:5432/tafsirquran"
npm run db:init
npm start
```

The server verifies the connection, creates the schema, and seeds `data/quran.json` on first run or when its hash changes. See [Database storage](#database-storage) below for the schema and stored data.

> Do not commit real credentials. The app does not load `.env` automatically; configure the environment in your shell, service manager, or hosting platform.

#### 3. Docker Compose

**Windows PowerShell:**

```powershell
.\scripts\setup-postgres.ps1
```

The script generates a local `.env.docker` password if needed, starts PostgreSQL and the app, and waits for the database-backed health check. The Docker build is available at [http://localhost:3001](http://localhost:3001) by default, so it can run beside a local server on port 3000.

**Linux / macOS:**

```bash
cp .env.docker.example .env.docker
# edit POSTGRES_PASSWORD in .env.docker first
docker compose --env-file .env.docker up --build -d
```

Open [http://localhost:3001](http://localhost:3001).

Inspect or stop the services:

```bash
docker compose --env-file .env.docker ps
docker compose --env-file .env.docker down
```

Stopping the services does not delete the database. Do not use `down -v` unless you intend to delete the PostgreSQL volume.

### Database storage

The app has two storage modes:

- **PostgreSQL mode**: when `DATABASE_URL` is set and reachable, the Quran catalog, shared reader state, and source caches live in PostgreSQL.
- **Local mode**: when PostgreSQL is absent or unreachable, the server reads `data/quran.json` and browser `localStorage` stores reader preferences.

On startup the server verifies the connection, creates the schema from `db/schema.sql`, and seeds or updates `data/quran.json` when its SHA-256 hash changes. Run `npm run db:init` to initialize manually.

| Table | Contents |
|---|---|
| `quran_catalog` | Complete surah, ayah, page, juz, hizb, and Warsh/Hafs edition mapping stored as JSONB with a version hash. |
| `shared_reader_state` | One JSONB document for shared reading position, bookmarks, edition, reciter, theme, number style, and reading size. |
| `tafsir_cache` | Source-attributed Shamela results, cached for up to 24 hours. |
| `external_catalog_cache` | Validated IslamHouse metadata and Golden Quran verse timings, with source-appropriate expiration. |

Mushaf pages remain static files under `public/pages/` and `public/pages-madani/`, and audio is streamed from attributed providers. The database stores structured metadata and source caches, not image or audio binaries.

In PostgreSQL mode the state is shared by all visitors, and the first browser can migrate existing `localStorage` settings. There are no accounts or private per-user server profiles. In local mode `/api/reader-state` returns `storage: "browser"`, and shared writes are rejected with `503`.

### Configuration

| Variable | Default | Purpose |
|---|---|---|
| `PORT` | `3000` | Express server port. |
| `DATABASE_URL` | unset | Full PostgreSQL connection string. Local fallback is used when absent. |
| `PGPOOL_MAX` | `10` | Maximum PostgreSQL pool connections. |
| `TTS_DIACRITIZATION` | enabled | Set to `off` to disable Arabic diacritization before speech generation. |
| `POSTGRES_USER` | `tafsirquran` | PostgreSQL user for Docker Compose. |
| `POSTGRES_PASSWORD` | required | PostgreSQL password for Docker Compose. |
| `POSTGRES_DB` | `tafsirquran` | PostgreSQL database name for Docker Compose. |
| `BASE_URL` | `http://localhost:3000` | Server URL for the optional live Shamela test. |

### How audio works

1. The server splits tafsir text into commentary and Quran quotations.
2. Only commentary is sent to speech generation, after removing punctuation markers and verse numbers, then optionally diacritized locally and normalized with fixed pronunciation corrections for common Islamic phrases.
3. Quran quotations are matched against `data/quran-simple.json` and played using the selected reciter:
   - **Alafasy / Hafs**: one MP3 per verse from EveryAyah.
   - **Al-Koushi / Warsh**: a whole-surah recording from Golden Quran, seeking to the requested verse timing.
4. While commentary plays, the current sentence is highlighted and scrolled into view; Quran segments highlight the quoted verse and the verse tracker follows the reciter.
5. Continuous playback advances through verses and surahs until the end or until the user stops it.

Limitations:

- Audio requires an internet connection and depends on external providers.
- Synthetic tafsir speech does not imitate a known reciter, and Quran text is not sent to the speech service.
- Recorded Ibn Kathir clips are long segments with no verified per-verse internal timings.
- In Warsh mode, Warsh references are displayed while corresponding Hafs recordings may be used where needed; the UI explains the difference.

#### Audio validation and limits

- **Al-Koushi**: the server verifies reciter 91, complete ordered surah timings, and proxies the audio through a same-origin `Range` route. Invalid ranges and non-Quran files are rejected.
- **Alafasy**: each verse is requested from EveryAyah using the corresponding Hafs position; no substitute verse file is used when the source fails.
- **Synthetic speech**: empty, punctuation-only, numeric-only, and oversized input is rejected, and synthesis retries twice. Diacritization runs locally through `ichkil` and can be disabled with `TTS_DIACRITIZATION=off`.
- **Quran quotations**: an explicit quotation that cannot be mapped reliably stops playback. A non-Quran brace quote, such as a hadith, is narrated instead of aborting the reading.
- **Ibn Kathir recordings**: shown only when IslamHouse metadata includes a trusted MP3 URL and an explicit verse range matching the request. The smallest covering segment is used, playback starts at the beginning, and no unverified internal sync is claimed.
- **Controls**: Quran controls are separate from tafsir controls, with explicit pause and stop labels. Tafsir speed never changes Quran recitation speed.

### API

| Method | Path | Description |
|---|---|---|
| `GET` | `/api/health` | Server and storage status: `ok` / `degraded` and `postgresql` / `local`. |
| `GET` | `/api/reader-state` | Shared reader state, or `storage: "browser"` in local mode. |
| `POST` | `/api/reader-state` | Update known reader-state keys: `{ "updates": { ... } }`. |
| `GET` | `/data/quran.json` | Full Quran catalog from PostgreSQL when available, otherwise the local file. |
| `GET` | `/data/quran-simple.json` | Simplified Hafs text used only for quotation matching. |
| `GET` | `/api/tafsir?s=2&a=255&source=ibn-kathir` | Retrieve tafsir for a verse. Sources: `ibn-kathir`, `tabari`, `saadi`. |
| `GET` | `/api/tafsir-audio?s=2&a=255&end=257` | Find a recorded Ibn Kathir clip covering the verse range. |
| `POST` | `/api/tafsir-speech` | Generate MP3 speech for Arabic commentary: `{ "text": "..." }`. |
| `GET` | `/api/alkouchi-timings?s=2` | Al-Koushi verse timings for a surah. |
| `GET` | `/api/alkouchi-audio?s=2` | Proxy the Golden Quran surah audio with `Range` support. |

Quick check:

```bash
curl http://localhost:3000/api/health
curl "http://localhost:3000/api/tafsir?s=2&a=255&source=ibn-kathir"
```

A successful tafsir response typically includes `found`, `title`, `author`, `text`, and `citation`; when no source result exists, `found` is `false`.

### Project structure

```text
.
├─ server.js                 # Express server, API, tafsir, speech, media proxy
├─ database.js               # PostgreSQL initialization and catalog seeding
├─ db/schema.sql             # Catalog, shared state, and cache tables
├─ data/quran.json           # Quran catalog and page/edition metadata
├─ data/quran-simple.json    # Simplified text for quotation matching (6236 verses)
├─ public/index.html         # Reader interface
├─ public/app.js             # Navigation, recitation, tracking, tafsir, speech
├─ public/tafsir-speech.js   # Tafsir parsing and speech-plan construction
├─ public/styles.css         # Responsive design, light/dark themes
├─ public/pages/             # Warsh page scans — included with source reference
├─ public/pages-madani/      # Hafs page scans — included with source reference
├─ Start-TafsirQuran.cmd      # One-click Windows launcher
├─ Start-TafsirQuran.ps1      # PowerShell launcher with automatic setup
├─ scripts/                  # Data, image, database, and test helpers
├─ test/                     # node:test regression tests
├─ Dockerfile
├─ docker-compose.yml
├─ LICENSE
└─ README.md
```

### Data and sources

| Source | Use | Notes |
|---|---|---|
| Warsh page scans from [Zizwar/mushaf-site](https://github.com/Zizwar/mushaf-site/tree/master/fahres/page/images/muhammadi) | Maghribi mushaf pages | Unofficial source; redistribution permission is not documented. Images are included with their source reference; review the rights before reuse. |
| [Official Mohammadi Mushaf reference](https://almoshaf-almohammadi.ma/masahif/almshf-almhmdy-alshryf-brwayt-wrsh-3) | Warsh edition reference | Reference only; not the source of the local scans. |
| [King Fahd Complex](https://qurancomplex.gov.sa/mushaf-printing) | Madani 1441 H page scans | Built from an archived official package. Archive SHA-256: `280c5d71ca16aaeeb3a343be1b92c76fa6df71d0671e202c026fde12402d9eef`. |
| [Quran.com](https://quran.com/) and [quran-meta](https://www.npmjs.com/package/quran-meta) | Hafs text, surah names, page and edition mappings | Structured data, not a replacement for the page image. |
| [AlQuran Cloud](https://alquran.cloud/api) / Tanzil | `data/quran-simple.json` | Matching quotations and detecting unmarked verses only. |
| [Shamela](https://mcp.shamela.ws) | Tafsir text | Retrieved on demand and shown with a source citation. |
| [EveryAyah](https://everyayah.com/data/Alafasy_128kbps/) | Alafasy Hafs recitation | One file per verse. |
| [Golden Quran](https://goldenquran.org/reciters/91/) | Al-Koushi Warsh recitation and timings | The server validates the recording identity and complete timings. |
| [IslamHouse](https://islamhouse.com/ar/audios/2828814/) | Recorded Ibn Kathir clips | Partial coverage; playback starts at the beginning of the clip. |
| [`msedge-tts`](https://www.npmjs.com/package/msedge-tts) | `ar-SA-HamedNeural` speech | Only commentary text is sent to the speech service. |
| [`ichkil`](https://github.com/masry/ichkil) | Arabic diacritization before speech | Runs locally with fixed pronunciation corrections for common phrases; can be disabled. |
| [Amiri](https://fonts.google.com/specimen/Amiri) and [IBM Plex Sans Arabic](https://fonts.google.com/specimen/IBM+Plex+Sans+Arabic) | Interface fonts | Loaded from Google Fonts. |

### Tests

```bash
npm run check
npm test
```

`npm run check` validates the syntax of the core JavaScript files, then `npm test` runs the regression suite.

The suite covers quotation separation and matching, unmarked Quranic text, Arabic numerals, multi-verse quotations, basmala handling, non-Quran brace quotes, speech chunking, punctuation-only input rejection, fixed Arabic pronunciation corrections, reciter identity and timing validation, byte-range audio proxying, reader-state validation, and invalid API input.

The optional live Shamela check requires a running server and internet access:

```bash
npm run test:tafsir:live
```

Override the server URL with `BASE_URL` when needed.

### Publishing to GitHub

After confirming the page image source references and reviewing untracked files:

```bash
git status
git add .
git commit -m "Prepare Quran tafsir reader for GitHub"
git branch -M main
git remote add origin https://github.com/USERNAME/REPOSITORY.git
git push -u origin main
```

Or with GitHub CLI:

```bash
gh repo create REPOSITORY --public --source=. --remote=origin --push
```

Before publishing:

- Confirm `.env` and `.env.docker` are not tracked and contain no real credentials.
- Confirm the page images and their source references are included, and review the rights before publishing.
- Review the rights for images, fonts, recordings, and tafsir texts. The ISC code license does not grant rights to external assets.
- Run `npm test`.
- Add a screenshot or logo if desired, but do not reference missing image files.

### Limitations and license

- Not a scholarly certification of the Quran, recitations, or tafsir.
- The local Warsh page scans are included with a source reference, but their redistribution license is not documented; review the rights before independent reuse or publication.
- Recorded Ibn Kathir coverage is partial and has no verified per-verse internal synchronization.
- Tafsir correctness depends on the upstream Shamela result.
- Shared reader state is global in PostgreSQL mode; there are no accounts or private per-user server profiles.
- External services may be unavailable or may change.
- The code is licensed under `ISC` in `LICENSE` and `package.json`, but that does not cover mushaf images, fonts, recordings, or tafsir texts. Review all asset rights before public distribution.

---

## Contributing

Issues and pull requests are welcome. Before submitting a change:

1. Run `npm test`.
2. Preserve the existing guarantees: no generated substitute tafsir, no synthetic recitation of Quranic text, and no fallback reciter when verification fails.
3. Do not add images, recordings, or texts without a clear source and usage rights.
4. Explain what changed and how you tested it.
5. Never commit secrets, passwords, or `.env` files.

## Suivi Al-Kouchi et الشكل (2026-12-21)

- Les minutages GoldenQuran (numérotation Hafs, départ à la basmala) sont calibrés sur les débuts de mots mesurés dans l'audio réel du cheikh Al-Kouchi pour Al-Fatiha (page 3) et le début d'Al-Baqara jusqu'à la page 5 (`calibrateAlkouchiTimings` dans `public/tafsir-speech.js`); les autres sourates reçoivent le décalage mesuré de l'isti'adha (+2,9 s). La bande de surlignage respecte la colonne de texte étroite des pages ornées 3-4 et la première ligne des pages normales.
- Le tafsir est affiché avec le الشكل complet (bouton « الشَّكْلُ الكَامِلُ », activé par défaut) et la voix IA lit le même texte vocalisé: diacritisation locale ichkil + corrections de prononciation partagées (`lib/arabic-diacritize.cjs`), voix lente et claire par défaut (0,85× côté lecteur, -12 % côté synthèse).
- Déploiement Vercel: la fonction catch-all `api/[...path].mjs` expose l'API Express (tafsir, voix, état du lecteur) et le build copie `data/quran*.json` dans `public/data/`.
