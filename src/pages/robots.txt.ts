import type { APIRoute } from 'astro';

// 搜尋引擎：全部可以收錄，並告訴它網站地圖在哪裡
export const GET: APIRoute = ({ site }) => {
  const sitemap = new URL('sitemap-index.xml', new URL(import.meta.env.BASE_URL, site)).href;
  return new Response(`User-agent: *\nAllow: /\n\nSitemap: ${sitemap}\n`, {
    headers: { 'Content-Type': 'text/plain; charset=utf-8' },
  });
};
