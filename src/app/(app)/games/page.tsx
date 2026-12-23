import type { Metadata } from "next";
import { Suspense } from "react";
import { Games } from "@/components/games";
export const metadata: Metadata = { title: "Games" };
export default function Page() { return <Suspense><Games /></Suspense>; }
