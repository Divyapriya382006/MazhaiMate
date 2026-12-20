export class TtlStore {
  private data = new Map<string, { value: unknown; expiresAt: number }>();
  hits = 0;
  misses = 0;
  suppressedDuplicates = 0;

  set(key: string, value: unknown, ttlMs: number) {
    this.data.set(key, { value, expiresAt: Date.now() + ttlMs });
  }

  get(key: string) {
    const entry = this.data.get(key);
    if (!entry) {
      this.misses += 1;
      return undefined;
    }
    if (entry.expiresAt <= Date.now()) {
      this.data.delete(key);
      this.misses += 1;
      return undefined;
    }
    this.hits += 1;
    return entry.value;
  }

  increment(key: string, ttlMs: number) {
    const current = Number(this.get(key) ?? 0);
    this.set(key, current + 1, ttlMs);
    return current + 1;
  }

  delete(key: string) {
    this.data.delete(key);
  }

  clear() {
    this.data.clear();
  }

  keys() {
    return [...this.data.entries()]
      .filter(([, entry]) => entry.expiresAt > Date.now())
      .map(([key, entry]) => ({ key, ttlMs: Math.max(0, entry.expiresAt - Date.now()), value: entry.value }));
  }
}
