export async function api<T>(url: string, init?: { method: string; body?: unknown }): Promise<T> {
  const res = await fetch(url, init && { method: init.method, headers: { "content-type": "application/json" }, body: JSON.stringify(init.body ?? {}) });
  const data = (await res.json().catch(() => null)) as (T & { error?: string }) | null;
  if (!res.ok || !data) throw new Error(data?.error ?? `Il server ha risposto ${res.status}`);
  return data;
}
