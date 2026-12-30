import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { cache, Suspense } from "react";
import { Studio } from "@/components/studio";
import { parseKey, type CreatorKey } from "@/lib/studio";
import { getDb } from "@/server/db";
export const dynamic = "force-dynamic";
type Props = { params: Promise<{ type: string; id: string }> };
const find = cache(async (type: string, id: string): Promise<(CreatorKey & { name: string }) | null> => {
  const key = parseKey(`${{ user: "User", group: "Group" }[type]}:${id}`);
  if (!key) return null;
  const r = await (await getDb()).query<{ name: string | null }>("SELECT max(creator_name) AS name FROM universes JOIN universe_stats s USING (universe_id) WHERE creator_type=$1 AND creator_id=$2 AND gone_at IS NULL AND s.playing IS NOT NULL HAVING count(*) > 0", [key.type, key.id]);
  return r[0] ? { ...key, name: r[0].name || `${key.type} ${key.id}` } : null;
});
export async function generateMetadata({ params }: Props): Promise<Metadata> { const { type, id } = await params; return { title: (await find(type, id))?.name ?? "Creator not found" }; }
export default async function Page({ params }: Props) {
  const { type, id } = await params, c = await find(type, id);
  if (!c) notFound();
  return <Suspense><Studio key={`${c.type}:${c.id}`} type={c.type} id={c.id} /></Suspense>;
}
