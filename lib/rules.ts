// HomeStay's money rules. Amounts are whole centavos.
export type Term = { from_month: string; type: "owned" | "partner"; our_share: number };
export type Room = { id: string; name: string; active: boolean; auto_utilities: boolean; utility_rate: number; room_terms: Term[] };
export type Booking = { id: string; room_id: string; source: string; check_in: string; check_out: string; nights: number; payout: number; fee: number; utility_rate: number; paid_on: string; note: string };
export type Expense = { id: string; spent_on: string; category: string; note: string; expense_rooms: { room_id: string; amount: number }[] };
export type Role = "manager" | "viewer";
export type Books = { role: Role; email: string; rooms: Room[]; bookings: Booking[]; expenses: Expense[] };

export const AUTO = "Auto utilities";
export const CATEGORIES = ["Electricity", "Water", "Internet", "Cleaning", "Repairs", "Supplies", "Association dues", "Other"];
export const SOURCES = ["Airbnb", "Direct", "Other site"];
export const DEFAULT_RATE = 30000;

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const nf = new Intl.NumberFormat("en-PH", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export const num = (c: number) => (c < 0 ? "−" : "") + nf.format(Math.abs(c) / 100);
export const peso = (c: number) => (c < 0 ? "−" : "") + "₱" + nf.format(Math.abs(c) / 100);
/** Typed amount to centavos; NaN when it isn't a number. */
export const cents = (v: string) => { const t = v.replace(/[₱,\s]/g, ""); return /^\d+(\.\d*)?$|^\.\d+$/.test(t) ? Math.round(Number(t) * 100) : NaN; };

export const isDate = (d: string) => /^\d{4}-\d\d-\d\d$/.test(d);
const utc = (d: string) => Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8));
export const nightsBetween = (a: string, b: string) => (isDate(a) && isDate(b) ? Math.round((utc(b) - utc(a)) / 864e5) : 0);
/** Today in the Philippines, whatever clock the server runs on. */
export const today = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Manila", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
export const dayName = (d: string) => `${+d.slice(8)} ${MONTHS[+d.slice(5, 7) - 1].slice(0, 3)} ${d.slice(0, 4)}`;
export const stay = (b: Booking) => `${dayName(b.check_in).slice(0, -5)} to ${dayName(b.check_out).slice(0, -5)}`;
/** A period is "2026-12" or "2026". */
export const periodName = (p: string) => (p.length === 4 ? `Year ${p}` : `${MONTHS[+p.slice(5) - 1]} ${p.slice(0, 4)}`);
export const shortMonth = (m: string) => MONTHS[+m.slice(5) - 1].slice(0, 3);
export const periodEnd = (p: string) => (p.length === 4 ? `${p}-12-31` : `${p}-31`);

/** The tag in force on a date. Dates before the first tag use the first one. */
export function termOn(r: Room, date: string): Term {
  const t = [...r.room_terms].sort((a, b) => (a.from_month < b.from_month ? -1 : 1));
  return t.filter((x) => x.from_month <= date).pop() ?? t[0] ?? { from_month: "2000-01-01", type: "owned", our_share: 100 };
}
export function split(r: Room, date: string, payout: number) {
  const term = termOn(r, date), share = term.type === "owned" ? 100 : Number(term.our_share);
  const partner = Math.round((payout * (100 - share)) / 100);
  return { term, share, partner, ours: payout - partner };
}
export const utilities = (b: Pick<Booking, "nights" | "utility_rate">) => b.nights * b.utility_rate;

/** An expense line for the screens: typed bills, plus one line per booking for its utility charge. */
export type Line = { id: string; booking?: string; date: string; category: string; note: string; parts: { room_id: string; amount: number }[] };
export const lines = (d: Books): Line[] => [
  ...d.expenses.map((e) => ({ id: e.id, date: e.spent_on, category: e.category, note: e.note, parts: e.expense_rooms })),
  ...d.bookings.filter(utilities).map((b) => ({ id: `u${b.id}`, booking: b.id, date: b.paid_on, category: AUTO, note: `${b.nights} ${b.nights === 1 ? "night" : "nights"} at ${peso(b.utility_rate)}`, parts: [{ room_id: b.room_id, amount: utilities(b) }] })),
];
export const lineTotal = (l: Line, room = "") => l.parts.reduce((a, p) => a + (!room || p.room_id === room ? p.amount : 0), 0);

export type Totals = { pay: number; partner: number; ours: number; exp: number; cut: number; net: number };
const zero = (): Totals => ({ pay: 0, partner: 0, ours: 0, exp: 0, cut: 0, net: 0 });
export function totals(d: Books, ls: Line[], period: string, r: Room): Totals {
  const z = zero();
  for (const b of d.bookings) if (b.room_id === r.id && b.paid_on.startsWith(period)) {
    const s = split(r, b.paid_on, b.payout); z.pay += b.payout; z.partner += s.partner; z.ours += s.ours;
  }
  for (const l of ls) if (l.date.startsWith(period)) {
    const a = l.parts.reduce((x, p) => x + (p.room_id === r.id ? p.amount : 0), 0); z.exp += a;
    if (termOn(r, l.date).type === "owned") z.cut += a; // partner room expenses are listed only
  }
  z.net = z.ours - z.cut;
  return z;
}
export const sum = (l: Totals[]) => l.reduce((a, b) => { for (const k in a) a[k as keyof Totals] += b[k as keyof Totals]; return a; }, zero());

/** Bookings in the same room that share a night. The check-out day is free for the next guest. */
export const overlaps = (all: Booking[], id: string | undefined, room: string, a: string, b: string) =>
  nightsBetween(a, b) > 0 ? all.filter((x) => x.id !== id && x.room_id === room && x.check_in < b && a < x.check_out).sort((x, y) => (x.check_in < y.check_in ? -1 : 1)) : [];
