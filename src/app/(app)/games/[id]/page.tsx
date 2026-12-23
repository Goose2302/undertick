import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { cache } from "react";
import { Game } from "@/components/game";
import { getDb } from "@/server/db";
export const dynamic = "force-dynamic";
type Props = { params: Promise<{ id: string }> };
const nameOf = cache(async (id: string) => {
  if (!/^\d{1,15}$/.test(id)) return null;
  const r = await (await getDb()).query<{ name: string }>("SELECT name FROM universes WHERE universe_id=$1", [Number(id)]);
  return r[0] ? r[0].name || `Game ${id}` : null;
});
export async function generateMetadata({ params }: Props): Promise<Metadata> { return { title: (await nameOf((await params).id)) ?? "Game not found" }; }
export default async function Page({ params }: Props) {
  const { id } = await params;
  if (!(await nameOf(id))) notFound();
  return <Game key={id} id={Number(id)} />;
}
