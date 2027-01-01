"use client";
import { useRouter } from "next/navigation";
import { Fragment, useEffect, useMemo, useState } from "react";
import { type Books, type Line, type Room, type Totals, AUTO, CATEGORIES, SOURCES, dayName, lineTotal, lines, num, periodEnd, periodName, peso, shortMonth, split, stay, sum, termOn, today, totals, utilities, who } from "@/lib/rules";
import Calendar, { type CalState } from "./Calendar";
import Forms, { type Draft } from "./Forms";
import { signOut } from "./NoAccess";

const VIEWS = ["overview", "calendar", "income", "expenses", "rooms", "reports"] as const;
const C = { ours: "var(--ours)", partner: "var(--partner)", exp: "var(--exp)" };
const pct = (x: number, of: number) => `${(Math.max(0, x) / Math.max(1, of)) * 100}%`;
const Key = ({ items }: { items: [string, string][] }) => <div className="key">{items.map(([n, c]) => <span key={n} style={{ "--c": c } as React.CSSProperties}>{n}</span>)}</div>;
const Bar = ({ parts, of }: { parts: [number, string][]; of: number }) => <span className="hb">{parts.filter((p) => p[0] > 0).map(([v, c]) => <i key={c} style={{ width: pct(v, of), background: c }} />)}</span>;
const Dash = ({ v }: { v: number }) => <>{v ? num(v) : "–"}</>;

export default function BooksApp({ data }: { data: Books }) {
  const router = useRouter(), edit = data.role === "manager";
  const [view, setView] = useState("overview"), [period, setPeriod] = useState(() => today().slice(0, 7));
  const [room, setRoom] = useState(""), [kind, setKind] = useState(""), [draft, setDraft] = useState<Draft | null>(null), [toast, setToast] = useState("");
  const [cal, setCal] = useState<CalState>(() => ({ mode: "month", date: today(), room: "" }));
  const all = useMemo(() => lines(data), [data]);
  const months = useMemo(() => [...new Set([period.length === 7 ? period : today().slice(0, 7), today().slice(0, 7), ...data.bookings.map((b) => b.paid_on.slice(0, 7)), ...data.expenses.map((e) => e.spent_on.slice(0, 7))])].sort(), [data, period]);
  const byId = (id: string) => data.rooms.find((r) => r.id === id);

  useEffect(() => {
    const go = () => { const h = window.location.hash.slice(1); setView((VIEWS as readonly string[]).includes(h) || h.startsWith("room-") ? h : "overview"); window.scrollTo(0, 0); };
    go(); window.addEventListener("hashchange", go);
    return () => window.removeEventListener("hashchange", go);
  }, []);
  useEffect(() => { if (!toast) return; const t = setTimeout(() => setToast(""), 6000); return () => clearTimeout(t); }, [toast]);
  const open = (v: string, r = "", k = "") => { setRoom(r); setKind(k); window.location.hash = v; };
  const done = (m: string, date?: string) => {
    setDraft(null);
    if (date && view !== "calendar" && !date.startsWith(period)) { setPeriod(date.slice(0, 7)); m += `, now showing ${periodName(date.slice(0, 7))}`; }
    setToast(m); router.refresh();
  };

  const T = (r: Room, p = period) => totals(data, all, p, r);
  const grand = (p = period) => sum(data.rooms.map((r) => T(r, p)));
  const shown = data.rooms.map((r) => ({ r, t: T(r) })).filter(({ r, t }) => r.active || t.pay || t.exp);
  // The partner reads the same figures from their side: "yours" is the partner share.
  const mine = (t: Totals) => (edit ? t.net : t.partner), usName = edit ? "Our income" : "Business share", themName = edit ? "Partner share" : "Your share", netName = edit ? "We keep" : "Your share";
  const tag = (r: Room, date = periodEnd(period)) => { const t = termOn(r, date); return <span className="tag dot" style={{ "--c": t.type === "owned" ? C.ours : C.partner } as React.CSSProperties}>{t.type === "owned" ? "Owned" : `Partner, ${Number(t.our_share)}/${100 - Number(t.our_share)}`}</span>; };
  const none = (what: "income" | "expense") => <><p style={{ marginBottom: 12 }}>Nothing recorded for {periodName(period)} here yet.</p>{edit && data.rooms.length > 0 && <button onClick={() => setDraft({ kind: what, room })}>Add {what}</button>}</>;
  const filters = (list: string[], label: string) => <div className="fil"><select aria-label="Filter by room" id="fr" value={room} onChange={(e) => setRoom(e.target.value)}><option value="">All rooms</option>{data.rooms.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}</select><select aria-label="Filter by type" id="fs" value={kind} onChange={(e) => setKind(e.target.value)}><option value="">{label}</option>{list.map((x) => <option key={x}>{x}</option>)}</select></div>;
  const Flow = ({ rows }: { rows: [string, number, number, string, string][] }) => { const w = Math.max(1, ...rows.map((r) => r[1] + r[2])); return <div className="flow">{rows.map(([n, left, size, c, text]) => <div key={n}><span>{n}</span><span className="track">{size > 0 && <i style={{ left: `min(99.5%, ${pct(left, w)})`, width: pct(size, w), background: c }} />}</span><b>{text}</b></div>)}</div>; };
  const roomExpenses = (l: Line) => (l.parts.length > 1 && l.parts.length === data.rooms.length ? "All rooms" : l.parts.map((p) => byId(p.room_id)?.name).join(", "));

  function Overview() {
    const t = grand(), mx = Math.max(1, ...shown.map((x) => Math.max(x.t.pay, x.t.exp)));
    const ms = months.slice(-6), mt = ms.map((m) => grand(m)), us = (x: Totals) => (edit ? x.ours : x.partner), mm = Math.max(1, ...mt.flatMap((x) => [us(x), x.exp]));
    return <>
      <section className="hero band">
        <h1>{edit ? (t.net < 0 ? "You are short by " : "You keep ") : "Your share is "}{peso(Math.abs(mine(t)))}</h1>
        <p>{periodName(period)}, {edit ? "all rooms, after your partner's share and owned room expenses." : "from the partner rooms. Expenses are listed only and don't reduce it."}</p>
        {edit ? <Flow rows={[["Final payout", 0, t.pay, "#fff", peso(t.pay)], ["Partner share", t.ours, t.partner, C.partner, peso(-t.partner)], ["Our income", 0, t.ours, C.ours, peso(t.ours)], ["Owned room expenses", Math.max(0, t.net), t.cut, C.exp, peso(-t.cut)], [t.net < 0 ? "Shortfall" : "We keep", 0, Math.max(0, t.net), "#8fdbe4", peso(t.net)]]} />
          : <Flow rows={[["Final payout", 0, t.pay, "#fff", peso(t.pay)], ["Business share", t.partner, t.ours, C.ours, peso(-t.ours)], ["Your share", 0, t.partner, C.partner, peso(t.partner)], ["Expenses, listed", 0, t.exp, C.exp, peso(t.exp)]]} />}
        {edit && t.exp !== t.cut && <p>Partner room expenses of {peso(t.exp - t.cut)} are listed only and not taken off.</p>}
      </section>
      <section className="band sec">
        <div className="head"><h2>Each room in {periodName(period)}</h2><Key items={[[usName, C.ours], [themName, C.partner], ["Expenses", C.exp]]} /></div>
        {shown.length ? <div className="rooms">{shown.map(({ r, t }) => <button className="row" key={r.id} onClick={() => open(`room-${r.id}`)}><span><strong>{r.name}</strong><small>{tag(r)}</small></span><div><Bar of={mx} parts={[[t.ours, C.ours], [t.partner, C.partner]]} /><Bar of={mx} parts={[[t.exp, C.exp]]} /></div><span className="r">{peso(mine(t))}<small>{netName.toLowerCase()}</small></span></button>)}</div> : <p>No rooms yet.</p>}
      </section>
      <section className="band sec soft">
        <div className="head"><h2>{edit ? "Our income" : "Your share"} and all expenses, by month</h2><Key items={[[edit ? "Our income" : "Your share", edit ? C.ours : C.partner], ["All expenses", C.exp]]} /></div>
        <div className="cols">{ms.map((m, i) => { const label = `${periodName(m)}: ${edit ? "our income" : "your share"} ${peso(us(mt[i]))}, expenses ${peso(mt[i].exp)}`; return <button key={m} title={label} aria-label={label} aria-pressed={m === period} onClick={() => { setPeriod(m); window.scrollTo(0, 0); }}><span><i style={{ height: pct(us(mt[i]), mm), background: edit ? C.ours : C.partner }} /><i style={{ height: pct(mt[i].exp, mm), background: C.exp }} /></span>{shortMonth(m)}</button>; })}</div>
        <p className="note">Select a month to open it.</p>
      </section>
    </>;
  }

  function Income({ only }: { only?: string }) {
    const list = data.bookings.filter((b) => b.paid_on.startsWith(period) && (only ? b.room_id === only : (!room || b.room_id === room) && (!kind || b.source === kind))).sort((a, b) => (a.paid_on < b.paid_on ? 1 : -1));
    const s = list.map((b) => split(byId(b.room_id)!, b.paid_on, b.payout)), add = (f: (i: number) => number) => peso(list.reduce((a, _, i) => a + f(i), 0));
    const table = list.length ? <table className="stack"><thead><tr><th>Paid</th><th>Room</th><th className="n">Nights</th><th className="n">Final payout</th><th className="n">{themName}</th><th className="n">{usName}</th><th className="n">Utilities</th>{edit && <th><span hidden>Change</span></th>}</tr></thead>
      <tbody>{list.map((b, i) => { const n = byId(b.room_id)!.name; return <tr key={b.id}><td data-l="Paid">{dayName(b.paid_on)}</td><td data-l="Room"><i className="sw" style={{ background: byId(b.room_id)!.color }} />{n}<small className="dim" style={{ display: "block" }}>{who(b)}, {stay(b)}{b.note && `, ${b.note}`}</small></td><td className="n" data-l="Nights">{b.nights}</td><td className="n" data-l="Final payout">{num(b.payout)}</td><td className="n" data-l={themName}><Dash v={s[i].partner} /></td><td className="n" data-l={usName}><Dash v={s[i].ours} /></td><td className="n" data-l="Utilities"><Dash v={utilities(b)} /></td>
        {edit && <td className="n"><button className="text" aria-label={`Edit ${n}, ${stay(b)}`} onClick={() => setDraft({ kind: "income", row: b })}>Edit</button><button className="text" aria-label={`Delete ${n}, ${stay(b)}`} onClick={() => setDraft({ kind: "delete", table: "bookings", id: b.id, text: `${n}, ${who(b)}, ${stay(b)}, ${peso(b.payout)}${utilities(b) ? `, and its ${peso(utilities(b))} utility charge` : ""}` })}>Delete</button></td>}</tr>; })}
        <tr className="all"><td>Total</td><td /><td className="n" data-l="Nights">{list.reduce((a, b) => a + b.nights, 0)}</td><td className="n" data-l="Final payout">{add((i) => list[i].payout)}</td><td className="n" data-l={themName}>{add((i) => s[i].partner)}</td><td className="n" data-l={usName}>{add((i) => s[i].ours)}</td><td className="n" data-l="Utilities">{add((i) => utilities(list[i]))}</td>{edit && <td />}</tr></tbody></table> : none("income");
    if (only) return table;
    return <section className="band sec"><div className="head"><div><h1>Income</h1><p>{periodName(period)}. The split is worked out on the final payout.</p></div>{filters(SOURCES, "All sources")}</div>{table}</section>;
  }

  function Expenses() {
    const list = all.filter((l) => l.date.startsWith(period) && (!room || l.parts.some((p) => p.room_id === room)) && (!kind || l.category === kind)).sort((a, b) => (a.date < b.date ? 1 : -1));
    return <section className="band sec"><div className="head"><div><h1>Expenses</h1><p>{periodName(period)}. {edit ? (room ? "Shared bills show only this room's part." : "A shared bill is divided equally between its rooms.") : "Shared bills show only the partner rooms' part."}</p></div>{filters([AUTO, ...CATEGORIES], "All categories")}</div>
      {list.length ? <table className="stack"><thead><tr><th>Date</th><th>Category</th><th>Room</th><th>Note</th><th className="n">Amount</th>{edit && <th><span hidden>Change</span></th>}</tr></thead>
        <tbody>{list.map((l) => <tr key={l.id}><td data-l="Date">{dayName(l.date)}</td><td data-l="Category">{l.category}</td><td data-l="Room">{roomExpenses(l)}</td><td data-l="Note">{l.note}</td><td className="n" data-l="Amount">{num(lineTotal(l, room))}</td>
          {edit && <td className="n">{l.booking ? <button className="text" onClick={() => setDraft({ kind: "income", row: data.bookings.find((b) => b.id === l.booking) })}>Edit booking</button> : <><button className="text" aria-label={`Edit ${l.category}, ${dayName(l.date)}`} onClick={() => setDraft({ kind: "expense", row: data.expenses.find((e) => e.id === l.id) })}>Edit</button><button className="text" aria-label={`Delete ${l.category}, ${dayName(l.date)}`} onClick={() => setDraft({ kind: "delete", table: "expenses", id: l.id, text: `${l.category}, ${dayName(l.date)}, ${peso(lineTotal(l))} for ${roomExpenses(l)}` })}>Delete</button></>}</td>}</tr>)}
          <tr className="all"><td>Total</td><td /><td /><td /><td className="n" data-l="Amount">{peso(list.reduce((a, l) => a + lineTotal(l, room), 0))}</td>{edit && <td />}</tr></tbody></table> : none("expense")}</section>;
  }

  function Rooms() {
    const n = (t: string) => data.rooms.filter((r) => r.active && termOn(r, today()).type === t).length;
    return <section className="band sec"><div className="head"><div><h1>Rooms</h1><p>{edit ? `${n("owned")} owned and ${n("partner")} from your partner. The tags decide whether the split and the automatic utility charge apply.` : "The rooms you share with the business."}</p></div>{edit && <button className="main" onClick={() => setDraft({ kind: "room" })}>Add room</button>}</div>
      <div className="cards">{data.rooms.map((r) => { const t = T(r); return <article className="card" key={r.id}><div><h2><i className="sw" style={{ background: r.color }} />{r.name}</h2>{tag(r, today())}{!r.active && <span className="dim"> (not in use)</span>}<br /><span className="tag dot" style={{ "--c": r.auto_utilities ? C.exp : "var(--line)" } as React.CSSProperties}>{r.auto_utilities ? `Auto utilities, ${peso(r.utility_rate)} a night` : "No auto utilities"}</span></div>
        <dl><dt>Final payout</dt><dd>{peso(t.pay)}</dd><dt>{edit ? "Our income" : "Your share"}</dt><dd>{peso(edit ? t.ours : t.partner)}</dd><dt>Expenses</dt><dd>{peso(t.exp)}</dd></dl>
        <div className="act">{edit && <button onClick={() => setDraft({ kind: "room", row: r })}>Edit room and tags</button>}<button className="text" onClick={() => open(`room-${r.id}`)}>Report</button></div></article>; })}</div><p className="note">Figures are for {periodName(period)}.</p></section>;
  }

  function Reports() {
    const y = period.slice(0, 4), g = grand();
    const cols: [string, (t: Totals) => number][] = edit ? [["Final payout", (t) => t.pay], ["Partner share", (t) => t.partner], ["Our income", (t) => t.ours], ["Expenses", (t) => t.exp], ["We keep", (t) => t.net]] : [["Final payout", (t) => t.pay], ["Business share", (t) => t.ours], ["Your share", (t) => t.partner], ["Expenses, listed", (t) => t.exp]];
    const row = (name: React.ReactNode, t: Totals, k = "", f = num) => <tr className={k}><td className="name">{name}</td>{cols.map(([n, v]) => <td className="n" key={n}>{f(v(t))}</td>)}</tr>;
    const head = (n: string) => <thead><tr><th className="name">{n}</th>{cols.map(([c]) => <th className="n" key={c}>{c}</th>)}</tr></thead>;
    const group = (type: string, name: string) => { const l = shown.filter(({ r }) => termOn(r, periodEnd(period)).type === type); return l.length > 0 && <><tr className="grp"><td colSpan={cols.length + 1}>{name}</td></tr>{l.map(({ r, t }) => <Fragment key={r.id}>{row(<button className="line" onClick={() => open(`room-${r.id}`)}>{r.name}</button>, t)}</Fragment>)}{row("Subtotal", sum(l.map((x) => x.t)), "sum")}</>; };
    const copy = () => { const t = document.getElementById("rep") as HTMLTableElement; navigator.clipboard.writeText([...t.rows].map((r) => [...r.cells].map((c) => c.textContent!.replace(/[₱,]/g, "").replace("−", "-")).join("\t")).join("\n")).then(() => setToast("Copied. Paste it into Excel or Google Sheets."), () => setToast("Copying was blocked. Select the table and copy it by hand.")); };
    return <><section className="band sec"><div className="head"><div><h1>Report for {periodName(period)}</h1><p>Income, expenses and total for every room, in Philippine peso.</p></div><button onClick={copy}>Copy for a spreadsheet</button></div>
      <div className="scroll"><table id="rep">{head("Room")}<tbody>{group("owned", "Owned rooms")}{group("partner", "Partner rooms, expenses listed only")}{row("All rooms", g, "all", peso)}</tbody></table></div>
      <p className="note">{edit ? `Partner room expenses are listed only. They don't reduce our share or your partner's, so "We keep" takes off owned room expenses only${g.exp !== g.cut ? `: ${peso(g.cut)} of the ${peso(g.exp)} in ${periodName(period)}` : ""}.` : "Expenses are listed only. They don't reduce your share."}</p></section>
      <section className="band sec soft"><div className="head"><h2>{y}, month by month</h2></div><div className="scroll" style={{ "--bg": "var(--soft)" } as React.CSSProperties}><table>{head("Month")}<tbody>{months.filter((m) => m.startsWith(y)).map((m) => <Fragment key={m}>{row(periodName(m), grand(m))}</Fragment>)}{row("Total", grand(y), "all", peso)}</tbody></table></div></section></>;
  }

  function RoomReport({ r }: { r: Room }) {
    const t = T(r), term = termOn(r, periodEnd(period)), share = Number(term.our_share);
    const cat = [AUTO, ...CATEGORIES].map((c) => [c, all.filter((l) => l.category === c && l.date.startsWith(period)).reduce((a, l) => a + l.parts.reduce((x, p) => x + (p.room_id === r.id ? p.amount : 0), 0), 0)] as const).filter((x) => x[1]).sort((a, b) => b[1] - a[1]);
    return <><section className="hero band"><button className="line" style={{ color: "#c9e2e6" }} onClick={() => open("reports")}>All rooms</button>
      <h1 style={{ marginTop: 8 }}>{r.name}: {peso(Math.abs(mine(t)))} {edit ? (t.net < 0 ? "short" : "kept") : "for you"}</h1>
      <p>{periodName(period)}. {term.type === "owned" ? "Owned room, so the full payout is ours." : edit ? `Partner room: ${share}% ours and ${100 - share}% to your partner.` : `${100 - share}% yours and ${share}% to the business.`}</p>
      <Flow rows={[["Final payout", 0, t.pay, "#fff", peso(t.pay)], [themName, 0, t.partner, C.partner, peso(t.partner)], [usName, 0, t.ours, C.ours, peso(t.ours)], ["Expenses", 0, t.exp, C.exp, peso(t.exp)]]} />{t.exp !== t.cut && <p>These expenses are listed only and not taken off.</p>}</section>
      <section className="band sec"><div className="head"><h2>Income</h2></div><Income only={r.id} /></section>
      <section className="band sec soft"><div className="head"><h2>Expenses by category</h2></div>{cat.length ? <div className="rooms">{cat.map(([c, v]) => <button className="row" key={c} onClick={() => open("expenses", r.id, c)}><strong>{c}</strong><div><Bar of={cat[0][1]} parts={[[v, C.exp]]} /></div><span className="r">{peso(v)}</span></button>)}</div> : none("expense")}</section></>;
  }

  const current = view.startsWith("room-") ? byId(view.slice(5)) : undefined, tab = view.startsWith("room-") ? "reports" : view;
  return <>
    <header className="top"><div className="band"><div className="bar">
      <span className="brand"><svg width="28" height="28" viewBox="0 0 28 28" aria-hidden="true"><path d="M3 13 14 3l11 10v12H3z" fill="#fff" /><path d="M11 25v-8a3 3 0 0 1 6 0v8z" fill="#d9822b" /></svg>HomeStay</span>
      {view !== "calendar" && <select id="period" aria-label="Period" value={period} onChange={(e) => setPeriod(e.target.value)}><optgroup label="Month">{[...months].reverse().map((m) => <option key={m} value={m}>{periodName(m)}</option>)}</optgroup><optgroup label="Whole year">{[...new Set([...months.map((m) => m.slice(0, 4)), period.slice(0, 4)])].reverse().map((y) => <option key={y} value={y}>Year {y}</option>)}</optgroup></select>}
      {edit && data.rooms.length > 0 && <><button className="main" onClick={() => setDraft({ kind: "income", room: view === "calendar" ? cal.room : room })}>Add income</button><button onClick={() => setDraft({ kind: "expense", room: view === "calendar" ? cal.room : room })}>Add expense</button></>}
      <nav aria-label="Main">{VIEWS.map((v) => <button key={v} aria-current={v === tab ? "page" : undefined} onClick={() => open(v)}>{v[0].toUpperCase() + v.slice(1)}</button>)}</nav>
    </div></div></header>
    <main>{view === "calendar" ? <Calendar data={data} all={all} cal={cal} setCal={setCal} setDraft={setDraft} /> : current ? RoomReport({ r: current }) : view === "income" ? Income({}) : view === "expenses" ? Expenses() : view === "rooms" ? Rooms() : tab === "reports" ? Reports() : Overview()}</main>
    <footer className="band"><p>Signed in as {data.email}{edit ? "" : ", view only"}</p><div className="act" style={{ marginTop: 8 }}><button className="text" onClick={() => setDraft({ kind: "password" })}>Change password</button><button className="text" onClick={signOut}>Sign out</button></div></footer>
    {draft && <Forms d={draft} data={data} done={done} close={() => setDraft(null)} />}
    <div id="toast" role="status" hidden={!toast}><span>{toast}</span></div>
  </>;
}
