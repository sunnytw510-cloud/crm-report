'use strict';
// 口徑回歸測試：用合成資料驗證「統計結果」而不是「畫面」。
// 這是唯一能擋住「數字算錯但畫面正常」的檢查，改任何計算都必須讓它全綠。
const { loadReport } = require('./load-report.js');
const fx = require('./fixtures/cases.json');

const M = loadReport();

let pass = 0;
const fails = [];

function canon(v) {
  if (Array.isArray(v)) return v.map(canon);
  if (v && typeof v === 'object') {
    const o = {};
    Object.keys(v).sort().forEach(k => { o[k] = canon(v[k]); });
    return o;
  }
  return v;
}
function eq(name, got, want) {
  const g = JSON.stringify(canon(got));
  const w = JSON.stringify(canon(want));
  if (g === w) { pass++; return; }
  fails.push(name + '\n      got  = ' + g + '\n      want = ' + w);
}
function ok(name, cond, extra) {
  if (cond) { pass++; return; }
  fails.push(name + (extra ? '  → ' + extra : ''));
}

const E = fx.expect;

// ── 樣板列 ──────────────────────────────────────────────
const rows = M.filterTemplateRows(fx.rows.slice());
eq('樣板列濾除後筆數', rows.length, E.templateFiltered);
ok('只填序號的列被濾掉', !rows.some(r => r['公司名稱'] === undefined && r['序號'] === '9'));

// ── 狀態統計 ────────────────────────────────────────────
const st = M.computeStats(rows);
eq('狀態分布', st.byStatus, E.byStatus);
eq('課別分布（含未填標籤）', st.byKe, E.byKe);
eq('類別件數（四勾選欄各計一次）', st.byCategory, E.byCategory);
eq('狀態四大桶', M.computeStatusBuckets(st.byStatus).buckets.map(b => ({ label: b.label, count: b.count })),
  Object.keys(E.statusBuckets).map(k => ({ label: k, count: E.statusBuckets[k] })));

// 核心規則：導入有值但結案空白 → 不算合作成功
const rowJi = rows.find(r => r['公司名稱'] === '測試己');
eq('導入有值但未結案 → 進行中', M.classifyStatus(rowJi), '進行中');
// 核心規則：結案寫「導入完成」但導入空白 → 狀態算成功，但原因分析要列為異常
const rowGeng = rows.find(r => r['公司名稱'] === '測試庚');
eq('結案導入完成（導入空白）→ 合作成功', M.classifyStatus(rowGeng), '合作成功');

// ── 漏斗 ────────────────────────────────────────────────
eq('漏斗各里程碑筆數', M.computeFunnel(rows).counts, E.funnelCounts);

// ── 類別互斥桶（佔比用，不可用件數口徑）────────────────
const ca = M.computeCategoryAnalysis(rows);
const catMap = {};
ca.items.forEach(it => { catMap[it.cat] = { total: it.total, coop: it.coop }; });
eq('類別互斥桶', catMap, E.categoryBuckets);
eq('互斥桶合計＝案件數', ca.items.reduce((s, it) => s + it.total, 0), rows.length);

// 多勾客戶必須同時出現在兩個類別
const zero = ca.items.find(it => it.cat === '零擔');
const oneP = ca.items.find(it => it.cat === '1P(SCM)');
ok('多勾（零擔+1P）同時計入兩桶', zero && oneP && zero.total >= 1 && oneP.total >= 1);

// ── 未合作原因 ──────────────────────────────────────────
const dr = M.computeDropReasonAnalysis(rows);
eq('未合作原因：案件數', dr.total, E.dropReason.total);
eq('未合作原因：已結案數', dr.closedAll, E.dropReason.closedAll);
eq('未合作原因：已導入數', dr.imported, E.dropReason.imported);
eq('未合作原因：資料異常數（結案導入完成但導入空白）', dr.anomaly, E.dropReason.anomaly);

// ── 期間（月粒度）──────────────────────────────────────
const p = M.applyPeriod(rows, { preset: 'all', from: '2026-09', to: '2026-09' });
eq('2026-09 筆數', p.rows.length, E.period202609);
ok('期間外的列不計入', p.rows.every(r => String(r['填單日期']).slice(0, 7) === '2026-09'));

// ── 空值標籤 ────────────────────────────────────────────
eq('空值標籤帶維度', M.blankLabel('課別'), '(課別未填)');

// ── 結果 ────────────────────────────────────────────────
if (fails.length) {
  console.log('  ✗ 失敗 ' + fails.length + ' 項：');
  fails.forEach(f => console.log('    - ' + f));
  console.log('\n通過 ' + pass + ' / 失敗 ' + fails.length);
  process.exit(1);
}
console.log('  ✓ 口徑回歸全數通過（' + pass + ' 項）');
