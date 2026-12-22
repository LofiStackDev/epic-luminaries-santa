/**
 * Receives callers' email addresses with call summaries, and wishlist signups, from
 * the Epic Luminaries site. Keeps one row per call and one per signup, each in its
 * own tab. Lives in the Google Sheet: Extensions > Apps Script. Setup steps are in
 * the repo's README, "Copy emails to a Google Sheet".
 *
 * The web app's address works like a password: whoever has it can add rows. It
 * never returns anything from the sheet.
 *
 * @OnlyCurrentDoc
 */

// Each tab: its headings, which one tells rows apart, and how to fill a row.
const CALLS = {
  tab: "Call emails",
  headers: ["Date", "Email", "Character", "Call summary", "Updated", "Call ID"],
  key: "Call ID",
  row: (r) => ({
    "Date": new Date(r.date),
    "Email": text(r.email),
    "Character": text(r.character),
    "Call summary": text(r.summary),
    "Updated": new Date(r.updated),
    "Call ID": text(r.callId),
  }),
  id: (r) => r.callId,
};
const WISHLIST = {
  tab: "Wishlist",
  headers: ["Date", "Email", "Would use first", "Came from", "Updated"],
  key: "Email",
  row: (r) => ({
    "Date": new Date(r.date),
    "Email": text(r.email),
    "Would use first": text(r.feature),
    "Came from": text(r.source),
    "Updated": new Date(r.updated),
  }),
  id: (r) => r.email,
};

function doPost(e) {
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    const data = JSON.parse(e.postData.contents);
    const calls = data.rows || [];
    const wishlist = data.wishlist || [];
    const book = SpreadsheetApp.getActiveSpreadsheet();
    if (calls.length) save(book, CALLS, calls);
    if (wishlist.length) save(book, WISHLIST, wishlist);
    return reply({ ok: true, saved: calls.length, wishlist: wishlist.length, sheet: book.getId() });
  } catch (err) {
    return reply({ ok: false, error: String(err) });
  } finally {
    lock.releaseLock();
  }
}

function save(book, kind, rows) {
  const tab = book.getSheetByName(kind.tab) || newTab(book, kind);
  // Columns are found by their heading, so they can be moved and others added.
  const headings = tab.getRange(1, 1, 1, tab.getLastColumn()).getValues()[0];
  const col = {};
  kind.headers.forEach((h) => {
    col[h] = headings.indexOf(h) + 1;
    if (!col[h]) throw new Error('The column "' + h + '" is missing in "' + kind.tab + '"');
  });

  const last = tab.getLastRow();
  const ids = last > 1 ? tab.getRange(2, col[kind.key], last - 1, 1).getValues().map((r) => r[0]) : [];
  rows.forEach((r) => {
    let i = ids.indexOf(kind.id(r));
    if (i < 0) i = ids.push(kind.id(r)) - 1;
    else {
      const have = tab.getRange(i + 2, col["Updated"]).getValue();
      if (have instanceof Date && have > new Date(r.updated)) return; // a newer copy is already here
    }
    const values = kind.row(r);
    kind.headers.forEach((h) => tab.getRange(i + 2, col[h]).setValue(values[h]));
  });
}

function newTab(book, kind) {
  const tab = book.insertSheet(kind.tab, kind === CALLS ? 0 : 1);
  tab.getRange(1, 1, 1, kind.headers.length).setValues([kind.headers]).setFontWeight("bold");
  tab.setFrozenRows(1);
  return tab;
}

/** Visitors choose this text, so never let the sheet run it as a formula. */
function text(v) {
  const s = String(v == null ? "" : v);
  return /^[=+\-@']/.test(s) ? "'" + s : s;
}

function reply(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}
