const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const appSource = fs.readFileSync(path.join(__dirname, '..', 'app.js'), 'utf8');

function createAppContext() {
  const context = {
    window: {},
    document: {
      readyState: 'loading',
      addEventListener() {},
      getElementById() { return null; }
    },
    localStorage: { getItem() { return null; }, removeItem() {} },
    sessionStorage: { removeItem() {} },
    console: { error() {}, warn() {}, log() {} },
    setTimeout() { return 1; },
    setInterval() { return 1; },
    clearTimeout() {}
  };
  vm.createContext(context);
  vm.runInContext(appSource, context, { filename: 'app.js' });
  return context;
}

function evaluateJson(context, expression) {
  return JSON.parse(vm.runInContext(`JSON.stringify(${expression})`, context));
}

test('parses word-level TSV coordinates and ignores non-word rows', () => {
  const context = createAppContext();
  const tsv = [
    'level\tpage_num\tblock_num\tpar_num\tline_num\tword_num\tleft\ttop\twidth\theight\tconf\ttext',
    '4\t1\t1\t1\t1\t0\t280\t480\t100\t24\t-1\t',
    '5\t1\t1\t1\t1\t1\t300\t500\t62\t18\t92\tROSSI'
  ].join('\n');

  const words = evaluateJson(context, `parseGuardOcrTsv(${JSON.stringify(tsv)})`);

  assert.equal(words.length, 1);
  assert.equal(words[0].text, 'ROSSI');
  assert.equal(words[0].confidence, 92);
  assert.equal(words[0].x1, 362);
  assert.equal(words[0].y1, 518);
});

test('maps words to seven columns and role rows despite mild page skew', () => {
  const context = createAppContext();
  const dimensions = { width: 1400, height: 2000 };
  const rowCount = vm.runInContext('GUARD_ROLES.length', context);
  const words = [];

  for (let row = 0; row < rowCount; row++) {
    for (let col = 0; col < 7; col++) {
      if (row === 5 && col === 3) continue;
      const centerX = 350 + col * 130;
      const centerY = 500 + row * 20 + col * 2;
      words.push({
        text: `R${row}C${col}`,
        confidence: 90,
        x0: centerX - 18,
        x1: centerX + 18,
        y0: centerY - 5,
        y1: centerY + 5
      });
    }
  }

  const cells = evaluateJson(
    context,
    `mapGuardOcrWordsToCells(${JSON.stringify(words)}, ${dimensions.width}, ${dimensions.height})`
  );

  assert.equal(cells.length, rowCount);
  assert.equal(cells[0].length, 7);
  assert.equal(cells[0][0].raw, 'R0C0');
  assert.equal(cells[rowCount - 1][6].raw, `R${rowCount - 1}C6`);
  assert.equal(cells[5][3].raw, '');
});

test('normalizes roster names and leaves ambiguous OCR matches unresolved', () => {
  const context = createAppContext();
  vm.runInContext(`state.cadets = ${JSON.stringify([
    { id: '1', cognome: 'Rossi', nome: 'Mario' },
    { id: '2', cognome: 'Rossi', nome: 'Luca' },
    { id: '3', cognome: 'D’Amico', nome: 'Anna' }
  ])}`, context);

  assert.deepEqual(evaluateJson(context, 'matchGuardOcrCadetName("ROSSI L.")'), {
    matched: true,
    value: 'ROSSI L.',
    cadetId: '2'
  });
  assert.deepEqual(evaluateJson(context, 'matchGuardOcrCadetName("D AMICO")'), {
    matched: true,
    value: 'D’AMICO A.',
    cadetId: '3'
  });
  assert.deepEqual(evaluateJson(context, 'matchGuardOcrCadetName("ROSSI")'), {
    matched: false,
    value: 'ROSSI'
  });
  assert.deepEqual(evaluateJson(context, 'matchGuardOcrCadetName("#N/D")'), {
    matched: true,
    value: '#N/D'
  });
});
