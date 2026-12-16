// 匯入照片的自動檢查：白邊／黑邊、畫面太空、人臉、大段文字（招牌、螢幕畫面）
// 用在 scripts/import-renders.mjs 與 scripts/work.mjs；清單輸出到 work-check/，由使用者確認後才上線。
//   人臉與文字用 Windows 內建的偵測（scripts/check.ps1）。人臉偵測對掛畫裡的藝術人像只抓得到一部分，只是輔助，仍要用眼睛看過。
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
export const CHECK_DIR = path.join(ROOT, 'work-check');
const PS1 = path.join(ROOT, 'scripts', 'check.ps1');
const BIG = 2400; // 人臉／文字檢查用的尺寸（小字放大後比較認得出來）

/** 四邊純色帶（白／黑）與內容量；g 為 256×256 灰階 */
function measure(g, N = 256) {
  const stat = (get) => {
    let s = 0, q = 0;
    for (let t = 0; t < N; t++) { const v = get(t); s += v; q += v * v; }
    const m = s / N;
    const sd = Math.sqrt(Math.max(0, q / N - m * m));
    return sd < 4 && m > 244 ? 'w' : sd < 4 && m < 12 ? 'k' : '';
  };
  const row = (y) => stat((x) => g[y * N + x]);
  const col = (x) => stat((y) => g[Math.min(N - 1, Math.floor(y * 0.8)) * N + x]); // 左右只看上方 80%（下方是浮水印位置）
  const run = (kind) => { const k0 = kind(0); if (!k0) return ['', 0]; let i = 0; while (i < N / 2 && kind(i) === k0) i++; return [k0, i]; };
  const bands = { 上: run((i) => row(i)), 下: run((i) => row(N - 1 - i)), 左: run((i) => col(i)), 右: run((i) => col(N - 1 - i)) };
  let edge = 0, n = 0, flat = 0, nb = 0;
  const yMax = Math.floor(N * 0.86);
  for (let y = 1; y < yMax; y++)
    for (let x = 1; x < N; x++) {
      const v = g[y * N + x];
      if (Math.abs(v - g[y * N + x - 1]) + Math.abs(v - g[(y - 1) * N + x]) > 10) edge++;
      n++;
    }
  for (let by = 0; by + 16 <= yMax; by += 16)
    for (let bx = 0; bx + 16 <= N; bx += 16) {
      let s = 0, q = 0;
      for (let y = by; y < by + 16; y++) for (let x = bx; x < bx + 16; x++) { const v = g[y * N + x]; s += v; q += v * v; }
      const m = s / 256;
      if (Math.sqrt(Math.max(0, q / 256 - m * m)) < 2.5) flat++;
      nb++;
    }
  return { bands, edge: edge / n, flat: flat / nb };
}

/** 文字行是不是「有意義的字」：2 個以上中文字，或 4 個以上英數字，而且字高至少是邊長的 1.5% */
function meaningful(l, side) {
  const cjk = (l.t.match(/[一-鿿]/g) || []).length;
  const alnum = (l.t.match(/[A-Za-z0-9]/g) || []).length;
  return (cjk >= 2 || alnum >= 4) && l.h >= side * 0.015;
}

export class Checker {
  /** name：報告檔名（work-check/<name>-check.json / .jpg） */
  constructor(name) {
    this.name = name;
    this.items = [];
    this.tmp = path.join(CHECK_DIR, `checktmp-${name}`);
    fs.rmSync(this.tmp, { recursive: true, force: true });
    fs.mkdirSync(this.tmp, { recursive: true });
  }

  /** info：{ slug, file, … }；crop：裁好、還沒加浮水印的正方形 RGB；s：邊長 */
  async add(info, crop, s) {
    const base = sharp(crop, { raw: { width: s, height: s, channels: 3 } });
    const { data: g } = await base.clone().greyscale().resize(256, 256).raw().toBuffer({ resolveWithObject: true });
    const m = measure(g);
    const flags = [];
    for (const [side, [k, px]] of Object.entries(m.bands)) if (px >= 2) flags.push(`${side}側${k === 'w' ? '白' : '黑'}邊`);
    if (m.edge < 0.06 || m.flat > 0.6) flags.push('畫面太空');
    // 文字辨識用三種版本（原圖、反相、局部對比加強）：招牌字體、顏色不同，各自認得出來的不一樣
    const n = this.items.length;
    const big = base.clone().resize(BIG, BIG, { kernel: 'lanczos3' });
    const img = path.join(this.tmp, `${n}.jpg`);
    await big.clone().jpeg({ quality: 90 }).toFile(img);
    await big.clone().greyscale().negate().jpeg({ quality: 90 }).toFile(path.join(this.tmp, `${n}i.jpg`));
    await big.clone().greyscale().clahe({ width: 64, height: 64, maxSlope: 8 }).jpeg({ quality: 90 }).toFile(path.join(this.tmp, `${n}c.jpg`));
    this.items.push({ ...info, img, variants: [img, path.join(this.tmp, `${n}i.jpg`), path.join(this.tmp, `${n}c.jpg`)], flags, edge: +m.edge.toFixed(3), flat: +m.flat.toFixed(3) });
  }

  /** 跑人臉與文字偵測，輸出報告，回傳有問題的照片清單 */
  async finish() {
    if (!this.items.length) return [];
    const list = path.join(this.tmp, 'list.txt');
    const out = path.join(this.tmp, 'out.jsonl');
    fs.writeFileSync(list, this.items.flatMap((it) => it.variants).join('\r\n'));
    const r = spawnSync('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', PS1, '-List', list, '-Out', out], { encoding: 'utf8' });
    if (r.status !== 0) console.warn('人臉／文字檢查失敗（只做邊框與空白檢查）：' + (r.stderr || r.stdout));
    const res = new Map();
    if (fs.existsSync(out))
      for (const line of fs.readFileSync(out, 'utf8').split(/\r?\n/)) {
        if (!line.trim()) continue;
        const o = JSON.parse(line.replace(/^﻿/, ''));
        res.set(o.file, o);
      }
    for (const it of this.items) {
      const os = it.variants.map((v) => res.get(v)).filter(Boolean);
      if (!os.length) continue;
      const faces = (os[0].faces || []).filter((f) => f.w >= BIG * 0.02);
      if (faces.length) it.flags.push(`人臉 ${faces.length} 個`);
      const text = [...new Set(os.flatMap((o) => (o.lines || []).filter((l) => meaningful(l, BIG)).map((l) => l.t.replace(/\s+/g, ''))))];
      if (text.length) { it.flags.push('文字'); it.text = text.slice(0, 6); }
    }
    const flagged = this.items.filter((it) => it.flags.length);
    const json = path.join(CHECK_DIR, `${this.name}-check.json`);
    fs.writeFileSync(json, JSON.stringify(flagged.map(({ img, variants, ...rest }) => rest), null, 2));
    if (flagged.length) await this.sheet(flagged, path.join(CHECK_DIR, `${this.name}-check.jpg`));
    fs.rmSync(this.tmp, { recursive: true, force: true });
    console.log(`自動檢查：${this.items.length} 張中有 ${flagged.length} 張要人工確認 → ${path.relative(ROOT, json)}`);
    return flagged;
  }

  /** 有問題的照片排成總覽圖（每格下方寫原因） */
  async sheet(items, dest) {
    const cell = 260, cols = 5, labelH = 40, pad = 8;
    const comps = [];
    for (const [i, it] of items.entries()) {
      const x = pad + (i % cols) * (cell + pad);
      const y = pad + Math.floor(i / cols) * (cell + labelH + pad);
      comps.push({ input: await sharp(it.img).resize(cell, cell).jpeg().toBuffer(), left: x, top: y });
      const esc = (s) => String(s).replace(/[<>&]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;' })[c]);
      const l1 = esc(`${it.slug} ${it.file}`);
      const l2 = esc(it.flags.join('、') + (it.text ? `：${it.text.join(' ')}` : '')).slice(0, 60);
      comps.push({ input: Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${cell}" height="${labelH}"><text x="2" y="16" font-size="13" font-family="sans-serif">${l1}</text><text x="2" y="34" font-size="13" font-family="sans-serif" fill="#a00">${l2}</text></svg>`), left: x, top: y + cell });
    }
    const W = pad + cols * (cell + pad);
    const H = pad + Math.ceil(items.length / cols) * (cell + labelH + pad);
    await sharp({ create: { width: W, height: H, channels: 3, background: '#eeeeea' } }).composite(comps).jpeg({ quality: 82 }).toFile(dest);
  }
}
