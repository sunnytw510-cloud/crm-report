'use strict';
// commit 訊息格式檢查。
//   用法：
//     node tools/check-commit-msg.js .git/COMMIT_EDITMSG    （git hook）
//     node tools/check-commit-msg.js --range A..B           （CI）
//     echo "msg" | node tools/check-commit-msg.js -          （stdin）
//   格式：<type>(<scope>): <subject>
//     type  = feat | fix | docs | refactor | perf | test | build | ci | chore | revert
//     scope = 選填，建議寫版本（v1.51.0）或區塊 id（funnelSection）
//     subject = 1–72 字，說明「改了什麼」，不是「更新」
const fs = require('fs');
const { execSync } = require('child_process');

const TYPES = ['feat', 'fix', 'docs', 'refactor', 'perf', 'test', 'build', 'ci', 'chore', 'revert'];
const PATTERN = new RegExp('^(' + TYPES.join('|') + ')(\\([^)]+\\))?: .{1,72}$');
const BANNED = /^(update|updates|fix|fixes|change|changes|edit|wip|test|修改|更新|調整|修正)\.?$/i;

function checkSubject(subject, where) {
  const s = String(subject || '').trim();
  if (!s) return where + '：commit 訊息是空的';
  if (s.startsWith('Merge ')) return null;                  // 合併提交放行
  if (s.startsWith('Revert ')) return null;
  if (BANNED.test(s)) return where + '：「' + s + '」沒有說明改了什麼';
  if (!PATTERN.test(s)) {
    return where + '：格式不符 → 「' + s + '」\n'
      + '      應為 <type>(<scope>): <subject>，type ∈ ' + TYPES.join('/') + '\n'
      + '      例：feat(v1.51.0): 未合作原因新增「價格因素」大類\n'
      + '      例：docs: 補 ARCHITECTURE 的區塊對照表';
  }
  if (s.length > 72) return where + '：標題 ' + s.length + ' 字，超過 72';
  return null;
}

const arg = process.argv[2];
const problems = [];

if (arg === '--range') {
  const range = process.argv[3];
  if (!range || /^0{40}\.\./.test(range) || /\.\.0{40}$/.test(range)) {
    console.log('  ⚠ 首次推送或無比較基準，略過 commit 訊息檢查');
    process.exit(0);
  }
  let out = '';
  try {
    out = execSync('git log --format=%s ' + range, { stdio: ['ignore', 'pipe', 'ignore'] }).toString();
  } catch (e) {
    console.log('  ⚠ 無法解析範圍 ' + range + '，略過檢查');
    process.exit(0);
  }
  out.split('\n').filter(Boolean).forEach((s, i) => {
    const p = checkSubject(s, '第 ' + (i + 1) + ' 個 commit');
    if (p) problems.push(p);
  });
} else {
  let text = '';
  if (!arg || arg === '-') text = fs.readFileSync(0, 'utf8');
  else text = fs.readFileSync(arg, 'utf8');
  // 略過註解行與空行，取第一個實質行
  const line = text.split('\n').map(l => l.trim()).find(l => l && !l.startsWith('#'));
  const p = checkSubject(line, 'commit');
  if (p) problems.push(p);
}

if (problems.length) {
  console.log('  ✗ commit 訊息不合規範：');
  problems.forEach(p => console.log('    - ' + p));
  process.exit(1);
}
console.log('  ✓ commit 訊息格式正確');
