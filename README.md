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
| 作品照片（已裁切＋浮水印，WebP 1600／800／160px） | `public/works/<slug>/` |
| 首頁輪播 | `src/assets/home/` 圖檔 + `src/data/home.json` |
| 關於我們（服務項目、設計師介紹） | `src/pages/studio.astro` |
| 浮水印原檔 | `brand/homewe-lockup-original.png` |
| 渲染圖資料夾對照表（含屋主資料，不上傳） | `private/` |

作品照片在處理時就做好網頁用的三種尺寸，建置時不再轉檔（照片數量多，這樣建置才快，也不會超過 GitHub Pages 1 GB 上限）。

## 作品名稱原則

網站上只顯示路段或建案名稱（例：美崙之星一期、中正路），不放戶號、樓層、門牌、屋主姓名。
只有屋主姓名的案子顯示「私人住宅」。

## 整批匯入渲染圖資料夾

`03_渲染圖` 的 509 個案子曾全部匯入，2026-12-16 依下列規則精簡為 249 件（2,346 張照片）：

- 移除 2008、2009 年的作品。
- 移除邊長不到 800px 的照片（網站照片是正方形裁切，`s` 就是原始邊長）。
- 同一件作品裡同一個角度的不同版本（換材質、換顏色、小修改）只留一張：解析度高的優先，一樣就留較清晰的。
- 同一個空間的不同版本作品只留一件：照片多的優先，一樣多就留較新的。
- 移除空白圖、平面圖等非渲染圖。
- 刪減後照片不到兩張的作品整件移除。

被移除的照片已記在 `private/photo-fixes.json`（`drop`），被移除的案子記在 `private/removed-works.json`（資料夾編號），重新匯入時會自動跳過。

對照表在 `private/`（只存在這台電腦，不會上傳）：

- `renders-list.txt`：編號｜民國年｜資料夾名
- `renders-names.txt`：編號｜網站中文名｜英文名｜R（住宅）或 C（商業）｜地點（`!` = 待確認）
- `renders-inventory.json`：資料夾內的圖片清單
- `ocr-cache.json`：舊浮水印的文字辨識結果
- `photo-fixes.json`：逐張檢查的修正紀錄（哪張要避開哪塊殘字、哪張不是渲染圖要拿掉）；重新匯入時會自動套用
- `photo-sources.json`：網站上每張照片對應的原始檔與裁切範圍（`--map` 產生）

改了 `renders-names.txt` 的名稱後，直接改對應的 `src/content/works/<slug>.json` 最快；
要重新處理某幾案的照片：

```
node scripts/import-renders.mjs "C:/Users/06/我的雲端硬碟/99_公司/01_宏暐室內裝修設計有限公司/03_渲染圖" --only 12,13 --force
```

照片的挑選與裁切規則：
- 不收「舊」「未採用」「現況」「照片」「平面」「配置」「貼圖」等資料夾與檔名；有「最終版／FINAL」資料夾就只用那些；同一張圖只收一次；短邊不到 360px 的不收。
- 舊浮水印：97–107 年避開下方 28%；108 年以後避開右下角；另外用 Windows OCR 找「宏暐設計＋日期」文字一起避開（同一批圖共用位置）。
- 2018 年以前的照片已逐張檢查過，殘字與非渲染圖的修正記在 `private/photo-fixes.json`。之後看到漏網的，記下作品網址與第幾張照片，請 Claude 補進修正紀錄再重做該案。
- 檢查裁切結果：`node scripts/sheet.mjs public/works work-check/sheet.jpg`

## 新增作品

1. 先檢查照片：
   ```
   npm run work -- inspect "<作品資料夾>"
   ```
   會在 `work-check/` 產生縮圖總覽與「右下角放大」檢查圖。
2. 裁切＋加新浮水印，並建立作品資料檔：
   ```
   npm run work -- add "<作品資料夾>" --slug <英文網址名>
   ```
   - 預設避開右下角的日期印／小 logo，並用 OCR 找空間名稱文字一起避開；原圖完全沒有浮水印可加 `--crop center`。
   - 日期取自 `YYYY.MM.DD` 資料夾名稱，也可用 `--date 2026-09` 指定。
   - 檢查 `work-check/<slug>-overview.jpg` 的裁切結果。
3. 打開 `src/content/works/<slug>.json` 補上英文名 `en`、類型 `type`（`residential` / `commercial`）；可加範圍 `scope`、照片的空間名稱 `alt`。`zh` 只寫案名或路段。確認後把 `draft` 改成 `false`。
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

## 換到另一台電腦（例如桌機）作業

網站原始碼都在 GitHub，換電腦只要重新下載；但 `private/` 資料夾不在 GitHub 上，要手動複製。

1. 新電腦安裝：
   - Git：https://git-scm.com/
   - Node.js 22 LTS：https://nodejs.org/
   - GitHub CLI：`winget install GitHub.cli`，裝好後執行 `gh auth login` 登入 GitHub（帳號 06-mtt）
   - Claude 桌面版（登入同一個帳號）
2. 下載專案並安裝套件（PowerShell 請用 `npm.cmd`）：
   ```
   git clone https://github.com/06-mtt/homewe-site site
   cd site
   npm.cmd ci
   ```
3. 設定提交者名稱（用 GitHub 的匿名信箱，不會公開真實 email）：
   ```
   git config user.name "06-mtt"
   git config user.email "253227183+06-mtt@users.noreply.github.com"
   ```
4. 把舊電腦的 `site/private/` 整個資料夾複製到新電腦的 `site/private/`（案名對照表、OCR 結果、逐張修正紀錄；含屋主資料，不要放到公開的地方）。少了它網站照樣能建置，但之後重新匯入渲染圖時，名稱與逐張修正都會不見。
5. 只改文字、新增少量作品的話，到這裡就可以了。要再整批處理渲染圖的話：
   - 安裝 Google 雲端硬碟電腦版，確認看得到 `我的雲端硬碟/99_公司/01_宏暐室內裝修設計有限公司/03_渲染圖`；路徑和舊電腦不同時，指令裡的資料夾路徑要跟著改。
   - Windows 設定 → 時間與語言 → 語言與地區，要有「中文（繁體，台灣）」，OCR 才認得出舊浮水印（檢查：PowerShell 執行 `[Windows.Media.Ocr.OcrEngine, Windows.Foundation, ContentType = WindowsRuntime] > $null; [Windows.Media.Ocr.OcrEngine]::AvailableRecognizerLanguages` 要列出 `zh-Hant-TW`）。
6. `npm.cmd run build` 能成功就完成了。之後兩台電腦都要作業時，開始前先 `git pull`、結束後 `git push`，避免改到不同版本。

**用筆電遙控桌機**：專案放在桌機，由桌機上的 Claude 執行，筆電的 Claude 桌面版透過 Remote Control（或 SSH 連到桌機）接手操作；檔案和運算都在桌機，筆電只是遙控。整批處理照片時桌機較快，平常改內容、建置用筆電也夠。

## 待確認事項

- 建案接待中心只知道 2026 年；`date` 暫填 `2026-12` 讓它排在美崙之星（2026-09）之後。
- 美崙之星一期的範圍、年份是看照片判斷的。
- 整批匯入的作品：英文名是翻譯的、類型（住宅／商業）與地點是依案名判斷的，請抽查；地點不確定的先寫「花蓮」。
- 聯絡表單目前是開啟訪客的郵件程式；在 `src/site.config.ts` 填入 `FORM_ENDPOINT`（例如 Formspree）後就會直接在網頁送出。
- 正式網域（確定後照上面「綁正式網域」設定）。
- 關於我們的設計師照片與介紹（`showProfile`）。
- 首頁輪播是否要加浮水印。
