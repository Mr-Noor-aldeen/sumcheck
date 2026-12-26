(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };

  var SAMPLE = [
    'invoice,net,tax,shipping,total',
    'INV-1001,100,15,5,120',
    'INV-1002,52.5,7.5,0,60',
    'INV-1003,200,10,0,210',
    'INV-1004,"$1,200.00",180,0,1360',
    'INV-1005,80,12,0,94',
    'INV-1006,45,6.75,2.25,54',
    'INV-1007,300,45,0,pending'
  ].join('\n');

  var state = { rows: null, output: null, fileName: 'data.csv' };

  function toCSV(rows) {
    return '\uFEFF' + rows.map(function (row) {
      return row.map(function (cell) {
        var s = String(cell == null ? '' : cell);
        return /[",\r\n]/.test(s) || /^[+=@]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
      }).join(',');
    }).join('\r\n') + '\r\n';
  }

  function escapeHtml(value) {
    return String(value == null ? '' : value)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  function mostlyAmounts(column) {
    var seen = 0;
    var amounts = 0;
    for (var r = 1; r < state.rows.length && seen < 20; r++) {
      var text = String(state.rows[r][column] == null ? '' : state.rows[r][column]).trim();
      if (text === '') continue;
      seen++;
      if (SUMCHECK.readAmount(text) !== null) amounts++;
    }
    return seen > 0 && amounts / seen >= 0.8;
  }

  function buildControls() {
    var head = SUMCHECK.headerNames(state.rows);
    var totalSelect = $('total');
    totalSelect.innerHTML = '';
    head.forEach(function (name, index) {
      var option = document.createElement('option');
      option.value = String(index);
      option.textContent = name;
      totalSelect.appendChild(option);
    });
    var guessTotal = -1;
    head.forEach(function (name, index) { if (/total|amount due|grand|balance/i.test(name)) guessTotal = index; });
    if (guessTotal === -1) {
      // No column is called a total, so take the last one whose values read as amounts.
      for (var i = head.length - 1; i >= 1; i--) {
        if (mostlyAmounts(i)) { guessTotal = i; break; }
      }
    }
    if (guessTotal === -1) guessTotal = 0;
    totalSelect.value = String(guessTotal);

    var box = $('parts');
    box.innerHTML = '';
    head.forEach(function (name, index) {
      var label = document.createElement('label');
      label.className = 'inline';
      // A column is ticked when its values read as amounts; an invoice number or a city is not one.
      var numeric = index !== guessTotal && mostlyAmounts(index);
      label.innerHTML = '<input type="checkbox" value="' + index + '"' + (numeric ? ' checked' : '') + '> ' + escapeHtml(name);
      box.appendChild(label);
    });
  }

  function chosenParts() {
    return Array.prototype.slice.call($('parts').querySelectorAll('input:checked'))
      .map(function (input) { return Number(input.value); });
  }

  function options() {
    return {
      total: $('total').value,
      parts: chosenParts(),
      tolerance: Number($('tolerance').value),
      checkHeader: $('check-name').value || 'check'
    };
  }

  function load(text, name) {
    var rows = SUMCHECK.parseCsv(text);
    if (!rows.length) { alert('That file is empty.'); return; }
    state.rows = rows;
    if (name) state.fileName = name;
    buildControls();
    $('workspace').classList.remove('hidden');
    $('result').classList.remove('hidden');
    render();
    $('workspace').scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  function render() {
    if (!state.rows) return;
    var opts = options();
    var out = SUMCHECK.check(state.rows, opts);

    if (out.reason) {
      var reason = out.reason === 'no part columns chosen to add up'
        ? 'Pick the columns that should add up to the total, above.'
        : out.reason;
      $('summary').innerHTML = '<span class="warn">' + escapeHtml(reason) + '</span>';
      $('preview').innerHTML = '';
      $('detail').innerHTML = '';
      $('download').disabled = true;
      state.output = null;
      return;
    }

    // Say which columns were checked. Without this the sentence reads as a verdict on the file when it is
    // really a verdict on the columns the page guessed, and a wrong guess looks like a broken spreadsheet.
    var head = SUMCHECK.headerNames(state.rows);
    var partNames = opts.parts.map(function (index) { return String(head[index] == null ? 'column ' + (index + 1) : head[index]); });
    var totalName = String(head[Number(opts.total)] == null ? 'column ' + (Number(opts.total) + 1) : head[Number(opts.total)]);
    var shownParts = partNames.slice(0, 4);
    var checkedWhat = shownParts.join(' + ') + (partNames.length > shownParts.length ? ' and ' + (partNames.length - shownParts.length) + ' more' : '');

    var summary = 'Checked ' + escapeHtml(checkedWhat) + ' against ' + escapeHtml(totalName) + '. ' +
      '<span class="count">' + out.matched + '</span> of <span class="count">' + out.checked +
      '</span> ' + (out.checked === 1 ? 'row adds' : 'rows add') + ' up.';
    if (out.mismatched) {
      summary += ' <span class="warn"><span class="count">' + out.mismatched + '</span> do not.</span>';
    } else if (out.checked) {
      summary += ' Nothing is off.';
    }
    if (out.unreadable.length) {
      summary += ' <span class="count">' + out.unreadable.length + '</span> ' +
        (out.unreadable.length === 1 ? 'row holds' : 'rows hold') + ' something that is not a number.';
    }
    if (out.blanks) summary += ' <span class="count">' + out.blanks + '</span> ' + (out.blanks === 1 ? 'was' : 'were') + ' empty and skipped.';
    $('summary').innerHTML = summary;

    var detail = '';
    if (out.problems.length) {
      detail += '<h3>Rows that do not add up</h3><ul class="list">' + out.problems.slice(0, 20).map(function (item) {
        return '<li>Row ' + item.row + ': stated <span class="mono">' + escapeHtml(String(item.stated)) +
          '</span>, the parts add to <span class="mono">' + escapeHtml(String(item.sum)) +
          '</span> <span class="warn">(off by ' + escapeHtml(String(item.difference)) + ')</span></li>';
      }).join('') + '</ul>' + (out.problems.length > 20 ? '<p class="note">and ' + (out.problems.length - 20) + ' more.</p>' : '');
    }
    if (out.unreadable.length) {
      detail += '<h3>Rows with something that is not a number</h3><ul class="list">' + out.unreadable.slice(0, 20).map(function (item) {
        return '<li>Row ' + item.row + ': <span class="mono">' + escapeHtml(item.column) + '</span> holds <span class="mono">' +
          escapeHtml(item.value) + '</span></li>';
      }).join('') + '</ul>';
    }
    $('detail').innerHTML = detail;

    var marked = SUMCHECK.annotate(state.rows, opts, out);
    var rows = marked.rows;
    var html = '<tr>' + rows[0].map(function (name) { return '<th>' + escapeHtml(name) + '</th>'; }).join('') + '</tr>';
    var limit = Math.min(rows.length, 11);
    for (var r = 1; r < limit; r++) {
      html += '<tr>' + rows[r].map(function (cell, index) {
        var cellHtml = escapeHtml(cell);
        if (index === rows[r].length - 1 && /^off by/.test(String(cell))) cellHtml = '<span class="warn">' + cellHtml + '</span>';
        return '<td class="mono">' + cellHtml + '</td>';
      }).join('') + '</tr>';
    }
    $('preview').innerHTML = html;
    $('more').textContent = rows.length > limit ? 'Showing the first ' + (limit - 1) + ' rows. The download has all of them.' : '';
    state.output = toCSV(rows);
    $('download').disabled = false;
  }

  // Reads a file as text. The sniffing lives in core.js so it can be tested: UTF-8 first, then
  // the UTF-16 byte order marks Excel writes, then the code-page guess for Windows-1256.
  function readFileText(file, done) {
    var reader = new FileReader();
    reader.onload = function () {
      var result = SUMCHECK.decodeBytes(new Uint8Array(reader.result));
      done(result.text, result.encoding);
    };
    reader.readAsArrayBuffer(file);
  }

  function showEncoding(encoding) {
    var note = $('encoding-note');
    if (!note) return;
    if (encoding === 'utf-8') {
      note.textContent = '';
      note.classList.add('hidden');
      return;
    }
    note.textContent = 'Read as ' + encoding + '. If the text looks wrong, save the file as CSV UTF-8 and load it again.';
    note.classList.remove('hidden');
  }

  $('drop').addEventListener('click', function () { $('file').click(); });
  $('drop').addEventListener('dragover', function (e) { e.preventDefault(); $('drop').classList.add('hot'); });
  $('drop').addEventListener('dragleave', function () { $('drop').classList.remove('hot'); });
  $('drop').addEventListener('drop', function (e) {
    e.preventDefault();
    $('drop').classList.remove('hot');
    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      var file = e.dataTransfer.files[0];
      readFileText(file, function (text, encoding) { showEncoding(encoding); load(text, file.name); });
    }
  });
  $('file').addEventListener('change', function () {
    if (!this.files || !this.files[0]) return;
    var file = this.files[0];
    readFileText(file, function (text, encoding) { showEncoding(encoding); load(text, file.name); });
  });
  $('sample').addEventListener('click', function () { load(SAMPLE, 'sample-invoices.csv'); });
  $('paste-toggle').addEventListener('click', function () { $('paste-wrap').classList.toggle('hidden'); });
  $('paste-go').addEventListener('click', function () {
    if (!$('paste').value.trim()) return;
    load($('paste').value, 'pasted.csv');
  });
  $('parts').addEventListener('change', function () { if (state.rows) render(); });
  ['total', 'tolerance', 'check-name'].forEach(function (id) {
    $(id).addEventListener('change', function () { if (state.rows) render(); });
  });

  $('download').addEventListener('click', function () {
    if (!state.output) return;
    var blob = new Blob([state.output], { type: 'text/csv;charset=utf-8' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = state.fileName.replace(/\.(csv|txt)$/i, '') + '-checked.csv';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(function () { URL.revokeObjectURL(url); }, 2000);
  });

  $('reset').addEventListener('click', function () {
    state.rows = null;
    state.output = null;
    $('workspace').classList.add('hidden');
    $('result').classList.add('hidden');
    $('paste').value = '';
    $('file').value = '';
    window.scrollTo({ top: 0, behavior: 'smooth' });
  });
})();
