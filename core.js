/* Checking that a stated total is really the sum of its parts. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.SUMCHECK = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // Arabic-locale Excel writes digits as U+0660..U+0669, Persian as U+06F0..U+06F9, and uses
  // U+066B, U+066C and U+066A for the decimal point, thousands mark and percent sign.
  // Read them as the ordinary characters so a file straight out of an Arabic spreadsheet works.
  function asciiDigits(text) {
    return String(text == null ? '' : text)
      .replace(/[\u0660-\u0669]/g, function (d) { return String(d.charCodeAt(0) - 0x0660); })
      .replace(/[\u06f0-\u06f9]/g, function (d) { return String(d.charCodeAt(0) - 0x06f0); })
      .replace(/\u066b/g, '.')
      .replace(/\u066c/g, ',')
      .replace(/\u066a/g, '%');
  }


  function parseCsv(text) {
    var source = String(text == null ? '' : text).replace(/^\uFEFF/, '');
    var firstLine = source.split(/\r?\n/)[0] || '';
    var delimiter = ',';
    var best = 0;
    [',', ';', '\t', '|'].forEach(function (candidate) {
      var count = firstLine.split(candidate).length - 1;
      if (count > best) { best = count; delimiter = candidate; }
    });
    var rows = [], row = [], field = '', inQuotes = false, i = 0;
    while (i < source.length) {
      var ch = source[i];
      if (inQuotes) {
        if (ch === '"') {
          if (source[i + 1] === '"') { field += '"'; i += 2; continue; }
          inQuotes = false; i++; continue;
        }
        field += ch; i++; continue;
      }
      if (ch === '"' && field === '') { inQuotes = true; i++; continue; }
      if (ch === delimiter) { row.push(field); field = ''; i++; continue; }
      if (ch === '\r') { i++; continue; }
      if (ch === '\n') { row.push(field); rows.push(row); row = []; field = ''; i++; continue; }
      field += ch; i++;
    }
    if (field !== '' || row.length) { row.push(field); rows.push(row); }
    return rows;
  }

  function toCsv(rows) {
    return rows.map(function (row) {
      return row.map(function (cell) {
        var text = cell == null ? '' : String(cell);
        return /[",\n\r]/.test(text) || /^\s|\s$/.test(text) || /^[+=@]/.test(text)
          ? '"' + text.replace(/"/g, '""') + '"'
          : text;
      }).join(',');
    }).join('\n');
  }

  function headerNames(rows) {
    return (rows && rows[0] ? rows[0] : []).map(function (name, i) {
      return String(name == null || name === '' ? 'column ' + (i + 1) : name);
    });
  }

  // A money or quantity cell as a number, or null when it is not one.
  function readAmount(raw) {
    var text = String(raw == null ? '' : raw)
      .replace(/[\u200b-\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g, '')
      .replace(/\u00a0/g, ' ')
      .trim();
    text = asciiDigits(text);
    if (!text) return null;
    var negative = false;
    if (/^\(.*\)$/.test(text)) { negative = true; text = text.slice(1, -1).trim(); }
    // A currency code may sit before or after the number; any other letter means this is not an amount.
    var bare = text.replace(/^[A-Za-z]{2,3}\s+/, '').replace(/\s+[A-Za-z]{2,3}$/, '');
    if (/[A-Za-z]/.test(bare)) return null;
    text = bare.replace(/[^\d.,\-+]/g, '');
    if (!text || !/\d/.test(text)) return null;
    var hasDot = text.indexOf('.') > -1;
    var hasComma = text.indexOf(',') > -1;
    if (hasDot && hasComma) {
      if (text.lastIndexOf(',') > text.lastIndexOf('.')) text = text.replace(/\./g, '').replace(',', '.');
      else text = text.replace(/,/g, '');
    } else if (hasComma) {
      var parts = text.split(',');
      if (parts.length === 2 && parts[1].length !== 3) text = parts[0] + '.' + parts[1];
      else text = text.replace(/,/g, '');
    }
    if (!/^[-+]?\d*\.?\d+$/.test(text)) return null;
    var value = Number(text);
    if (isNaN(value)) return null;
    return negative ? -value : value;
  }

  function round(value, places) {
    var factor = Math.pow(10, places || 0);
    return Math.round(value * factor) / factor;
  }

  // Each row: does the total column equal the sum of the part columns?
  function check(rows, options) {
    options = options || {};
    var total = Number(options.total);
    var parts = (options.parts || []).map(Number).filter(function (n) { return !isNaN(n); });
    var tolerance = options.tolerance === undefined ? 0.01 : Number(options.tolerance);
    var out = {
      total: total, parts: [], checked: 0, matched: 0, mismatched: 0,
      unreadable: [], blanks: 0, problems: [], reason: ''
    };
    if (!rows || !rows.length) { out.reason = 'that file is empty'; return out; }
    var width = (rows[0] || []).length;
    if (isNaN(total) || total < 0 || total >= width) { out.reason = 'that total column is not in the file'; return out; }
    parts = parts.filter(function (n) { return n >= 0 && n < width && n !== total; });
    out.parts = parts;
    if (!parts.length) { out.reason = 'no part columns chosen to add up'; return out; }

    var head = headerNames(rows);
    for (var r = 1; r < rows.length; r++) {
      var stated = readAmount(rows[r][total]);
      var sum = 0;
      var unreadablePart = '';
      var unreadableValue = '';
      var anyValue = false;
      for (var p = 0; p < parts.length; p++) {
        var raw = rows[r][parts[p]];
        var text = String(raw == null ? '' : raw).trim();
        if (text !== '') anyValue = true;
        var value = readAmount(raw);
        if (value === null) {
          if (text !== '') { unreadablePart = head[parts[p]]; unreadableValue = text; break; }
          continue;
        }
        sum += value;
      }
      if (!anyValue && stated === null) { out.blanks++; continue; }
      if (unreadablePart) {
        out.unreadable.push({ row: r + 1, column: unreadablePart, value: unreadableValue });
        continue;
      }
      if (stated === null) {
        out.unreadable.push({ row: r + 1, column: head[total], value: String(rows[r][total] == null ? '' : rows[r][total]) });
        continue;
      }
      out.checked++;
      var difference = round(stated - sum, 2);
      if (Math.abs(difference) <= tolerance) { out.matched++; continue; }
      out.mismatched++;
      out.problems.push({
        row: r + 1,
        stated: stated,
        sum: round(sum, 2),
        difference: difference,
        cells: rows[r].slice()
      });
    }
    return out;
  }

  // The file with a check column added, so the answer travels with the data.
  function annotate(rows, options, result) {
    var info = result || check(rows, options);
    var label = (options && options.checkHeader) ? options.checkHeader : 'check';
    if (info.reason) return { rows: (rows || []).map(function (row) { return row.slice(); }), reason: info.reason };
    var byRow = {};
    info.problems.forEach(function (item) { byRow[item.row] = item; });
    var notNumber = {};
    (info.unreadable || []).forEach(function (item) { notNumber[item.row] = true; });
    var out = rows.map(function (row, index) {
      if (index === 0) return row.concat([label]);
      var item = byRow[index + 1];
      if (item) return row.concat(['off by ' + item.difference]);
      if (notNumber[index + 1]) return row.concat(['not a number']);
      return row.concat(['ok']);
    });
    return { rows: out, reason: '' };
  }

  // Reading the bytes of a file the person dropped in. UTF-8 first, then the two byte order
  // marks that mean UTF-16 - which is what Excel's "Unicode Text" export writes, and the export
  // Arabic speakers reach for because it is the one that keeps Arabic intact. Without this the
  // UTF-16 file falls through to the code-page guess and every character arrives as garbage.
  // Scores a decoding: Arabic letters and ordinary printable text count in its favour,
  // control characters and replacement characters count hard against it.
  function badness(text) {
    var bad = 0, good = 0, n = text.length;
    for (var i = 0; i < n; i++) {
      var c = text.charCodeAt(i);
      if (c === 0 || (c < 0x20 && c !== 9 && c !== 10 && c !== 13) || c === 0xFFFD) { bad++; continue; }
      if (c < 0x7F) { good++; continue; }
      if ((c >= 0x0600 && c <= 0x06FF) || (c >= 0xFB50 && c <= 0xFEFF)) { good += 2; continue; }
      if ((c >= 0x00A0 && c <= 0x024F) || (c >= 0x2000 && c <= 0x206F) || (c >= 0x0600 && c <= 0x065F)) { good++; continue; }
      if (c === 0x20AC || c === 0x2018 || c === 0x2019 || c === 0x201C || c === 0x201D || c === 0x2013 || c === 0x2014) { good++; continue; }
      // Anything else - CJK, Hangul, private use, symbols - is what a single-byte Arabic file
      // turns into when it is read as UTF-16, so it counts against the reading.
      bad += 2;
    }
    return { bad: bad, score: good - bad * 4 };
  }

  function decodeBytes(bytes) {
    var b = bytes || new Uint8Array(0);
    if (!b.length) return { text: '', encoding: 'utf-8' };
    if (b.length >= 2 && b[0] === 0xFF && b[1] === 0xFE) {
      return { text: new TextDecoder('utf-16le').decode(b.subarray(2)), encoding: 'utf-16le' };
    }
    if (b.length >= 2 && b[0] === 0xFE && b[1] === 0xFF) {
      return { text: new TextDecoder('utf-16be').decode(b.subarray(2)), encoding: 'utf-16be' };
    }
    // No byte order mark. Excel and several ERP exports write UTF-16 without one, and an
    // Arabic file in that shape is mostly ASCII bytes in the low position plus 0x06 in the
    // high one, so a NUL count alone does not catch it and UTF-8 "succeeds" on the noise.
    // Decode every plausible way and keep the one with the fewest control characters.
    var evenNul = 0, oddNul = 0, pairs = 0;
    for (var i = 0; i + 1 < b.length; i += 2) {
      pairs++;
      if (b[i] === 0) evenNul++;
      if (b[i + 1] === 0) oddNul++;
    }
    if (pairs > 4 && oddNul > pairs * 0.6) return { text: new TextDecoder('utf-16le').decode(b), encoding: 'utf-16le' };
    if (pairs > 4 && evenNul > pairs * 0.6) return { text: new TextDecoder('utf-16be').decode(b), encoding: 'utf-16be' };

    var candidates = [];
    if (pairs > 4 && b.length % 2 === 0) {
      try {
        var le = new TextDecoder('utf-16le').decode(b);
        var sl = badness(le);
        candidates.push({ encoding: 'utf-16le', text: le, bad: sl.bad, score: sl.score });
      } catch (error) { /* ignore */ }
      try {
        var be = new TextDecoder('utf-16be').decode(b);
        var sb = badness(be);
        candidates.push({ encoding: 'utf-16be', text: be, bad: sb.bad, score: sb.score });
      } catch (error) { /* ignore */ }
    }
    var utf8 = null;
    try {
      var u = new TextDecoder('utf-8', { fatal: true }).decode(b);
      var su = badness(u);
      utf8 = { encoding: 'utf-8', text: u, bad: su.bad, score: su.score };
    } catch (error) { /* not UTF-8 */ }
    if (utf8) candidates.push(utf8);

    if (candidates.length) {
      var best = candidates[0];
      for (var k = 1; k < candidates.length; k++) {
        // A UTF-16 reading wins only if it scores strictly better, so ordinary UTF-8 text
        // that happens to be even-length is never pulled into UTF-16 by a tie.
        if (candidates[k].score > best.score) best = candidates[k];
      }
      if (best.bad === 0 || best.encoding === 'utf-8') return { text: best.text, encoding: best.encoding };
      // every reading has control characters: fall through to the legacy single-byte path
    }
    var high = 0, run = 0, longestRun = 0;
    for (var j = 0; j < b.length; j++) {
      if (b[j] < 0x80) { run = 0; continue; }
      high++;
      run++;
      if (run > longestRun) longestRun = run;
    }
    var encoding = high && longestRun >= 2 ? 'windows-1256' : 'windows-1252';
    return { text: new TextDecoder(encoding).decode(b), encoding: encoding };
  }

  return {
    parseCsv: parseCsv,
    toCsv: toCsv,
    headerNames: headerNames,
    readAmount: readAmount,
    check: check,
    annotate: annotate,
    decodeBytes: decodeBytes
  };
});
