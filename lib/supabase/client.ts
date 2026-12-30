import { createBrowserClient } from "@supabase/ssr";
import { key, url } from "./env";

export const browserClient = () => createBrowserClient(url, key);
