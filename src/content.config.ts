import { defineCollection } from 'astro:content';
import { glob } from 'astro/loaders';
import { z } from 'astro/zod';

// 每件作品一個 JSON 檔：src/content/works/<slug>.json（檔名就是網址）
// 照片放在 public/works/<slug>/NN-{l,m,t}.webp，由 scripts/import-renders.mjs 或 scripts/work.mjs 產生（1:1 + 浮水印）。
const works = defineCollection({
  loader: glob({ pattern: '*.json', base: './src/content/works' }),
  schema: z.object({
    draft: z.boolean().default(false), // true = 還在整理，不上線
    en: z.string(), // 英文名
    zh: z.string(), // 中文名
    date: z.string().regex(/^\d{4}(-\d{2}(-\d{2})?)?$/), // 排序用：YYYY、YYYY-MM 或 YYYY-MM-DD
    note: z.string().optional(), // 內部備註，不顯示
    type: z.enum(['residential', 'commercial']),
    typeLabel: z.string().optional(), // 作品內頁顯示的類型（例：住宅空間（社區公設））；空白則用預設
    location: z.string(),
    scope: z.string().optional(), // 設計範圍；空白則不顯示
    yearLabel: z.string(),
    yearField: z.enum(['Year', 'Completed']).default('Year'),
    rendering: z.boolean().default(false), // 是否為 3D 渲染圖（寫進圖片替代文字）
    cover: z.string().optional(), // 列表封面（照片編號，例：03）；空白則用第一張
    // file = 照片編號（例：01）；s = 正方形原始邊長（決定有沒有 1600px 大圖）；alt = 空間名稱（選填）
    photos: z.array(z.object({ file: z.string(), alt: z.string().optional(), s: z.number().int().positive() })).min(1),
  }),
});

export const collections = { works };
