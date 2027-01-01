import { expect, it } from "vitest";
import { ROOM_COLORS, addMonths, inkOn, who, calTitle, lanes, spanIn, staysOn, step, weekOf, weeksOf, type Books, type Booking, type Room, cents, lines, nightsBetween, overlaps, split, sum, termOn, totals, utilities } from "@/lib/rules";

const room = (id: string, type: "owned" | "partner", extra = {}): Room => ({ id, name: id, color: "#007f9e", active: true, auto_utilities: true, utility_rate: 30000, room_terms: [{ from_month: "2000-01-01", type, our_share: type === "owned" ? 100 : 40 }], ...extra });
const booking = (id: string, room_id: string, a: string, b: string, payout = 1000000): Booking => ({ id, room_id, source: "Airbnb", guest_name: "", check_in: a, check_out: b, nights: nightsBetween(a, b), payout, fee: 0, utility_rate: 30000, paid_on: a, note: "" });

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
it("moves the calendar by day, week, month and year", () => {
  expect(step("2026-12-31", "day", 1)).toBe("2027-01-01");
  expect(step("2026-12-30", "week", 1)).toBe("2027-01-06");
  expect(addMonths("2027-01-31", 1)).toBe("2027-02-28");
  expect(addMonths("2027-01-15", -1)).toBe("2026-12-15");
  expect(step("2028-02-29", "year", 1)).toBe("2029-02-28");
  expect(weekOf("2027-01-01")[0]).toBe("2026-12-27"); // 1 January 2027 is a Friday
  expect(calTitle("2027-01-01", "day")).toBe("Friday, 1 Jan 2027");
  expect(calTitle("2027-01-01", "week")).toBe("27 Dec 2026 to 2 Jan 2027");
  const w = weeksOf("2026-12"); expect([w.length, w[0][0], w[4][6]]).toEqual([5, "2026-11-29", "2027-01-02"]);
  expect(weeksOf("2027-05")).toHaveLength(6);
  expect(weeksOf("2026-02")).toHaveLength(4);
});
it("places stays from check-in afternoon to check-out noon", () => {
  const b = booking("1", "o", "2026-12-30", "2027-01-04"), w = weekOf("2026-12-30"), c = booking("2", "o", "2027-01-04", "2027-01-05"), n = weekOf("2027-01-04");
  expect(spanIn(b, w)).toEqual({ from: 3.56, to: 7 });
  expect(spanIn(b, n)).toEqual({ from: 0, to: 1.44 });
  expect(spanIn(b, weekOf("2027-01-12"))).toBeNull();
  expect(lanes([spanIn(b, n)!, spanIn(c, n)!]).map((x) => x.lane)).toEqual([0, 0]); // same-day turnover shares a line
  expect(lanes([{ from: 0, to: 3 }, { from: 1, to: 2 }]).map((x) => x.lane)).toEqual([0, 1]);
  expect([staysOn(b, "2027-01-03"), staysOn(b, "2027-01-04")]).toEqual([true, false]);
});
it("keeps calendar text readable on any room colour", () => {
  const lum = (h: string) => { const [r, g, b] = [1, 3, 5].map((i) => { const v = parseInt(h.slice(i, i + 2), 16) / 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
  for (const c of [...ROOM_COLORS.map((x) => x[0]), "#000000", "#ffffff", "#777777", "#ff00ff"]) { const [a, b] = [lum(c), lum(inkOn(c))].sort((x, y) => y - x); expect((a + 0.05) / (b + 0.05), c).toBeGreaterThan(4); }
});
it("names a booking by source and guest", () => {
  expect(who({ source: "Airbnb", guest_name: "Maria Santos" })).toBe("Airbnb, Maria Santos");
  expect(who({ source: "Direct", guest_name: "" })).toBe("Direct");
});
