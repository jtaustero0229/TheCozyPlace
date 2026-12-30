import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { key, url } from "@/lib/supabase/env";

// Keeps the login fresh and sends anyone without one to the sign-in page.
export async function proxy(request: NextRequest) {
  let response = NextResponse.next({ request });
  const supabase = createServerClient(url, key, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll(list, headers) {
        list.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({ request });
        list.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
        Object.entries(headers ?? {}).forEach(([k, v]) => response.headers.set(k, v));
      },
    },
  });
  const { data } = await supabase.auth.getClaims();
  const atLogin = request.nextUrl.pathname === "/login";
  if (!!data?.claims === atLogin) {
    const go = NextResponse.redirect(new URL(atLogin ? "/" : "/login", request.url));
    response.cookies.getAll().forEach((c) => go.cookies.set(c));
    go.headers.set("Cache-Control", "private, no-store");
    return go;
  }
  return response;
}
export const config = { matcher: ["/((?!_next/static|_next/image|favicon.ico|icon.svg).*)"] };
