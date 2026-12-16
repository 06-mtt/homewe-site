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
 * 取不碰到任何避開區域的最大正方形（邊長至少短邊的 35%）。
 * 同樣大小有多個位置時：有 score（畫面重點）就取重點最多的位置（稍微偏好中央），沒有就取最靠近中央的。
 * rects 為像素座標 { x, y, w, h }；bounds 是可用範圍（去掉純色邊框後的內容範圍）。找不到就回傳 null。
 */
export function cropBox(W, H, rects = [], { bounds = null, score = null } = {}) {
  const B = bounds || { x0: 0, y0: 0, x1: W, y1: H };
  const BW = B.x1 - B.x0;
  const BH = B.y1 - B.y0;
  const S = Math.min(BW, BH);
  const hit = (x, y, s) => rects.some((r) => x < r.x + r.w && x + s > r.x && y < r.y + r.h && y + s > r.y);
  const cx = B.x0 + BW / 2;
  const cy = B.y0 + BH / 2;
  for (let s = S; s >= Math.floor(S * 0.35); s = Math.floor(s * 0.97)) {
    const step = Math.max(1, Math.floor(s / 60));
    const xs = [];
    for (let x = B.x0; x <= B.x1 - s; x += step) xs.push(x);
    xs.push(B.x1 - s, B.x0 + Math.floor((BW - s) / 2));
    const ys = [];
    for (let y = B.y0; y <= B.y1 - s; y += step) ys.push(y);
    ys.push(B.y1 - s, B.y0 + Math.floor((BH - s) / 2));
    // 中央偏好的距離基準：正方形能移動的最大距離
    const maxD = Math.hypot(Math.max(1, (BW - s) / 2), Math.max(1, (BH - s) / 2));
    let best = null;
    for (const y of ys)
      for (const x of xs) {
        if (hit(x, y, s)) continue;
        const d = Math.hypot(x + s / 2 - cx, y + s / 2 - cy);
        // 分數越大越好：畫面重點 ×（離中央越遠扣越多，最多扣 30%）；沒有 score 時只看距離
        const v = score ? score(x, y, s) * (1 - 0.3 * Math.min(1, d / maxD)) : -d;
        if (!best || v > best.v) best = { v, left: x, top: y };
      }
    if (best) return { left: best.left, top: best.top, width: s, height: s };
  }
  return null;
}

/**
 * 找出原圖四周的純白／純黑邊框（整列或整欄幾乎同一個顏色），回傳去掉邊框後的內容範圍 { x0, y0, x1, y1 }。
 * 白：平均亮度 > 244 且標準差 < 4；黑：平均亮度 < 12 且標準差 < 4。只取樣中間 80%，避免角落的舊浮水印干擾。
 */
export function contentRect(data, W, H) {
  const step = Math.max(1, Math.floor(Math.max(W, H) / 1200));
  const lum = (x, y) => {
    const i = (y * W + x) * 3;
    return (data[i] * 299 + data[i + 1] * 587 + data[i + 2] * 114) / 1000;
  };
  const stat = (get, n) => {
    let s = 0, q = 0, k = 0;
    for (let t = Math.floor(n * 0.1); t < Math.ceil(n * 0.9); t += step) {
      const v = get(t);
      s += v; q += v * v; k++;
    }
    const m = s / k;
    const sd = Math.sqrt(Math.max(0, q / k - m * m));
    return sd < 4 && m > 244 ? 'w' : sd < 4 && m < 12 ? 'k' : '';
  };
  const row = (y) => stat((x) => lum(x, y), W);
  const col = (x) => stat((y) => lum(x, y), H);
  // 從邊緣往內數同一種純色帶；最多去掉該方向的 30%
  const run = (kind, n) => {
    const k0 = kind(0);
    if (!k0) return 0;
    let i = 0;
    while (i < n * 0.3 && kind(i) === k0) i++;
    return i;
  };
  const top = run((i) => row(i), H);
  const bottom = run((i) => row(H - 1 - i), H);
  const left = run((i) => col(i), W);
  const right = run((i) => col(W - 1 - i), W);
  // 邊框和畫面交界常有一兩列漸層，有邊框時多去掉 0.3%
  const pad = (n, len) => (n > 0 ? n + Math.ceil(len * 0.003) : 0);
  return { x0: pad(left, W), y0: pad(top, H), x1: W - pad(right, W), y1: H - pad(bottom, H), bands: { top, bottom, left, right } };
}

/**
 * 畫面重點地圖：把原圖縮小後算亮度梯度（輪廓、家具、材質）加上一點彩度，用積分圖快速算任一正方形的平均值。
 * 回傳 score(left, top, size)（原圖像素座標），和 edgeDensity(box)（梯度明顯的像素比例，判斷畫面是否太空）。
 */
export async function interestMap(data, W, H) {
  const k = Math.min(1, 320 / Math.max(W, H));
  const sw = Math.max(8, Math.round(W * k));
  const sh = Math.max(8, Math.round(H * k));
  const { data: px } = await sharp(data, { raw: { width: W, height: H, channels: 3 } }).resize(sw, sh, { kernel: 'cubic' }).raw().toBuffer({ resolveWithObject: true });
  const L = new Float32Array(sw * sh);
  const sat = new Float32Array(sw * sh);
  for (let i = 0; i < sw * sh; i++) {
    const r = px[i * 3], g = px[i * 3 + 1], b = px[i * 3 + 2];
    L[i] = (r * 299 + g * 587 + b * 114) / 1000;
    sat[i] = Math.max(r, g, b) - Math.min(r, g, b);
  }
  const val = new Float32Array(sw * sh);
  const edge = new Uint8Array(sw * sh);
  for (let y = 1; y < sh - 1; y++)
    for (let x = 1; x < sw - 1; x++) {
      const i = y * sw + x;
      const gx = L[i + 1] - L[i - 1];
      const gy = L[i + sw] - L[i - sw];
      const g = Math.hypot(gx, gy);
      val[i] = g + 0.25 * sat[i];
      edge[i] = g > 12 ? 1 : 0;
    }
  const integral = (arr) => {
    const I = new Float64Array((sw + 1) * (sh + 1));
    for (let y = 0; y < sh; y++) {
      let rs = 0;
      for (let x = 0; x < sw; x++) {
        rs += arr[y * sw + x];
        I[(y + 1) * (sw + 1) + x + 1] = I[y * (sw + 1) + x + 1] + rs;
      }
    }
    return I;
  };
  const IV = integral(val);
  const IE = integral(edge);
  const sum = (I, x0, y0, x1, y1) => {
    const X0 = Math.max(0, Math.min(sw, Math.floor(x0 * k)));
    const Y0 = Math.max(0, Math.min(sh, Math.floor(y0 * k)));
    const X1 = Math.max(X0 + 1, Math.min(sw, Math.ceil(x1 * k)));
    const Y1 = Math.max(Y0 + 1, Math.min(sh, Math.ceil(y1 * k)));
    const a = (X1 - X0) * (Y1 - Y0);
    return (I[Y1 * (sw + 1) + X1] - I[Y0 * (sw + 1) + X1] - I[Y1 * (sw + 1) + X0] + I[Y0 * (sw + 1) + X0]) / a;
  };
  return {
    score: (x, y, s) => sum(IV, x, y, x + s, y + s),
    // 不含下方 14%（新浮水印的位置）
    edgeDensity: (b) => sum(IE, b.left, b.top, b.left + b.width, b.top + Math.round(b.height * 0.86)),
  };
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
 * 整張圖放進正方形（給直式建築外觀這類「裁成正方形會切掉屋頂或一樓」的圖用）：
 * 短邊兩側用該列（欄）邊緣的平均色延伸、再柔化，交界處用漸層融合，看起來像背景自然延伸。
 * 只用在原圖角落沒有舊浮水印的圖（整張都會露出來）。回傳正方形 RGB buffer 與邊長。
 */
export async function containSquare(data, W, H) {
  const s = Math.max(W, H);
  const padL = Math.floor((s - W) / 2);
  const padT = Math.floor((s - H) / 2);
  const tall = W < H;
  const dim = tall ? W : H; // 要延伸的那一邊的長度
  const inset = Math.max(1, Math.round(dim * 0.004)); // 最外圈常有一兩列暗邊，跳過
  const strip = Math.max(2, Math.round(dim * 0.01));
  const n = tall ? H : W;
  const edge = (far) => {
    const c = new Float32Array(n * 3);
    for (let t = 0; t < n; t++) {
      let r = 0, g = 0, b = 0;
      for (let u = inset; u < inset + strip; u++) {
        const a = far ? dim - 1 - u : u;
        const o = tall ? (t * W + a) * 3 : (a * W + t) * 3;
        r += data[o]; g += data[o + 1]; b += data[o + 2];
      }
      c[t * 3] = r / strip; c[t * 3 + 1] = g / strip; c[t * 3 + 2] = b / strip;
    }
    return c;
  };
  const A = edge(false);
  const B = edge(true);
  const canvas = Buffer.alloc(s * s * 3);
  for (let y = 0; y < s; y++)
    for (let x = 0; x < s; x++) {
      // 正方形上每一點對應到原圖的哪一列（欄），在圖的哪一側
      const t = tall ? Math.min(H - 1, Math.max(0, y - padT)) : Math.min(W - 1, Math.max(0, x - padL));
      const before = tall ? x < padL + W / 2 : y < padT + H / 2;
      const c = before ? A : B;
      const o = (y * s + x) * 3;
      canvas[o] = c[t * 3]; canvas[o + 1] = c[t * 3 + 1]; canvas[o + 2] = c[t * 3 + 2];
    }
  const bg = await sharp(canvas, { raw: { width: s, height: s, channels: 3 } }).blur(Math.max(3, s / 60)).raw().toBuffer();
  // 原圖加上漸層透明邊（只在延伸的兩側），疊在背景上
  const feather = Math.max(2, Math.round(dim * 0.025));
  const rgba = Buffer.alloc(W * H * 4);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      const d = tall ? Math.min(x, W - 1 - x) : Math.min(y, H - 1 - y);
      rgba[i * 4] = data[i * 3]; rgba[i * 4 + 1] = data[i * 3 + 1]; rgba[i * 4 + 2] = data[i * 3 + 2];
      rgba[i * 4 + 3] = d >= feather ? 255 : Math.round((255 * d) / feather);
    }
  const out = await sharp(bg, { raw: { width: s, height: s, channels: 3 } })
    .composite([{ input: rgba, raw: { width: W, height: H, channels: 4 }, left: padL, top: padT }])
    .removeAlpha()
    .raw()
    .toBuffer();
  return { data: out, s };
}

/**
 * 原始照片 → 去掉純色邊框 → 找畫面重點裁成 1:1（避開舊浮水印）→ 新浮水印 → 三種尺寸
 * zones：比例區域（依年度固定避開）；tries：依序嘗試的像素區域組，裁出的邊長達到 min × 短邊就採用
 * box：直接指定裁切範圍（沿用舊的裁切時用）
 * fit：'contain' = 不裁切，整張放進正方形（見 containSquare）
 * 回傳 { W, H, s, box, bands（去掉的邊框像素）, edge（畫面內容量 0–1）, crop（未加浮水印的正方形 RGB，給自動檢查用） }
 */
export async function processSource(file, opts, dir, id, { watermark = true, box: fixedBox = null, fit = 'crop' } = {}) {
  const img = await loadImage(file);
  const W = img.width;
  const H = img.height;
  const cr = contentRect(img.data, W, H);
  const im = await interestMap(img.data, W, H);
  let box;
  let crop;
  if (fit === 'contain') {
    const sq = await containSquare(img.data, W, H);
    box = { left: 0, top: 0, width: sq.s, height: sq.s };
    crop = sq.data;
  } else {
    box = fixedBox || chooseBox(W, H, { ...opts, bounds: cr, score: im.score });
    crop = await sharp(img.data, { raw: { width: W, height: H, channels: 3 } }).extract(box).raw().toBuffer();
  }
  let pipe = sharp(crop, { raw: { width: box.width, height: box.height, channels: 3 } });
  if (watermark) pipe = pipe.composite([await watermarkFor(box.width)]);
  const { data } = await pipe.removeAlpha().raw().toBuffer({ resolveWithObject: true });
  await writeSizes(data, box.width, dir, id);
  return { W, H, s: box.width, box, bands: cr.bands, edge: im.edgeDensity(box), crop };
}

/** 依 zones（比例）與 tries（像素區域組，依序嘗試）決定裁切範圍；bounds 為內容範圍、score 為畫面重點 */
export function chooseBox(W, H, { zones = [], tries = [], bounds = null, score = null }) {
  const B = bounds || { x0: 0, y0: 0, x1: W, y1: H };
  const S = Math.min(B.x1 - B.x0, B.y1 - B.y0);
  const z = zones.map((q) => ({ x: q.x * W, y: q.y * H, w: q.w * W, h: q.h * H }));
  for (const t of tries) {
    const b = cropBox(W, H, [...z, ...t.rects], { bounds: B, score });
    if (b && b.width >= t.min * S) return b;
  }
  // 只避開固定區域；連這樣都放不下就取內容範圍正中央
  return (
    cropBox(W, H, z, { bounds: B, score }) || {
      left: B.x0 + Math.floor((B.x1 - B.x0 - S) / 2),
      top: B.y0 + Math.floor((B.y1 - B.y0 - S) / 2),
      width: S,
      height: S,
    }
  );
}
