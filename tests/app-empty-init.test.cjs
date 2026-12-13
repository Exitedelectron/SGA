const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const appSource = fs.readFileSync(path.join(__dirname, '..', 'app.js'), 'utf8');

function createInitializationHarness({ racingRow = null } = {}) {
  const roster = [{
    id_text: '42',
    categoria: 'ALFA',
    cognome: 'Rossi',
    nome: 'Mario',
    matricola: 'M-42'
  }];
  const insertCalls = [];
  let sharedRow = null;
  let pendingRacingRow = racingRow;
  let updateCalls = 0;
  let upsertCalls = 0;
  const errorBox = { textContent: '', style: { display: 'none' } };
  const initializeButton = { disabled: false, textContent: 'Inizia con archivio vuoto' };
  const elements = {
    authErrorBox: errorBox,
    initializeEmptyDataButton: initializeButton
  };
  const clone = value => JSON.parse(JSON.stringify(value));

  function from(table) {
    if (table === 'allievi') {
      return {
        select() {
          return {
            async order() {
              return { data: roster, error: null };
            }
          };
        }
      };
    }

    if (table === 'sga_app_data') {
      return {
        select() {
          const query = {
            rowId: null,
            eq(_column, value) {
              this.rowId = value;
              return this;
            },
            async maybeSingle() {
              const row = sharedRow && sharedRow.id === this.rowId
                ? { data: sharedRow.data, updated_at: sharedRow.updated_at }
                : null;
              return { data: row, error: null };
            }
          };
          return query;
        },
        async insert(payload) {
          insertCalls.push(clone(payload));
          if (pendingRacingRow) {
            sharedRow = clone(pendingRacingRow);
            pendingRacingRow = null;
            return { error: { code: '23505' } };
          }
          if (sharedRow) return { error: { code: '23505' } };
          sharedRow = { ...clone(payload), updated_at: '2026-12-13T00:00:00.000Z' };
          return { error: null };
        },
        update() {
          updateCalls += 1;
          throw new Error('Empty initialization must not update existing rows.');
        },
        upsert() {
          upsertCalls += 1;
          throw new Error('Empty initialization must not upsert existing rows.');
        }
      };
    }

    throw new Error(`Unexpected table: ${table}`);
  }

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
    __from: from,
    __showToast(message) { context.toasts.push(message); },
    toasts: []
  };

  vm.createContext(context);
  vm.runInContext(appSource, context, { filename: 'app.js' });
  vm.runInContext(
    'loadState(); currentUser = { id: "auth-user" }; supabaseClient = { from: __from }; ' +
      'updateSaveStatus = () => {}; renderHub = () => {}; renderBoard = () => {}; ' +
      'renderRoster = () => {}; renderGuardView = () => {}; renderConsegneView = () => {}; ' +
      'clearLegacyAuthData = () => {}; checkAuthGate = () => {}; showToast = __showToast;',
    context
  );

  return {
    context,
    errorBox,
    initializeButton,
    insertCalls,
    toasts: context.toasts,
    getSharedRow: () => sharedRow && clone(sharedRow),
    getUpdateCalls: () => updateCalls,
    getUpsertCalls: () => upsertCalls,
    initialize: () => vm.runInContext('initializeEmptySharedData()', context)
  };
}

test('empty initialization inserts shared defaults and loads the database roster', async () => {
  const harness = createInitializationHarness();

  await harness.initialize();

  assert.equal(harness.insertCalls.length, 1);
  assert.equal(harness.insertCalls[0].id, 'shared');
  assert.equal(Object.hasOwn(harness.insertCalls[0].data, 'cadets'), false);
  assert.deepEqual(harness.insertCalls[0].data.entries, []);
  assert.deepEqual(harness.insertCalls[0].data.franchiSheets, []);
  assert.equal(vm.runInContext('state.cadets[0].id', harness.context), '42');
  assert.equal(vm.runInContext('remoteDataReady', harness.context), true);
  assert.equal(harness.getSharedRow().id, 'shared');
  assert.equal(harness.initializeButton.disabled, false);
  assert.equal(harness.errorBox.style.display, 'none');
});

test('a concurrent shared-row insert is loaded without overwriting it', async () => {
  const existingData = {
    marker: 'preserve-existing-row',
    columns: [],
    entries: [],
    squadsVersion: 'V3_PHOTO_EXACT',
    squads: {},
    inquadratori: [],
    piscinaBrevettati: [],
    infermieri: [],
    guardArchive: [],
    consegneArchive: []
  };
  const harness = createInitializationHarness({
    racingRow: {
      id: 'shared',
      data: existingData,
      updated_at: '2026-12-12T00:00:00.000Z'
    }
  });

  await harness.initialize();

  assert.equal(harness.insertCalls.length, 1);
  assert.deepEqual(harness.getSharedRow().data, existingData);
  assert.equal(harness.getUpdateCalls(), 0);
  assert.equal(harness.getUpsertCalls(), 0);
  assert.match(harness.toasts[harness.toasts.length - 1], /senza sovrascriverli/i);
  assert.equal(harness.errorBox.style.display, 'none');
});
