/**
 * Kamaju ST + Deklarasi - private storage API.
 *
 * Deploy as a Web app (Execute as: Me, Who has access: Anyone). The URL is public,
 * so every request must carry SECRET (Script property) in the JSON body.
 * Data lives in a Google Sheet (tabs "Records" and "Settings"); files (signatures,
 * receipts) live in a private Drive folder. Nothing here is shared publicly.
 *
 * Script properties (Project settings > Script properties):
 *   SECRET     - long random string, same value as GAS_SECRET on Vercel
 *   SHEET_ID   - id of the Google Sheet used as the database
 *   FOLDER_ID  - id of the Drive folder that holds uploaded files
 * Run setup() once from the editor to create the sheet + folder automatically.
 */

function setup() {
  var props = PropertiesService.getScriptProperties();
  if (!props.getProperty('SECRET')) props.setProperty('SECRET', Utilities.getUuid() + Utilities.getUuid());
  if (!props.getProperty('SHEET_ID')) {
    var ss = SpreadsheetApp.create('Kamaju ST + Deklarasi (database)');
    props.setProperty('SHEET_ID', ss.getId());
  }
  if (!props.getProperty('FOLDER_ID')) {
    var f = DriveApp.createFolder('Kamaju ST + Deklarasi (files)');
    props.setProperty('FOLDER_ID', f.getId());
  }
  var sheet = SpreadsheetApp.openById(props.getProperty('SHEET_ID'));
  ensureTab_(sheet, 'Records', ['code', 'type', 'status', 'createdAt', 'updatedAt', 'nama', 'nrp', 'json']);
  ensureTab_(sheet, 'Settings', ['key', 'value']);
  Logger.log('SECRET (copy to Vercel as GAS_SECRET): ' + props.getProperty('SECRET'));
  Logger.log('Sheet: ' + sheet.getUrl());
}

function ensureTab_(ss, name, header) {
  var sh = ss.getSheetByName(name);
  if (!sh) {
    sh = ss.insertSheet(name);
    sh.appendRow(header);
    sh.setFrozenRows(1);
  }
  var first = ss.getSheetByName('Sheet1');
  if (first && ss.getSheets().length > 1 && first.getLastRow() === 0) ss.deleteSheet(first);
  return sh;
}

function doGet() {
  return json_({ ok: true, data: 'Kamaju storage API. Use POST.' });
}

function doPost(e) {
  var lock = LockService.getScriptLock();
  try {
    var req = JSON.parse(e.postData.contents);
    var props = PropertiesService.getScriptProperties();
    if (!req.secret || req.secret !== props.getProperty('SECRET')) return json_({ ok: false, error: 'unauthorized' });
    var read = req.action === 'getRecord' || req.action === 'listRecords' || req.action === 'getFile' || req.action === 'getSetting';
    if (!read) lock.waitLock(20000);
    var fn = ACTIONS[req.action];
    if (!fn) return json_({ ok: false, error: 'unknown action' });
    return json_({ ok: true, data: fn(req, props) });
  } catch (err) {
    return json_({ ok: false, error: String(err && err.message || err) });
  } finally {
    try { lock.releaseLock(); } catch (x) {}
  }
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
function db_(props) { return SpreadsheetApp.openById(props.getProperty('SHEET_ID')); }

var ACTIONS = {
  putRecord: function (req, props) {
    var sh = db_(props).getSheetByName('Records');
    if (String(req.json).length > 49000) throw new Error('record too large');
    var row = [req.code, req.type, req.status, req.createdAt, req.updatedAt, req.nama, "'" + req.nrp, req.json];
    var idx = findRow_(sh, req.code);
    if (idx > 0) sh.getRange(idx, 1, 1, row.length).setValues([row]);
    else sh.appendRow(row);
    return true;
  },
  getRecord: function (req, props) {
    var sh = db_(props).getSheetByName('Records');
    var idx = findRow_(sh, req.code);
    return idx > 0 ? String(sh.getRange(idx, 8).getValue()) : null;
  },
  listRecords: function (req, props) {
    var sh = db_(props).getSheetByName('Records');
    var n = sh.getLastRow();
    if (n < 2) return [];
    var vals = sh.getRange(2, 1, n - 1, 8).getValues();
    var out = [];
    for (var i = 0; i < vals.length; i++) {
      if (!req.type || vals[i][1] === req.type) out.push(String(vals[i][7]));
    }
    return out;
  },
  putFile: function (req, props) {
    var folder = DriveApp.getFolderById(props.getProperty('FOLDER_ID'));
    var blob = Utilities.newBlob(Utilities.base64Decode(req.base64), req.mime, req.name);
    var file = folder.createFile(blob);
    return file.getId();
  },
  getFile: function (req, props) {
    try {
      var file = DriveApp.getFileById(req.fileId);
      // only serve files that live in our folder
      var parents = file.getParents(), ok = false;
      while (parents.hasNext()) if (parents.next().getId() === props.getProperty('FOLDER_ID')) ok = true;
      if (!ok) return null;
      var blob = file.getBlob();
      return { name: file.getName(), mime: blob.getContentType(), base64: Utilities.base64Encode(blob.getBytes()) };
    } catch (e) { return null; }
  },
  getSetting: function (req, props) {
    var sh = db_(props).getSheetByName('Settings');
    var idx = findRow_(sh, req.key);
    return idx > 0 ? String(sh.getRange(idx, 2).getValue()) : null;
  },
  putSetting: function (req, props) {
    var sh = db_(props).getSheetByName('Settings');
    var idx = findRow_(sh, req.key);
    if (idx > 0) sh.getRange(idx, 2).setValue(req.value);
    else sh.appendRow([req.key, req.value]);
    return true;
  }
};

function findRow_(sh, key) {
  var n = sh.getLastRow();
  if (n < 2) return -1;
  var col = sh.getRange(2, 1, n - 1, 1).getValues();
  for (var i = 0; i < col.length; i++) if (String(col[i][0]) === String(key)) return i + 2;
  return -1;
}
