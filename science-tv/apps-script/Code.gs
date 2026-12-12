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
const VIDEO_HEADERS = ['上傳時間', '班級', '姓名', '影片標題', '科學主題', '影片說明', '檔名', '大小(MB)', '雲端連結', '檔案ID', 'YouTube網址', '狀態', 'AI檔案', 'AI初評'];
const COL_FILEID = 10, COL_AIFILE = 13, COL_AIFIRST = 14;

// AI 小助教的品質標準：老師直接在試算表「品質標準」分頁增修，下一次對話就生效
const SHEET_RUBRIC = '品質標準';
const RUBRIC_HEADERS = ['項目', '標準說明', '啟用（是/否）'];
const RUBRIC_DEFAULTS = [
  ['畫面清楚', '實驗器材和現象看得清楚，畫面不太晃，光線足夠', '是'],
  ['聲音清楚', '旁白聽得清楚，說話速度適中，背景噪音不會蓋過聲音', '是'],
  ['科學問題', '影片開頭有說出要探討的問題或想讓觀眾知道的事', '是'],
  ['實驗過程', '步驟有實際示範，觀眾看完能跟著做', '是'],
  ['科學解釋', '有用科學概念解釋看到的現象，說法正確', '是'],
  ['影片長度', '大約 1 到 3 分鐘，沒有太多和主題無關的片段', '是'],
  ['安全', '沒有危險操作；如果有用到火、熱水、刀具等，要有安全提醒', '是'],
  ['個資保護', '影片裡不出現全名、學號、住址、電話等個人資料', '是']
];
const SHEET_CHAT = 'AI對話';
const CHAT_HEADERS = ['時間', '班級', '姓名', '影片標題', '檔案ID', '誰說的', '內容'];
const MAX_TURNS = 10; // 每支影片學生最多問幾次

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
    if (body.action === 'review') return json_({ ok: true, result: aiReview(body.data) });
    if (body.action === 'chat') return json_({ ok: true, result: aiChat(body.data) });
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
        '待上傳YouTube',
        '',
        ''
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
  rubricSheet_();
  sheet_(SHEET_CHAT, CHAT_HEADERS);
  const key = PropertiesService.getScriptProperties().getProperty('GEMINI_API_KEY');
  Logger.log('資料夾：' + folder.getName() + '，工作表已就緒。AI 金鑰：' + (key ? '已設定' : '尚未設定（專案設定 → 指令碼屬性 → GEMINI_API_KEY）'));
}

// ==================== AI 小助教（Google Gemini） ====================
// 金鑰放在「專案設定 → 指令碼屬性」：GEMINI_API_KEY（必填）、GEMINI_MODEL（選填）
const GEMINI_BASE = 'https://generativelanguage.googleapis.com';
const DEFAULT_MODEL = 'gemini-3.8-flash';
const TRANSFER_CHUNK = 16 * 1024 * 1024; // 從雲端硬碟搬到 Gemini 時每段 16 MB

function gemini_() {
  const p = PropertiesService.getScriptProperties();
  const key = p.getProperty('GEMINI_API_KEY');
  if (!key) throw new Error('老師還沒設定 AI 金鑰');
  return { key: key, model: p.getProperty('GEMINI_MODEL') || DEFAULT_MODEL };
}

function rubricSheet_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sh = ss.getSheetByName(SHEET_RUBRIC);
  if (!sh) {
    sh = ss.insertSheet(SHEET_RUBRIC);
    sh.getRange(1, 1, 1, 3).setValues([RUBRIC_HEADERS]).setFontWeight('bold').setBackground('#fef3c7');
    sh.getRange(2, 1, RUBRIC_DEFAULTS.length, 3).setValues(RUBRIC_DEFAULTS);
    sh.setFrozenRows(1);
    sh.setColumnWidth(2, 420);
  }
  return sh;
}

function rubric_() {
  const values = rubricSheet_().getDataRange().getValues();
  const out = [];
  for (let r = 1; r < values.length; r++) {
    const item = String(values[r][0] || '').trim();
    const on = String(values[r][2] || '是').trim();
    if (item && !/^(否|no|n|x|停用)$/i.test(on)) out.push('- ' + item + '：' + String(values[r][1] || '').trim());
  }
  return out.join('\n');
}

function findVideoRow_(fileId) {
  const sh = sheet_(SHEET_VIDEO, VIDEO_HEADERS);
  const n = sh.getLastRow() - 1;
  if (n < 1) return null;
  const rows = sh.getRange(2, 1, n, VIDEO_HEADERS.length).getValues();
  for (let i = 0; i < rows.length; i++) {
    if (String(rows[i][COL_FILEID - 1]) === fileId) {
      const v = rows[i];
      return { sh: sh, row: i + 2, cls: String(v[1]), name: String(v[2]), title: String(v[3]), topic: String(v[4]), desc: String(v[5]), aiFile: String(v[COL_AIFILE - 1] || '') };
    }
  }
  return null;
}

// 把雲端硬碟裡的影片分段搬到 Gemini 檔案區（檔案保留 48 小時），回傳 { uri, mime }
function transferToGemini_(fileId, g) {
  const token = ScriptApp.getOAuthToken();
  const file = DriveApp.getFileById(fileId);
  const size = file.getSize();
  const mime = file.getMimeType() || 'video/mp4';
  const start = UrlFetchApp.fetch(GEMINI_BASE + '/upload/v1beta/files', {
    method: 'post',
    contentType: 'application/json',
    headers: {
      'x-goog-api-key': g.key,
      'X-Goog-Upload-Protocol': 'resumable',
      'X-Goog-Upload-Command': 'start',
      'X-Goog-Upload-Header-Content-Length': String(size),
      'X-Goog-Upload-Header-Content-Type': mime
    },
    payload: JSON.stringify({ file: { display_name: fileId } }),
    muteHttpExceptions: true
  });
  if (start.getResponseCode() !== 200) throw new Error('AI 收不到影片（' + start.getResponseCode() + '）');
  const h = start.getAllHeaders();
  const url = h['x-goog-upload-url'] || h['X-Goog-Upload-URL'] || h['X-Goog-Upload-Url'];
  if (!url) throw new Error('AI 沒有給上傳位置');

  let offset = 0, result = null;
  while (offset < size) {
    const end = Math.min(offset + TRANSFER_CHUNK, size);
    const part = UrlFetchApp.fetch('https://www.googleapis.com/drive/v3/files/' + fileId + '?alt=media&supportsAllDrives=true', {
      headers: { Authorization: 'Bearer ' + token, Range: 'bytes=' + offset + '-' + (end - 1) },
      muteHttpExceptions: true
    });
    if (part.getResponseCode() !== 206 && part.getResponseCode() !== 200) throw new Error('讀不到雲端影片（' + part.getResponseCode() + '）');
    const last = end >= size;
    const up = UrlFetchApp.fetch(url, {
      method: 'post',
      contentType: 'application/octet-stream',
      headers: { 'X-Goog-Upload-Command': last ? 'upload, finalize' : 'upload', 'X-Goog-Upload-Offset': String(offset) },
      payload: part.getContent(),
      muteHttpExceptions: true
    });
    if (up.getResponseCode() !== 200) throw new Error('影片交給 AI 時中斷（' + up.getResponseCode() + '）');
    if (last) result = JSON.parse(up.getContentText());
    offset = end;
  }
  const f = result && result.file;
  if (!f || !f.name) throw new Error('AI 沒有收到完整影片');

  // 等 Gemini 處理完影片
  let state = f.state, info = f;
  for (let i = 0; i < 40 && state === 'PROCESSING'; i++) {
    Utilities.sleep(3000);
    info = JSON.parse(UrlFetchApp.fetch(GEMINI_BASE + '/v1beta/' + f.name, { headers: { 'x-goog-api-key': g.key } }).getContentText());
    state = info.state;
  }
  if (state !== 'ACTIVE') throw new Error('AI 處理影片太久，請稍後再按一次「請 AI 看影片」');
  return { uri: info.uri, mime: info.mimeType || mime, name: info.name };
}

function aiFileOk_(aiFile, g) {
  if (!aiFile) return null;
  try {
    const a = JSON.parse(aiFile);
    const res = UrlFetchApp.fetch(GEMINI_BASE + '/v1beta/' + a.name, { headers: { 'x-goog-api-key': g.key }, muteHttpExceptions: true });
    if (res.getResponseCode() === 200 && JSON.parse(res.getContentText()).state === 'ACTIVE') return a;
  } catch (e) {}
  return null;
}

function systemPrompt_(v) {
  return [
    '你是馬公國小「公播頻道第四台」的 AI 小助教，正在陪一位國小科學班學生檢查他拍的科學影片。',
    '學生資料：' + v.cls + ' ' + v.name + '；影片標題：「' + v.title + '」；主題：' + v.topic + '；學生的說明：' + (v.desc || '（沒寫）'),
    '',
    '請依照老師訂的品質標準檢查影片（老師可能隨時修改，請以這份為準）：',
    rubric_(),
    '',
    '說話方式：',
    '- 一律使用繁體中文，用國小高年級聽得懂的話，語氣溫暖、像鼓勵學生的老師。',
    '- 第一次回覆：先說一句這支影片做得好的地方，然後逐項列出品質標準，每項用「✅ 做到了」或「🔧 可以更好」開頭，附上影片中的具體時間點（例如 0:35）和你看到或聽到的內容當證據。',
    '- 「🔧 可以更好」的項目要給一個具體、學生自己做得到的修改方法。',
    '- 科學解釋若有錯，要溫和指出，並用提問引導學生自己想出正確說法，不要直接把答案講完。',
    '- 最後問學生一個問題，鼓勵他回覆討論或說說打算怎麼改。',
    '- 之後的對話：回答學生的問題，簡短（150 字內），聚焦在怎麼讓影片更好。',
    '- 不要打分數，也不要說會不會入選，分數由老師和評審決定。',
    '- 只聊這支影片和相關的科學內容；學生問別的事，就溫和地帶回影片。',
    '- 如果影片裡出現全名、學號、電話、住址等個資，要提醒學生剪掉。'
  ].join('\n');
}

function callGemini_(g, v, aiFile, history) {
  const contents = [{
    role: 'user',
    parts: [{ file_data: { mime_type: aiFile.mime, file_uri: aiFile.uri } }, { text: '這是我拍的影片，請幫我檢查。' }]
  }];
  (history || []).forEach(function (m) {
    contents.push({ role: m.role === 'ai' ? 'model' : 'user', parts: [{ text: String(m.text || '').slice(0, 1500) }] });
  });
  const res = UrlFetchApp.fetch(GEMINI_BASE + '/v1beta/models/' + encodeURIComponent(g.model) + ':generateContent', {
    method: 'post',
    contentType: 'application/json',
    headers: { 'x-goog-api-key': g.key },
    payload: JSON.stringify({
      system_instruction: { parts: [{ text: systemPrompt_(v) }] },
      contents: contents,
      generationConfig: { maxOutputTokens: 4096 }
    }),
    muteHttpExceptions: true
  });
  const code = res.getResponseCode();
  if (code !== 200) {
    console.error('Gemini ' + code + ': ' + res.getContentText().slice(0, 500));
    throw new Error(code === 429 ? 'AI 現在太忙，請過一分鐘再試' : 'AI 暫時沒有回應（' + code + '）');
  }
  const j = JSON.parse(res.getContentText());
  const c = j.candidates && j.candidates[0];
  const text = c && c.content && c.content.parts ? c.content.parts.map(function (p) { return p.thought ? '' : (p.text || ''); }).join('').trim() : '';
  if (!text) throw new Error('AI 這次沒有回覆，請再試一次');
  return text;
}

function logChat_(v, fileId, who, text) {
  sheet_(SHEET_CHAT, CHAT_HEADERS).appendRow([new Date(), clean_(v.cls, 20), clean_(v.name, 20), clean_(v.title, 60), fileId, who, clean_(text, 5000)]);
}

/** 上傳完成後：把影片交給 AI，取得第一次的檢查回饋 */
function aiReview(d) {
  const fileId = String((d && d.fileId) || '');
  const v = findVideoRow_(fileId);
  if (!v) throw new Error('找不到這支影片的紀錄');
  const g = gemini_();
  let aiFile = aiFileOk_(v.aiFile, g);
  if (!aiFile) {
    aiFile = transferToGemini_(fileId, g);
    v.sh.getRange(v.row, COL_AIFILE).setValue(JSON.stringify(aiFile));
  }
  const reply = callGemini_(g, v, aiFile, []);
  v.sh.getRange(v.row, COL_AIFIRST).setValue(clean_(reply, 5000));
  logChat_(v, fileId, 'AI', reply);
  return { reply: reply };
}

/** 學生回覆 AI：history 是之前的對話（含 AI 第一次回饋），最後一則是學生剛說的話 */
function aiChat(d) {
  d = d || {};
  const fileId = String(d.fileId || '');
  const history = Array.isArray(d.history) ? d.history.slice(-2 * MAX_TURNS - 1) : [];
  const last = history[history.length - 1];
  if (!last || last.role !== 'student' || !String(last.text || '').trim()) throw new Error('請先輸入想說的話');
  const asked = history.filter(function (m) { return m.role === 'student'; }).length;
  if (asked > MAX_TURNS) throw new Error('這支影片已經聊很多了，可以修改影片後再上傳一次，或直接問老師喔！');
  const v = findVideoRow_(fileId);
  if (!v) throw new Error('找不到這支影片的紀錄');
  const g = gemini_();
  let aiFile = aiFileOk_(v.aiFile, g);
  if (!aiFile) {
    aiFile = transferToGemini_(fileId, g);
    v.sh.getRange(v.row, COL_AIFILE).setValue(JSON.stringify(aiFile));
  }
  logChat_(v, fileId, '學生', last.text);
  const reply = callGemini_(g, v, aiFile, history);
  logChat_(v, fileId, 'AI', reply);
  return { reply: reply };
}
