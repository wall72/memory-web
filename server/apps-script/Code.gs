// Memory leaderboard backend: a Google Apps Script web app bound to a Google Sheet.
// Only cleared games are recorded; fewer moves is better, then shorter time, kept per mode.
// API (see README.md):
//   GET  ?action=list                                            -> { ok, entries }
//   POST { action: 'submit', name, mode, moves, seconds } (as text/plain) -> { ok, entries }

var SHEET_NAME = 'records';
var HEADERS = ['timestamp', 'name', 'mode', 'moves', 'seconds'];
var MODES = ['normal', 'hard'];
var LIMIT = 20; // per mode
var NAME_MAX = 12;
var DEFAULT_NAME = '익명';
var MAX_SECONDS = 86400;
var MAX_MOVES = 10000;
var MIN_MOVES = { normal: 8, hard: 15 }; // one move per pair at best

function doGet(e) {
    try {
        var action = e && e.parameter ? e.parameter.action : 'list';
        if (action && action !== 'list') {
            return json_({ ok: false, error: 'unknown action' });
        }
        return json_({ ok: true, entries: topEntries_(readRows_(getSheet_())) });
    } catch (error) {
        return json_({ ok: false, error: String(error) });
    }
}

function doPost(e) {
    var lock = LockService.getScriptLock();
    try {
        var data = JSON.parse(e.postData.contents);
        if (!data || data.action !== 'submit') {
            return json_({ ok: false, error: 'unknown action' });
        }
        var record = validateSubmission_(data);
        if (!record) {
            return json_({ ok: false, error: 'invalid submission' });
        }

        lock.waitLock(10000);
        var sheet = getSheet_();
        var row = sheet.getLastRow() + 1;
        // Plain-text name column so a name such as "=1+1" is never evaluated as a formula.
        sheet.getRange(row, 2).setNumberFormat('@');
        sheet.getRange(row, 1, 1, HEADERS.length).setValues([[
            Date.now(), record.name, record.mode, record.moves, record.seconds
        ]]);
        return json_({ ok: true, entries: topEntries_(readRows_(sheet)) });
    } catch (error) {
        return json_({ ok: false, error: String(error) });
    } finally {
        if (lock.hasLock()) {
            lock.releaseLock();
        }
    }
}

function json_(value) {
    return ContentService.createTextOutput(JSON.stringify(value)).setMimeType(ContentService.MimeType.JSON);
}

function getSheet_() {
    var spreadsheet = SpreadsheetApp.getActiveSpreadsheet();
    var sheet = spreadsheet.getSheetByName(SHEET_NAME);
    if (!sheet) {
        sheet = spreadsheet.insertSheet(SHEET_NAME);
        sheet.appendRow(HEADERS);
        sheet.setFrozenRows(1);
    }
    return sheet;
}

function readRows_(sheet) {
    var last = sheet.getLastRow();
    return last < 2 ? [] : sheet.getRange(2, 1, last - 1, HEADERS.length).getValues();
}

// Same rules as sanitizePlayerName in logic.js.
function sanitizeName_(raw) {
    if (typeof raw !== 'string') {
        return '';
    }
    return raw.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, NAME_MAX).trim();
}

function isIntInRange_(value, min, max) {
    return typeof value === 'number' && isFinite(value) && Math.floor(value) === value && value >= min && value <= max;
}

// Returns a clean record or null. Basic sanity checks only; games are not replay-verified.
function validateSubmission_(data) {
    if (MODES.indexOf(data.mode) === -1
        || !isIntInRange_(data.moves, MIN_MOVES[data.mode], MAX_MOVES)
        || !isIntInRange_(data.seconds, 0, MAX_SECONDS)) {
        return null;
    }
    return {
        name: sanitizeName_(data.name) || DEFAULT_NAME,
        mode: data.mode,
        moves: data.moves,
        seconds: data.seconds
    };
}

// Rows are [timestamp, name, mode, moves, seconds]. Per mode: moves asc,
// then seconds asc, newest first; the top LIMIT of each mode.
function topEntries_(rows) {
    // Hand-edited or malformed rows are skipped instead of breaking the whole list.
    var entries = rows
        .filter(function (row) {
            return isFinite(Number(row[0])) && Number(row[0]) > 0 && MODES.indexOf(row[2]) !== -1
                && isFinite(Number(row[3])) && Number(row[3]) >= MIN_MOVES[row[2]] && Number(row[3]) <= MAX_MOVES
                && Math.floor(Number(row[3])) === Number(row[3])
                && isFinite(Number(row[4])) && Number(row[4]) >= 0 && Number(row[4]) <= MAX_SECONDS
                && Math.floor(Number(row[4])) === Number(row[4]);
        })
        .map(function (row) {
            return {
                name: String(row[1]),
                mode: String(row[2]),
                moves: Number(row[3]),
                seconds: Number(row[4]),
                date: new Date(Number(row[0])).toISOString(),
                timestamp: Number(row[0])
            };
        })
        .sort(function (a, b) {
            return (a.moves - b.moves) || (a.seconds - b.seconds) || (b.timestamp - a.timestamp);
        });
    var result = [];
    MODES.forEach(function (mode) {
        result = result.concat(entries.filter(function (entry) { return entry.mode === mode; }).slice(0, LIMIT));
    });
    return result;
}
