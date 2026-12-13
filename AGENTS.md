# AGENTS.md

> 最後核對：2026-12-12｜對應 `report.html` **v1.50.0**（check-repo／verify-fixture／test-catsplit 全綠）
>
> 這是進入本 repo 的**第一份文件**，只放「不讀會做錯」的事。
> 逐版設計理由與歷史踩坑在 `docs/legacy/AGENTS-NOTES-to-v1.50.md`（需要時再查）。

## 這是什麼

**單檔、零依賴、完全離線**的 CRM 業務開發報表工具。使用者拖入 Excel，瀏覽器即時算出業務統計、漏斗、逾期監控、未合作原因分析與可篩選明細；可列印 PDF、投影簡報、匯出講者版單檔、把單一區塊存成 PNG。

| 項目 | 內容 |
|---|---|
| 核心程式 | `report.html`（**17,912 行 / 900 KB**，HTML+CSS+JS 全內嵌，無建置步驟） |
| 版本 | `APP_VERSION` 常數（現 `1.50.0`），與 git tag 同步 |
| 線上 | <https://share543.github.io/crm-report/report.html>（GitHub Pages，來源 `main` 根目錄） |
| repo 可見性 | **公開**。真實客戶資料絕不可進 repo |
| 授權 | MIT，單分支 `main`，無 PR 流程 |
| 瀏覽器 | 原生 Web API，支援深／淺主題、手機版型 |

```
report.html            全部程式（唯一需要改的檔案）
README.md              使用者／功能說明：欄位定義、結案對照表、版本
docs/ARCHITECTURE.md   區塊清單、state、資料管線、純函式家族
docs/DATA-CONTRACT.md  Excel 欄位契約、類別編碼、母體定義
docs/VERIFICATION.md   三層驗證、指令、環境陷阱
docs/legacy/…          逐版設計筆記（2,579 行，查歷史用）
intro.html + media/    介紹影片播放頁與素材，與報表無關
tools/check-repo.js     自我檢查（區塊／版本／零依賴／PII 棘輪）
tools/verify-fixture.js 口徑回歸（合成資料 fixtures/cases.json，19 項）
tools/test-catsplit.js  純函式測試（27 項）
tools/check-commit-msg.js commit 訊息格式（CI 檢查）
```

## 先讀什麼

| 你要做的事 | 先讀 |
|---|---|
| 改任何計算／統計口徑 | `docs/DATA-CONTRACT.md` |
| 找區塊、函式、state 在哪 | `docs/ARCHITECTURE.md` |
| 驗證改動 | `docs/VERIFICATION.md` |
| 查欄位語意、`結案` 值對照 | `README.md` |
| 為什麼某個設計長這樣 | `docs/legacy/AGENTS-NOTES-to-v1.50.md` |

## 硬性約束

1. **單檔零依賴。** `report.html` 不得引用任何外部資源（CDN、字型、圖檔、框架）。圖表手繪 SVG／CSS，不引入 Chart.js。
2. **兩個容器語法不同。** 第 1–1816 行是 `<style>`（CSS），1817 行起是主 `<script>`（JS）。CSS 區塊不可出現 `//` 註解或 JS 陣列語法（`',` 結尾）—— 曾因此讓該條與下一條規則一起被解析器丟棄，樣式消失而 console 無錯。
3. **新增／移除區塊要同步四處**：`<main>` 的 `<section>`、`PRESENT_SLIDES`（現 15 項）、`PRINT_SECTIONS`（現 16 項）、`BLOCK_RULES`（該區塊的規則說明）。
4. **判斷類別一律用勾選集合**（`catItems` / `rowCatSet` / `catTickCats`），不要用 `deriveCategoryFromTicks()` 合成的單一 `類別` —— 那個單值只供顯示。此坑已踩五次。
5. **空值標籤必須寫出維度**：`(課別未填)`、`(類別未填)`。產生走 `blankLabel(dim)`、比對走 `isBlankLabel(v)`，不可硬比字串。
6. **改動前先讀程式，不要從區塊名稱推論語意。** 名稱與實作不符的情況本檔很常見（例：漏斗百分比的分母是全部案件，不是上一階）。
7. **可測試邏輯抽成純函式**並加入檔尾 `module.exports`（現 450 個鍵，含函式與常數）；DOM 邏輯留在 render 函式。
8. **不得把真實客戶資料寫進 repo**：commit、程式註解、文件範例、測試輸出、log 都不行。檔案含公司名、統編、聯絡人。舉例一律用代號（如 `〈客戶A〉`）。`tools/check-repo.js` 的 PII 棘輪目前只掃 `report.html`，其他檔案要自己守（2026-12-12 實測：README 與 docs/ 也曾含客戶名）。基線 `tools/pii-baseline.json` 只能往下調，目前 `companyNames=0`、`taxIds=0`。
9. **升版**改 `APP_VERSION` 與 `APP_VERSION_DATE`，並打 `vX.Y.Z` tag；頁腳與講者版版本戳記由這組常數產生。

## 執行與驗證

無建置、無 `npm install`、無測試框架。

```bash
node tools/check-repo.js             # 區塊／版本／零依賴／PII 棘輪（CI 會跑）
node tools/test-catsplit.js          # 純函式：期望 通過 27 / 失敗 0
node tools/verify-fixture.js         # 口徑回歸：期望 通過 19 項
echo "feat(v1.51.0): 說明" | node tools/check-commit-msg.js -   # commit 格式

# 本機開啟（file:// 下 localStorage 停用，資料不會還原）
python3 -m http.server 8000          # → http://localhost:8000/report.html

# 列印 PDF
chromium --headless=new --print-to-pdf=/tmp/out.pdf http://localhost:8000/report.html
```

**完整測試 harness 不在 repo 裡。** 158 支 `test-*.js`／`probe-*.py`／`verify-*.py` 在維護者機器的 `~/crm-fixture/tools/`（未版控），依賴真實 xlsx 與 playwright。乾淨 clone 上要驗 E2E 得自建，做法見 `docs/VERIFICATION.md`。

驗收門檻：純函式全過、E2E 全過、真實 PDF／PNG 目視過，**三層都做才算驗完**。

## 環境陷阱

| 症狀 | 正確做法 |
|---|---|
| 載入後畫面全空、按鈕 disabled | `file://` 停用 localStorage。改用 `http.server` |
| 改了卻測不到（假綠燈） | `http.server` 不送 `Cache-Control`。加 cache-buster 並 `Network.setCacheDisabled` |
| 捲動／互動斷言全失敗 | `--virtual-time-budget` 不跑 compositor。改用真實時間 ＋ `fetch` 回報 |
| 印出來少一整塊 | 列印樣式 `button{display:none}` 會藏掉按鈕做的內容。在 `@media print` 逐條還原，必要時提高特異性（`#id .class`） |
| 深色主題列印仍是亮紅 | `:root[data-theme="light"]`(0,2,0) 蓋不掉 `html`。用 `:root:root:root`(0,3,0) |
| 出現 `NaN%` 或整塊空白、console 無錯 | 衍生值放在「不會被讀」的那一層。逐一確認渲染端讀的欄位存在 |
| 砍欄後數字全錯位 | `buildModel(headers, matrix)` 以 index 對應。要先算 `idxKeep` 再逐列投影，並連 matrix 一起重建 |
| `require` 就 `ReferenceError: document` | 模組頂層直接摸 DOM。加 `typeof document !== 'undefined'` 守衛 |
| snap chromium 寫檔 Permission denied | AppArmor 擋隱藏目錄。輸出檔放家目錄下的非隱藏路徑 |

## 提交前

```bash
git status --porcelain       # 應該只有你要改的檔案
node tools/check-repo.js     # 不得有 ERROR；PII 警告要看懂
node tools/test-catsplit.js  # 必須 27 / 0
node tools/verify-fixture.js # 必須 19 項全過
```

`.github/workflows/check.yml` 在 push main／PR 時跑：commit 格式（僅 push）、check-repo、test-catsplit、verify-fixture；任一失敗即紅燈。

改動涉及計算或版面時，另做**回歸比對**：同資料載入改動前後兩版，逐區塊比對 `textContent` 雜湊，未動到的區塊必須 0 差異。

## 變更痕跡放哪

**本檔不放 changelog。** 逐版記錄在 `docs/legacy/AGENTS-NOTES-to-v1.50.md`，歷史真相在 `git log`。
同一件事寫兩處必然漂移 —— 本檔曾累積到 2,579 行，多數條目已與程式脫節，2026-12 重整為現行版本。

## 維護本檔

- 動到硬性約束、區塊數量、驗證指令時，同步更新本檔與頂端日期。
- 目標長度 **120–160 行**。細節放 `docs/`，這裡只加一行指路。
- 寫之前自問：這一行換到別的 repo 還成立嗎？成立就放錯地方了。
