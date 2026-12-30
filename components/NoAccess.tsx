"use client";
import { browserClient } from "@/lib/supabase/client";

export const signOut = async () => { await browserClient().auth.signOut({ scope: "local" }); window.location.assign("/login"); };
export default function NoAccess({ email }: { email: string }) {
  return <main className="band sec"><h1>No access yet</h1><p style={{ margin: "12px 0 20px" }}>{email} can sign in but hasn&apos;t been added to HomeStay. Ask a manager to add this account.</p><button className="main" onClick={signOut}>Sign out</button></main>;
}
