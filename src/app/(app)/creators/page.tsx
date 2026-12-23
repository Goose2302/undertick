import type { Metadata } from "next";
import { Suspense } from "react";
import { Creators } from "@/components/creators";
export const metadata: Metadata = { title: "Creators" };
export default function Page() { return <Suspense><Creators /></Suspense>; }
