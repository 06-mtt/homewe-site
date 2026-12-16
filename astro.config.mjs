// @ts-check
import { defineConfig } from 'astro/config';
import sitemap from '@astrojs/sitemap';

// 正式網址與路徑由部署流程（.github/workflows/deploy.yml）自動帶入：
//   SITE_URL  網站網域，例如 https://帳號.github.io 或 https://www.homewe.com.tw
//   BASE_PATH 網站在網域下的路徑，例如 /homewe-site；放在網域根目錄時為 /
// 本機開發時兩者都不用設定。
const SITE_URL = process.env.SITE_URL || '';
const BASE_PATH = process.env.BASE_PATH || '/';

export default defineConfig({
  site: SITE_URL || undefined,
  base: BASE_PATH,
  trailingSlash: 'ignore',
  build: { format: 'directory' },
  integrations: SITE_URL ? [sitemap()] : [],
});
