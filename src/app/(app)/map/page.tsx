import type { Metadata } from "next";
import { GameMap } from "@/components/map";
export const metadata: Metadata = { title: "Map" };
export default function Page() { return <GameMap />; }
