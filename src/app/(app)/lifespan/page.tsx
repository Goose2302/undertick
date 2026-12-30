import type { Metadata } from "next";
import { Suspense } from "react";
import { Lifespan } from "@/components/lifespan";
export const metadata: Metadata = { title: "Lifespan" };
export default function Page() { return <Suspense><Lifespan /></Suspense>; }
