// 批次匯入「03_渲染圖」資料夾的所有作品
//   node scripts/import-renders.mjs <渲染圖資料夾> [--only 12,13] [--jobs 4] [--force] [--meta]
//   --meta：只依 renders-names.txt 更新名稱、類型、地點，不重做照片
//   --map ：寫出 private/photo-sources.json（網站每張照片的原始檔與裁切範圍），不處理照片
// 逐張修正寫在 private/photo-fixes.json：{ "<編號>|<原始檔相對路徑>": { "drop": true } 或 { "avoid": [[x0,y0,x1,y1], …] } }
//   avoid 為原圖上要避開的範圍（0–1 比例）；修改後用 --only <編號> --force 重做該案
// 需要 private/ 內的三個檔（含屋主資料，不進 git）：
//   renders-list.txt       編號|民國年|資料夾名
//   renders-names.txt      編號|中文名|英文名|R/C|地點(! = 待確認)
//   renders-inventory.json 資料夾內的圖片清單（掃描結果）
// 輸出：public/works/<slug>/NN-{l,m,t}.webp 與 src/content/works/<slug>.json
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { processSource, chooseBox, zonesForRocYear, PUBLIC_WORKS } from './lib/photo.mjs';
import { ocrAll, cacheKey, expand } from './lib/ocr.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PRIV = path.join(ROOT, 'private');
const CONTENT = path.join(ROOT, 'src', 'content', 'works');

const args = process.argv.slice(2);
const SRC = args[0];
const opt = (k) => {
  const i = args.indexOf(k);
  return i >= 0 ? args[i + 1] : undefined;
};
const ONLY = opt('--only') ? new Set(opt('--only').split(',').map(Number)) : null;
const JOBS = Number(opt('--jobs') || 4);
const FORCE = args.includes('--force');
const META = args.includes('--meta');
const MAP = args.includes('--map');
const FIXES_FILE = path.join(PRIV, 'photo-fixes.json');
const fixes = fs.existsSync(FIXES_FILE) ? JSON.parse(fs.readFileSync(FIXES_FILE, 'utf8')) : {};
const SKIP = new Set([508]); // 美崙之星一期：網站上已有（照片附空間名稱），不重複匯入
// 已從網站移除的案子（2008–2009 年、同空間的舊版本、照片不足兩張）：private/removed-works.json 是資料夾編號陣列
const REMOVED_FILE = path.join(PRIV, 'removed-works.json');
if (fs.existsSync(REMOVED_FILE)) for (const no of JSON.parse(fs.readFileSync(REMOVED_FILE, 'utf8'))) SKIP.add(no);
if (!SRC || !fs.existsSync(SRC)) {
  console.error('用法：node scripts/import-renders.mjs <渲染圖資料夾>');
  process.exit(1);
}

const list = fs.readFileSync(path.join(PRIV, 'renders-list.txt'), 'utf8').trim().split(/\r?\n/).map((l) => {
  const [no, roc, folder] = l.split('|');
  return { no: Number(no), roc: Number(roc), folder };
});
const names = new Map(
  fs.readFileSync(path.join(PRIV, 'renders-names.txt'), 'utf8').trim().split(/\r?\n/).map((l) => {
    const [no, zh, en, t, loc] = l.split('|');
    return [Number(no), { zh, en, type: t === 'C' ? 'commercial' : 'residential', loc: (loc || '').trim() }];
  }),
);
const inv = JSON.parse(fs.readFileSync(path.join(PRIV, 'renders-inventory.json'), 'utf8'));
const invKey = new Map(inv.map((p) => [`${parseInt(p.year)}|${p.project}`, p]));

// ---- 選照片 ----
const DATE_RE = /^(\d{4})[.\-_](\d{1,2})[.\-_](\d{1,2})/;
// 不收的資料夾／檔名：舊版、未採用、現況照片、平面配置、貼圖材質、壓縮檔
const BAD_DIR = /(^|[\\/])([^\\/]*(舊|未採用|現況|照片|貼圖|壁貼|對比|方位|平面|配置|原始|OLD|old)[^\\/]*)[\\/]/;
const BAD_FILE = /(平面|配置|方位|壓縮|現況|貼圖)/;
const natural = (a, b) => a.localeCompare(b, 'zh-Hant', { numeric: true });

function pickPhotos(p) {
  let imgs = p.imgs.filter((i) => !BAD_DIR.test(i.rel) && !BAD_FILE.test(path.basename(i.rel)));
  if (!imgs.length) imgs = p.imgs.slice(); // 全被排除就退回全部
  // 有「最終版／FINAL」資料夾就只用那些
  const fin = imgs.filter((i) => /最終|FINAL/i.test(path.dirname(i.rel)));
  if (fin.length) imgs = fin;
  // 去除重複（同一張圖放在多個資料夾：檔案大小相同）；BMP 未壓縮，同尺寸的檔案大小都一樣，不能用大小判斷
  const seen = new Set();
  imgs = imgs.filter((i) => {
    if (/\.bmp$/i.test(i.rel)) return true;
    return seen.has(i.size) ? false : (seen.add(i.size), true);
  });
  return imgs.sort((a, b) => natural(a.rel, b.rel));
}

function dateOf(imgs, roc) {
  let best = '';
  for (const i of imgs) {
    for (const seg of i.rel.split(/[\\/]/)) {
      const m = seg.match(DATE_RE);
      if (m) {
        const d = `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`;
        const y = Number(m[1]);
        if (y >= 2000 && y <= 2100 && d > best) best = d;
      }
    }
  }
  return best || String(roc + 1911);
}

const kebab = (s) =>
  s.normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

// ---- 決定每個案子的 slug（同名同年加 -2、-3）----
// 手動建立的作品（不是這支腳本產生的），網址不能重複
const used = new Set(['residential-lobby', 'sales-gallery', 'meilun-star-phase-i-2026']);
const jobs = [];
for (const it of list) {
  if (SKIP.has(it.no)) continue;
  const n = names.get(it.no);
  const p = invKey.get(`${it.roc}|${it.folder}`);
  if (!n || !p || !p.nImg) {
    console.warn('略過（沒有名稱或圖片）', it.no, it.roc);
    continue;
  }
  const imgs = pickPhotos(p);
  const date = dateOf(imgs, it.roc);
  const base = `${kebab(n.en)}-${date.slice(0, 4)}`;
  let slug = base;
  for (let k = 2; used.has(slug); k++) slug = `${base}-${k}`;
  used.add(slug);
  jobs.push({ ...it, ...n, imgs, date, slug, dir: path.join(SRC, `${it.roc}年度`, it.folder) });
}

// ---- 處理 ----
const locationOf = (loc) => (loc === '!' ? '花蓮' : loc.replace('!', '') || '花蓮市');

/** 每張照片的裁切設定（不讀圖，只用 OCR 記錄的尺寸就能算出裁切範圍） */
function planJob(j) {
  const base = zonesForRocYear(j.roc);
  // 同一資料夾、同尺寸的圖通常是同一批輸出，浮水印位置相同 → 共用 OCR 找到的位置
  const shared = new Map();
  for (const im of j.imgs) {
    const o = ocr[cacheKey(path.join(j.dir, im.rel), im.size)];
    if (!o || !o.r.length) continue;
    const g = `${path.dirname(im.rel)}|${o.W}x${o.H}`;
    shared.set(g, [...(shared.get(g) || []), ...o.r.map((r) => expand(r, o.W, o.H))]);
  }
  return j.imgs.map((im) => {
    const file = path.join(j.dir, im.rel);
    const fix = fixes[`${j.no}|${im.rel}`] || {};
    const o = ocr[cacheKey(file, im.size)];
    const own = o ? o.r.map((r) => expand(r, o.W, o.H)) : [];
    const group = o ? shared.get(`${path.dirname(im.rel)}|${o.W}x${o.H}`) || [] : [];
    const zones = [...base, ...(fix.avoid || []).map(([x0, y0, x1, y1]) => ({ x: x0, y: y0, w: x1 - x0, h: y1 - y0 }))];
    // 先用同批共用的位置；裁得太小就只用這張自己的；再不行就只避開固定區域
    const tries = [{ rects: group, min: 0.6 }, { rects: own, min: 0.45 }];
    return { im, file, o, drop: !!fix.drop, opts: { zones, tries } };
  });
}

async function runJob(j) {
  const outDir = path.join(PUBLIC_WORKS, j.slug);
  const jsonFile = path.join(CONTENT, `${j.slug}.json`);
  if (META) {
    if (!fs.existsSync(jsonFile)) return 'missing';
    const d = JSON.parse(fs.readFileSync(jsonFile, 'utf8'));
    Object.assign(d, { en: j.en, zh: j.zh, type: j.type, location: locationOf(j.loc) });
    fs.writeFileSync(jsonFile, JSON.stringify(d, null, 2) + '\n');
    return 'meta';
  }
  if (MAP) {
    const out = {};
    let k = 0;
    for (const p of planJob(j)) {
      if (p.drop || !p.o || !p.o.W) continue;
      const box = chooseBox(p.o.W, p.o.H, p.opts);
      if (box.width < 320) continue;
      out[String(++k).padStart(2, '0')] = { no: j.no, rel: p.im.rel, W: p.o.W, H: p.o.H, box };
    }
    sources[j.slug] = out;
    return 'map';
  }
  if (!FORCE && fs.existsSync(jsonFile)) return 'skip';
  fs.rmSync(outDir, { recursive: true, force: true });
  const photos = [];
  let k = 0;
  for (const p of planJob(j)) {
    if (p.drop) continue;
    const id = String(k + 1).padStart(2, '0');
    try {
      const r = await processSource(p.file, p.opts, outDir, id);
      if (r.s < 320) {
        // 太小的圖（縮圖、圖示）不收
        for (const s of ['l', 'm', 't']) fs.rmSync(path.join(outDir, `${id}-${s}.webp`), { force: true });
        continue;
      }
      photos.push({ file: id, s: r.s });
      k++;
    } catch (e) {
      console.warn(`  ! ${j.no} ${p.im.rel}: ${e.message}`);
    }
  }
  if (!photos.length) {
    fs.rmSync(jsonFile, { force: true });
    return 'empty';
  }
  const data = {
    draft: false,
    en: j.en,
    zh: j.zh,
    date: j.date,
    type: j.type,
    location: locationOf(j.loc),
    yearLabel: j.date.slice(0, 4),
    yearField: 'Year',
    rendering: true,
    photos,
  };
  fs.writeFileSync(jsonFile, JSON.stringify(data, null, 2) + '\n');
  return photos.length;
}

const todo = ONLY ? jobs.filter((j) => ONLY.has(j.no)) : jobs;
const sources = {};
const pending = META || MAP ? [] : FORCE ? todo : todo.filter((j) => !fs.existsSync(path.join(CONTENT, `${j.slug}.json`)));
// 先用 OCR 找出舊浮水印（結果會存起來，下次不用重跑）
const ocr = await ocrAll(pending.flatMap((j) => j.imgs.map((im) => ({ file: path.join(j.dir, im.rel), size: im.size }))));
console.log(`共 ${todo.length} 案，${todo.reduce((a, j) => a + j.imgs.length, 0)} 張；${JOBS} 個同時處理`);
let done = 0;
const t0 = Date.now();
async function worker() {
  while (todo.length) {
    const j = todo.shift();
    const r = await runJob(j);
    done++;
    const min = ((Date.now() - t0) / 60000).toFixed(1);
    console.log(`[${done}] ${j.no} ${j.slug} → ${r}  (${min} 分)`);
  }
}
await Promise.all(Array.from({ length: JOBS }, worker));
if (MAP) fs.writeFileSync(path.join(PRIV, 'photo-sources.json'), JSON.stringify(sources));
console.log('完成');
