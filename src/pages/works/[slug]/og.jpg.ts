import type { APIRoute, GetStaticPaths } from 'astro';
import path from 'node:path';
import sharp from 'sharp';
import { getWorks, ogSize } from '../../../lib/works';

// 社群分享預覽圖：作品封面轉成 JPG（WebP 在部分通訊軟體裡預覽不出來）；只在建置時產生，不放進原始碼
export const getStaticPaths = (async () => {
  const works = await getWorks();
  return works.map((w) => ({ params: { slug: w.slug }, props: { file: w.cover.file, s: w.cover.s } }));
}) satisfies GetStaticPaths;

export const GET: APIRoute = async ({ params, props }) => {
  const size = ogSize(props.s);
  const src = path.join(process.cwd(), 'public', 'works', String(params.slug), `${props.file}-${size > 800 ? 'l' : 'm'}.webp`);
  const buf = await sharp(src).resize(size, size).flatten({ background: '#E4E3DE' }).jpeg({ quality: 82, mozjpeg: true }).toBuffer();
  return new Response(new Uint8Array(buf), { headers: { 'Content-Type': 'image/jpeg' } });
};
