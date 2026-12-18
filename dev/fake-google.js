// Runs the real Code.gs against an in-memory spreadsheet.
const fs = require('fs'), vm = require('vm'), path = require('path'), crypto = require('crypto');

module.exports = function fakeGoogle() {
  const sheets = {};
  class Sheet {
    constructor() { this.d = []; }
    getMaxRows() { return 1000; }
    getLastRow() { return this.d.length; }
    insertRowsAfter() {}
    setFrozenRows() {}
    getDataRange() { return { getDisplayValues: () => this.d.map(r => [...r]) }; }
    getRange(row, col, h, w) {
      const range = {
        setNumberFormat: () => range, setFontWeight: () => range,
        setValues: v => {
          if (v.length !== h || v.some(r => r.length !== w)) throw new Error('range size mismatch');
          v.forEach((r, i) => { this.d[row - 1 + i] = r.map(x => {
            if (String(x).startsWith('=')) throw new Error('formula written to sheet: ' + x);
            return String(x).replace(/^'/, '');
          }); });
          return range;
        },
      };
      return range;
    }
  }
  const ss = {
    getSheetByName: n => sheets[n] || null,
    insertSheet: n => (sheets[n] = new Sheet()),
    getSpreadsheetTimeZone: () => 'America/New_York',
  };
  const ctx = vm.createContext({
    console,
    SpreadsheetApp: { getActiveSpreadsheet: () => ss, flush() {} },
    LockService: { getScriptLock: () => ({ tryLock: () => true, releaseLock() {} }) },
    Utilities: {
      getUuid: () => crypto.randomUUID(),
      formatDate: (d, tz, f) => {
        const s = d.toLocaleString('sv-SE', { timeZone: tz });
        return f === 'yyyy-MM-dd' ? s.slice(0, 10) : s.slice(0, 16);
      },
    },
    ContentService: { MimeType: { JSON: 1 }, createTextOutput: t => ({ setMimeType: () => t }) },
  });
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../apps-script/Code.gs'), 'utf8'), ctx);
  ctx.setup();
  return {
    get: keys => ctx.doGet({ parameter: keys ? { keys } : {} }),
    post: text => ctx.doPost({ postData: { contents: text } }),
    set: (sheet, label, value) => { sheets[sheet].d.find(r => r[0] === label)[1] = value; },
    sheets,
  };
};
