import type { Metadata } from "next";
import { Prices } from "@/components/prices";
export const metadata: Metadata = { title: "Pass prices" };
export default function Page() { return <Prices />; }
