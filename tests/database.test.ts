import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { btree_gist } from "@electric-sql/pglite/contrib/btree_gist";
import { beforeAll, describe, expect, it } from "vitest";

const file = (p: string) => readFileSync(new URL(`../supabase/${p}`, import.meta.url), "utf8");
const ME = "00000000-0000-0000-0000-000000000001", VIEW = "00000000-0000-0000-0000-000000000003", STRANGER = "00000000-0000-0000-0000-000000000009";
const MORE = "migrations/20270101000000_room_color_guest_name.sql";
let db: PGlite;
let room: Record<string, string> = {};

// Runs SQL the way Supabase's API does: as the signed-in person, under the access rules.
async function as(user: string | null, sql: string, args: unknown[] = []) {
  return db.transaction(async (tx) => {
    await tx.query("select set_config('test.uid', $1, true)", [user ?? ""]);
    await tx.exec(`set local role ${user ? "authenticated" : "anon"}`);
    return (await tx.query<any>(sql, args)).rows;
  });
}
const book = (user: string, r: string, a: string, b: string, paid = a) =>
  as(user, "insert into bookings (room_id, source, check_in, check_out, payout, utility_rate, paid_on) values ($1,'Airbnb',$2,$3,1000000,30000,$4) returning id, nights", [room[r], a, b, paid]);

beforeAll(async () => {
  db = new PGlite({ extensions: { btree_gist } });
  await db.exec(`create role anon; create role authenticated; create schema auth; create schema extensions;
    create table auth.users (id uuid primary key, email text);
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
    grant usage on schema auth, public to anon, authenticated;
    insert into auth.users values ('${ME}','you@example.com'),('00000000-0000-0000-0000-000000000002','second@example.com'),('${VIEW}','partner@example.com'),('${STRANGER}','x@example.com');`);
  await db.exec(`begin; ${file("migrations/20261230000000_init.sql")} commit;`);
  await db.exec(file(MORE));
  await db.exec(file("first-setup.sql"));
  for (const r of (await db.query<any>("select id, name from rooms")).rows) room[r.name] = r.id;
});

describe("overlap", () => {
  it("counts nights and refuses a shared night in the same room", async () => {
    expect((await book(ME, "Room 5", "2026-12-10", "2026-12-13"))[0].nights).toBe(3);
    for (const [a, b] of [["2026-12-10", "2026-12-13"], ["2026-12-12", "2026-12-15"], ["2026-12-01", "2026-12-20"], ["2026-12-11", "2026-12-12"]])
      await expect(book(ME, "Room 5", a, b)).rejects.toMatchObject({ code: "23P01" });
  });
  it("allows a check-in on the check-out day, and the same dates in another room", async () => {
    await book(ME, "Room 5", "2026-12-13", "2026-12-14");
    await book(ME, "Room 1", "2026-12-10", "2026-12-13");
  });
  it("refuses a check-out that is not after check-in", async () => {
    await expect(book(ME, "Room 2", "2026-12-10", "2026-12-10")).rejects.toMatchObject({ code: "23514" });
  });
});

describe("expenses", () => {
  it("divides a shared bill without losing a centavo", async () => {
    const ids = Object.values(room);
    const [{ save_expense: id }] = await as(ME, "select save_expense(null,'2026-12-05','Internet','Shared',10000,$1)", [ids]);
    const parts = await as(ME, "select amount::int from expense_rooms where expense_id=$1", [id]);
    expect(parts).toHaveLength(7);
    expect(parts.reduce((a, p) => a + p.amount, 0)).toBe(10000);
    await as(ME, "select save_expense($1,'2026-12-05','Internet','Shared',20000,$2)", [id, ids]);
    expect((await as(ME, "select sum(amount)::int s from expense_rooms where expense_id=$1", [id]))[0].s).toBe(20000);
    await as(ME, "select save_expense(null,'2026-12-06','Repairs','Owned only',5000,$1)", [[room["Room 1"]]]);
  });
});

describe("who can see and do what", () => {
  it("shows the partner only partner rooms, and only their part of a shared bill", async () => {
    expect((await as(VIEW, "select name from rooms order by name")).map((r) => r.name)).toEqual(["Room 5", "Room 6", "Room 7"]);
    expect((await as(VIEW, "select distinct room_id from bookings")).map((r) => r.room_id)).toEqual([room["Room 5"]]);
    expect((await as(VIEW, "select category from expenses")).map((r) => r.category)).toEqual(["Internet"]);
    expect(await as(VIEW, "select 1 from expense_rooms")).toHaveLength(3);
    expect(await as(VIEW, "select 1 from members")).toHaveLength(1);
  });
  it("does not let the partner add, change or delete anything", async () => {
    await expect(book(VIEW, "Room 6", "2026-12-20", "2026-12-21")).rejects.toMatchObject({ code: "42501" });
    await expect(as(VIEW, "select save_expense(null,'2026-12-05','Water','',100,$1)", [[room["Room 5"]]])).rejects.toMatchObject({ code: "42501" });
    await expect(as(VIEW, "select save_room(null,'Mine',true,true,0,'partner',40,'2026-12-01')")).rejects.toMatchObject({ code: "42501" });
    await expect(as(VIEW, "select save_room($1,'Mine',true,true,0,'partner',10,'2026-12-01')", [room["Room 5"]])).rejects.toThrow("no longer exists");
    await expect(as(VIEW, "update members set role='manager'")).rejects.toMatchObject({ code: "42501" });
    expect(await as(VIEW, "delete from bookings returning id")).toHaveLength(0);
    expect(await as(VIEW, "update bookings set payout=1 returning id")).toHaveLength(0);
  });
  it("shows nothing to a login that isn't a member, or without a login", async () => {
    for (const t of ["rooms", "room_terms", "bookings", "expenses", "expense_rooms", "members"]) {
      expect(await as(STRANGER, `select 1 from ${t}`)).toHaveLength(0);
      await expect(as(null, `select 1 from ${t}`)).rejects.toMatchObject({ code: "42501" });
    }
  });
});

describe("changing a room's tag", () => {
  it("starts from the chosen month and hides owned months from the partner", async () => {
    await book(ME, "Room 6", "2026-11-10", "2026-11-12");
    await as(ME, "select save_room($1,'Room 6',true,true,30000,'owned',100,'2026-12-01')", [room["Room 6"]]);
    await book(ME, "Room 6", "2026-12-10", "2026-12-12");
    const seen = await as(VIEW, "select to_char(paid_on,'YYYY-MM') m from bookings where room_id=$1", [room["Room 6"]]);
    expect(seen.map((r) => r.m)).toEqual(["2026-11"]);
    expect(await as(ME, "select 1 from room_terms where room_id=$1", [room["Room 6"]])).toHaveLength(2);
  });
  it("refuses two rooms with the same name", async () => {
    await expect(as(ME, "select save_room(null,'room 1',true,true,0,'owned',100,'2026-12-01')")).rejects.toMatchObject({ code: "23505" });
  });
});

describe("room colours and guest names", () => {
  const OLD = "select save_room(p_id => $1, p_name => $2, p_active => true, p_auto => true, p_rate => 30000, p_type => 'owned', p_share => 100, p_from => '2026-12-01')";
  it("gives every room its own colour and keeps it when an older app saves the room", async () => {
    const before = await as(ME, "select name, color from rooms order by name");
    expect(new Set(before.map((r) => r.color)).size).toBe(7);
    await as(ME, OLD, [room["Room 2"], "Room 2"]);
    expect((await as(ME, "select color from rooms where name='Room 2'"))[0].color).toBe(before[1].color);
  });
  it("saves a picked colour and refuses anything that isn't one", async () => {
    await as(ME, "select save_room($1,'Room 2',true,true,30000,'owned',100,'2026-12-01','#ABCDEF')", [room["Room 2"]]);
    expect((await as(ME, "select color from rooms where name='Room 2'"))[0].color).toBe("#abcdef");
    await expect(as(ME, "select save_room($1,'Room 2',true,true,30000,'owned',100,'2026-12-01','red')", [room["Room 2"]])).rejects.toMatchObject({ code: "23514" });
  });
  it("updates a database that already has records, twice over, without losing any", async () => {
    const d = new PGlite({ extensions: { btree_gist } });
    await d.exec(`create role anon; create role authenticated; create schema auth; create table auth.users (id uuid primary key, email text); create function auth.uid() returns uuid language sql as 'select null::uuid';`);
    await d.exec(file("migrations/20261230000000_init.sql"));
    await d.exec(`insert into rooms (name) values ('A'),('B'); insert into bookings (room_id, source, check_in, check_out, payout, paid_on) select id,'Direct','2026-12-01','2026-12-03',5000,'2026-12-01' from rooms;`);
    await d.exec(file(MORE)); await d.exec("update rooms set color='#123456' where name='A'"); await d.exec(file(MORE));
    expect((await d.query("select name, color from rooms order by name")).rows).toEqual([{ name: "A", color: "#123456" }, { name: "B", color: "#e07a1f" }]);
    expect((await d.query("select payout::int p, guest_name g from bookings")).rows).toEqual([{ p: 5000, g: "" }, { p: 5000, g: "" }]);
  });
});
