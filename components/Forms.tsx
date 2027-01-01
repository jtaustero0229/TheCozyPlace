"use client";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { type Booking, type Books, type Expense, type Room, CATEGORIES, DEFAULT_RATE, ROOM_COLORS, SOURCES, cents, dayName, isDate, nightsBetween, overlaps, periodName, peso, split, termOn, today, who } from "@/lib/rules";
import { browserClient } from "@/lib/supabase/client";

export type Draft =
  | { kind: "income"; row?: Booking; room?: string; date?: string }
  | { kind: "expense"; row?: Expense; room?: string; date?: string }
  | { kind: "room"; row?: Room }
  | { kind: "delete"; table: "bookings" | "expenses"; id: string; text: string }
  | { kind: "password" };
type Done = (message: string, date?: string) => void;
type Props<D> = { d: D; data: Books; done: Done; close: () => void };
type Of<K> = Extract<Draft, { kind: K }>;
type Failure = { code?: string; message: string } | null;

const php = (c: number) => (c ? String(c / 100) : "");
const explain = (e: NonNullable<Failure>) =>
  e.code === "23P01" ? "Not saved: this room was booked for these dates in the meantime. See the message under the dates."
  : e.code === "23505" ? "Another room already has this name."
  : e.code === "42501" ? "Your login is view only."
  : e.code === "P0001" ? e.message
  : "Not saved. Check your connection and try again.";

function Shell({ title, color, save = "Save", submit, close, children }: { title: string; color?: string; save?: string; submit: () => Promise<string | void>; close: () => void; children: React.ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null), [error, setError] = useState(""), [busy, setBusy] = useState(false);
  useEffect(() => { if (!ref.current?.open) ref.current?.showModal(); }, []);
  return (
    <dialog ref={ref} onClose={close} aria-labelledby="dt">
      <form noValidate onChange={() => setError("")} onSubmit={async (e) => {
        e.preventDefault(); if (busy) return;
        setBusy(true);
        let bad: string | void;
        try { bad = await submit(); } catch { bad = "Not saved. Check your connection and try again."; }
        setBusy(false); setError(bad || "");
      }}>
        <h2 id="dt">{color && <i className="sw" style={{ background: color }} />}{title}</h2>
        {children}
        <p className="err" role="alert">{error}</p>
        <div className="act"><button className="main" disabled={busy}>{busy ? "Saving" : save}</button><button type="button" onClick={() => ref.current?.close()}>Cancel</button></div>
      </form>
    </dialog>
  );
}
function Field({ id, label, hint, set, ...p }: { id: string; label: string; hint?: string; set: (v: string) => void } & Omit<React.InputHTMLAttributes<HTMLInputElement>, "id">) {
  return <label htmlFor={id}>{label}<input id={id} {...p} onChange={(e) => set(e.target.value)} />{hint && <small>{hint}</small>}</label>;
}
function Pick({ id, label, value, set, options }: { id: string; label: string; value: string; set: (v: string) => void; options: (string | [string, string])[] }) {
  return <label htmlFor={id}>{label}<select id={id} value={value} onChange={(e) => set(e.target.value)}>{options.map((o) => { const [v, n] = Array.isArray(o) ? o : [o, o]; return <option key={v} value={v}>{n}</option>; })}</select></label>;
}
const money = { inputMode: "decimal", autoComplete: "off", placeholder: "0.00" } as const;

function Income({ d, data, done, close }: Props<Of<"income">>) {
  const router = useRouter();
  const b = d.row, rooms = data.rooms.filter((r) => r.active || r.id === b?.room_id);
  const rate = (id: string) => { const r = data.rooms.find((x) => x.id === id); return r?.auto_utilities ? php(r.utility_rate) : ""; };
  const first = d.room && rooms.some((r) => r.id === d.room) ? d.room : rooms[0]?.id ?? "";
  const [v, setV] = useState(b
    ? { room: b.room_id, source: b.source, guest: b.guest_name, in: b.check_in, out: b.check_out, payout: php(b.payout), fee: php(b.fee), paid: b.paid_on, util: php(b.utility_rate), note: b.note }
    : { room: first, source: "Airbnb", guest: "", in: d.date ?? "", out: "", payout: "", fee: "", paid: d.date ?? "", util: rate(first), note: "" });
  const [paidSet, setPaidSet] = useState(!!b);
  const set = (k: keyof typeof v) => (x: string) => setV((o) => ({ ...o, [k]: x, ...(k === "room" ? { util: rate(x) } : {}), ...(k === "in" && !paidSet ? { paid: x } : {}) }));
  const room = data.rooms.find((r) => r.id === v.room), n = Math.max(0, nightsBetween(v.in, v.out)), pay = cents(v.payout) || 0, util = cents(v.util) || 0;
  const busy = overlaps(data.bookings, b?.id, v.room, v.in, v.out);
  const wrong = isDate(v.in) && isDate(v.out) && !n;
  const s = room && split(room, isDate(v.paid) ? v.paid : today(), pay);

  async function submit() {
    if (!room) return "Add a room first.";
    if (!isDate(v.in) || !isDate(v.out)) return "Pick the check-in and check-out dates.";
    if (!n) return "Check-out must be at least one day after check-in.";
    if (n > 366) return "A stay can be at most 366 nights. Check the dates.";
    if (busy.length) return "Not saved: these dates overlap another booking. See the message under the dates.";
    if (!(cents(v.payout) > 0)) return "Enter the final payout as an amount above zero.";
    const fee = v.fee.trim() ? cents(v.fee) : 0, rate = v.util.trim() ? cents(v.util) : 0;
    if (Number.isNaN(fee)) return "Enter the platform fee as a number, or leave it empty.";
    if (Number.isNaN(rate)) return "Enter utilities per night as a number, or leave it empty.";
    if (!isDate(v.paid)) return "Pick the payout date.";
    const row = { room_id: v.room, source: v.source, guest_name: v.guest.trim(), check_in: v.in, check_out: v.out, payout: pay, fee, utility_rate: rate, paid_on: v.paid, note: v.note.trim() };
    const t = browserClient().from("bookings");
    const { data: saved, error } = await (b ? t.update(row).eq("id", b.id) : t.insert(row)).select("id");
    if (error) { if (error.code === "23P01") router.refresh(); return explain(error); } // load the other person's booking
    if (!saved.length) return "This booking no longer exists.";
    done(`Saved ${peso(pay)} for ${room.name}${rate ? `, plus ${peso(n * rate)} utilities` : ""}`, v.paid);
  }
  return (
    <Shell title={b ? "Edit income" : "Add income"} color={room?.color} submit={submit} close={close}>
      <div className="two"><Pick id="room" label="Room" value={v.room} set={set("room")} options={rooms.map((r) => [r.id, r.name])} /><Pick id="source" label="Source" value={v.source} set={set("source")} options={SOURCES} /></div>
      <Field id="guest" label="Guest name" hint="Shown in the calendar. Optional." autoComplete="off" maxLength={80} value={v.guest} set={set("guest")} />
      <div className="two"><Field id="in" label="Check-in" hint="From 2:00 PM" type="date" value={v.in} set={set("in")} /><Field id="out" label="Check-out" hint="By 12:00 noon" type="date" min={v.in} value={v.out} set={set("out")} /></div>
      <p className="err" id="clash" role="status">{wrong ? "Check-out must be at least one day after check-in." : busy.length ? `${room?.name} is already booked ${busy.map((x) => `from ${dayName(x.check_in)} to ${dayName(x.check_out)} (${who(x)}, ${peso(x.payout)})`).join(" and ")}. Pick other dates or another room.` : ""}</p>
      <div className="two"><Field id="payout" label="Final payout (₱)" hint="What you receive after Airbnb's fee" {...money} value={v.payout} set={set("payout")} /><Field id="fee" label="Platform fee (₱)" hint="Optional, for your records" {...money} value={v.fee} set={set("fee")} /></div>
      <div className="two"><Field id="paid" label="Payout date" hint="Starts as the check-in date. Reports use this date." type="date" value={v.paid} set={(x) => { setPaidSet(true); set("paid")(x); }} /><Field id="util" label="Utilities per night (₱)" hint="Filled in from the room. Change it for this booking, or clear it for none." {...money} value={v.util} set={set("util")} /></div>
      <Field id="note" label="Note" maxLength={80} value={v.note} set={set("note")} />
      <dl className="split" id="split">
        <dt>Length of stay</dt><dd>{n ? `${n} ${n === 1 ? "night" : "nights"}` : "–"}</dd>
        {s && (s.term.type === "owned" ? <><dt>Owned room, all ours</dt><dd>{peso(pay)}</dd></> : <><dt>Our share, {s.share}%</dt><dd>{peso(s.ours)}</dd><dt>Partner share, {100 - s.share}%</dt><dd>{peso(s.partner)}</dd></>)}
        <dt>Utilities</dt><dd>{util ? peso(n * util) : "None"}</dd>
      </dl>
    </Shell>
  );
}

function ExpenseForm({ d, data, done, close }: Props<Of<"expense">>) {
  const e = d.row, picked = e?.expense_rooms.map((x) => x.room_id) ?? [], rooms = data.rooms.filter((r) => r.active || picked.includes(r.id));
  const [v, setV] = useState({ category: e?.category ?? CATEGORIES[0], amount: e ? php(e.expense_rooms.reduce((a, x) => a + x.amount, 0)) : "", date: e?.spent_on ?? d.date ?? today(), note: e?.note ?? "" });
  const [on, setOn] = useState<string[]>(e ? picked : d.room ? [d.room] : []);
  const set = (k: keyof typeof v) => (x: string) => setV((o) => ({ ...o, [k]: x }));
  const c = cents(v.amount) || 0, sel = rooms.filter((r) => on.includes(r.id));
  const dup = ["Electricity", "Water", "Internet"].includes(v.category) ? sel.filter((r) => r.auto_utilities).map((r) => r.name) : [];
  async function submit() {
    if (!(cents(v.amount) > 0)) return "Enter an amount above zero.";
    if (!sel.length) return "Pick at least one room.";
    if (!isDate(v.date)) return "Pick the date.";
    const { error } = await browserClient().rpc("save_expense", { p_id: e?.id ?? null, p_spent_on: v.date, p_category: v.category, p_note: v.note.trim(), p_amount: c, p_rooms: sel.map((r) => r.id) });
    if (error) return explain(error);
    done(`Saved ${v.category.toLowerCase()}, ${peso(c)}`, v.date);
  }
  return (
    <Shell title={e ? "Edit expense" : "Add expense"} submit={submit} close={close}>
      <div className="two"><Pick id="category" label="Category" value={v.category} set={set("category")} options={CATEGORIES} /><Field id="amount" label="Amount (₱)" {...money} value={v.amount} set={set("amount")} /></div>
      <fieldset><legend>Room</legend><small>Pick several to divide a shared bill equally.</small>
        <div className="pick">{rooms.map((r) => <label key={r.id}><input type="checkbox" checked={on.includes(r.id)} onChange={(x) => setOn((o) => (x.target.checked ? [...o, r.id] : o.filter((i) => i !== r.id)))} />{r.name}</label>)}</div>
        <button type="button" className="text" style={{ justifySelf: "start" }} onClick={() => setOn(rooms.map((r) => r.id))}>Pick all rooms</button></fieldset>
      <div className="two"><Field id="date" label="Date" type="date" value={v.date} set={set("date")} /><Field id="note" label="Note" maxLength={80} value={v.note} set={set("note")} /></div>
      <dl className="split"><dt>{sel.length > 1 ? `Each of ${sel.length} rooms` : sel[0]?.name ?? "No room picked yet"}</dt><dd>{sel.length > 1 && c % sel.length ? "about " : ""}{peso(Math.floor(c / Math.max(1, sel.length)))}</dd></dl>
      {dup.length > 0 && <p className="dim" id="dup" role="status">{dup.join(", ")} already {dup.length > 1 ? "have" : "has"} an automatic utility charge, so this bill would be counted on top of it.</p>}
    </Shell>
  );
}

function RoomForm({ d, data, done, close }: Props<Of<"room">>) {
  const r = d.row, t = r && termOn(r, today());
  const [v, setV] = useState({ name: r?.name ?? `Room ${data.rooms.length + 1}`, type: t?.type ?? "owned", share: t?.type === "partner" ? String(Number(t.our_share)) : "40", from: today().slice(0, 7), rate: php(r ? r.utility_rate : DEFAULT_RATE) });
  const [auto, setAuto] = useState(r?.auto_utilities ?? true), [active, setActive] = useState(r?.active ?? true);
  const taken = data.rooms.filter((x) => x.id !== r?.id);
  const [color, setColor] = useState(r?.color ?? ROOM_COLORS.find(([c]) => !taken.some((x) => x.color === c))?.[0] ?? ROOM_COLORS[0][0]);
  const same = taken.filter((x) => x.color === color).map((x) => x.name);
  const set = (k: keyof typeof v) => (x: string) => setV((o) => ({ ...o, [k]: x }));
  const share = v.share.trim() ? Number(v.share) : NaN, ok = share >= 0 && share <= 100;
  async function submit() {
    const name = v.name.trim(), rate = cents(v.rate);
    if (!name) return "Give the room a name.";
    if (v.type === "partner" && !ok) return "Our share must be from 0 to 100.";
    if (auto && !(rate > 0)) return "Enter utilities per night, or turn the automatic charge off.";
    if (!/^\d{4}-\d\d$/.test(v.from)) return "Pick the month this applies from.";
    const { error } = await browserClient().rpc("save_room", { p_id: r?.id ?? null, p_name: name, p_active: active, p_auto: auto, p_rate: rate >= 0 ? rate : 0, p_type: v.type, p_share: v.type === "owned" ? 100 : share, p_from: `${v.from}-01`, p_color: color });
    if (error) return explain(error);
    done(`Saved ${name}`);
  }
  return (
    <Shell title={r ? "Edit room" : "Add room"} color={color} submit={submit} close={close}>
      <Field id="name" label="Room name" maxLength={40} value={v.name} set={set("name")} />
      <fieldset><legend>Room colour</legend><small>This room has the same colour in the calendar.</small>
        <div className="swatches">{ROOM_COLORS.map(([c, n]) => <label key={c} title={n} style={{ background: c }}><input type="radio" name="color" aria-label={n} checked={color === c} onChange={() => setColor(c)} /></label>)}
          <label className="own" htmlFor="color">Other<input id="color" type="color" aria-label="Pick another colour" value={color} onChange={(e) => setColor(e.target.value.toLowerCase())} /></label></div>
        {same.length > 0 && <small id="samecolor" role="status">{same.join(", ")} already {same.length > 1 ? "use" : "uses"} this colour.</small>}</fieldset>
      <Pick id="type" label="Who owns it" value={v.type} set={set("type")} options={[["owned", "Owned by the business"], ["partner", "Partner room, income is split"]]} />
      {v.type === "partner" && <div className="two"><Field id="share" label="Our share (%)" inputMode="decimal" value={v.share} set={set("share")} /><div style={{ fontWeight: 600, fontSize: 15 }}>Partner gets<div id="pshare" style={{ fontSize: 22, paddingTop: 6 }}>{ok ? `${+(100 - share).toFixed(2)}%` : "–"}</div></div></div>}
      {r && <Field id="from" label="Tag applies from" hint="Payouts before this month keep the old tag and split." type="month" value={v.from} set={set("from")} />}
      {r && r.room_terms.length > 1 && <p className="dim">History: {[...r.room_terms].sort((a, b) => (a.from_month < b.from_month ? -1 : 1)).map((x, i) => `${i ? periodName(x.from_month.slice(0, 7)) : "At first"}, ${x.type === "owned" ? "owned" : `partner ${Number(x.our_share)}/${100 - Number(x.our_share)}`}`).join("; ")}</p>}
      <div className="pick" style={{ gridTemplateColumns: "1fr" }}><label><input id="auto" type="checkbox" checked={auto} onChange={(e) => setAuto(e.target.checked)} />Charge utilities automatically</label></div>
      {auto && <Field id="rate" label="Utilities per night (₱)" hint={`Covers water, electricity and internet. Each new booking starts with this amount.${r ? " Bookings already saved keep theirs." : ""}`} {...money} value={v.rate} set={set("rate")} />}
      {r && <div className="pick"><label><input id="active" type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} />In use</label></div>}
    </Shell>
  );
}

function Remove({ d, done, close }: Props<Of<"delete">>) {
  return <Shell title="Delete this entry?" save="Delete" close={close} submit={async () => {
    const { data, error } = await browserClient().from(d.table).delete().eq("id", d.id).select("id");
    if (error) return explain(error);
    if (!data.length) return "Nothing was deleted. This entry may already be gone.";
    done("Deleted");
  }}><p>{d.text}</p><p className="dim">This can&apos;t be undone.</p></Shell>;
}

function Password({ done, close }: Props<Of<"password">>) {
  const [a, setA] = useState(""), [b, setB] = useState("");
  return <Shell title="Change password" close={close} submit={async () => {
    if (a.length < 10) return "Use at least 10 characters.";
    if (a !== b) return "The two passwords don't match.";
    const { error } = await browserClient().auth.updateUser({ password: a });
    if (error) return error.message;
    done("Password changed");
  }}><Field id="pw1" label="New password" hint="At least 10 characters" type="password" autoComplete="new-password" value={a} set={setA} /><Field id="pw2" label="Same password again" type="password" autoComplete="new-password" value={b} set={setB} /></Shell>;
}

export default function Forms({ d, ...p }: { d: Draft; data: Books; done: Done; close: () => void }) {
  switch (d.kind) {
    case "income": return <Income d={d} {...p} />;
    case "expense": return <ExpenseForm d={d} {...p} />;
    case "room": return <RoomForm d={d} {...p} />;
    case "delete": return <Remove d={d} {...p} />;
    case "password": return <Password d={d} {...p} />;
  }
}
