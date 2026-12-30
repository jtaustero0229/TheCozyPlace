import "@fontsource-variable/figtree";
import "./globals.css";
import type { Metadata } from "next";

export const metadata: Metadata = { title: "HomeStay", description: "Room income and expenses", robots: { index: false, follow: false } };

export default function Layout({ children }: { children: React.ReactNode }) {
  return <html lang="en"><body>{children}</body></html>;
}
