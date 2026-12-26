import type { Metadata } from "next";
import { Hero } from "@/components/hero";
export const metadata: Metadata = { title: { absolute: "Undertick, Roblox game analytics" } };
export default function Page() { return <Hero />; }
