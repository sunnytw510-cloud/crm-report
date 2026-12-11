'use strict';
// repo 自我檢查：讓「改壞了」在 push 前就變紅，不依賴任何人記得跑測試。
//   用法：node tools/check-repo.js [--strict]
//   預設：ERROR 會失敗、WARN 只提示；--strict 時 WARN 也算失敗（CI 穩定後建議開啟）。
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { execSync } = require('child_process');

const ROOT = path.join(__dirname, '..');
const STRICT = process.argv.includes('--strict');
const errors = [];
const warns = [];

function err(msg) { errors.push(msg); }
function warn(msg) { warns.push(msg); }
function read(p) { return fs.readFileSync(path.join(ROOT, p), 'utf8'); }
function exists(p) { return fs.existsSync(path.join(ROOT, p)); }

// ── 1. 檔案本身 ─────────────────────────────────────────────
if (!exists('report.html')) {
  err('找不到 report.html');
  report();
}
const buf = fs.readFileSync(path.join(ROOT, 'report.html'));
const html = buf.toString('utf8');

if (buf.length < 200 * 1024) err('report.html 只有 ' + buf.length + ' bytes，疑似被截斷');
if (buf.length > 5 * 1024 * 1024) warn('report.html 已 ' + Math.round(buf.length / 1024) + ' KB，注意瀏覽器載入時間');
if (buf[0] === 0xEF && buf[1] === 0xBB && buf[2] === 0xBF) err('report.html 有 UTF-8 BOM（會讓 <script> 前的位元組偏移）');
if (buf.includes('\r\n')) err('report.html 含 CRLF，請統一為 LF（避免整檔 diff）');
if (html.includes('/home/') || /[A-Za-z]:\\\\Users/.test(html)) err('report.html 含本機絕對路徑，換機器會壞');

// ── 2. 主 script 語法與載入 ─────────────────────────────────
function mainScript() {
  const re = /<script\b[^>]*>([\s\S]*?)<\/script>/g;
  let best = '', m;
  while ((m = re.exec(html)) !== null) if (m[1].length > best.length) best = m[1];
  return best;
}
const code = mainScript();
if (!code.trim()) {
  err('找不到主 <script>');
  report();
}
try {
  new vm.Script(code, { filename: 'report.html' });   // 只解析，不執行
} catch (e) {
  err('主 script 語法錯誤：' + e.message);
  report();
}

let M = null;
try {
  M = require('./load-report.js').loadReport(path.join(ROOT, 'report.html'));
} catch (e) {
  err('主 script 無法載入（Node）：' + e.message);
}
if (M) {
  const n = Object.keys(M).length;
  if (n < 400) err('module.exports 只有 ' + n + ' 個鍵（應 ≥ 400），可能被誤刪');
}

// ── 3. 版本 ────────────────────────────────────────────────
const vmVer = (code.match(/APP_VERSION\s*=\s*'([^']+)'/) || [])[1];
const vmDate = (code.match(/APP_VERSION_DATE\s*=\s*'([^']+)'/) || [])[1];
if (!vmVer) err('找不到 APP_VERSION');
if (!vmDate) err('找不到 APP_VERSION_DATE');
else if (!/^\d{4}-\d{2}-\d{2}$/.test(vmDate)) err('APP_VERSION_DATE 格式應為 YYYY-MM-DD，實為 ' + vmDate);

let tagVer = null;
try {
  const tags = execSync("git tag --list 'v[0-9]*' --sort=-v:refname", { cwd: ROOT, stdio: ['ignore', 'pipe', 'ignore'] })
    .toString().trim().split('\n').filter(t => /^v\d+\.\d+\.\d+$/.test(t));
  if (tags.length) {
    tagVer = tags[0].replace(/^v/, '');
    if (vmVer && vmVer !== tagVer) {
      warn('APP_VERSION=' + vmVer + ' 與最新版本 tag v' + tagVer + ' 不一致（升版要一起打 tag）');
    }
  } else {
    warn('repo 內沒有 vX.Y.Z 格式的 tag');
  }
} catch (e) {
  warn('拿不到 git tag（淺層 clone 或缺 git），版本一致性未檢查');
}

// ── 4. 區塊一致性 ──────────────────────────────────────────
function sectionIds() {
  const m = html.match(/<main[^>]*>([\s\S]*?)<\/main>/);
  if (!m) return [];
  return Array.from(m[1].matchAll(/<section[^>]*\bid="([^"]+)"/g)).map(x => x[1]);
}
function listIds(name) {
  const m = code.match(new RegExp('var\\s+' + name + '\\s*=\\s*\\[([\\s\\S]*?)\\n\\s*\\];'));
  if (!m) return null;
  return Array.from(m[1].matchAll(/id\s*:\s*'([^']+)'/g)).map(x => x[1]);
}

const CONTROL = ['loadCard', 'periodCard'];
const sections = sectionIds();
const content = sections.filter(id => !CONTROL.includes(id));
const present = listIds('PRESENT_SLIDES');
const print = listIds('PRINT_SECTIONS');

if (!sections.length) err('在 <main> 找不到任何 <section id>');
if (new Set(sections).size !== sections.length) err('section id 有重複');
if (!present) err('找不到 PRESENT_SLIDES');
if (!print) err('找不到 PRINT_SECTIONS');

if (present && print) {
  print.forEach(id => { if (!sections.includes(id)) err('PRINT_SECTIONS 有未知區塊：' + id); });
  present.forEach(id => { if (!sections.includes(id)) err('PRESENT_SLIDES 有未知區塊：' + id); });
  content.forEach(id => { if (!print.includes(id)) err('內容區塊不在 PRINT_SECTIONS：' + id + '（新增區塊要同步四處）'); });
  present.forEach(id => { if (!print.includes(id)) err('PRESENT_SLIDES 有、PRINT_SECTIONS 沒有的區塊：' + id); });
  if (new Set(print).size !== print.length) err('PRINT_SECTIONS 有重複項目');
  if (new Set(present).size !== present.length) err('PRESENT_SLIDES 有重複項目');
}
const rules = code.match(/var\s+BLOCK_RULES\s*=\s*\{([\s\S]*?)\n\s*\};/);
if (rules) {
  const keys = Array.from(rules[1].matchAll(/^\s*'?([A-Za-z][\w]*)'?\s*:/gm)).map(x => x[1]);
  if (keys.length < 8) warn('BLOCK_RULES 只有 ' + keys.length + ' 條，可能漏寫規則說明');
}

// ── 5. 零依賴 ──────────────────────────────────────────────
const extRefs = [
  ...html.matchAll(/(?:src|href)\s*=\s*"https?:\/\/[^"]*"/g),
  ...html.matchAll(/@import|url\(\s*https?:/g)
];
if (extRefs.length) err('出現外部資源引用 ' + extRefs.length + ' 處，違反單檔零依賴');

// ── 6. 真實客戶資料（棘輪：不得比基線更多，新增即 ERROR）──────
const pii = [];
const nameRe = /[\u4e00-\u9fa5A-Za-z0-9]{2,14}(?:股份有限公司|有限公司|企業社|實業社|商行|工業社)/g;
const foundNames = Array.from(html.matchAll(nameRe));
foundNames.forEach(m => {
  pii.push('疑似公司名「' + m[0] + '」（第 ' + (html.slice(0, m.index).split('\n').length) + ' 行）');
});
// 8 碼數字＝統編樣式；白名單為程式常數
const NUM_OK = new Set(['86400000']);
const foundTax = Array.from(html.matchAll(/(?<![\d.])\d{8}(?![\d.])/g)).filter(m => !NUM_OK.has(m[0]));
foundTax.forEach(m => {
  pii.push('疑似統編「' + m[0] + '」（第 ' + (html.slice(0, m.index).split('\n').length) + ' 行）');
});

const BASE_FILE = 'tools/pii-baseline.json';
let base = { companyNames: 0, taxIds: 0 };
if (exists(BASE_FILE)) {
  try { base = Object.assign(base, JSON.parse(read(BASE_FILE))); }
  catch (e) { warn('讀不到 ' + BASE_FILE + '，以 0 為基線'); }
}
pii.forEach(msg => warn('PII：' + msg + ' —— repo 是公開的'));
if (foundNames.length > base.companyNames) {
  err('疑似公司名由基線 ' + base.companyNames + ' 增至 ' + foundNames.length + ' 筆（新增的不得進 repo）');
}
if (foundTax.length > base.taxIds) {
  err('疑似統編由基線 ' + base.taxIds + ' 增至 ' + foundTax.length + ' 筆（新增的不得進 repo）');
}
if (foundNames.length < base.companyNames || foundTax.length < base.taxIds) {
  warn('PII 已低於基線（公司名 ' + foundNames.length + '/' + base.companyNames +
    '、統編 ' + foundTax.length + '/' + base.taxIds + '）：請下調 ' + BASE_FILE + ' 並把 --strict 打開');
}

// ── 7. 工具腳本不得寫死本機路徑 ────────────────────────────
function walk(dir) {
  return fs.readdirSync(path.join(ROOT, dir), { withFileTypes: true }).flatMap(d => {
    const rel = path.join(dir, d.name);
    return d.isDirectory() ? walk(rel) : [rel];
  });
}
const scripts = (exists('tools') ? walk('tools') : []).filter(f => /\.(js|mjs|py|sh)$/.test(f));
const SELF = path.join('tools', 'check-repo.js');
scripts.forEach(f => {
  if (f === SELF) return;                       // 本檔必須包含偵測字串
  const t = read(f);
  const needle = ['', 'home', 'arthur'].join('/');
  if (t.includes(needle) || t.includes('C:' + '\\Users')) {
    err(f + ' 寫死了本機絕對路徑，乾淨 clone 上會失敗（改用 __dirname 相對路徑）');
  }
});

// ── 8. 文件與檔案存在性 ────────────────────────────────────
['AGENTS.md', 'README.md', 'docs/ARCHITECTURE.md', 'docs/DATA-CONTRACT.md', 'docs/VERIFICATION.md', 'LICENSE']
  .forEach(f => { if (!exists(f)) err('缺少文件：' + f); });
['report.html.bak', 'report.html.orig', 'customer.xlsx'].forEach(f => {
  if (exists(f)) warn('repo 內有不該版控的檔案：' + f + '（git 本身就是備份）');
});

// ── 報告 ──────────────────────────────────────────────────
function report() {
  if (STRICT && warns.length) {
    warns.forEach(w => errors.push('（--strict）' + w));
    warns.length = 0;
  }
  if (warns.length) {
    console.log('  ⚠ 警告 ' + warns.length + ' 項：');
    warns.forEach(w => console.log('    - ' + w));
  }
  if (errors.length) {
    console.log('  ✗ 錯誤 ' + errors.length + ' 項：');
    errors.forEach(e => console.log('    - ' + e));
    console.log('\n檢查失敗：' + errors.length + ' 個錯誤、' + warns.length + ' 個警告');
    process.exit(1);
  }
  console.log('  ✓ repo 自我檢查通過（區塊 ' + content.length + '、簡報 ' + (present || []).length +
    '、列印 ' + (print || []).length + '、版本 ' + vmVer + '）');
  process.exit(0);
}
report();
