import type { Metadata } from "next";
import { Suspense } from "react";
import { Launches } from "@/components/launches";
export const metadata: Metadata = { title: "Launches" };
export default function Page() { return <Suspense><Launches /></Suspense>; }
