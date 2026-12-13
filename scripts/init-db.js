const { initializeDatabase, pool } = require("../database");

initializeDatabase()
  .then((catalog) => {
    console.log(`تهيأت قاعدة البيانات، وتم تحميل ${catalog.ayahs.length} آية.`);
  })
  .catch((error) => {
    console.error("تعذر تهيئة قاعدة البيانات:", error.message);
    process.exitCode = 1;
  })
  .finally(() => pool.end());
