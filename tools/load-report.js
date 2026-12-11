'use strict';
// 從 report.html 抽出主 <script> 直接載入為 module —— 零依賴、無副本、不會漂移。
// 主 script 本身即 Node-safe（無頂層 DOM 呼叫），因此不需要任何 stub。
const fs = require('fs');
const path = require('path');
const Module = require('module');

const REPORT = path.join(__dirname, '..', 'report.html');

function extractMainScript(html) {
  const re = /<script\b[^>]*>([\s\S]*?)<\/script>/g;
  let best = '';
  let m;
  while ((m = re.exec(html)) !== null) {
    if (m[1].length > best.length) best = m[1];
  }
  return best;
}

function loadReport(file) {
  const target = file || REPORT;
  const html = fs.readFileSync(target, 'utf8');
  const code = extractMainScript(html);
  if (!code.trim()) throw new Error('在 ' + target + ' 找不到主 <script>');

  const mod = new Module(target, null);
  mod.filename = target;
  mod.paths = Module._nodeModulePaths(path.dirname(target));
  mod._compile(code, target);
  return mod.exports;
}

module.exports = { loadReport, extractMainScript, REPORT };
