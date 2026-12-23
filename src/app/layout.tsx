import type { Metadata, Viewport } from "next";
import { Providers } from "@/components/providers";
import "./globals.css";
export const metadata: Metadata = { title: { default: "Undertick", template: "%s · Undertick" }, description: "Players, visits and estimated revenue of Roblox games, read from public APIs." };
export const viewport: Viewport = { themeColor: "#07080b" };
export default function Layout({ children }: { children: React.ReactNode }) {
  return <html lang="en"><body><Providers>{children}</Providers></body></html>;
}
