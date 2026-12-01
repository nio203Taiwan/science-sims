/**
 * 奧斯特（厄斯特）發現電流磁效應｜影片觀看檢測：答題歷程紀錄後端（Google Apps Script）
 * 放在一份新的 Google 試算表的「擴充功能 → Apps Script」裡使用。
 * 會自動建立兩個工作表：
 *   「作答歷程」：每一次報到、每一題的每一次作答、完成、重新作答，各一列
 *   「成績總表」：每位學生一列（第一次完成的分數、最高分、完成次數、最近答錯與看提示才答對的題號）
 * 學生網頁在 GitHub Pages：https://nio203taiwan.github.io/science-sims/oersted-story/
 */

const SHEET_LOG = '作答歷程';
const SHEET_SUM = '成績總表';
const LOG_HEADERS = ['時間', '班級', '姓名', '第幾次作答', '活動', '題號', '學生的答案', '結果', '這題第幾次作答', '得分', '備註'];
const SUM_HEADERS = ['班級', '姓名', '第一次完成分數', '最高分', '最近一次分數', '完成次數', '最近一次第一次就答對題數', '最近一次答錯題號', '最近一次看提示才答對題號', '最近一次各題作答次數', '最近一次用時（秒）', '第一次完成時間', '最近完成時間'];

function doGet(e) {
  if (e && e.parameter && e.parameter.action === 'ping') return json_({ ok: true, result: 'pong' });
  return ContentService.createTextOutput('奧斯特影片檢測的紀錄後端已啟用。學生請到 https://nio203taiwan.github.io/science-sims/oersted-story/');
}

// GitHub Pages 版寫入紀錄：POST {action: 'log' | 'finish', data: {...}}
function doPost(e) {
  try {
    const body = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    if (body.action === 'log') return json_({ ok: true, result: logEvent(body.data) });
    if (body.action === 'finish') return json_({ ok: true, result: submitFinish(body.data) });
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
    sh.getRange(1, 1, 1, headers.length).setFontWeight('bold').setBackground('#e0f2fe');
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
    ev.run == null ? '' : num_(ev.run),
    clean_(ev.activity, 20),
    ev.q == null ? '' : num_(ev.q),
    clean_(ev.answer, 120),
    clean_(ev.result, 10),
    ev.attempt == null ? '' : num_(ev.attempt),
    ev.score == null ? '' : num_(ev.score),
    clean_(ev.detail, 200)
  ]);
  return true;
}

function submitFinish(d) {
  d = d || {};
  const cls = clean_(d.cls, 10);
  const name = clean_(d.name, 12);
  const score = num_(d.score);
  if (!cls || !name || score === '') return false;

  // 完成也記一筆在作答歷程
  logEvent({ cls: d.cls, name: d.name, run: d.run, activity: '完成', score: d.score, detail: '各題作答次數：' + String(d.tries || '') });

  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const sh = sheet_(SHEET_SUM, SUM_HEADERS);
    const now = new Date();
    const latest = [score, num_(d.first), clean_(d.wrong, 30), clean_(d.hinted, 30), clean_(d.tries, 200), num_(d.secs)];
    const values = sh.getDataRange().getValues();
    for (let r = 1; r < values.length; r++) {
      if (String(values[r][0]).replace(/^'/, '') === String(cls).replace(/^'/, '') &&
          String(values[r][1]).replace(/^'/, '') === String(name).replace(/^'/, '')) {
        const best = Math.max(Number(values[r][3]) || 0, score);
        const count = (Number(values[r][5]) || 0) + 1;
        // 第 3 欄「第一次完成分數」與第 12 欄「第一次完成時間」不覆蓋
        sh.getRange(r + 1, 4, 1, 3).setValues([[best, score, count]]);
        sh.getRange(r + 1, 7, 1, 5).setValues([[latest[1], latest[2], latest[3], latest[4], latest[5]]]);
        sh.getRange(r + 1, 13).setValue(now);
        return true;
      }
    }
    sh.appendRow([cls, name, score, score, score, 1, latest[1], latest[2], latest[3], latest[4], latest[5], now, now]);
    return true;
  } finally {
    lock.releaseLock();
  }
}
