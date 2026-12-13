const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const appSource = fs.readFileSync(path.join(__dirname, '..', 'app.js'), 'utf8');

function createAppContext(elements = {}) {
  const toasts = [];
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
    __toasts: toasts,
    __showToast(message) { toasts.push(message); }
  };
  vm.createContext(context);
  vm.runInContext(appSource, context, { filename: 'app.js' });
  return { context, toasts };
}

function calculate(context, startDate, duration) {
  const serialized = vm.runInContext(
    `JSON.stringify(calculateMovementDateRange(${JSON.stringify(startDate)}, ${JSON.stringify(duration)}))`,
    context
  );
  return serialized == null ? null : JSON.parse(serialized);
}

test('five days from December 13 display the previous day through the inclusive final day', () => {
  const { context } = createAppContext();

  assert.deepEqual(calculate(context, '2026-12-13', '5'), {
    effectiveStartDate: '2026-12-13',
    durationDays: 5,
    periodStartDate: '2026-12-12',
    periodEndDate: '2026-12-17'
  });
});

test('date calculation handles year boundaries and one-day periods', () => {
  const { context } = createAppContext();

  assert.deepEqual(calculate(context, '2027-01-01', '1'), {
    effectiveStartDate: '2027-01-01',
    durationDays: 1,
    periodStartDate: '2026-12-31',
    periodEndDate: '2027-01-01'
  });
});

test('date range is optional, but partial or invalid input is rejected', () => {
  const { context } = createAppContext();

  assert.equal(calculate(context, '', ''), null);
  assert.throws(
    () => calculate(context, '2026-12-13', ''),
    /sia la data d’inizio sia la durata/i
  );
  assert.throws(
    () => calculate(context, '2026-02-30', '5'),
    /data d’inizio valida/i
  );
  assert.throws(
    () => calculate(context, '2026-12-13', '1.5'),
    /numero intero/i
  );
});

test('saving an assignment stores the computed period without changing the note', () => {
  const elements = {
    assignCadetSelect: { value: '42' },
    assignColSelect: { value: 'convalescenze' },
    assignNoteInput: { value: 'Convalescenza' },
    assignStartDateInput: { value: '2026-12-13' },
    assignDurationInput: { value: '5' }
  };
  const { context } = createAppContext(elements);
  vm.runInContext(
    'state.entries = []; saveState = () => {}; closeModal = () => {}; renderBoard = () => {}; ' +
      'renderHub = () => {}; renderRoster = () => {}; showToast = __showToast;',
    context
  );

  vm.runInContext('saveAssignment()', context);
  const entries = JSON.parse(vm.runInContext('JSON.stringify(state.entries)', context));

  assert.equal(entries.length, 1);
  assert.equal(entries[0].periodStartDate, '2026-12-12');
  assert.equal(entries[0].periodEndDate, '2026-12-17');
  assert.equal(entries[0].durationDays, 5);
  assert.equal(entries[0].note, 'Convalescenza');
});

test('movement period is included in cadet status labels', () => {
  const { context } = createAppContext();
  vm.runInContext(
    'state.columns = [{ id: "convalescenze", title: "CONVALESCENZE", deducts: true }]; ' +
      'state.entries = [{ cadetId: "42", colId: "convalescenze", periodStartDate: "2026-12-12", ' +
      'periodEndDate: "2026-12-17", note: "" }];',
    context
  );

  const label = vm.runInContext('getCadetStatus("42").label', context);

  assert.ok(label.includes('12/12/2026 - 17/12/2026'));
});

test('saving with only one date field does not create an assignment', () => {
  const elements = {
    assignCadetSelect: { value: '42' },
    assignColSelect: { value: 'convalescenze' },
    assignNoteInput: { value: '' },
    assignStartDateInput: { value: '2026-12-13' },
    assignDurationInput: { value: '' }
  };
  const { context, toasts } = createAppContext(elements);
  vm.runInContext(
    'state.entries = []; saveState = () => {}; closeModal = () => {}; renderBoard = () => {}; ' +
      'renderHub = () => {}; renderRoster = () => {}; showToast = __showToast;',
    context
  );

  vm.runInContext('saveAssignment()', context);

  assert.equal(vm.runInContext('state.entries.length', context), 0);
  assert.match(toasts[0], /sia la data d’inizio sia la durata/i);
});
