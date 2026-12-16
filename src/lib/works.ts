import { getCollection, type CollectionEntry } from 'astro:content';
import { url } from './url';
import { getImage } from 'astro:assets';
import type { ImageMetadata } from 'astro';

export const TYPES = {
  residential: { en: 'Residential', zh: '住宅空間' },
  commercial: { en: 'Commercial', zh: '商業空間' },
} as const;

// 所有作品照片（建置時由 Astro 產生各種尺寸）
const photoFiles = import.meta.glob<{ default: ImageMetadata }>('/src/works-photos/*/*.{jpg,jpeg,png,webp}', {
  eager: true,
});

export function photoMeta(slug: string, file: string): ImageMetadata {
  const m = photoFiles[`/src/works-photos/${slug}/${file}`];
  if (!m) throw new Error(`找不到作品照片：src/works-photos/${slug}/${file}`);
  return m.default;
}

export type Work = CollectionEntry<'works'> & {
  slug: string;
  no: string; // 編號：越早越小
  href: string;
  typeEn: string;
  typeZh: string;
  coverFile: string;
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
      coverFile: w.data.cover || w.data.photos[0].file,
    }))
    .reverse();
}

export function photoAlt(work: Work, alt?: string) {
  return `${work.data.zh}${alt ? ' ' + alt : ''}${work.data.rendering ? '（3D 渲染圖）' : ''}`;
}

/** 產生某張照片的多個寬度（WebP），回傳 src 與 srcset */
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

export async function single(img: ImageMetadata, width: number, quality = 82) {
  const r = await getImage({ src: img, width: Math.min(width, img.width), format: 'webp', quality });
  return r.src;
}
