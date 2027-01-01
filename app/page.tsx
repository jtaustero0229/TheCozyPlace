import { redirect } from "next/navigation";
import BooksApp from "@/components/BooksApp";
import NoAccess from "@/components/NoAccess";
import type { Booking, Expense, Role, Room } from "@/lib/rules";
import { serverClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

// Supabase returns at most 1,000 rows at a time, so read page by page: a cut-off list would make the totals wrong.
async function all<T>(page: (from: number, to: number) => PromiseLike<{ data: unknown; error: { message: string } | null }>): Promise<T[]> {
  const out: T[] = [];
  for (;;) {
    const { data, error } = await page(out.length, out.length + 499);
    if (error) throw new Error(error.message);
    const rows = data as T[];
    out.push(...rows);
    if (rows.length < 500) return out;
  }
}

export default async function Page() {
  const db = await serverClient();
  const { data: auth } = await db.auth.getClaims();
  if (!auth?.claims) redirect("/login");
  const { data: me, error } = await db.from("members").select("role").maybeSingle();
  if (error) throw new Error(error.message);
  const email = String(auth.claims.email ?? "");
  if (!me) return <NoAccess email={email} />;
  const [rooms, bookings, expenses] = await Promise.all([
    all<Room>((a, b) => db.from("rooms").select("id,name,color,active,auto_utilities,utility_rate,room_terms(from_month,type,our_share)").order("created_at").order("name").order("id").range(a, b)),
    all<Booking>((a, b) => db.from("bookings").select("id,room_id,source,guest_name,check_in,check_out,nights,payout,fee,utility_rate,paid_on,note").order("id").range(a, b)),
    all<Expense>((a, b) => db.from("expenses").select("id,spent_on,category,note,expense_rooms(room_id,amount)").order("id").range(a, b)),
  ]);
  return <BooksApp data={{ role: me.role as Role, email, rooms, bookings, expenses }} />;
}
