# Do the totals add up?

> Part of a set of small tools for spreadsheet files: https://mr-noor-aldeen.github.io/csv-tools/

An invoice export, a stock sheet, a payroll file: each row states a total and each total should be the sum of the columns beside it. One row that does not add up is a wrong number somebody will sign off.

https://mr-noor-aldeen.github.io/sumcheck/

## What it does

- Adds the columns you tick for every row and compares the answer with the total column.
- Names the rows that do not add up, with the stated total, the real sum and the difference.
- Reads amounts the way a person does: `$1,200.00`, `€ 45.50`, `12,50`, `(45.00)` as a negative, and a leading minus.
- Counts a blank part as zero, because an empty tax column means no tax.
- Reports a cell holding a word instead of counting it as zero, and says which column it was in.
- Lets you allow a cent of rounding, half a unit or a whole one, or nothing at all.
- Adds a `check` column to the download, so the answer travels with the file: `ok` or `off by 6`.

## What it does not do

It does not know which columns should add up; you tick them. It does not repair a total, and it does not decide which of the two numbers is wrong. It compares to the cent by default, so a file that carries more decimals than the total needs a tolerance.

## Runs offline

One page, two scripts, no dependencies, no network calls. Open `index.html` from disk and it works.

## Checks

```
node test.js
```

Thirty-five checks: a row that adds up, a row that does not with its difference, the stated total and the real sum both reported, the row number, currency symbols, a thousands separator, a decimal comma, a bracketed negative, a minus sign, words, an empty cell, a blank part as zero, an empty row counted apart, a word in a part column, a word in the total column, a cent of tolerance absorbing rounding, exact mode flagging the same row, the check column, its default name, a total column that is not there, no parts chosen, the total not also being a part, an empty file, the input not modified, a semicolon file, a quoted comma round trip, Arabic-Indic digits read as an amount, and the file reader itself: a UTF-16 file the way Excel writes one for Arabic, plain UTF-8 Arabic, a Windows-1256 page and a Western accent each decoded and named correctly.
