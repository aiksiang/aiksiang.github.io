// A link that opens the Add form already filled in. Invest Tracker makes them, so both ends must agree:
// #add&date=2027-01-12&what=Joint+deposit&amount=725&cur=SGD&paid=me
import { realDate } from './ledger.js'

const START = '#add&'
export const isLink = hash => hash.startsWith(START)

/**
 * What the link says, as { date, what, cents, currency, paid }, or null if none of it can be used.
 * Anything missing, unclear or given twice is left empty (0 for cents), never guessed.
 * `paid` is 'me' or 'partner': the link never carries a name.
 */
export function readLink(hash) {
  if (!isLink(hash)) return null
  const q = new URLSearchParams(hash.slice(START.length))
  const get = (key, good) => { const all = q.getAll(key), v = all.length === 1 ? all[0].trim() : ''; return v && good(v) ? v : '' }
  const date = get('date', v => /^20/.test(v) && realDate(v)) // the years the sheet is read for
  const what = get('what', v => v.length <= 200 && !/[\p{Cc}\ufffd]/u.test(v)) // \ufffd: letters that got mangled on the way
  const currency = get('cur', v => /^[A-Z]{3}$/.test(v))
  const amount = get('amount', v => /^\d{1,12}(\.\d{1,2})?$/.test(v))
  const paid = get('paid', v => v === 'me' || v === 'partner')
  const cents = currency ? Math.round(Number(amount) * 100) : 0 // an amount in an unknown currency would pass for dollars
  return date || what || cents || currency || paid ? { date, what, cents, currency, paid } : null
}
