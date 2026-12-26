/* Run with: node test.js */
const assert = require('assert');
const S = require('./core.js');

let passed = 0;
function test(name, fn) {
  try { fn(); passed++; console.log('ok   ' + name); }
  catch (err) { console.error('FAIL ' + name); console.error('     ' + err.message); process.exitCode = 1; }
}

const ROWS = S.parseCsv([
  'invoice,net,tax,shipping,total',
  'A,100,15,5,120',
  'B,52.5,7.5,0,60',
  'C,200,10,0,210'
].join('\n'));

test('a row whose parts add up is a match', () => {
  const out = S.check(ROWS, { total: 4, parts: [1, 2, 3] });
  assert.strictEqual(out.matched, 3);
});

test('a row that is off is found with its difference', () => {
  const rows = S.parseCsv('a,b,total\n1,2,4');
  const bad = S.check(rows, { total: 2, parts: [0, 1] });
  assert.strictEqual(bad.mismatched, 1);
  assert.strictEqual(bad.problems[0].difference, 1);
});

test('the stated total and the real sum are both reported', () => {
  const rows = S.parseCsv('a,b,total\n1,2,10');
  const out = S.check(rows, { total: 2, parts: [0, 1] });
  assert.strictEqual(out.problems[0].stated, 10);
  assert.strictEqual(out.problems[0].sum, 3);
});

test('the row number counts the header as row 1', () => {
  const rows = S.parseCsv('a,b,total\n1,2,3\n4,5,99');
  assert.strictEqual(S.check(rows, { total: 2, parts: [0, 1] }).problems[0].row, 3);
});

test('currency symbols are ignored', () => {
  assert.strictEqual(S.readAmount('$1,200.00'), 1200);
  assert.strictEqual(S.readAmount('€ 45.50'), 45.5);
});

test('a thousands separator is not a decimal comma', () => {
  assert.strictEqual(S.readAmount('1,234.50'), 1234.5);
});

test('a decimal comma is read as a decimal', () => {
  assert.strictEqual(S.readAmount('12,50'), 12.5);
});

test('a bracketed amount is negative', () => {
  assert.strictEqual(S.readAmount('(45.00)'), -45);
});

test('a minus sign is kept', () => {
  assert.strictEqual(S.readAmount('-12.5'), -12.5);
});

test('words are not an amount', () => {
  assert.strictEqual(S.readAmount('n/a'), null);
});

test('an invoice number is not an amount', () => {
  assert.strictEqual(S.readAmount('INV-1001'), null);
});

test('a currency code before the number is allowed', () => {
  assert.strictEqual(S.readAmount('USD 1,200.00'), 1200);
});

test('a currency code after the number is allowed', () => {
  assert.strictEqual(S.readAmount('12.50 SAR'), 12.5);
});

test('a row with a word in it is marked in the check column', () => {
  const rows = S.parseCsv('a,b,total\n1,2,3\n1,ask,3');
  const out = S.annotate(rows, { total: 2, parts: [0, 1] });
  assert.strictEqual(out.rows[2][3], 'not a number');
});

test('an empty cell is not an amount', () => {
  assert.strictEqual(S.readAmount(''), null);
});

test('a blank part counts as zero', () => {
  const rows = S.parseCsv('a,b,total\n1,,1\n,2,2');
  const out = S.check(rows, { total: 2, parts: [0, 1] });
  assert.strictEqual(out.matched, 2);
});

test('a row with nothing in it is counted apart', () => {
  const rows = S.parseCsv('a,b,total\n1,2,3\n,,');
  assert.strictEqual(S.check(rows, { total: 2, parts: [0, 1] }).blanks, 1);
});

test('a word in a part column is reported, not added as zero', () => {
  const rows = S.parseCsv('a,b,total\n1,ask,3');
  const out = S.check(rows, { total: 2, parts: [0, 1] });
  assert.strictEqual(out.unreadable.length, 1);
  assert.strictEqual(out.unreadable[0].column, 'b');
});

test('a word in the total column is reported', () => {
  const rows = S.parseCsv('a,b,total\n1,2,pending');
  const out = S.check(rows, { total: 2, parts: [0, 1] });
  assert.strictEqual(out.unreadable.length, 1);
  assert.strictEqual(out.unreadable[0].column, 'total');
});

test('a tolerance of one cent absorbs a cent of rounding', () => {
  const rows = S.parseCsv('a,b,total\n0.005,0.005,0.02');
  assert.strictEqual(S.check(rows, { total: 2, parts: [0, 1], tolerance: 0.01 }).matched, 1);
});

test('a tolerance of zero flags a cent out', () => {
  const rows = S.parseCsv('a,b,total\n0.005,0.005,0.02');
  assert.strictEqual(S.check(rows, { total: 2, parts: [0, 1], tolerance: 0 }).mismatched, 1);
});

test('a check column is added with ok or the difference', () => {
  const rows = S.parseCsv('a,b,total\n1,2,3\n1,2,9');
  const out = S.annotate(rows, { total: 2, parts: [0, 1], checkHeader: 'sum check' });
  assert.deepStrictEqual(out.rows[0], ['a', 'b', 'total', 'sum check']);
  assert.strictEqual(out.rows[1][3], 'ok');
  assert.strictEqual(out.rows[2][3], 'off by 6');
});

test('the check column is named check by default', () => {
  const rows = S.parseCsv('a,b,total\n1,2,3');
  assert.strictEqual(S.annotate(rows, { total: 2, parts: [0, 1] }).rows[0][3], 'check');
});

test('a total column that is not there is refused with a reason', () => {
  assert.match(S.check(ROWS, { total: 9, parts: [0, 1] }).reason, /total column is not in the file/);
});

test('no part columns is refused with a reason', () => {
  assert.match(S.check(ROWS, { total: 4, parts: [] }).reason, /no part columns/);
});

test('the total column cannot also be a part', () => {
  const out = S.check(ROWS, { total: 4, parts: [1, 4] });
  assert.strictEqual(out.parts.indexOf(4), -1);
});

test('an empty file is refused with a reason', () => {
  assert.match(S.check([], {}).reason, /empty/);
});

test('the input is not modified', () => {
  const before = JSON.stringify(ROWS);
  S.check(ROWS, { total: 4, parts: [1, 2, 3] });
  assert.strictEqual(JSON.stringify(ROWS), before);
});

test('a semicolon file is read as columns', () => {
  assert.deepStrictEqual(S.parseCsv('a;b\n1;2')[1], ['1', '2']);
});

test('a quoted comma survives a round trip', () => {
  assert.strictEqual(S.parseCsv(S.toCsv([['a, b']]))[0][0], 'a, b');
});

test('reads Arabic-Indic digits as an amount', () => {
  assert.strictEqual(S.readAmount('\u0661\u0662\u0663\u0664\u066b\u0665\u0660'), 1234.5);
});

test('reads a UTF-16 file the way Excel writes one for Arabic', () => {
  const text = '\u0627\u0644\u0627\u0633\u0645;\u0627\u0644\u0645\u0628\u0644\u063A';
  const bytes = new Uint8Array(2 + text.length * 2);
  bytes[0] = 0xFF; bytes[1] = 0xFE;
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    bytes[2 + i * 2] = code & 0xFF;
    bytes[3 + i * 2] = code >> 8;
  }
  const out = S.decodeBytes(bytes);
  assert.strictEqual(out.encoding, 'utf-16le');
  assert.strictEqual(out.text, text);
});

test('still reads plain UTF-8 Arabic', () => {
  const text = '\u0645\u062D\u0645\u062F';
  const out = S.decodeBytes(new TextEncoder().encode(text));
  assert.strictEqual(out.encoding, 'utf-8');
  assert.strictEqual(out.text, text);
});

test('still guesses Windows-1256 for a page of Arabic bytes', () => {
  const out = S.decodeBytes(new Uint8Array([0xE3, 0xCD, 0xE3, 0xCF]));
  assert.strictEqual(out.encoding, 'windows-1256');
  assert.strictEqual(out.text, '\u0645\u062D\u0645\u062F');
});

test('still guesses Windows-1252 for a Western accent', () => {
  const out = S.decodeBytes(new Uint8Array([0x5A, 0x6F, 0xEB]));
  assert.strictEqual(out.encoding, 'windows-1252');
  assert.strictEqual(out.text, 'Zo\u00EB');
});

console.log('\n' + passed + ' checks passed');
if (passed !== 35) { console.error('expected 35 checks, ran ' + passed); process.exitCode = 1; }
