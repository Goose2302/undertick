import type { Metadata } from "next";
import Link from "next/link";
export const metadata: Metadata = { title: "Page not found" };
export default function NotFound() {
  return <main className="grid min-h-dvh place-items-center p-6"><div className="max-w-md"><h1 className="text-[28px] font-semibold">This page does not exist</h1><p className="mt-2 text-soft">If you were looking for a game, it may not be in the catalog yet. You can add it with its Roblox link.</p><Link href="/games" className="ctl primary mt-5 inline-flex items-center">Go to games</Link></div></main>;
}
