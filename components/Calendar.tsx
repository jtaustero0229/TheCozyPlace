"use client";
import { type Booking, type Books, type CalMode, type Line, type Room, DAYS, calTitle, dayName, inkOn, lanes, lineTotal, nightsBetween, num, peso, periodName, spanIn, split, stay, staysOn, step, termOn, today, weekOf, weeksOf, who } from "@/lib/rules";
import type { Draft } from "./Forms";

export type CalState = { mode: CalMode; date: string; room: string };
type Props = { data: Books; all: Line[]; cal: CalState; setCal: (c: CalState) => void; setDraft: (d: Draft) => void };
const MODES: CalMode[] = ["day", "week", "month", "year"];
const whole = (c: number) => num(Math.round(c / 100) * 100).slice(0, -3);
const css = (o: Record<string, string | number>) => o as React.CSSProperties;

export default function Calendar({ data, all, cal, setCal, setDraft }: Props) {
  const edit = data.role === "manager", { mode, date } = cal, now = today();
  const byId = (id: string) => data.rooms.find((r) => r.id === id)!;
  const bookings = data.bookings.filter((b) => !cal.room || b.room_id === cal.room);
  const rooms = data.rooms.filter((r) => (cal.room ? r.id === cal.room : true)).filter((r) => r.active || bookings.some((b) => b.room_id === r.id));
  const go = (d: string, m: CalMode = mode) => setCal({ ...cal, date: d, mode: m });
  const paid = (p: string) => bookings.filter((b) => b.paid_on.startsWith(p)).reduce((a, b) => a + b.payout, 0);
  const spent = (p: string) => all.filter((l) => l.date.startsWith(p)).reduce((a, l) => a + lineTotal(l, cal.room), 0);
  const label = (b: Booking) => `${byId(b.room_id).name}, ${who(b)}, ${stay(b)}, ${peso(b.payout)}${b.note ? `, ${b.note}` : ""}`;

  const Bar = ({ b, from, to, lane = 0, text }: { b: Booking; from: number; to: number; lane?: number; text: React.ReactNode }) => (
    <button className="stay" title={label(b)} aria-label={`${edit ? "Edit " : ""}${label(b)}`} style={css({ left: `${(from / 7) * 100}%`, width: `${((to - from) / 7) * 100}%`, "--l": lane, background: byId(b.room_id).color, color: inkOn(byId(b.room_id).color) })}
      onClick={() => (edit ? setDraft({ kind: "income", row: b }) : go(b.check_in, "day"))}>{text}</button>
  );

  function Month() {
    const m = date.slice(0, 7);
    return <div className="month">
      <div className="dows">{DAYS.map((d) => <span key={d}>{d}</span>)}</div>
      {weeksOf(m).map((w) => {
        const bars = lanes(bookings.flatMap((b) => { const s = spanIn(b, w); return s ? [{ ...s, b }] : []; })), n = Math.max(0, ...bars.map((x) => x.lane + 1));
        return <div className="wk" key={w[0]} style={css({ "--n": Math.max(n, 2) })}>
          {w.map((d) => { const a = paid(d), e = spent(d); return <button key={d} className={`cell${d.slice(0, 7) === m ? "" : " off"}${d === now ? " now" : ""}`} aria-label={`Open ${calTitle(d, "day")}`} onClick={() => go(d, "day")}>
            <b>{+d.slice(8)}</b><span className="cash">{a > 0 && <i>In {whole(a)}</i>}{e > 0 && <i>Out {whole(e)}</i>}</span></button>; })}
          {bars.map(({ b, from, to, lane }) => <Bar key={b.id} b={b} from={from} to={to} lane={lane} text={`${byId(b.room_id).name}, ${who(b)}`} />)}
        </div>;
      })}
    </div>;
  }

  function Week() {
    const w = weekOf(date);
    const money = (name: string, f: (d: string) => number) => <div className="tr money"><span className="nm">{name}</span><div className="days">{w.map((d) => <span key={d}>{f(d) ? num(f(d)) : "–"}</span>)}</div></div>;
    return <div className="scroll"><div className="week">
      <div className="tr hd"><span className="nm">Room</span><div className="days">{w.map((d, i) => <button key={d} className={d === now ? "now" : ""} aria-label={`Open ${calTitle(d, "day")}`} onClick={() => go(d, "day")}>{DAYS[i]} <b>{+d.slice(8)}</b></button>)}</div></div>
      {rooms.map((r) => <div className="tr" key={r.id}><span className="nm"><i className="sw" style={{ background: r.color }} />{r.name}</span><div className="days lane">{w.map((d) => <span key={d} className={d === now ? "now" : ""} />)}
        {bookings.filter((b) => b.room_id === r.id).map((b) => { const s = spanIn(b, w); return s && <Bar key={b.id} b={b} {...s} text={<>{r.name}, {b.source}<br />{b.guest_name || peso(b.payout)}</>} />; })}</div></div>)}
      {money("Final payout", paid)}{money("Expenses", spent)}
    </div></div>;
  }

  function status(r: Room) {
    const mine = bookings.filter((b) => b.room_id === r.id), out = mine.find((b) => b.check_out === date), here = mine.find((b) => staysOn(b, date));
    const night = here ? nightsBetween(here.check_in, date) + 1 : 0;
    return { here, out, text: [out && `Check-out by 12:00 noon, ${who(out)}`, here && (night === 1 ? `Check-in from 2:00 PM, ${who(here)}, ${here.nights} ${here.nights === 1 ? "night" : "nights"}` : `Staying, night ${night} of ${here.nights}, ${who(here)}`), !here && "Free tonight"].filter(Boolean) as string[] };
  }
  function Day() {
    const pays = bookings.filter((b) => b.paid_on === date), bills = all.filter((l) => l.date === date && (!cal.room || l.parts.some((p) => p.room_id === cal.room)));
    const share = pays.reduce((a, b) => { const s = split(byId(b.room_id), b.paid_on, b.payout); return a + (edit ? s.ours : s.partner); }, 0);
    return <>
      <div className="dayrooms">{rooms.map((r) => { const s = status(r); return <div className="tr" key={r.id}>
        <strong><i className="sw" style={{ background: r.color }} />{r.name}</strong><div>{s.text.map((t) => <div key={t}>{t}</div>)}</div>
        {edit && <div className="act">{s.here && <button className="text" aria-label={`Edit the booking in ${r.name}`} onClick={() => setDraft({ kind: "income", row: s.here })}>Edit booking</button>}{!s.here && r.active && <button className="text" aria-label={`Add a booking in ${r.name}`} onClick={() => setDraft({ kind: "income", room: r.id, date })}>Add booking</button>}</div>}</div>; })}</div>
      <div className="ledger">
        <section><h2>Paid out this day</h2>{pays.length ? <dl>{pays.map((b) => <div key={b.id}><dt><i className="sw" style={{ background: byId(b.room_id).color }} />{byId(b.room_id).name}, {who(b)}, {stay(b)}</dt><dd>{peso(b.payout)}</dd></div>)}<div className="t"><dt>Final payout</dt><dd>{peso(paid(date))}</dd></div><div><dt>{edit ? "Our income" : "Your share"}</dt><dd>{peso(share)}</dd></div></dl> : <p className="dim">No payouts on this day.</p>}</section>
        <section><h2>Expenses this day</h2>{bills.length ? <dl>{bills.map((l) => <div key={l.id}><dt>{l.category}, {l.parts.filter((p) => !cal.room || p.room_id === cal.room).length > 1 ? `${l.parts.length} rooms` : byId(cal.room || l.parts[0].room_id).name}{l.note && `, ${l.note}`}</dt><dd>{peso(lineTotal(l, cal.room))}</dd></div>)}<div className="t"><dt>Total</dt><dd>{peso(spent(date))}</dd></div></dl> : <p className="dim">No expenses on this day.</p>}
          {edit && <button style={{ marginTop: 14 }} onClick={() => setDraft({ kind: "expense", room: cal.room, date })}>Add expense</button>}</section>
      </div></>;
  }

  function Year() {
    const y = date.slice(0, 4), max = Math.max(1, rooms.length);
    return <><div className="key" style={{ marginBottom: 16, alignItems: "center" }}>Rooms booked: none<span className="ramp" aria-hidden="true">{[0, 0.25, 0.5, 0.75, 1].map((v) => <i key={v} style={css({ "--o": v })} />)}</span>all {rooms.length > 1 ? rooms.length : ""}</div>
      <div className="year">{Array.from({ length: 12 }, (_, i) => `${y}-${String(i + 1).padStart(2, "0")}`).map((m) => {
        let nights = 0;
        const cells = weeksOf(m).flat().map((d) => { if (d.slice(0, 7) !== m) return <span key={d} />; const n = bookings.filter((b) => staysOn(b, d)).length; nights += n; return <span key={d} className={`d${n / max > 0.8 ? " hi" : ""}${d === now ? " now" : ""}`} style={css({ "--o": n / max })} title={`${dayName(d)}: ${n} of ${rooms.length} booked`}>{+d.slice(8)}</span>; });
        return <button className="mini" key={m} aria-label={`Open ${periodName(m)}: ${nights} nights booked, final payout ${peso(paid(m))}`} onClick={() => go(`${m}-01`, "month")}><b>{periodName(m).slice(0, -5)}</b><span className="grid">{cells}</span><small>{nights ? `${nights} ${nights === 1 ? "night" : "nights"} booked` : "No nights booked"}<br />{paid(m) ? `${peso(paid(m))} paid out` : "No payouts"}</small></button>;
      })}</div></>;
  }

  return <section className="band sec cal">
    <div className="head"><h1 aria-live="polite">{calTitle(date, mode)}</h1>
      <div className="fil"><select id="calroom" aria-label="Filter by room" value={cal.room} onChange={(e) => setCal({ ...cal, room: e.target.value })}><option value="">All rooms</option>{data.rooms.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}</select></div></div>
    <div className="head ctl"><div className="act"><button aria-label={`Previous ${mode}`} onClick={() => go(step(date, mode, -1))}>Previous</button><button onClick={() => go(now)}>Today</button><button aria-label={`Next ${mode}`} onClick={() => go(step(date, mode, 1))}>Next</button></div>
      <div className="seg" role="group" aria-label="Show by">{MODES.map((m) => <button key={m} aria-pressed={m === mode} onClick={() => go(date, m)}>{m[0].toUpperCase() + m.slice(1)}</button>)}</div>
      <input type="date" aria-label="Go to date" value={date} onChange={(e) => e.target.value && go(e.target.value)} /></div>
    {mode === "month" && <div className="key" style={{ marginBottom: 14 }}>{rooms.map((r) => <span key={r.id} style={css({ "--c": r.color })}>{r.name}{edit && termOn(r, date).type === "partner" ? " (partner)" : ""}</span>)}</div>}
    {mode === "month" ? Month() : mode === "week" ? Week() : mode === "day" ? Day() : Year()}
    {(mode === "month" || mode === "week") && <p className="note">Bars run from check-in at 2 PM to check-out at 12 noon. {mode === "month" && <span className="wide">In is the final payout and Out is expenses, on the day they were recorded. </span>}Select a date for its details{edit && <span className={mode === "month" ? "wide" : ""}>, or a bar to edit the booking</span>}.</p>}
  </section>;
}
