// @ts-check
import { defineConfig } from 'astro/config';
import sitemap from '@astrojs/sitemap';
import { execSync } from 'node:child_process';

// 正式網址與路徑（部署環境可用環境變數覆寫）：
//   SITE_URL  網站網域，預設 https://homewe-design.com
//   BASE_PATH 網站在網域下的路徑；放在網域根目錄時為 /
const SITE_URL = process.env.SITE_URL || 'https://homewe-design.com';
const BASE_PATH = process.env.BASE_PATH || '/';

// 網站地圖的 lastmod：作品頁用該作品資料檔或照片最後一次提交到 git 的時間，其他頁用建置時間
const BUILT = new Date().toISOString();
function workDates() {
  const map = new Map();
  try {
    const out = execSync('git log --format=@%cI --name-only -- src/content/works public/works', {
      encoding: 'utf8',
      maxBuffer: 256 * 1024 * 1024,
      stdio: ['ignore', 'pipe', 'ignore'],
    });
    let date = '';
    for (const line of out.split(/\r?\n/)) {
      if (line.startsWith('@')) date = line.slice(1);
      else {
        const m = line.match(/^(?:src\/content\/works\/([^/]+)\.json|public\/works\/([^/]+)\/)/);
        const slug = m && (m[1] || m[2]);
        if (slug && !map.has(slug)) map.set(slug, date);
      }
    }
  } catch {
    // 沒有 git（例如下載壓縮檔）就全部用建置時間
  }
  return map;
}
const WORK_DATES = workDates();

export default defineConfig({
  site: SITE_URL || undefined,
  base: BASE_PATH,
  trailingSlash: 'ignore',
  build: { format: 'directory' },
  integrations: SITE_URL
    ? [
        sitemap({
          serialize(item) {
            const m = item.url.match(/\/works\/([^/]+)\/$/);
            item.lastmod = (m && WORK_DATES.get(m[1])) || BUILT;
            return item;
          },
        }),
      ]
    : [],
});
