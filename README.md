# 宏暐設計官網（Astro 靜態網站）

## 網址

- 網站：https://06-mtt.github.io/homewe-site/
- 原始碼：https://github.com/06-mtt/homewe-site

## 常用指令（在 `site` 資料夾執行）

這台電腦的 PowerShell 不允許執行指令碼，請把 `npm` 換成 `npm.cmd`（例如 `npm.cmd run dev`）。

| 指令 | 用途 |
|---|---|
| `npm run dev` | 開發預覽（http://localhost:4321，改檔即時更新） |
| `npm run build` | 建置正式網站到 `dist/` |
| `npm run preview` | 預覽建置好的 `dist/` |
| `npm run work -- …` | 作品照片處理（見下方） |

## 檔案位置

| 要改什麼 | 檔案 |
|---|---|
| 公司資料、表單送出位置 | `src/site.config.ts` |
| 正式網址（sitemap、Open Graph） | `astro.config.mjs` 的 `SITE_URL` |
| 作品資料（一件一檔） | `src/content/works/<slug>.json` |
| 作品照片（已裁切＋浮水印） | `src/works-photos/<slug>/` |
| 首頁輪播 | `src/assets/home/` 圖檔 + `src/data/home.json` |
| 關於我們（服務項目、設計師介紹） | `src/pages/studio.astro` |
| 浮水印原檔 | `brand/homewe-lockup-original.png` |

網頁用的各種尺寸（WebP、縮圖 160px、卡片、主圖、放大檢視 2000px）在建置時自動產生，不用手動輸出。

## 新增作品

1. 先檢查照片有沒有舊浮水印：
   ```
   npm run work -- inspect "../115年度/007-美崙之星一期8F-1"
   ```
   會在 `work-check/` 產生縮圖總覽與「右下角放大」檢查圖。
2. 裁切＋加新浮水印，並建立作品資料檔：
   ```
   npm run work -- add "../115年度/007-美崙之星一期8F-1" --slug meilun-star-8f-1 --crop avoid-watermark
   ```
   - 右下角有舊日期印／小 logo → `--crop avoid-watermark`；沒有 → 省略（預設 `center`）。
   - 日期取自 `YYYY.MM.DD` 資料夾名稱，也可用 `--date 2026-09` 指定。
   - 檢查 `work-check/<slug>-overview.jpg` 的裁切結果。
3. 打開 `src/content/works/<slug>.json` 補上英文名 `en`、類型 `type`（`residential` / `commercial`）、範圍 `scope`、年份 `yearLabel`、`yearField`（`Year` 或 `Completed`），確認無誤後把 `draft` 改成 `false`。
4. `npm run build`。作品會依 `date` 自動排序與編號（越早編號越小、最新的排最前面），上一個／下一個作品連結自動接好。

## 更新網站

改完內容、在本機預覽沒問題後：

```
git add -A
git commit -m "說明這次改了什麼"
git push
```

推送後 GitHub 會自動建置並部署，約 1～2 分鐘後網站更新。進度可在 repository 的 Actions 頁籤查看。

之後綁正式網域：在 repository 的 Settings → Pages 填入網域，並到 Settings → Secrets and variables → Actions → Variables 新增 `CUSTOM_DOMAIN`（例如 `www.homewe.com.tw`），網站路徑會自動改回根目錄。

## 待確認事項

- 建案接待中心只知道 2026 年；`date` 暫填 `2026-12` 讓它排在美崙之星（2026-09）之後。
- 美崙之星的英文名、範圍、年份是看照片判斷的。
- 聯絡表單目前是開啟訪客的郵件程式；在 `src/site.config.ts` 填入 `FORM_ENDPOINT`（例如 Formspree）後就會直接在網頁送出。
- 正式網域確定後填入 `SITE_URL`，才會產生 sitemap 與完整的分享網址。
- 關於我們的設計師照片與介紹（`showProfile`）。
- 首頁輪播是否要加浮水印。
