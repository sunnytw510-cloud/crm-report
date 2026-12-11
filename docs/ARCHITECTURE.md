# 程式架構

> 最後核對：2026-12-02｜對應 `report.html` v1.50.0（17,912 行 / 900,004 bytes）

## 檔案形狀

單一 HTML 檔，兩個容器、三段內容：

| 行範圍 | 內容 | 語法 |
|---|---|---|
| 1–6 | `<!doctype>`、`<head>`、meta | HTML |
| 7–1816 | `<style>`：全部 CSS | **CSS**（不可寫 `//` 註解或 JS 陣列語法） |
| 1817 | `<body>` 開始：工具列、`<main>`、彈窗 | HTML |
| 1817–17911 | 主 `<script>`：全部邏輯 | **JS** |
| 17912 | `</html>` | — |

```
report.html
├─ <style>           約 1,800 行 CSS，全部主題變數在 :root / :root[data-theme]
├─ <body>
│   ├─ .topbar        載入／期間／版型／主題／列印／簡報／存圖
│   ├─ <main id="app">
│   │    └─ 18 個 <section class="card">（2 控制 + 16 內容）
│   ├─ #presentOverlay 投影模式
│   ├─ #printPanel     列印設定面板
│   └─ #snapHost       存圖用離屏容器
└─ <script>          約 16,000 行，443 個匯出鍵
```

## 區塊（18 個 section）

`<main>` 內依 DOM 順序。**控制卡片不進簡報與列印**。

| # | id | h2 標題 | 資料來源 |
|---|---|---|---|
| — | `loadCard` | （載入檔案） | 控制 |
| — | `periodCard` | 分析期間（依「填單日期」定位） | 控制 |
| 1 | `agendaSection` | 本日議題 | `state.agenda`（手動輸入，非資料） |
| 2 | `alertSection` | 待留意事項 | `collectAlerts(rows)` |
| 3 | `highlightSection` | 開場亮點摘要 | `model.rows` + 期間 |
| 4 | `statSection` | 案件狀態統計 | 勾選集合（各計一次） |
| 5 | `keQuickSection` | 各課追蹤簡表 | `computeKeQuick()` |
| 6 | `notStartedSection` | 案件追蹤與逾期監控 | **全量 `model.rows`，不隨期間** |
| 7 | `progressSection` | 進度追蹤表 | `computeProgress()` |
| 8 | `typeSection` | 案件類型分析 | 互斥組合桶 |
| 9 | `valueFunnelSection` | 預估月運費分析 | `computeStageMoney()`，**預設收合** |
| 10 | `funnelSection` | 漏斗分析 | 里程碑日期 |
| 11 | `rankSection` | 排行分析（開發者・課別・站所） | 期間 |
| 12 | `timingSection` | 開發時間分析 | 里程碑差值 |
| 13 | `dropoffSection` | 轉換流失分析 | 里程碑 |
| 14 | `dropReasonSection` | 未合作結案原因分析 | 結案欄 → 四大類 → 具體原因 |
| 15 | `listSection` | 案件清單 | `applyFilters` + `applyPeriod` + 分頁 |
| 16 | `rawSection` | 原始資料預覽 | `model.headers/matrix`，不進簡報 |

三個清單必須同步（新增／移除區塊時一起改）：

| 常數 | 現值 | 用途 |
|---|---|---|
| `PRESENT_SLIDES` | **15 項**（不含 `rawSection`） | 投影模式頁序 |
| `PRINT_SECTIONS` | **16 項**（含 `rawSection`） | 列印勾選清單 |
| `BLOCK_RULES` | 13 個區塊 | 各區塊底部「規則說明」文字，單一來源 |

## 資料管線

```
使用者選檔
  └─ handleFile(file)                  ← 真正的入口，會顯示／隱藏匯入進度
       ├─ parseXlsx(arrayBuffer)        ZIP → XML → matrix（無 DOMParser 就不能跑）
       │    └─ 加密檔先過 AgileXlsx.decrypt()
       ├─ buildModel(headers, matrix)   ← 以 index 對應，砍欄要連 matrix 一起重建
       └─ applyModel(model, name, opts)
            ├─ filterTemplateRows()     濾樣板列
            ├─ deriveCategoryFromTicks() 四勾選欄 → 單一「類別」（僅供顯示）
            ├─ applyCategoryOverride()  舊格式「甲指成功轉甲配」推導
            ├─ persistData() / clearStoredData()
            └─ rebuild()                重畫全部區塊
```

`tryRestoreData()` 兩條還原路徑（內嵌副本、localStorage）都經過 `applyModel`，所以推導與正規化對舊存檔同樣生效。

## 篩選與期間

```
state.model.rows                 原始全部
  └─ applyFilters(rows, filters) 課別／狀態／開發者／類別（多選交集）／關鍵字
       └─ applyPeriod(rows, period) 以「填單日期」為錨點
            ├─ 期間列 → 事件型數字（新增、導入、漏斗、排行）
            └─ 全量列 → 累計型欄位（開發累計、已導入累計）
```

⚠ 兩個區塊**刻意不隨期間縮放**：`notStartedSection`（逾期監控需要全量才不會漏）、`rawSection`。

## 狀態與持久化

`state` 主要欄位：`model`、`fileName`、`period`、`viewMode`、`agenda`、`presentEnabled`、`listCols`、`printEnabled`、`printView`、`printList`（另有執行期欄位如 `filters`、`page`、`jumpFrom`、`keQuickVer`）。

`localStorage` 鍵（全部集中在各功能開頭定義，沒有統一常數表）：

| 鍵 | 內容 | 定義位置 |
|---|---|---|
| `crm-data` | 整份資料快照（可關） | `DATA_STORAGE_KEY` |
| `crm-theme` | 深／淺主題 | 主題切換處 |
| `crm-view` | `auto`／`mobile`／`desktop` | 版型切換處 |
| `crm-collapse` | 各區塊收合狀態 | `COLLAPSE_KEY` |
| `crm-laser` | 雷射筆開關 | `LASER_KEY` |
| `crmReport.dropSnapshots.v1` | 未合作統計快照（只存彙總） | `DR_SNAP_KEY` |
| `crmReport.dropBase.v1` | 快照基準選擇 | `DR_BASE_KEY` |

⚠ 加密來源的檔案**不自動記憶**（`applyModel` 內分流），密碼只留在記憶體。

## 四個輸出層

同一份 DOM 產生四種輸出，改動時要各自確認：

| 輸出 | 入口 | 特性 |
|---|---|---|
| 主報表 | `rebuild()` | 螢幕 |
| 投影模式 | `PRESENT_SLIDES` → `#presentOverlay` | 把 section 搬進 `#pvBody`；一頁裝完要逐解析度驗 |
| 列印 / PDF | `PRINT_SECTIONS` + `@media print` | **`button{display:none}` 會藏掉按鈕做的內容** |
| 講者版單檔 | `buildSpeakerHtml()` | 已渲染 DOM 的快照，期間烘進數字 |
| 區塊存圖 | `generateSnapshot()` | SVG `foreignObject` + 內嵌改寫 CSS |

`buildSpeakerHtml()` 是衍生檔案，**不得改主報表的 section 與計算**。

## 純函式層

630 個 `function` 宣告，其中 **443 個鍵掛在檔尾 `module.exports`**（函式＋少數常數如 `DR_SNAP_KEY`、`state`），供 Node 測試。命名家族：

| 前綴 | 領域 |
|---|---|
| `parse*` / `build*Model` / `read*` | Excel 解析 |
| `compute*` | 統計（Stat、Ke、Funnel、Rank、Timing、Dropoff、DropReason、StageMoney、DevValue） |
| `classify*` / `validate*` / `collect*` | 狀態判定、規則檢核、警示 |
| `cat*` / `isTickMark` / `deriveCategory*` | 類別勾選（**判斷一律走這層**） |
| `blankLabel` / `isBlankLabel` / `optionValueLabel` | 空值標籤 |
| `period*` / `describePeriod` / `briefRanges` | 期間口徑 |
| `exec*` | 會後郵件 |
| `brief*` | 開場重點分析 |

## 設計通則（違反會產生「看起來正常但是錯」的結果）

1. **一個顏色只代表一件事**：`--accent` 藍＝進行中、`--error` 紅＝錯誤、`--warning` 黃＝留意、綠色＝合作成功。要標新語意就新增變數，不要借用。
2. **衍生值放在會被讀的那一層**：`NaN` 不拋錯，只會安靜變一句話。
3. **顯示值必須能相加**：萬元用最大餘數法分配尾差，`toFixed()` 逐格四捨五入會加總不等於合計。
4. **0 ≠ 未填**：`預估營收/月` 由公式帶出 0，只有 > 0 才算已填。
5. **收合只控制 `hidden`，內容一律先建好**：建了不顯示，列印才印得出來。
6. **CSS 特異性**：`tr.case td.x`(0,1,2) 會壓過 `td.x`(0,0,2)；覆寫要寫同等或更高。

歷史理由與逐版決策見 `docs/legacy/AGENTS-NOTES-to-v1.50.md`。
