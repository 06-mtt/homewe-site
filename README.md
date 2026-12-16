# 宏暐設計官網（Astro 靜態網站）

## 網址

- 網站：https://homewe-design.com/
- 原始碼：GitHub `06-mtt/homewe-site`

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

`03_渲染圖` 的 509 個案子曾全部匯入，2026-12-16 依下列規則精簡為 245 件；2026-12-17 再把 2018 年以前的作品全部下架，目前 178 件（1,959 張照片）：

- 移除 2018 年以前（2017 年及更早）的作品。
- 移除邊長不到 800px 的照片（網站照片是正方形裁切，`s` 就是原始邊長）。
- 同一件作品裡同一個角度的不同版本（換材質、換顏色、小修改）只留一張：解析度高的優先，一樣就留較清晰的。
- 同一個空間的不同版本作品只留一件：照片多的優先，一樣多就留較新的。
- 移除空白圖、平面圖等非渲染圖。
- 刪減後照片不到兩張的作品整件移除。
- 去白邊、重新裁切後畫面仍然太空的照片移除。

被移除的照片已記在 `private/photo-fixes.json`（`drop`），被移除的案子記在 `private/removed-works.json`（資料夾編號），重新匯入時會自動跳過。

對照表在 `private/`（只存在這台電腦，不會上傳）：

- `renders-list.txt`：編號｜民國年｜資料夾名
- `renders-names.txt`：編號｜網站中文名｜英文名｜類型｜地點
  - 類型：R 住宅、C 商業、P 公共空間（學校、機關、教會等）、A 建築外觀
  - 地點寫 `!` = 不確定是哪個鄉鎮，網站上寫「花蓮縣」
- `renders-inventory.json`：資料夾內的圖片清單
- `ocr-cache.json`：舊浮水印的文字辨識結果
- `photo-fixes.json`：逐張檢查的修正紀錄，重新匯入時會自動套用。key 是「資料夾編號|原始檔相對路徑」，值可以是：
  - `{"drop": true}`：不收這張（非渲染圖、空白圖、重複）
  - `{"avoid": [[x0,y0,x1,y1]]}`：裁切時避開這塊（0–1 比例，例如舊浮水印殘字）
  - `{"fit": "contain"}`：不裁切，整張放進正方形（直式建築外觀）
  - `{"ok": true}`：自動檢查標出來，但人工確認過可以上線
- `photo-sources.json`：網站上每張照片對應的原始檔與實際裁切範圍（匯入時自動更新；`--map` 只是估算，不讀圖）
- `work-notes.json`：作品的內部備註（原本寫在作品資料檔的 `note`；含戶號等資料，所以放這裡）

改了 `renders-names.txt` 的名稱後，直接改對應的 `src/content/works/<slug>.json` 最快；
要重新處理某幾案的照片（作品網址、照片編號、封面、照片說明都會沿用，不會跑掉）：

```
node scripts/import-renders.mjs "<雲端硬碟的 03_渲染圖 資料夾>" --only 12,13 --force
```

（資料夾路徑每台電腦不同，請換成自己電腦上 Google 雲端硬碟裡的「03_渲染圖」完整路徑。）

照片的挑選與裁切規則：
- 不收「舊」「未採用」「現況」「照片」「平面」「配置」「貼圖」等資料夾與檔名；有「最終版／FINAL」資料夾就只用那些；同一張圖只收一次；短邊不到 360px 的不收。
- 舊浮水印：97–107 年避開下方 28%；108 年以後避開右下角；另外用 Windows OCR 找「宏暐設計＋日期」文字一起避開（同一批圖共用位置）。
- 裁切前先去掉原圖四周的純白／純黑邊框，再找畫面重點（細節與色彩較多的地方）裁成正方形，同時避開舊浮水印。
- 直式的建築外觀用 `fit: contain` 整張放進正方形，左右用邊緣的背景色延伸。
- 照片已逐張檢查過，殘字與非渲染圖的修正記在 `private/photo-fixes.json`。之後看到漏網的，記下作品網址與第幾張照片，請 Claude 補進修正紀錄再重做該案。
- 檢查裁切結果：`node scripts/sheet.mjs public/works work-check/sheet.jpg`

### 自動檢查

匯入時每張照片都會自動檢查下列項目，有問題的列在 `work-check/import-check.json` 與 `import-check.jpg`：

- 白邊／黑邊（裁切後還留著邊框）
- 畫面太空（大面空牆、細節太少）
- 人臉（掛畫、海報裡的人像；用 Windows 內建的偵測，藝術畫像不一定抓得到，只是輔助）
- 大段文字（招牌、螢幕畫面、牆上的字；用 Windows OCR）

這次「新建立」的作品只要有一張被標出來，就先存成 `draft: true`（不上線）。看過之後：沒問題的在 `photo-fixes.json` 標 `ok`、不要的標 `drop`，再用 `--only <編號> --force` 重跑；或直接把 `draft` 改成 `false`。已上線的作品只會列出來，不會自動下架。不想檢查時加 `--no-check`。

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
   - 預設避開右下角的日期印／小 logo，並用 OCR 找空間名稱文字一起避開；原圖完全沒有浮水印可加 `--crop center`；直式建築外觀可加 `--crop contain`（不裁切，整張放進正方形）。
   - 日期取自 `YYYY.MM.DD` 資料夾名稱，也可用 `--date 2026-09` 指定。
   - 檢查 `work-check/<slug>-overview.jpg` 的裁切結果；自動檢查標出來的照片（白邊、太空、人臉、文字）在 `work-check/<slug>-check.jpg`。
3. 打開 `src/content/works/<slug>.json` 補上英文名 `en`、類型 `type`（`residential` 住宅／`commercial` 商業／`public` 公共空間／`architecture` 建築外觀）；可加範圍 `scope`、封面 `cover`（照片編號，例 `"03"`；沒填用第一張）、系列 `series`（同建案的作品填同一個名稱，內頁會互相顯示「同建案其他作品」）、照片的空間名稱 `alt`。還沒完工的把 `yearField` 設成 `Expected`（顯示「預計完工」）。實景照片把 `rendering` 改成 `false`（內頁會顯示「完工實景照」，否則顯示「3D 設計模擬圖」）。`zh` 只寫案名或路段。確認後把 `draft` 改成 `false`。
4. `npm run build`。作品會依 `date` 自動排序與編號（越早編號越小、最新的排最前面），上一個／下一個作品連結自動接好。

## 更新網站

改完內容、在本機預覽沒問題後：

```
git add -A
git commit -m "說明這次改了什麼"
git push
```

推送後會自動建置並部署到 https://homewe-design.com/ ，約 1～3 分鐘後網站更新。

- 正式網址預設是 `https://homewe-design.com`（`astro.config.mjs`），要換網域時改那裡，或在建置環境設定 `SITE_URL`。
- `public/_headers` 是 Cloudflare Pages 的快取設定（GitHub Pages 會忽略它）。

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
   - 安裝 Google 雲端硬碟電腦版，確認看得到公司雲端硬碟裡的「03_渲染圖」資料夾；路徑和舊電腦不同時，指令裡的資料夾路徑要跟著改。
   - Windows 設定 → 時間與語言 → 語言與地區，要有「中文（繁體，台灣）」，OCR 才認得出舊浮水印（檢查：PowerShell 執行 `[Windows.Media.Ocr.OcrEngine, Windows.Foundation, ContentType = WindowsRuntime] > $null; [Windows.Media.Ocr.OcrEngine]::AvailableRecognizerLanguages` 要列出 `zh-Hant-TW`）。
6. `npm.cmd run build` 能成功就完成了。之後兩台電腦都要作業時，開始前先 `git pull`、結束後 `git push`，避免改到不同版本。

**用筆電遙控桌機**：專案放在桌機，由桌機上的 Claude 執行，筆電的 Claude 桌面版透過 Remote Control（或 SSH 連到桌機）接手操作；檔案和運算都在桌機，筆電只是遙控。整批處理照片時桌機較快，平常改內容、建置用筆電也夠。

## 待確認事項

- 美崙之星一期的範圍、年份是看照片判斷的。
- 整批匯入的作品：英文名是翻譯的、類型與地點是依案名判斷的，請抽查；不確定是哪個鄉鎮的寫「花蓮縣」。
- 各作品的狀態（設計中／施工中／已完工）、範圍。
- 聯絡表單目前是開啟訪客的郵件程式；在 `src/site.config.ts` 填入 `FORM_ENDPOINT`（例如 Formspree）後就會直接在網頁送出。
- 關於我們的設計師照片與介紹（`showProfile`）。
