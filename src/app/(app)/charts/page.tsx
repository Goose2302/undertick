import type { Metadata } from "next";
import { Suspense } from "react";
import { Charts } from "@/components/charts";
export const metadata: Metadata = { title: "Roblox charts" };
export default function Page() { return <Suspense><Charts /></Suspense>; }
