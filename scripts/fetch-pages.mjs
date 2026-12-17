import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const base = 'https://raw.githubusercontent.com/Zizwar/mushaf-site/master/fahres/page/images/muhammadi/';
const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const outDir = path.join(root, 'public', 'pages');
fs.mkdirSync(outDir, { recursive: true });
const pages = [];
for (let p = 3; p <= 640; p++) pages.push(p);

let done = 0, failed = [];
async function download(p, attempt = 1) {
  const file = path.join(outDir, String(p).padStart(3, '0') + '.png');
  if (fs.existsSync(file) && fs.statSync(file).size > 10000) { done++; return; }
  try {
    const r = await fetch(base + `page${p}.png`);
    if (!r.ok) throw new Error('HTTP ' + r.status);
    const b = Buffer.from(await r.arrayBuffer());
    if (b.length < 10000) throw new Error('small ' + b.length);
    fs.writeFileSync(file, b);
    done++;
    if (done % 25 === 0) console.log('downloaded', done, '/', pages.length);
  } catch (e) {
    if (attempt < 4) {
      await new Promise(r => setTimeout(r, 800 * attempt));
      return download(p, attempt + 1);
    }
    failed.push([p, e.message]);
    console.error('FAIL', p, e.message);
  }
}

const queue = [...pages];
const workers = Array.from({ length: 10 }, async () => {
  while (queue.length) {
    const p = queue.shift();
    await download(p);
  }
});
await Promise.all(workers);
console.log('DONE', done, 'failed', failed.length, failed.slice(0, 10));
