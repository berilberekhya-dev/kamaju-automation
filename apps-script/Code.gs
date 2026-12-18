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
 *   RETENTION_DAYS (optional) - days to keep uploads, default 30
 * Run setup() once from the editor to create the sheet + folder automatically. It also
 * installs the daily cleanup (see cleanup() at the bottom).
 *
 * Drive layout: FOLDER_ID/uploads (submitter signatures, receipts: deleted after 30 days),
 * FOLDER_ID/final (saved final PDFs, kept), FOLDER_ID/signers (approver images, kept).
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
  ['uploads', 'final', 'signers'].forEach(function (k) { sub_(props, k); });
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === 'cleanup') ScriptApp.deleteTrigger(t);
  });
  ScriptApp.newTrigger('cleanup').timeBased().everyDays(1).atHour(2).create();
  Logger.log('Daily cleanup installed (around 02:00, script time zone)');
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

/** Subfolder of the main folder ("uploads" | "final" | "signers"), created on first use. */
function sub_(props, kind) {
  var root = DriveApp.getFolderById(props.getProperty('FOLDER_ID'));
  var it = root.getFoldersByName(kind);
  return it.hasNext() ? it.next() : root.createFolder(kind);
}
var KINDS_ = { upload: 'uploads', 'final': 'final', signer: 'signers' };

/** True when the file sits in our folder or one of its subfolders. */
function ours_(file, props) {
  var rootId = props.getProperty('FOLDER_ID');
  var parents = file.getParents();
  while (parents.hasNext()) {
    var p = parents.next();
    if (p.getId() === rootId) return true;
    var up = p.getParents();
    while (up.hasNext()) if (up.next().getId() === rootId) return true;
  }
  return false;
}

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
    var folder = sub_(props, KINDS_[req.kind] || 'uploads');
    var blob = Utilities.newBlob(Utilities.base64Decode(req.base64), req.mime, req.name);
    var file = folder.createFile(blob);
    return file.getId();
  },
  getFile: function (req, props) {
    try {
      var file = DriveApp.getFileById(req.fileId);
      // only serve files that live in our folder, and not ones the cleanup removed
      if (file.isTrashed() || !ours_(file, props)) return null;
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

/**
 * Daily cleanup (time-driven trigger installed by setup).
 * For each document that is finished (APPROVED or REJECTED), has its final PDF saved and was
 * submitted more than RETENTION_DAYS ago: move its uploads (submitter signature, receipts) to
 * the trash and stamp purgedAt on the record. The record row (all typed data, ids, approvals)
 * and the final PDF stay, so it can still be searched and downloaded.
 * Documents still in progress keep everything. Approver signature images are never touched.
 * Also removes uploads that no record points to (receipts uploaded for a form that was never
 * sent) once they are older than RETENTION_DAYS, and final PDFs replaced after an undo.
 */
function cleanup() {
  var lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    var props = PropertiesService.getScriptProperties();
    var days = Number(props.getProperty('RETENTION_DAYS') || 30);
    var now = Date.now(), cutoff = now - days * 86400000;
    var uploads = sub_(props, 'uploads'), finals = sub_(props, 'final');
    var sh = db_(props).getSheetByName('Records');
    var n = sh.getLastRow();
    var vals = n < 2 ? [] : sh.getRange(2, 8, n - 1, 1).getValues();
    var referenced = {}, finalIds = {}, purged = 0, trashed = 0;

    for (var i = 0; i < vals.length; i++) {
      var rec;
      try { rec = JSON.parse(vals[i][0]); } catch (e) { continue; }
      var ids = [rec.signatureFileId];
      var atts = (rec.data && rec.data.attachments) || [];
      for (var a = 0; a < atts.length; a++) ids.push(atts[a].fileId);
      ids.forEach(function (id) { if (id) referenced[id] = true; });
      if (rec.finalPdfFileId) finalIds[rec.finalPdfFileId] = true;

      var finished = rec.status === 'APPROVED' || rec.status === 'REJECTED';
      if (rec.purgedAt || !finished || !rec.finalPdfFileId) continue;
      if (new Date(rec.createdAt).getTime() > cutoff) continue;
      if (!fileOk_(rec.finalPdfFileId, finals)) continue; // never delete without the final PDF

      ids.forEach(function (id) { if (id && trashIn_(id, uploads)) trashed++; });
      rec.purgedAt = new Date().toISOString();
      sh.getRange(i + 2, 8).setValue(JSON.stringify(rec));
      purged++;
    }

    // uploads no document points to (form never sent), older than the retention period
    var it = uploads.getFiles();
    while (it.hasNext()) {
      var f = it.next();
      if (!referenced[f.getId()] && f.getDateCreated().getTime() < cutoff) { f.setTrashed(true); trashed++; }
    }
    // final PDFs that were replaced (document undone and finished again), after 2 days
    var fi = finals.getFiles();
    while (fi.hasNext()) {
      var g = fi.next();
      if (!finalIds[g.getId()] && g.getDateCreated().getTime() < now - 2 * 86400000) { g.setTrashed(true); trashed++; }
    }
    Logger.log('cleanup: ' + purged + ' documents purged, ' + trashed + ' files moved to trash');
  } finally {
    lock.releaseLock();
  }
}

function fileOk_(id, folder) {
  try {
    var f = DriveApp.getFileById(id);
    if (f.isTrashed()) return false;
    var p = f.getParents();
    while (p.hasNext()) if (p.next().getId() === folder.getId()) return true;
    return false;
  } catch (e) { return false; }
}
function trashIn_(id, folder) {
  if (!fileOk_(id, folder)) return false;
  DriveApp.getFileById(id).setTrashed(true);
  return true;
}
