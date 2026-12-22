/**
 * Receives callers' email addresses and call summaries from the Epic Luminaries
 * site and keeps one row per call. Lives in the Google Sheet: Extensions > Apps Script.
 * Setup steps are in the repo's README, "Copy emails to a Google Sheet".
 *
 * The web app's address works like a password: whoever has it can add rows. It
 * never returns anything from the sheet.
 *
 * @OnlyCurrentDoc
 */
const TAB = "Call emails";
const HEADERS = ["Date", "Email", "Character", "Call summary", "Updated", "Call ID"];

function doPost(e) {
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    const rows = JSON.parse(e.postData.contents).rows;
    const book = SpreadsheetApp.getActiveSpreadsheet();
    if (rows.length) save(book, rows);
    return reply({ ok: true, saved: rows.length, sheet: book.getId() });
  } catch (err) {
    return reply({ ok: false, error: String(err) });
  } finally {
    lock.releaseLock();
  }
}

function save(book, rows) {
  const tab = book.getSheetByName(TAB) || newTab(book);
  // Columns are found by their heading, so they can be moved and others added.
  const headings = tab.getRange(1, 1, 1, tab.getLastColumn()).getValues()[0];
  const col = {};
  HEADERS.forEach((h) => {
    col[h] = headings.indexOf(h) + 1;
    if (!col[h]) throw new Error('The column "' + h + '" is missing');
  });

  const last = tab.getLastRow();
  const ids = last > 1 ? tab.getRange(2, col["Call ID"], last - 1, 1).getValues().map((r) => r[0]) : [];
  rows.forEach((r) => {
    let i = ids.indexOf(r.callId);
    if (i < 0) i = ids.push(r.callId) - 1;
    else {
      const have = tab.getRange(i + 2, col["Updated"]).getValue();
      if (have instanceof Date && have > new Date(r.updated)) return; // a newer copy is already here
    }
    const values = {
      "Date": new Date(r.date),
      "Email": text(r.email),
      "Character": text(r.character),
      "Call summary": text(r.summary),
      "Updated": new Date(r.updated),
      "Call ID": text(r.callId),
    };
    HEADERS.forEach((h) => tab.getRange(i + 2, col[h]).setValue(values[h]));
  });
}

function newTab(book) {
  const tab = book.insertSheet(TAB, 0);
  tab.getRange(1, 1, 1, HEADERS.length).setValues([HEADERS]).setFontWeight("bold");
  tab.setFrozenRows(1);
  return tab;
}

/** Callers choose this text, so never let the sheet run it as a formula. */
function text(v) {
  const s = String(v == null ? "" : v);
  return /^[=+\-@']/.test(s) ? "'" + s : s;
}

function reply(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}
