/**
 * Baby pool backend. Lives inside a Google Sheet (Extensions > Apps Script).
 * Run setup() once, then Deploy > New deployment > Web app
 * (Execute as: Me, Who has access: Anyone).
 */

var MAX_GUESSES = 500;

// key: name used by the website, header: column title in the sheet
var ANSWERS = [
  { key: 'date', header: 'Date' },
  { key: 'time', header: 'Time' },
  { key: 'lb', header: 'Pounds' },
  { key: 'oz', header: 'Ounces' },
  { key: 'length', header: 'Length (in)' },
  { key: 'sex', header: 'Sex', options: ['Girl', 'Boy'] },
  { key: 'hair', header: 'Hair', options: ['Basically bald', 'Not bald'] },
  { key: 'hairColor', header: 'Hair color', options: ['Blonde', 'Brown', 'Black'] },
  { key: 'eyes', header: 'Eyes', options: ['Blue', 'Gray', 'Brown', 'Green'] }
];
var GUESS_COLUMNS = [{ key: 'submitted', header: 'Submitted' }, { key: 'name', header: 'Name' }]
  .concat(ANSWERS)
  .concat([{ key: 'message', header: 'Name suggestions' }, { key: 'id', header: 'ID' }, { key: 'editKey', header: 'Edit key (private)' }]);

// Bets placed before the hair question changed.
var OLD_HAIR = { 'Bald': 'Basically bald', 'Some fuzz': 'Not bald', 'Full head': 'Not bald' };

var SETTINGS = [
  ['Baby nickname', 'Baby', 'Shown in the headline'],
  ['Due date', '', 'Like 3/14/2027'],
  ['Bets close', '', 'Last day to bet, like 3/1/2027. Blank = open until you enter the birth date in Results'],
  ['Prize', '', 'Shown under the headline, like "A signed photo of the baby"'],
  ['Hide questions', '', 'Comma separated: time, weight, length, sex, hair, eyes']
];

/** Run once from the editor. Safe to run again: it never overwrites existing tabs. */
function setup() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  makeSheet_(ss, 'Guesses', [GUESS_COLUMNS.map(function (c) { return c.header; })]);
  makeSheet_(ss, 'Settings', [['Setting', 'Value', 'Notes']].concat(SETTINGS));
  makeSheet_(ss, 'Results', [['Question', 'Actual answer', 'Notes']].concat(ANSWERS.map(function (a) {
    var note = a.options ? 'One of: ' + a.options.join(', ')
      : a.key === 'date' ? 'Like 3/14/2027. Filling this in closes betting and shows the leaderboard'
      : a.key === 'time' ? 'Like 2:30 PM' : 'A number';
    return [a.header, '', note];
  })));
}

function makeSheet_(ss, name, rows) {
  if (ss.getSheetByName(name)) return;
  var sheet = ss.insertSheet(name);
  // Plain text everywhere, so Sheets never reinterprets a date or time.
  sheet.getRange(1, 1, sheet.getMaxRows(), rows[0].length).setNumberFormat('@');
  sheet.getRange(1, 1, rows.length, rows[0].length).setValues(rows);
  sheet.getRange(1, 1, 1, rows[0].length).setFontWeight('bold');
  sheet.setFrozenRows(1);
}

/** ?keys=a,b lets someone who has already bet see everyone else's bets. */
function doGet(e) {
  var keys = String((e && e.parameter && e.parameter.keys) || '').split(',').slice(0, 20);
  return respond_(function () { return publicState_(keys); });
}

function doPost(e) {
  return respond_(function () {
    var body;
    try { body = JSON.parse(e.postData.contents); } catch (err) { fail_('That request could not be read.'); }
    var lock = LockService.getScriptLock();
    if (!lock.tryLock(15000)) fail_('Lots of bets coming in. Please try again.');
    try {
      var id = saveGuess_(body || {});
      SpreadsheetApp.flush();
      var state = publicState_([String(body.editKey)]);
      state.savedId = id;
      return state;
    } finally {
      lock.releaseLock();
    }
  });
}

function respond_(fn) {
  var out;
  try {
    out = fn();
    out.ok = true;
  } catch (err) {
    if (!err.friendly) console.error(err);
    out = { ok: false, error: err.friendly ? err.message : 'Something went wrong saving to the sheet. Please try again.' };
  }
  return ContentService.createTextOutput(JSON.stringify(out)).setMimeType(ContentService.MimeType.JSON);
}

function fail_(message) {
  var err = new Error(message);
  err.friendly = true;
  throw err;
}

function rows_(name) {
  var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(name);
  if (!sheet) fail_('The sheet is not set up yet. Run setup() in Apps Script.');
  return sheet.getDataRange().getDisplayValues().slice(1);
}

function readGuesses_() {
  return rows_('Guesses').map(function (row, i) {
    var g = { row: i + 2 };
    GUESS_COLUMNS.forEach(function (c, j) { g[c.key] = row[j] || ''; });
    g.hair = OLD_HAIR[g.hair] || g.hair;
    return g;
  });
}

function readSettings_() {
  var s = {};
  rows_('Settings').forEach(function (r) { s[r[0].trim().toLowerCase()] = r[1].trim(); });
  return {
    nickname: s['baby nickname'] || 'Baby',
    dueDate: toIsoDate_(s['due date']),
    closeDate: toIsoDate_(s['bets close']),
    stakes: s['prize'] || s['stakes'] || '',
    hidden: (s['hide questions'] || '').toLowerCase().split(',').map(function (x) { return x.trim(); }).filter(String)
  };
}

function readResults_() {
  var byHeader = {};
  rows_('Results').forEach(function (r) { byHeader[r[0].trim()] = r[1].trim(); });
  var out = {};
  ANSWERS.forEach(function (a) {
    var v = byHeader[a.header] || '';
    if (a.key === 'date') v = toIsoDate_(v);
    else if (a.key === 'time') v = to24Hour_(v);
    else if (a.options) v = a.options.filter(function (o) { return o.toLowerCase() === v.toLowerCase(); })[0] || '';
    else v = v === '' || isNaN(Number(v)) ? '' : String(Number(v));
    out[a.key] = v;
  });
  return out;
}

function isOpen_(settings, results) {
  if (results.date) return false;
  var tz = SpreadsheetApp.getActiveSpreadsheet().getSpreadsheetTimeZone();
  return !settings.closeDate || Utilities.formatDate(new Date(), tz, 'yyyy-MM-dd') <= settings.closeDate;
}

/** Bets stay secret until you've placed one yourself, or betting has closed. */
function publicState_(viewerKeys) {
  var settings = readSettings_();
  var results = readResults_();
  var open = isOpen_(settings, results);
  var all = readGuesses_().filter(function (g) { return g.name && g.id; });
  var hasBet = all.some(function (g) { return g.editKey && (viewerKeys || []).indexOf(g.editKey) >= 0; });
  var reveal = !open || hasBet;
  return {
    settings: settings,
    results: results,
    open: open,
    count: all.length,
    guessesHidden: !reveal,
    guesses: !reveal ? [] : all.map(function (g) {
      var pub = { id: g.id, name: g.name, message: g.message };
      ANSWERS.forEach(function (a) { pub[a.key] = g[a.key]; });
      return pub; // the edit key is deliberately left out
    })
  };
}

function saveGuess_(body) {
  var settings = readSettings_();
  if (!isOpen_(settings, readResults_())) fail_('Betting is closed.');
  var editKey = String(body.editKey || '');
  if (!/^[A-Za-z0-9-]{20,64}$/.test(editKey)) fail_('Please refresh the page and try again.');

  var g = validate_(body, settings.hidden);
  var all = readGuesses_();
  var mine = all.filter(function (x) { return x.editKey === editKey; })[0];
  var nameTaken = all.some(function (x) {
    return x.editKey !== editKey && x.name.trim().toLowerCase() === g.name.toLowerCase();
  });
  if (nameTaken) fail_('Someone already bet as "' + g.name + '". Add a last initial?');
  if (!mine && all.length >= MAX_GUESSES) fail_('The pool is full.');

  g.id = mine ? mine.id : Utilities.getUuid().slice(0, 8);
  g.editKey = editKey;
  g.submitted = Utilities.formatDate(new Date(), SpreadsheetApp.getActiveSpreadsheet().getSpreadsheetTimeZone(), 'yyyy-MM-dd HH:mm');

  var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('Guesses');
  var rowNumber = mine ? mine.row : sheet.getLastRow() + 1;
  if (rowNumber > sheet.getMaxRows()) sheet.insertRowsAfter(sheet.getMaxRows(), 50);
  sheet.getRange(rowNumber, 1, 1, GUESS_COLUMNS.length)
    .setNumberFormat('@')
    .setValues([GUESS_COLUMNS.map(function (c) { return plainText_(g[c.key]); })]);
  return g.id;
}

/** Stops a name like "=IMPORTXML(...)" from running as a formula. */
function plainText_(v) {
  v = String(v == null ? '' : v);
  return /^[=+\-@']/.test(v) ? "'" + v : v;
}

function validate_(b, hidden) {
  function shown(q) { return hidden.indexOf(q) < 0; }
  function text(v, max) { return String(v == null ? '' : v).replace(/\s+/g, ' ').trim().slice(0, max); }
  function number(v, min, max, label) {
    var n = Number(v);
    if (v === '' || v == null || isNaN(n) || n < min || n > max) fail_('Check the ' + label + '.');
    return String(n);
  }
  function choice(key, label) {
    var options = ANSWERS.filter(function (a) { return a.key === key; })[0].options;
    if (options.indexOf(b[key]) < 0) fail_('Pick ' + label + '.');
    return b[key];
  }
  var g = { name: text(b.name, 40), message: text(b.message, 140) };
  if (!g.name) fail_('Add your name.');
  if (!/^\d{4}-\d\d-\d\d$/.test(b.date) || toIsoDate_(b.date) !== b.date) fail_('Pick a date.');
  g.date = b.date;
  if (shown('time')) {
    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(b.time)) fail_('Pick a time.');
    g.time = b.time;
  }
  if (shown('weight')) {
    g.lb = number(b.lb, 1, 16, 'weight');
    g.oz = number(b.oz, 0, 15, 'weight');
  }
  if (shown('length')) g.length = number(b.length, 10, 30, 'length');
  if (shown('sex')) g.sex = choice('sex', 'girl or boy');
  if (shown('hair')) {
    g.hair = choice('hair', 'how much hair');
    g.hairColor = g.hair === 'Basically bald' ? '' : choice('hairColor', 'a hair color');
  }
  if (shown('eyes')) g.eyes = choice('eyes', 'an eye color');
  return g;
}

/** Accepts 2027-03-14 or 3/14/2027 (or 3/14/27). Returns yyyy-mm-dd, or '' if it isn't a real date. */
function toIsoDate_(v) {
  v = String(v || '').trim();
  var y, m, d, p;
  if ((p = v.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/))) { y = +p[1]; m = +p[2]; d = +p[3]; }
  else if ((p = v.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4}|\d{2})$/))) { m = +p[1]; d = +p[2]; y = +p[3] + (p[3].length === 2 ? 2000 : 0); }
  else return '';
  var t = new Date(Date.UTC(y, m - 1, d));
  if (t.getUTCMonth() !== m - 1 || t.getUTCDate() !== d) return '';
  return t.toISOString().slice(0, 10);
}

/** Accepts 14:30 or 2:30 PM. Returns HH:mm, or ''. */
function to24Hour_(v) {
  var p = String(v || '').trim().match(/^(\d{1,2}):(\d\d)(?::\d\d)?\s*([ap])?\.?m?\.?$/i);
  if (!p) return '';
  var h = +p[1], m = +p[2];
  if (p[3]) {
    if (h < 1 || h > 12) return '';
    h = h % 12 + (p[3].toLowerCase() === 'p' ? 12 : 0);
  }
  return h > 23 || m > 59 ? '' : ('0' + h).slice(-2) + ':' + ('0' + m).slice(-2);
}
