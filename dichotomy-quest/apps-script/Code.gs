/**
 * 動物二分法闖關實驗室：學習歷程紀錄後端（Google Apps Script）
 * 放在一份新的 Google 試算表的「擴充功能 → Apps Script」裡使用。
 * 會自動建立兩個工作表：「學習紀錄」與「過關榜」。
 * 學生網頁在 GitHub Pages：https://nio203taiwan.github.io/science-sims/dichotomy-quest/
 */

const SHEET_LOG = '學習紀錄';
const SHEET_PASS = '過關榜';
const LOG_HEADERS = ['時間', '班級', '姓名', '活動', '得分', '滿分', '細節'];
const PASS_HEADERS = ['班級', '姓名', '總分', '過關時間', '各關分數'];

function doGet(e) {
  // GitHub Pages 版讀取過關榜：網址加上 ?action=board
  if (e && e.parameter && e.parameter.action === 'board') {
    return json_({ ok: true, result: getLeaderboard() });
  }
  return ContentService.createTextOutput('動物二分法闖關實驗室的紀錄後端已啟用。學生請到 https://nio203taiwan.github.io/science-sims/dichotomy-quest/');
}

// GitHub Pages 版寫入紀錄：POST {action: 'log' | 'pass', data: {...}}
function doPost(e) {
  try {
    const body = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    if (body.action === 'log') return json_({ ok: true, result: logEvent(body.data) });
    if (body.action === 'pass') return json_({ ok: true, result: submitPass(body.data) });
    return json_({ ok: false, error: 'unknown action' });
  } catch (err) {
    return json_({ ok: false, error: String(err) });
  }
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

function sheet_(name, headers) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sh = ss.getSheetByName(name);
  if (!sh) {
    sh = ss.insertSheet(name);
    sh.appendRow(headers);
    sh.setFrozenRows(1);
    sh.getRange(1, 1, 1, headers.length).setFontWeight('bold').setBackground('#d1fae5');
  }
  return sh;
}

// 清理學生輸入：限制長度，並避免被試算表當成公式
function clean_(value, maxLen) {
  let s = String(value == null ? '' : value).trim().slice(0, maxLen || 200);
  if (/^[=+\-@]/.test(s)) s = "'" + s;
  return s;
}

function num_(value) {
  const n = Number(value);
  return isFinite(n) ? n : '';
}

function logEvent(ev) {
  ev = ev || {};
  const sh = sheet_(SHEET_LOG, LOG_HEADERS);
  sh.appendRow([
    new Date(),
    clean_(ev.cls, 10),
    clean_(ev.name, 12),
    clean_(ev.activity, 30),
    ev.score == null ? '' : num_(ev.score),
    ev.max == null ? '' : num_(ev.max),
    clean_(ev.detail, 1000)
  ]);
  return true;
}

function submitPass(entry) {
  entry = entry || {};
  const cls = clean_(entry.cls, 10);
  const name = clean_(entry.name, 12);
  const total = num_(entry.total);
  if (!cls || !name || total === '') return false;

  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const sh = sheet_(SHEET_PASS, PASS_HEADERS);
    const values = sh.getDataRange().getValues();
    for (let r = 1; r < values.length; r++) {
      if (String(values[r][0]) === cls && String(values[r][1]) === name) {
        if (total > Number(values[r][2])) {
          sh.getRange(r + 1, 3, 1, 3).setValues([[total, new Date(), clean_(entry.detail, 300)]]);
        }
        return true;
      }
    }
    sh.appendRow([cls, name, total, new Date(), clean_(entry.detail, 300)]);
    return true;
  } finally {
    lock.releaseLock();
  }
}

function getLeaderboard() {
  const sh = sheet_(SHEET_PASS, PASS_HEADERS);
  const values = sh.getDataRange().getValues();
  const rows = [];
  for (let r = 1; r < values.length; r++) {
    const v = values[r];
    if (!v[0] || !v[1]) continue;
    rows.push({
      cls: String(v[0]).replace(/^'/, ''),
      name: String(v[1]).replace(/^'/, ''),
      total: Number(v[2]) || 0,
      time: v[3] instanceof Date ? v[3].toISOString() : String(v[3])
    });
  }
  return rows;
}
