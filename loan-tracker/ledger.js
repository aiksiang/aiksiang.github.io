// What the app does with the sheet. It works on the Ledger tab; the old form's tab is only read.
// Who the two people are comes from the Ledger tab, so their names are never in the code.
// `api(path, body)` makes one call to Google Sheets (google.js), or to the stand-in in dev/fake-sheets.js.

/** Ledger columns: Date, Description, Amount, Currency, Paid by, For, Added, Source. */
const LEDGER = 'Ledger', FORM = 'Splitwise Records'
const TEXT = { type: 'TEXT', pattern: '@' }, DAY = { type: 'DATE', pattern: 'd mmm yyyy' }
const FIELDS = 'userEnteredValue,userEnteredFormat.numberFormat'
const FORMATS = [DAY, TEXT, { type: 'NUMBER', pattern: '#,##0.00' }, TEXT, TEXT, TEXT, { type: 'DATE_TIME', pattern: 'd mmm yyyy hh:mm' }, TEXT]
// Sheets keeps a date as days since 30 Dec 1899, by the sheet's own clock, so no time zone can shift it.
const serial = iso => Date.parse(iso) / 864e5 + 25569
const iso = n => new Date((Math.floor(n) - 25569) * 864e5).toISOString().slice(0, 10)
const isDate = v => typeof v === 'number' && v > 36526 && v < 73050 // the years 2000 to 2099
export const realDate = s => /^\d{4}-\d{2}-\d{2}$/.test(s) && !isNaN(Date.parse(s)) && new Date(s).toISOString().slice(0, 10) === s
const cents = n => Math.round(n * 100)
const formRow = source => Number(/^form row (\d+)$/.exec(source)?.[1] || 1)
const last = rows => Math.max(1, ...rows.map(r => formRow(r[7])))
const same = (a, b) => typeof a === 'number' && Math.abs(a - b) < 1e-8 // within a millisecond

export class Ledger {
  constructor(api, id) { this.api = api; this.id = id; this.book = null; this.people = [] }
  other(who) { return this.people[1 - this.people.indexOf(who)] }

  /** The sheet's tabs and clock, looked up once. */
  async info() {
    if (this.book) return this.book
    const r = await this.api(`${this.id}?fields=spreadsheetUrl,properties.timeZone,sheets.properties(sheetId,title)`)
    return this.book = { url: r.spreadsheetUrl, tz: r.properties.timeZone, tabs: new Map(r.sheets.map(s => [s.properties.title, s.properties.sheetId])) }
  }
  /** Rows of whole ranges, every row padded to the same width. A tab that's gone reads as empty. */
  async read(...wanted) {
    const { tabs } = await this.info(), there = wanted.filter(w => tabs.has(w[0]))
    if (!there.length) return wanted.map(() => [])
    const q = new URLSearchParams([...there.map(([tab, cells]) => ['ranges', `'${tab}'!${cells}`]), ['valueRenderOption', 'UNFORMATTED_VALUE'], ['dateTimeRenderOption', 'SERIAL_NUMBER']])
    let r
    try { r = await this.api(`${this.id}/values:batchGet?${q}`) } catch (e) { this.book = null; throw e } // a tab may have been renamed
    return wanted.map(w => { const i = there.indexOf(w); return i < 0 ? [] : (r.valueRanges[i].values || []).map(row => Array.from({ length: w[2] }, (_, c) => row[c] ?? '')) })
  }
  change(...requests) { return this.api(`${this.id}:batchUpdate`, { requests }) }
  async tab() {
    const id = (await this.info()).tabs.get(LEDGER)
    if (id === undefined) throw new Error('The sheet has no Ledger tab.')
    return id
  }
  /** Adds at the bottom in one step on Google's side, so two people adding at once can't overwrite each other. */
  async append(rows) { return this.change({ appendCells: { sheetId: await this.tab(), rows: rows.map(cells), fields: FIELDS } }) }

  /** Everything the page shows, or { missing: true } if it's some other sheet. */
  async load() {
    this.book = this.book?.tabs.has(LEDGER) ? this.book : null
    const { url, tabs } = await this.info()
    if (!tabs.has(LEDGER)) return { missing: true }
    const [rows, form] = await this.read([LEDGER, 'A2:H', 8], [FORM, 'A2:F', 6])
    this.people = names(rows)
    const { entries, unreadable } = readable(rows, this.people)
    return { people: this.people, entries, unreadable, waiting: formRows(form, last(rows), this.people).length, url: `${url}#gid=${tabs.get(LEDGER)}` }
  }

  /** The time now by the sheet's clock. It also marks an entry, so the same one is never added twice. */
  async stamp(now = Date.now()) {
    const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: (await this.info()).tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' }).formatToParts(now).map(x => [x.type, x.value]))
    return serial(`${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}:${p.second}.${String(now % 1000).padStart(3, '0')}Z`)
  }
  /** `e` is { date: 'yyyy-mm-dd', what, cents, currency, who, at }. `again`: an earlier try with this `at` may have gone through. */
  async add(e, again = false) {
    const what = checked(e)
    if (!this.people.length) this.people = names((await this.read([LEDGER, 'A2:H', 8]))[0])
    if (!this.people.includes(e.who)) throw new Error('Pick who paid.')
    if (again && await this.has(e.at)) return
    try { await this.append([[serial(e.date), what, e.cents / 100, e.currency, e.who, this.other(e.who), e.at, 'app']]) } catch (err) {
      if (!err.unsure || !await this.has(e.at).catch(() => { throw err })) throw err
    }
  }
  async has(at) { return (await this.load()).entries?.some(e => same(e[5], at)) }
  /**
   * Changes an entry from `before` to `after`, both like `e` above, wherever its row is now. Only if the sheet still says `before`,
   * so a change the other person made is never written over. Only the cells that differ are written; Added and Source stay.
   * `again`: an earlier try may have gone through.
   */
  async edit(before, after, again = false) {
    after = { ...after, at: before.at, what: checked(after) }
    const look = async () => { const [rows] = await this.read([LEDGER, 'A2:H', 8]); this.people = names(rows); return readable(rows, this.people).entries }
    const entries = await look()
    if (!this.people.includes(after.who)) throw new Error('Pick who paid.')
    if (again && entries.some(r => isEntry(r, after))) return
    const row = entries.find(r => isEntry(r, before))?.[6]
    if (!row) throw new Error('That entry has changed in the sheet since. Refresh, then try again.')
    const sheetId = await this.tab(), differs = k => after[k] !== before[k]
    const put = (c, v) => ({ updateCells: { range: { sheetId, startRowIndex: row - 1, endRowIndex: row, startColumnIndex: c, endColumnIndex: c + 1 }, rows: [{ values: [cell(v, c)] }], fields: FIELDS } })
    const requests = [
      differs('date') && put(0, serial(after.date)), differs('what') && put(1, after.what), differs('cents') && put(2, after.cents / 100), differs('currency') && put(3, after.currency),
      ...(differs('who') ? [put(4, after.who), put(5, this.other(after.who))] : []),
    ].filter(Boolean)
    if (!requests.length) return
    try { await this.change(...requests) } catch (err) {
      if (!err.unsure || !(await look().catch(() => { throw err })).some(r => isEntry(r, after))) throw err
    }
  }
  /** Takes out the entry that was just added, wherever it is now, and only if it is still as it was added. */
  async undo(e) {
    const [rows] = await this.read([LEDGER, 'A2:H', 8])
    const i = rows.findLastIndex(r => r[7] === 'app' && same(r[6], e.at) && String(r[1]) === e.what && cents(r[2]) === e.cents && r[3] === e.currency && r[4] === e.who)
    if (i < 0) throw new Error('That entry has changed since. Delete it in the sheet instead.')
    await this.change({ deleteDimension: { range: { sheetId: await this.tab(), dimension: 'ROWS', startIndex: i + 1, endIndex: i + 2 } } })
  }
  /** Copies in anything that was still added the old way. */
  async bringIn() {
    const [rows, form] = await this.read([LEDGER, 'A2:H', 8], [FORM, 'A2:F', 6]), late = formRows(form, last(rows), names(rows))
    if (late.length) await this.append(late)
  }

}

/** Text is saved as text, even "=1+1" or "3/4". */
const cell = (v, i) => v === '' ? {} : { userEnteredValue: typeof v === 'number' ? { numberValue: v } : { stringValue: v }, userEnteredFormat: { numberFormat: FORMATS[i] } }
const cells = row => ({ values: row.map(cell) })

/** The rows that count, as [date, what, cents, currency, who, at, row number in the sheet], and the numbers of those that can't be read. */
function readable(rows, people) {
  const entries = [], unreadable = [], seen = new Set()
  rows.forEach((r, i) => {
    if (r.every(v => v === '')) return
    const [date, what, amount, currency, who, , at, source] = r
    if (formRow(source) > 1) { if (seen.has(source)) return; seen.add(source) } // both people pressed Bring in at once
    if (isDate(date) && typeof amount === 'number' && amount > 0 && /^[A-Z]{3}$/.test(currency) && people.includes(who)) entries.push([iso(date), String(what), cents(amount), currency, who, at, i + 2])
    else unreadable.push(i + 2)
  })
  return { entries, unreadable }
}
/** Whether a row from `readable` says exactly what `e` does. */
export const isEntry = (r, e) => r[0] === e.date && r[1] === e.what && r[2] === e.cents && r[3] === e.currency && r[4] === e.who && (r[5] === e.at || same(r[5], e.at))
/** The description, tidied. Throws if anything in the entry can't be saved. */
function checked(e) {
  const what = String(e.what || '').trim()
  if (!realDate(e.date)) throw new Error('That date isn’t valid.')
  if (!what || what.length > 200) throw new Error('Say what it was for, in up to 200 letters.')
  if (!Number.isSafeInteger(e.cents) || e.cents <= 0) throw new Error('That amount isn’t valid.')
  if (!/^[A-Z]{3}$/.test(e.currency)) throw new Error('Pick a currency.')
  return what
}

/** The form saved "24 Dec" with no year, so the year comes from when it was logged. */
function formRows(rows, after, people) {
  return rows.flatMap(([at, date, what, amount, who, currency], i) => {
    if (i + 2 <= after || (date === '' && amount === '')) return []
    const source = `form row ${i + 2}`
    if (!isDate(at)) throw new Error(`Can’t read when ${source} was logged.`)
    const day = isDate(date) ? iso(date).slice(5) : dayMonth(date), year = Number(iso(at).slice(0, 4))
    const far = y => Math.abs(serial(`${y}-${day}`) - at)
    const best = [year, year - 1, year + 1].reduce((a, b) => far(b) < far(a) ? b : a)
    const full = `${best}-${day}`
    if (!realDate(full)) throw new Error(`Can’t read the date in ${source}.`)
    if (typeof amount !== 'number' || !people.includes(who) || !currency) throw new Error(`Can’t read ${source}.`)
    return [[serial(full), String(what), amount, currency, who, people[1 - people.indexOf(who)], at, source]]
  })
}
function dayMonth(text) {
  const m = /^\s*(\d{1,2})\s*([a-z]{3})[a-z]*\b/i.exec(text), n = m ? 'janfebmaraprmayjunjulaugsepoctnovdec'.indexOf(m[2].toLowerCase()) : -1
  return n >= 0 && n % 3 === 0 ? `${String(n / 3 + 1).padStart(2, '0')}-${m[1].padStart(2, '0')}` : ''
}
/** The two names used most under "Paid by" and "For", so one misspelt row can't change who they are. */
function names(rows) {
  const count = new Map()
  for (const r of rows) for (const n of [r[4], r[5]]) if (n) count.set(n, (count.get(n) || 0) + 1)
  if (count.size < 2) throw new Error('The Ledger tab needs one entry with both names in it.')
  return [...count].sort((a, b) => b[1] - a[1]).slice(0, 2).map(([n]) => n).sort()
}
