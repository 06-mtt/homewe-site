#!/usr/bin/env node
/**
 * 宏暐設計官網：作品照片處理工具
 *
 * 用法（在 site 資料夾內執行）：
 *
 *   npm run work -- inspect <作品資料夾>
 *       先看照片：產生縮圖總覽與「右下角放大」檢查圖，確認有沒有舊浮水印，
 *       再決定要用哪一種裁切方式。輸出到 work-check/。
 *
 *   npm run work -- add <作品資料夾> --slug <英文網址名> [--crop center|avoid-watermark] [--date YYYY-MM]
 *       裁成 1:1、避開舊浮水印、加上新浮水印，存到 src/works-photos/<slug>/，
 *       並建立（或更新照片清單）src/content/works/<slug>.json。
 *       新作品預設 draft: true，補完資料、把 draft 改成 false 後才會出現在網站上。
 *
 *   npm run work -- overview <slug>
 *       把已處理好的照片排成一張縮圖總覽（work-check/<slug>-overview.jpg），方便檢查裁切。
 *
 * 作品資料夾格式：NNN-案名/YYYY.MM.DD/01.jpg、02.png…
 * 可以給 NNN-案名（會自動找最新的日期資料夾），也可以直接給日期資料夾。
 *
 * 裁切方式：
 *   center           置中取最大正方形（原圖沒有舊浮水印時用）。
 *   avoid-watermark  原圖右下角有「日期印＋小 logo」時用（美崙之星的規則）：
 *                    橫圖取置中整高正方形；方圖取頂端對齊、邊長 94% 高度、水平置中；直圖置中。
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const LOGO = path.join(ROOT, 'brand', 'homewe-lockup-original.png');
const PHOTO_DIR = path.join(ROOT, 'src', 'works-photos');
const DATA_DIR = path.join(ROOT, 'src', 'content', 'works');
const CHECK_DIR = path.join(ROOT, 'work-check');

const IMG_RE = /\.(jpe?g|png|webp|tiff?)$/i;
const DATE_RE = /^(\d{4})[.\-_](\d{1,2})[.\-_](\d{1,2})$/;

// ---------- 小工具 ----------
const natural = (a, b) => a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' });

function parseArgs(argv) {
  const out = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith('--')) {
      const k = a.slice(2);
      const v = argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[++i] : true;
      out[k] = v;
    } else out._.push(a);
  }
  return out;
}

function listImages(dir) {
  return fs.readdirSync(dir).filter((f) => IMG_RE.test(f) && !f.startsWith('_')).sort(natural);
}

/** 找出照片所在資料夾、排序日期、案名 */
function resolveSource(input) {
  const abs = path.resolve(input);
  if (!fs.existsSync(abs)) throw new Error('找不到資料夾：' + abs);
  let photoDir = abs;
  if (listImages(abs).length === 0) {
    const dated = fs
      .readdirSync(abs, { withFileTypes: true })
      .filter((d) => d.isDirectory() && DATE_RE.test(d.name))
      .map((d) => d.name)
      .sort(natural);
    if (!dated.length) throw new Error('資料夾裡沒有照片，也沒有 YYYY.MM.DD 日期資料夾：' + abs);
    if (dated.length > 1) console.log('有多個日期資料夾，使用最新的：' + dated[dated.length - 1] + '（全部：' + dated.join('、') + '）');
    photoDir = path.join(abs, dated[dated.length - 1]);
  }
  const m = path.basename(photoDir).match(DATE_RE);
  const date = m ? `${m[1]}-${m[2].padStart(2, '0')}` : null;
  const projectFolder = m ? path.basename(path.dirname(photoDir)) : path.basename(photoDir);
  const pm = projectFolder.match(/^(\d+)[-_ ]?(.*)$/);
  const zh = pm ? pm[2].trim() : projectFolder;
  return { photoDir, date, zh, files: listImages(photoDir) };
}

/** 依裁切方式算出正方形範圍 */
function cropBox(W, H, mode) {
  if (W > H) {
    const s = H;
    return { left: Math.floor((W - s) / 2), top: 0, width: s, height: s };
  }
  if (W === H) {
    if (mode === 'avoid-watermark') {
      const s = Math.floor(H * 0.94);
      return { left: Math.floor((W - s) / 2), top: 0, width: s, height: s };
    }
    return { left: 0, top: 0, width: W, height: H };
  }
  const s = W;
  return { left: 0, top: Math.floor((H - s) / 2), width: s, height: s };
}

/** 依邊長產生 50% 透明度的新浮水印（寬 20%） */
async function watermarkFor(s) {
  const lw = Math.round(s * 0.2);
  const meta = await sharp(LOGO).metadata();
  const lh = Math.round((lw * meta.height) / meta.width);
  // 先在原尺寸把 alpha 乘 0.5（未預乘的資料），再縮放，與 Pillow 參考實作一致
  const { data, info } = await sharp(LOGO).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  for (let i = 3; i < data.length; i += 4) data[i] = data[i] >> 1; // alpha × 0.5
  const input = await sharp(data, { raw: { width: info.width, height: info.height, channels: 4 } })
    .resize(lw, lh, { kernel: 'lanczos3' })
    .png()
    .toBuffer();
  return { input, left: Math.floor((s - lw) / 2), top: s - lh - Math.round(s * 0.03) };
}

async function processPhoto(src, dest, mode) {
  const img = sharp(src).rotate(); // 依 EXIF 轉正
  const { width: W, height: H } = await img.metadata();
  const box = cropBox(W, H, mode);
  const cropped = await sharp(src).rotate().extract(box).toBuffer();
  const wm = await watermarkFor(box.width);
  await sharp(cropped)
    .composite([wm])
    .flatten({ background: '#ffffff' })
    .jpeg({ quality: 90, mozjpeg: true })
    .toFile(dest);
  return { W, H, s: box.width };
}

/** 把一組圖排成縮圖總覽 */
async function contactSheet(items, dest, { cell = 240, cols = 6, label = true } = {}) {
  const pad = 8;
  const labelH = label ? 22 : 0;
  const rows = Math.ceil(items.length / cols);
  const W = cols * (cell + pad) + pad;
  const H = rows * (cell + labelH + pad) + pad;
  const comps = [];
  for (let i = 0; i < items.length; i++) {
    const it = items[i];
    const x = pad + (i % cols) * (cell + pad);
    const y = pad + Math.floor(i / cols) * (cell + labelH + pad);
    const buf = await sharp(it.buffer || it.path).resize(cell, cell, { fit: 'contain', background: '#2A2F31' }).toBuffer();
    comps.push({ input: buf, left: x, top: y });
    if (label) {
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${cell}" height="${labelH}"><text x="2" y="16" font-family="sans-serif" font-size="14" fill="#22272A">${escapeXml(it.label)}</text></svg>`;
      comps.push({ input: Buffer.from(svg), left: x, top: y + cell });
    }
  }
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  await sharp({ create: { width: W, height: H, channels: 3, background: '#E4E3DE' } }).composite(comps).jpeg({ quality: 85 }).toFile(dest);
}

const escapeXml = (s) => String(s).replace(/[<>&"']/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&apos;' })[c]);

// ---------- 指令 ----------
async function inspect(input) {
  const src = resolveSource(input);
  console.log(`照片資料夾：${src.photoDir}\n共 ${src.files.length} 張，日期：${src.date || '（資料夾名稱不是日期）'}`);
  const overview = [];
  const corners = [];
  const sizes = {};
  for (const f of src.files) {
    const p = path.join(src.photoDir, f);
    const { width: W, height: H } = await sharp(p).rotate().metadata();
    const kind = W > H ? '橫' : W === H ? '方' : '直';
    sizes[kind] = (sizes[kind] || 0) + 1;
    overview.push({ path: p, label: `${f}  ${W}×${H}` });
    // 右下角：右側 30% 寬、底部 12% 高
    const cw = Math.round(W * 0.3), ch = Math.round(H * 0.12);
    const buf = await sharp(p).rotate().extract({ left: W - cw, top: H - ch, width: cw, height: ch }).toBuffer();
    corners.push({ buffer: buf, label: `${f} 右下角` });
  }
  const base = path.basename(path.dirname(src.photoDir)) + '_' + path.basename(src.photoDir);
  const o = path.join(CHECK_DIR, `${base}-overview.jpg`);
  const c = path.join(CHECK_DIR, `${base}-corners.jpg`);
  await contactSheet(overview, o);
  await contactSheet(corners, c, { cell: 360, cols: 4 });
  console.log('比例：' + Object.entries(sizes).map(([k, v]) => `${k}圖 ${v} 張`).join('、'));
  console.log('縮圖總覽：' + o);
  console.log('右下角檢查：' + c);
  console.log('\n看完右下角：有舊浮水印 → --crop avoid-watermark；沒有 → --crop center（預設）。');
}

async function add(input, opts) {
  const src = resolveSource(input);
  const slug = opts.slug;
  if (!slug || slug === true || !/^[a-z0-9-]+$/.test(slug)) throw new Error('請用 --slug 指定英文網址名（小寫英數與連字號），例如 --slug meilun-star-8f-1');
  const mode = opts.crop === 'avoid-watermark' ? 'avoid-watermark' : 'center';
  const outDir = path.join(PHOTO_DIR, slug);
  fs.mkdirSync(outDir, { recursive: true });
  for (const old of listImages(outDir)) fs.unlinkSync(path.join(outDir, old));

  console.log(`處理 ${src.files.length} 張（裁切：${mode}）→ ${path.relative(ROOT, outDir)}`);
  const photos = [];
  for (const f of src.files) {
    const out = path.parse(f).name.replace(/[^0-9A-Za-z_-]/g, '') + '.jpg';
    const r = await processPhoto(path.join(src.photoDir, f), path.join(outDir, out), mode);
    photos.push({ file: out });
    console.log(`  ${f}  ${r.W}×${r.H} → ${out}  ${r.s}×${r.s}`);
  }

  fs.mkdirSync(DATA_DIR, { recursive: true });
  const jsonPath = path.join(DATA_DIR, `${slug}.json`);
  let data;
  if (fs.existsSync(jsonPath)) {
    data = JSON.parse(fs.readFileSync(jsonPath, 'utf8'));
    const oldAlt = new Map((data.photos || []).map((p) => [p.file, p.alt]));
    data.photos = photos.map((p) => (oldAlt.get(p.file) ? { file: p.file, alt: oldAlt.get(p.file) } : p));
    console.log('\n已更新照片清單：' + path.relative(ROOT, jsonPath));
  } else {
    data = {
      draft: true,
      en: '',
      zh: src.zh,
      date: opts.date && opts.date !== true ? opts.date : src.date || '',
      type: 'residential',
      typeLabel: '',
      location: '花蓮市',
      scope: '',
      yearLabel: (src.date || '').slice(0, 4),
      yearField: 'Year',
      rendering: true,
      photos,
    };
    fs.writeFileSync(jsonPath, JSON.stringify(data, null, 2) + '\n');
    console.log('\n已建立作品資料：' + path.relative(ROOT, jsonPath));
    console.log('請補上：en（英文名）、type（residential / commercial）、scope（範圍）、yearLabel、yearField（Year 或 Completed）；');
    console.log('確認 zh、date、location、rendering（是否為 3D 渲染圖）後，把 draft 改成 false 才會上線。');
  }
  fs.writeFileSync(jsonPath, JSON.stringify(data, null, 2) + '\n');
  await overview(slug);
}

async function overview(slug) {
  const dir = path.join(PHOTO_DIR, slug);
  if (!fs.existsSync(dir)) throw new Error('沒有這個作品的照片：' + dir);
  const items = listImages(dir).map((f) => ({ path: path.join(dir, f), label: f }));
  const dest = path.join(CHECK_DIR, `${slug}-overview.jpg`);
  await contactSheet(items, dest);
  console.log('裁切後縮圖總覽：' + dest);
}

const args = parseArgs(process.argv.slice(2));
const [cmd, target] = args._;
try {
  if (cmd === 'inspect' && target) await inspect(target);
  else if (cmd === 'add' && target) await add(target, args);
  else if (cmd === 'overview' && target) await overview(target);
  else {
    console.log(fs.readFileSync(fileURLToPath(import.meta.url), 'utf8').split('*/')[0]);
    process.exitCode = 1;
  }
} catch (e) {
  console.error('錯誤：' + e.message);
  process.exitCode = 1;
}
