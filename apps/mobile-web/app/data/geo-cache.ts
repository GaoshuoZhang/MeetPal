// Public map data only. Keep a bounded, tab-local cache; failed requests are never cached.
type Entry = { expires: number; value: unknown };
const memory = new Map<string, Entry>();
const pending = new Map<string, Promise<unknown>>();
const storageKey = "meetpal-geo-cache-v1";
let restored = false;
function restore() {
  if (restored || typeof sessionStorage === "undefined") return;
  restored = true;
  try {
    const entries = JSON.parse(sessionStorage.getItem(storageKey) || "[]");
    if (Array.isArray(entries)) for (const [key, entry] of entries.slice(-80)) {
      if (typeof key === "string" && entry?.expires > Date.now()) memory.set(key, entry);
    }
  } catch { /* Storage may be disabled or damaged. */ }
}
export function readGeoCache<T>(key: string): T | undefined {
  restore();
  const entry = memory.get(key);
  if (entry && entry.expires > Date.now()) return entry.value as T;
  memory.delete(key);
}
export async function cachedGeo<T>(key: string, ttl: number, fetcher: () => Promise<T>): Promise<T> {
  const saved = readGeoCache<T>(key);
  if (saved !== undefined) return saved;
  const active = pending.get(key);
  if (active) return active as Promise<T>;
  const task = fetcher().then((value) => {
    memory.delete(key);
    memory.set(key, { value, expires: Date.now() + ttl });
    while (memory.size > 80) memory.delete(memory.keys().next().value!);
    try { sessionStorage.setItem(storageKey, JSON.stringify([...memory])); } catch { /* Memory cache still works. */ }
    return value;
  }).finally(() => pending.delete(key));
  pending.set(key, task);
  return task;
}
