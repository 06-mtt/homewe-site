import { getCollection, type CollectionEntry } from 'astro:content';
import { url } from './url';
import { getImage } from 'astro:assets';
import type { ImageMetadata } from 'astro';

export const TYPES = {
  residential: { en: 'Residential', zh: '住宅空間' },
  commercial: { en: 'Commercial', zh: '商業空間' },
  public: { en: 'Public', zh: '公共空間' },
  architecture: { en: 'Architecture', zh: '建築外觀' },
} as const;

/** 年份欄的標題 */
export const YEAR_FIELD = {
  Year: '年份',
  Completed: '完工',
  Expected: '預計完工',
} as const;

type Photo = CollectionEntry<'works'>['data']['photos'][number];

/** 與 scripts/lib/photo.mjs 的 HAS_L 相同：正方形邊長超過才有 l（1600px）大圖 */
const HAS_L = 920;

/** 分享預覽圖（og.jpg）的邊長：有大圖用 1200，沒有就用 800 */
export const ogSize = (s: number) => (s > HAS_L ? 1200 : Math.min(800, s));

/** 作品照片的網址（照片已預先做成 WebP：l 1600、m 800、t 160） */
export function photoSrc(slug: string, p: Photo) {
  const b = url(`/works/${slug}/${p.file}`);
  const mw = Math.min(800, p.s);
  const hasL = p.s > HAS_L;
  return {
    t: `${b}-t.webp`,
    m: `${b}-m.webp`,
    l: hasL ? `${b}-l.webp` : `${b}-m.webp`,
    srcset: hasL ? `${b}-m.webp ${mw}w, ${b}-l.webp ${Math.min(1600, p.s)}w` : `${b}-m.webp ${mw}w`,
  };
}

export type Work = CollectionEntry<'works'> & {
  slug: string;
  no: string; // 編號：越早越小
  href: string;
  typeEn: string;
  typeZh: string;
  cover: Photo;
};

/** 已上線作品，最新的在最前面；編號依日期由舊到新自動產生 */
export async function getWorks(): Promise<Work[]> {
  const all = (await getCollection('works')).filter((w) => !w.data.draft);
  const oldestFirst = all.sort((a, b) => a.data.date.localeCompare(b.data.date) || a.id.localeCompare(b.id));
  const width = Math.max(2, String(oldestFirst.length).length);
  return oldestFirst
    .map((w, i) => ({
      ...w,
      slug: w.id,
      no: String(i + 1).padStart(width, '0'),
      href: url(`/works/${w.id}/`),
      typeEn: TYPES[w.data.type].en,
      typeZh: TYPES[w.data.type].zh,
      cover: w.data.photos.find((p) => p.file === w.data.cover) ?? w.data.photos[0],
    }))
    .reverse();
}

export function photoAlt(work: Work, alt?: string) {
  return `${work.data.zh}${alt ? ' ' + alt : ''}${work.data.rendering ? '（3D 渲染圖）' : ''}`;
}

/** 首頁輪播等 src/assets 內的圖：產生多個寬度（WebP），回傳 src 與 srcset */
export async function responsive(img: ImageMetadata, widths: number[], quality = 82) {
  const ws = [...new Set(widths.map((w) => Math.min(w, img.width)))].sort((a, b) => a - b);
  const out = await Promise.all(ws.map((w) => getImage({ src: img, width: w, format: 'webp', quality })));
  return {
    src: out[out.length - 1].src,
    srcset: out.map((o, i) => `${o.src} ${ws[i]}w`).join(', '),
    widths: ws,
    urls: out.map((o) => o.src),
  };
}
