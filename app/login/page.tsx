"use client";
import { useState } from "react";
import { browserClient } from "@/lib/supabase/client";

export default function Login() {
  const [error, setError] = useState(""), [busy, setBusy] = useState(false);
  async function signIn(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    setBusy(true); setError("");
    const { error } = await browserClient().auth.signInWithPassword({ email: String(f.get("email")).trim(), password: String(f.get("password")) });
    if (!error) return window.location.assign("/");
    setBusy(false);
    setError(error.code === "invalid_credentials" ? "That email and password don't match. Try again." : "Signing in didn't work. Check your connection and try again.");
  }
  return (
    <main className="login">
      <form onSubmit={signIn}>
        <h1 style={{ fontSize: 32 }}>HomeStay</h1>
        <label htmlFor="email">Email<input id="email" name="email" type="email" autoComplete="username" required /></label>
        <label htmlFor="password">Password<input id="password" name="password" type="password" autoComplete="current-password" required /></label>
        <p className="err" role="alert">{error}</p>
        <button className="main" disabled={busy}>{busy ? "Signing in" : "Sign in"}</button>
      </form>
    </main>
  );
}
