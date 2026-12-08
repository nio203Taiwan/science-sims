/**
 * 馬公國小公播頻道第四台｜科學影片系統後端（Google Apps Script）
 * 放在一份新的 Google 試算表的「擴充功能 → Apps Script」裡使用。
 * 會自動建立工作表「影片」。
 *
 * 學生上傳頁（GitHub Pages）：https://nio203taiwan.github.io/science-sims/science-tv/upload/
 * 流程：網頁先向這裡要一個 Google 雲端硬碟的「續傳上傳網址」，
 *       再由學生的瀏覽器把影片分段直接傳進老師的雲端資料夾（檔案再大都不經過 Apps Script），
 *       傳完後回報這裡，寫進「影片」工作表。
 */

// 影片存放的雲端資料夾：「科學youtuber」
const FOLDER_ID = '1u8gF3TWuT_Net-8lSb34pMuScZOFoQKZ';
// 只接受從這個網站來的上傳
const ALLOWED_ORIGIN = 'https://nio203taiwan.github.io';
const MAX_BYTES = 4 * 1024 * 1024 * 1024; // 單支影片上限 4 GB

const SHEET_VIDEO = '影片';
const VIDEO_HEADERS = ['上傳時間', '班級', '姓名', '影片標題', '科學主題', '影片說明', '檔名', '大小(MB)', '雲端連結', '檔案ID', 'YouTube網址', '狀態'];

function doGet(e) {
  return ContentService.createTextOutput('第四台科學影片系統的後端已啟用。學生上傳請到 https://nio203taiwan.github.io/science-sims/science-tv/upload/');
}

// POST {action: 'ping' | 'start' | 'done', data: {...}}
function doPost(e) {
  try {
    const body = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    if (body.action === 'ping') return json_({ ok: true, result: 'pong' });
    if (body.action === 'start') return json_({ ok: true, result: startUpload(body.data) });
    if (body.action === 'done') return json_({ ok: true, result: finishUpload(body.data) });
    return json_({ ok: false, error: 'unknown action' });
  } catch (err) {
    return json_({ ok: false, error: String(err && err.message || err) });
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
    sh.getRange(1, 1, 1, headers.length).setFontWeight('bold').setBackground('#dbeafe');
  }
  return sh;
}

// 清理學生輸入：限制長度，並避免被試算表當成公式
function clean_(value, maxLen) {
  let s = String(value == null ? '' : value).replace(/[\r\n\t]+/g, ' ').trim().slice(0, maxLen || 200);
  if (/^[=+\-@]/.test(s)) s = "'" + s;
  return s;
}

// 檔名不能有的字元換掉
function safeName_(s) {
  return String(s || '').replace(/[\\\/:*?"<>|'\r\n\t]+/g, '').trim().slice(0, 40);
}

function stamp_() {
  return Utilities.formatDate(new Date(), 'Asia/Taipei', 'MMdd-HHmm');
}

/** 第一步：建立雲端硬碟的續傳上傳網址，交給學生瀏覽器直接上傳 */
function startUpload(d) {
  d = d || {};
  const cls = safeName_(d.cls), name = safeName_(d.name), title = safeName_(d.title);
  const size = Number(d.size);
  const mime = /^video\//.test(String(d.mime)) ? String(d.mime) : 'video/mp4';
  if (!cls || !name || !title) throw new Error('請填班級、姓名與影片標題');
  if (!(size > 0)) throw new Error('沒有選到影片檔');
  if (size > MAX_BYTES) throw new Error('影片太大了（上限 4 GB）');

  const ext = (String(d.fileName || '').match(/\.([A-Za-z0-9]{2,5})$/) || [, 'mp4'])[1].toLowerCase();
  const fileName = cls + '_' + name + '_' + title + '_' + stamp_() + '.' + ext;

  const res = UrlFetchApp.fetch('https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&supportsAllDrives=true', {
    method: 'post',
    contentType: 'application/json; charset=UTF-8',
    payload: JSON.stringify({
      name: fileName,
      mimeType: mime,
      parents: [FOLDER_ID],
      description: '班級：' + cls + '\n姓名：' + name + '\n標題：' + title + '\n主題：' + safeName_(d.topic) + '\n說明：' + String(d.desc || '').slice(0, 300)
    }),
    headers: {
      Authorization: 'Bearer ' + ScriptApp.getOAuthToken(),
      Origin: ALLOWED_ORIGIN, // 讓學生的瀏覽器可以跨網域直接上傳
      'X-Upload-Content-Type': mime,
      'X-Upload-Content-Length': String(size)
    },
    muteHttpExceptions: true
  });
  if (res.getResponseCode() !== 200) throw new Error('雲端硬碟拒絕建立上傳（' + res.getResponseCode() + '）');
  const h = res.getAllHeaders();
  const url = h.Location || h.location;
  if (!url) throw new Error('沒有拿到上傳網址');
  return { uploadUrl: url, fileName: fileName };
}

/** 第二步：瀏覽器傳完後回報，確認檔案真的在資料夾裡，再寫進試算表 */
function finishUpload(d) {
  d = d || {};
  const id = String(d.fileId || '');
  if (!/^[A-Za-z0-9_-]{10,}$/.test(id)) throw new Error('檔案代碼不正確');
  const file = DriveApp.getFileById(id);
  let inFolder = false;
  const parents = file.getParents();
  while (parents.hasNext()) if (parents.next().getId() === FOLDER_ID) inFolder = true;
  if (!inFolder) throw new Error('檔案不在第四台的資料夾裡');

  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const sh = sheet_(SHEET_VIDEO, VIDEO_HEADERS);
    // 同一個檔案只記一次
    const ids = sh.getLastRow() > 1 ? sh.getRange(2, 10, sh.getLastRow() - 1, 1).getValues().map(function (r) { return String(r[0]); }) : [];
    if (ids.indexOf(id) < 0) {
      sh.appendRow([
        new Date(),
        clean_(d.cls, 20),
        clean_(d.name, 20),
        clean_(d.title, 60),
        clean_(d.topic, 20),
        clean_(d.desc, 300),
        file.getName(),
        Math.round(file.getSize() / 1048576 * 10) / 10,
        file.getUrl(),
        id,
        '',
        '待上傳YouTube'
      ]);
    }
  } finally {
    lock.releaseLock();
  }
  return { fileName: file.getName() };
}

/** 部署前可在編輯器裡手動執行一次，完成授權並確認資料夾讀得到 */
function testSetup() {
  const folder = DriveApp.getFolderById(FOLDER_ID);
  sheet_(SHEET_VIDEO, VIDEO_HEADERS);
  Logger.log('資料夾：' + folder.getName() + '，試算表工作表已就緒');
}
