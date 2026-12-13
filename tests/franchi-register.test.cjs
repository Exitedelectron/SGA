const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const appSource = fs.readFileSync(path.join(__dirname, '..', 'app.js'), 'utf8');

function createAppContext(elements = {}) {
  const context = {
    window: {},
    document: {
      readyState: 'loading',
      addEventListener() {},
      getElementById(id) { return elements[id] || null; }
    },
    localStorage: { getItem() { return null; }, removeItem() {} },
    sessionStorage: { removeItem() {} },
    console: { error() {}, warn() {}, log() {} },
    setTimeout() { return 1; },
    setInterval() { return 1; },
    clearTimeout() {},
    __saved: 0,
    __showToast() {}
  };
  vm.createContext(context);
  vm.runInContext(appSource, context, { filename: 'app.js' });
  return context;
}

function setData(context, { cadets, columns = [], entries = [], franchiSheets = [] }) {
  vm.runInContext(
    `state.cadets = ${JSON.stringify(cadets)}; ` +
      `state.columns = ${JSON.stringify(columns)}; ` +
      `state.entries = ${JSON.stringify(entries)}; ` +
      `state.franchiSheets = ${JSON.stringify(franchiSheets)};`,
    context
  );
}

function buildSheet(context, date) {
  return JSON.parse(vm.runInContext(
    `JSON.stringify(buildFranchiSheet(${JSON.stringify(date)}))`,
    context
  ));
}

test('only Tuesday, Thursday, Saturday and Sunday are valid franchise dates', () => {
  const context = createAppContext();

  assert.equal(vm.runInContext('isFranchiDate("2026-12-13")', context), true);
  assert.equal(vm.runInContext('isFranchiDate("2026-12-15")', context), true);
  assert.equal(vm.runInContext('isFranchiDate("2026-12-17")', context), true);
  assert.equal(vm.runInContext('isFranchiDate("2026-12-19")', context), true);
  assert.equal(vm.runInContext('isFranchiDate("2026-12-14")', context), false);
  assert.equal(vm.runInContext('isFranchiDate("2026-02-30")', context), false);
  assert.throws(() => buildSheet(context, '2026-12-14'), /solo di martedì/i);
});

test('new register snapshots the full roster alphabetically with editable defaults', () => {
  const context = createAppContext();
  setData(context, {
    cadets: [
      { id: '2', matricola: 'M-2', categoria: 'SS/I', cognome: 'Rossi', nome: 'Luca' },
      { id: '1', matricola: 'M-1', categoria: 'NP/OP', cognome: 'Bianchi', nome: 'Anna' }
    ]
  });

  const sheet = buildSheet(context, '2026-12-13');

  assert.deepEqual(sheet.rows.map(row => row.cognome), ['Bianchi', 'Rossi']);
  assert.equal(sheet.rows[0].note, 'Franco');
  assert.equal(sheet.rows[0].anticipiRitardi, '0');
  assert.equal(sheet.rows[0].uscita, '');
  assert.equal(sheet.rows.length, 2);
});

test('notes are prefilled from Lavagna movements active on the selected date', () => {
  const context = createAppContext();
  setData(context, {
    cadets: [
      { id: '42', matricola: 'M-42', categoria: 'ALFA', cognome: 'Rossi', nome: 'Mario' }
    ],
    columns: [{ id: 'convalescenze', title: 'CONVALESCENZE', deducts: true }],
    entries: [{
      cadetId: '42',
      colId: 'convalescenze',
      note: 'Convalescenza',
      effectiveStartDate: '2026-12-13',
      durationDays: 5,
      periodStartDate: '2026-12-12',
      periodEndDate: '2026-12-17'
    }]
  });

  assert.equal(buildSheet(context, '2026-12-13').rows[0].note, 'Convalescenza');
  assert.equal(buildSheet(context, '2026-12-17').rows[0].note, 'Convalescenza');
  assert.equal(buildSheet(context, '2026-12-12').rows[0].note, 'Franco');
});

test('a guard assignment on the selected day overrides the Lavagna note', () => {
  const context = createAppContext();
  setData(context, {
    cadets: [
      { id: '42', matricola: 'M-42', categoria: 'ALFA', cognome: 'Rossi', nome: 'Mario' }
    ],
    columns: [{ id: 'convalescenze', title: 'CONVALESCENZE', deducts: true }],
    entries: [{
      cadetId: '42',
      colId: 'convalescenze',
      note: 'Convalescenza',
      effectiveStartDate: '2026-12-13',
      durationDays: 5
    }]
  });
  const matrix = Array.from({ length: 28 }, () => ['']);
  matrix[11][0] = 'ROSSI M.';
  const guardSheet = { days: [{ iso: '2026-12-13' }], matrix };
  vm.runInContext(
    `state.currentGuard = ${JSON.stringify(guardSheet)}; state.guardArchive = [];`,
    context
  );

  assert.equal(vm.runInContext('getFranchiNoteForCadet("42", "2026-12-13")', context), 'Guardia');
  assert.equal(vm.runInContext('getFranchiNoteForCadet("42", "2026-12-15")', context), 'Convalescenza');

  vm.runInContext(
    `state.currentGuard = null; state.guardArchive = [${JSON.stringify(guardSheet)}];`,
    context
  );
  assert.equal(vm.runInContext('getFranchiNoteForCadet("42", "2026-12-13")', context), 'Guardia');
});

test('opening a saved date preserves its edits and row updates trigger Supabase saving', () => {
  const elements = {
    franchiDateInput: { value: '2026-12-13' },
    franchiPrintButton: { disabled: true },
    franchiPrintArea: { style: { display: 'none' } },
    franchiEmptyState: { style: { display: 'block' } },
    franchiDateTitle: { textContent: '' },
    franchiTotal: { textContent: '' },
    franchiRows: { innerHTML: '' }
  };
  const context = createAppContext(elements);
  const savedSheet = {
    date: '2026-12-13',
    rows: [{
      matricola: 'M-42',
      categoria: 'ALFA',
      cognome: 'Rossi',
      nome: 'Mario',
      note: 'Nota già salvata',
      anticipiRitardi: '0',
      uscita: '12:00'
    }]
  };
  setData(context, {
    cadets: [],
    franchiSheets: [savedSheet]
  });
  vm.runInContext('saveState = () => { __saved++; }; showToast = __showToast;', context);

  vm.runInContext('openFranchiSheet()', context);
  assert.equal(vm.runInContext('state.franchiSheets[0].rows[0].note', context), 'Nota già salvata');
  assert.match(elements.franchiRows.innerHTML, /12:00/);
  assert.equal(elements.franchiPrintButton.disabled, false);

  vm.runInContext('updateFranchiRow(0, "uscita", "17:00")', context);
  assert.equal(vm.runInContext('state.franchiSheets[0].rows[0].uscita', context), '17:00');
  assert.equal(context.__saved, 1);

  elements.franchiDateInput.value = '2026-12-15';
  vm.runInContext('renderFranchiView()', context);
  assert.equal(elements.franchiPrintButton.disabled, true);
  assert.equal(elements.franchiPrintArea.style.display, 'none');
});

test('creating a register saves one snapshot per date without duplicating it', () => {
  const elements = {
    franchiDateInput: { value: '2026-12-13' },
    franchiPrintButton: { disabled: true },
    franchiPrintArea: { style: { display: 'none' } },
    franchiEmptyState: { style: { display: 'block' } },
    franchiDateTitle: { textContent: '' },
    franchiTotal: { textContent: '' },
    franchiRows: { innerHTML: '' }
  };
  const context = createAppContext(elements);
  setData(context, {
    cadets: [{ id: '42', matricola: 'M-42', categoria: 'ALFA', cognome: 'Rossi', nome: 'Mario' }]
  });
  vm.runInContext('saveState = () => { __saved++; }; showToast = __showToast;', context);

  vm.runInContext('openFranchiSheet(); openFranchiSheet();', context);

  assert.equal(vm.runInContext('state.franchiSheets.length', context), 1);
  assert.equal(vm.runInContext('state.franchiSheets[0].rows[0].note', context), 'Franco');
  assert.equal(context.__saved, 1);
});

test('registers are included in the shared Supabase data snapshot and reload', () => {
  const context = createAppContext();
  const sheet = {
    date: '2026-12-13',
    rows: [{ cognome: 'Rossi', nome: 'Mario', note: 'Franco' }]
  };
  setData(context, { cadets: [], franchiSheets: [sheet] });

  const snapshot = JSON.parse(vm.runInContext(
    'JSON.stringify(createSharedDataSnapshot())',
    context
  ));
  assert.equal(Object.hasOwn(snapshot, 'cadets'), false);
  assert.deepEqual(snapshot.franchiSheets, [sheet]);

  vm.runInContext(`applyLoadedData(${JSON.stringify(snapshot)}, [])`, context);
  const loadedSheets = JSON.parse(vm.runInContext(
    'JSON.stringify(state.franchiSheets)',
    context
  ));
  assert.deepEqual(loadedSheets, [sheet]);
});
