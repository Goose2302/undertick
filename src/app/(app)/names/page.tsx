import type { Metadata } from "next";
import { Suspense } from "react";
import { Names } from "@/components/names";
export const metadata: Metadata = { title: "Names" };
export default function Page() { return <Suspense><Names /></Suspense>; }
