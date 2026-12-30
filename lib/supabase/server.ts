import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { key, url } from "./env";

export async function serverClient() {
  const store = await cookies();
  return createServerClient(url, key, {
    cookies: {
      getAll: () => store.getAll(),
      setAll(list) {
        // Pages can't write cookies; proxy.ts refreshes the login instead.
        try { list.forEach(({ name, value, options }) => store.set(name, value, options)); } catch {}
      },
    },
  });
}
