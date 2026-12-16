// 用 Windows OCR 找出照片上「宏暐設計＋日期」舊浮水印的位置（結果存在 private/ocr-cache.json）
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { loadImage } from './photo.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const CACHE = path.join(ROOT, 'private', 'ocr-cache.json');
const TMP = path.join(ROOT, 'work-check', 'ocrtmp');
const PS1 = path.join(ROOT, 'scripts', 'ocr.ps1');

// 同一張圖做三種版本給 OCR：灰階、反相、局部對比加強後反相（白字壓在淺色牆上時比較認得出來）
const VARIANTS = {
  g: (p) => p,
  n: (p) => p.negate(),
  c: (p) => p.clahe({ width: 48, height: 48, maxSlope: 12 }).negate(),
};

/** OCR 的文字行是不是舊浮水印：含 4 個以上數字（日期）或「宏暐設計」的字 */
function isMark(t) {
  const digits = (t.match(/\d/g) || []).length;
  return digits >= 4 || /[宏暐設計]/.test(t);
}

/** 把偵測到的文字框放大（OCR 常只認出一部分，例如只有日期） */
export function expand(r, W, H) {
  // 完整的「宏暐設計 2015.08.20」約為字高的 10 倍寬；認出的部分越短，兩側補越多
  const px = Math.max(r.h, r.h * 10 - r.w);
  const py = r.h * 0.8;
  const x = Math.max(0, r.x - px);
  const y = Math.max(0, r.y - py);
  return { x, y, w: Math.min(W, r.x + r.w + px) - x, h: Math.min(H, r.y + r.h + py) - y };
}

export const loadCache = () => (fs.existsSync(CACHE) ? JSON.parse(fs.readFileSync(CACHE, 'utf8')) : {});
const saveCache = (c) => fs.writeFileSync(CACHE, JSON.stringify(c));
export const cacheKey = (file, size) => `${file}|${size}`;

async function pool(items, n, fn) {
  const q = items.slice();
  await Promise.all(Array.from({ length: n }, async () => { while (q.length) await fn(q.shift()); }));
}

/** files: [{ file, size }]；回傳 cache（key → { W, H, r: 要避開的像素矩形陣列 }） */
export async function ocrAll(files, { batch = 120, log = console.log } = {}) {
  const cache = loadCache();
  const todo = files.filter((f) => !(cacheKey(f.file, f.size) in cache));
  log(`OCR：${todo.length} 張需要辨識（已有 ${files.length - todo.length} 張）`);
  const t0 = Date.now();
  for (let b = 0; b < todo.length; b += batch) {
    const part = todo.slice(b, b + batch);
    fs.rmSync(TMP, { recursive: true, force: true });
    fs.mkdirSync(TMP, { recursive: true });
    const meta = new Map(); // tmp png → { key, scale, W, H }
    const list = [];
    await pool(part.map((f, i) => ({ ...f, i })), 4, async (f) => {
      const key = cacheKey(f.file, f.size);
      try {
        const img = await loadImage(f.file);
        const scale = Math.max(1, Math.min(2, 2000 / img.width));
        const base = sharp(img.data, { raw: { width: img.width, height: img.height, channels: 3 } }).grayscale();
        const buf = await base.resize(Math.round(img.width * scale)).png({ compressionLevel: 1 }).toBuffer();
        for (const [v, fn] of Object.entries(VARIANTS)) {
          const out = path.join(TMP, `${f.i}${v}.png`);
          await fn(sharp(buf)).png({ compressionLevel: 1 }).toFile(out);
          meta.set(out, { key, scale, W: img.width, H: img.height });
          list.push(out);
        }
        cache[key] = { W: img.width, H: img.height, r: [] };
      } catch (e) {
        log(`  ! 讀不到 ${f.file}: ${e.message}`);
        cache[key] = { W: 0, H: 0, r: [] };
      }
    });
    const listFile = path.join(TMP, 'list.txt');
    const outFile = path.join(TMP, 'out.jsonl');
    fs.writeFileSync(listFile, list.join('\r\n'));
    const r = spawnSync('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', PS1, '-List', listFile, '-Out', outFile], { encoding: 'utf8' });
    if (r.status !== 0) throw new Error('OCR 失敗：' + (r.stderr || r.stdout));
    for (const line of fs.readFileSync(outFile, 'utf8').split(/\r?\n/)) {
      if (!line.trim()) continue;
      const o = JSON.parse(line.replace(/^﻿/, ''));
      const m = meta.get(o.file);
      if (!m) continue;
      for (const l of o.lines || []) {
        if (!isMark(l.t)) continue;
        const px = { x: l.x / m.scale, y: l.y / m.scale, w: l.w / m.scale, h: l.h / m.scale };
        cache[m.key].r.push(px); // 存原始框，使用時再用 expand() 放大
      }
    }
    saveCache(cache);
    const n = Math.min(b + batch, todo.length);
    log(`  OCR ${n}/${todo.length}（${((Date.now() - t0) / 60000).toFixed(1)} 分）`);
  }
  fs.rmSync(TMP, { recursive: true, force: true });
  return cache;
}
