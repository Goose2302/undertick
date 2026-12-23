import type { Metadata } from "next";
import { Genres } from "@/components/genres";
export const metadata: Metadata = { title: "Genres" };
export default function Page() { return <Genres />; }
