// 產生作品照片總覽圖（檢查裁切與浮水印用）：node scripts/sheet.mjs public/works work-check/sheet.jpg [每案張數] [格子寬]
import fs from 'node:fs'; import path from 'node:path'; import sharp from 'sharp';
const [dir, out, per = '4', cell0 = '220'] = process.argv.slice(2);
const cell = Number(cell0), comps = []; let i = 0; const cols = 8;
for (const slug of fs.readdirSync(dir).sort()) {
  const files = fs.readdirSync(path.join(dir, slug)).filter(f => f.endsWith('-m.webp')).sort();
  const pick = files.filter((_, k) => k % Math.max(1, Math.floor(files.length / Number(per))) === 0).slice(0, Number(per));
  for (const f of pick) {
    const b = await sharp(path.join(dir, slug, f)).resize(cell, cell).toBuffer();
    const x = (i % cols) * (cell + 4), y = Math.floor(i / cols) * (cell + 22);
    comps.push({ input: b, left: x, top: y });
    comps.push({ input: Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${cell}" height="18"><text x="2" y="13" font-size="11" font-family="sans-serif">${(slug + ' ' + f).slice(0, 34)}</text></svg>`), left: x, top: y + cell + 2 });
    i++;
  }
}
await sharp({ create: { width: cols * (cell + 4), height: Math.ceil(i / cols) * (cell + 22), channels: 3, background: '#fff' } }).composite(comps).jpeg({ quality: 80 }).toFile(out);
console.log(i);
