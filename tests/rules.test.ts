import { expect, it } from "vitest";
import { type Books, type Booking, type Room, cents, lines, nightsBetween, overlaps, split, sum, termOn, totals, utilities } from "@/lib/rules";

const room = (id: string, type: "owned" | "partner", extra = {}): Room => ({ id, name: id, active: true, auto_utilities: true, utility_rate: 30000, room_terms: [{ from_month: "2000-01-01", type, our_share: type === "owned" ? 100 : 40 }], ...extra });
const booking = (id: string, room_id: string, a: string, b: string, payout = 1000000): Booking => ({ id, room_id, source: "Airbnb", check_in: a, check_out: b, nights: nightsBetween(a, b), payout, fee: 0, utility_rate: 30000, paid_on: a, note: "" });

it("splits the final payout 40/60 in partner rooms only", () => {
  expect(split(room("p", "partner"), "2026-12-01", 100033)).toMatchObject({ ours: 40013, partner: 60020 });
  expect(split(room("o", "owned"), "2026-12-01", 100033)).toMatchObject({ ours: 100033, partner: 0 });
});
it("charges utilities by the night", () => {
  expect(utilities(booking("a", "o", "2026-12-10", "2026-12-11"))).toBe(30000);
  expect(utilities(booking("a", "o", "2026-12-30", "2027-01-02"))).toBe(90000);
});
it("takes expenses off owned rooms and only lists them for partner rooms", () => {
  const d: Books = { role: "manager", email: "", rooms: [room("o", "owned"), room("p", "partner")], bookings: [booking("1", "o", "2026-12-10", "2026-12-13"), booking("2", "p", "2026-12-10", "2026-12-13")], expenses: [{ id: "e", spent_on: "2026-12-05", category: "Internet", note: "", expense_rooms: [{ room_id: "o", amount: 5000 }, { room_id: "p", amount: 5000 }] }] };
  const [o, p] = d.rooms.map((r) => totals(d, lines(d), "2026-12", r));
  expect(o).toEqual({ pay: 1000000, partner: 0, ours: 1000000, exp: 95000, cut: 95000, net: 905000 });
  expect(p).toEqual({ pay: 1000000, partner: 600000, ours: 400000, exp: 95000, cut: 0, net: 400000 });
  expect(sum([o, p]).net).toBe(1305000);
  expect(totals(d, lines(d), "2026-11", d.rooms[0]).pay).toBe(0);
});
it("finds overlaps but allows same-day turnover", () => {
  const all = [booking("1", "o", "2026-12-10", "2026-12-13")];
  expect(overlaps(all, undefined, "o", "2026-12-12", "2026-12-15")).toHaveLength(1);
  expect(overlaps(all, undefined, "o", "2026-12-13", "2026-12-15")).toHaveLength(0);
  expect(overlaps(all, undefined, "p", "2026-12-10", "2026-12-13")).toHaveLength(0);
  expect(overlaps(all, "1", "o", "2026-12-10", "2026-12-14")).toHaveLength(0);
});
it("uses the tag that applied on the payout date", () => {
  const r = room("x", "partner"); r.room_terms.push({ from_month: "2026-12-01", type: "owned", our_share: 100 });
  expect(termOn(r, "2026-11-30").type).toBe("partner");
  expect(termOn(r, "2026-12-01").type).toBe("owned");
});
it("reads typed amounts", () => {
  expect(cents("₱1,234.50")).toBe(123450);
  for (const bad of ["", "abc", "-5", "1e3"]) expect(cents(bad)).toBeNaN();
});
