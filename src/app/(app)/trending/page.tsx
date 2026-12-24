import type { Metadata } from "next";
import { Trending } from "@/components/trending";
export const metadata: Metadata = { title: "Trending" };
export default function Page() { return <Trending />; }
