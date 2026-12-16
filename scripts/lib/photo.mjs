// 作品照片處理共用函式：讀圖（含 BMP）、避開舊浮水印的 1:1 裁切、加新浮水印、輸出網頁尺寸
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
export const LOGO = path.join(ROOT, 'brand', 'homewe-lockup-original.png');
export const PUBLIC_WORKS = path.join(ROOT, 'public', 'works');

// 網頁輸出尺寸：l = 放大檢視／大螢幕主圖、m = 主圖／卡片、t = 縮圖
export const SIZES = { l: 1600, m: 800, t: 160 };
const QUALITY = { l: 78, m: 78, t: 70 };
/** 正方形邊長超過這個值才產生 l 尺寸（網站模板用同一個門檻） */
export const HAS_L = 920;

/**
 * 舊浮水印常出現的區域（依民國年度），回傳要避開的矩形（以比例表示 0–1）。
 *  97–107 年：「宏暐設計＋日期」文字、空間名稱標籤，左中右都有，但多半在下方 28% 內
 *  108 年以後：右下角「(空間名稱) 日期＋logo」
 * 位置不在這些區域的舊浮水印，由 OCR（scripts/ocr.ps1）找出來另外避開。
 */
export function zonesForRocYear(roc) {
  if (roc <= 107) return [{ x: 0, y: 0.72, w: 1, h: 0.28 }];
  return [{ x: 0.74, y: 0.86, w: 0.26, h: 0.14 }];
}

/**
 * 取不碰到任何避開區域的最大正方形（邊長至少短邊的 35%），同樣大小時取最靠近中央的。
 * rects 為像素座標 { x, y, w, h }。找不到就回傳 null。
 */
export function cropBox(W, H, rects = []) {
  const S = Math.min(W, H);
  const hit = (x, y, s) => rects.some((r) => x < r.x + r.w && x + s > r.x && y < r.y + r.h && y + s > r.y);
  const cx = W / 2;
  const cy = H / 2;
  for (let s = S; s >= Math.floor(S * 0.35); s = Math.floor(s * 0.97)) {
    const step = Math.max(1, Math.floor(s / 60));
    const xs = [];
    for (let x = 0; x <= W - s; x += step) xs.push(x);
    xs.push(W - s, Math.floor((W - s) / 2));
    const ys = [];
    for (let y = 0; y <= H - s; y += step) ys.push(y);
    ys.push(H - s, Math.floor((H - s) / 2));
    let best = null;
    for (const y of ys)
      for (const x of xs) {
        if (hit(x, y, s)) continue;
        const d = (x + s / 2 - cx) ** 2 + (y + s / 2 - cy) ** 2;
        if (!best || d < best.d) best = { d, left: x, top: y, width: s, height: s };
      }
    if (best) return { left: best.left, top: best.top, width: s, height: s };
  }
  return null;
}

// ---- 讀圖：sharp 不支援 BMP，這裡自己解 24/32 位元未壓縮 BMP ----
function decodeBmp(buf) {
  if (buf.toString('ascii', 0, 2) !== 'BM') throw new Error('不是 BMP');
  const off = buf.readUInt32LE(10);
  const w = buf.readInt32LE(18);
  let h = buf.readInt32LE(22);
  const bpp = buf.readUInt16LE(28);
  const comp = buf.readUInt32LE(30);
  if (!((bpp === 24 || bpp === 32) && (comp === 0 || comp === 3))) throw new Error(`不支援的 BMP 格式（${bpp} bit，壓縮 ${comp}）`);
  const topDown = h < 0;
  h = Math.abs(h);
  const bytes = bpp / 8;
  const stride = Math.ceil((w * bytes) / 4) * 4;
  const out = Buffer.alloc(w * h * 3);
  for (let y = 0; y < h; y++) {
    const row = off + (topDown ? y : h - 1 - y) * stride;
    for (let x = 0; x < w; x++) {
      const i = row + x * bytes;
      const o = (y * w + x) * 3;
      out[o] = buf[i + 2];
      out[o + 1] = buf[i + 1];
      out[o + 2] = buf[i];
    }
  }
  return sharp(out, { raw: { width: w, height: h, channels: 3 } });
}

/** 回傳已轉正、扁平化（白底）的 RGB 圖 buffer 與尺寸 */
export async function loadImage(file) {
  let img;
  if (/\.bmp$/i.test(file)) img = decodeBmp(fs.readFileSync(file));
  else img = sharp(fs.readFileSync(file), { failOn: 'none' }).rotate();
  const { data, info } = await img.flatten({ background: '#ffffff' }).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  return { data, width: info.width, height: info.height };
}

const logoCache = new Map();
/** 新浮水印：寬 20%、水平置中、底邊距 3%、透明度 50% */
export async function watermarkFor(s) {
  if (logoCache.has(s)) return logoCache.get(s);
  const lw = Math.round(s * 0.2);
  const meta = await sharp(LOGO).metadata();
  const lh = Math.round((lw * meta.height) / meta.width);
  // 在原尺寸把 alpha 乘 0.5（未預乘的資料），再縮放，與 Pillow 參考實作一致
  const { data, info } = await sharp(LOGO).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  for (let i = 3; i < data.length; i += 4) data[i] = data[i] >> 1;
  const input = await sharp(data, { raw: { width: info.width, height: info.height, channels: 4 } }).resize(lw, lh, { kernel: 'lanczos3' }).png().toBuffer();
  const wm = { input, left: Math.floor((s - lw) / 2), top: s - lh - Math.round(s * 0.03) };
  logoCache.set(s, wm);
  return wm;
}

/** 輸出三種網頁尺寸到 dir/<id>-{l,m,t}.webp，回傳正方形邊長 */
export async function writeSizes(squareRgb, s, dir, id) {
  fs.mkdirSync(dir, { recursive: true });
  const base = sharp(squareRgb, { raw: { width: s, height: s, channels: 3 } });
  const buf = await base.png({ compressionLevel: 0 }).toBuffer();
  for (const [k, max] of Object.entries(SIZES)) {
    if (k === 'l' && s <= HAS_L) continue; // 原圖不夠大就不另做大圖，網站改用 m
    const w = Math.min(max, s);
    await sharp(buf).resize(w, w, { kernel: 'lanczos3' }).webp({ quality: QUALITY[k], effort: 5 }).toFile(path.join(dir, `${id}-${k}.webp`));
  }
  return s;
}

/**
 * 原始照片 → 裁切 → 新浮水印 → 三種尺寸
 * zones：比例區域（依年度固定避開）；tries：依序嘗試的像素區域組，裁出的邊長達到 min × 短邊就採用
 */
export async function processSource(file, opts, dir, id, { watermark = true } = {}) {
  const img = await loadImage(file);
  const W = img.width;
  const H = img.height;
  const box = chooseBox(W, H, opts);
  let pipe = sharp(img.data, { raw: { width: W, height: H, channels: 3 } }).extract(box);
  if (watermark) pipe = pipe.composite([await watermarkFor(box.width)]);
  const { data } = await pipe.removeAlpha().raw().toBuffer({ resolveWithObject: true });
  await writeSizes(data, box.width, dir, id);
  return { W, H, s: box.width, box };
}

/** 依 zones（比例）與 tries（像素區域組，依序嘗試）決定裁切範圍 */
export function chooseBox(W, H, { zones = [], tries = [] }) {
  const S = Math.min(W, H);
  const z = zones.map((q) => ({ x: q.x * W, y: q.y * H, w: q.w * W, h: q.h * H }));
  for (const t of tries) {
    const b = cropBox(W, H, [...z, ...t.rects]);
    if (b && b.width >= t.min * S) return b;
  }
  // 只避開固定區域；連這樣都放不下就取正中央
  return cropBox(W, H, z) || { left: Math.floor((W - S) / 2), top: Math.floor((H - S) / 2), width: S, height: S };
}
