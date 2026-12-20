import { useEffect, useMemo, useState } from "react";
import { TtlStore } from "../utils/ttlStore";

export function EngineInternals() {
  const store = useMemo(() => new TtlStore(), []);
  const [tick, setTick] = useState(0);
  useEffect(() => {
    store.set("alert:demo", "dedupe", 60000);
    store.set("quiet-hours", "inactive", 30000);
    const interval = window.setInterval(() => setTick((value) => value + 1), 1000);
    return () => window.clearInterval(interval);
  }, [store]);
  void tick;
  return (
    <section className="bg-white border border-slate-200 rounded-xl p-5">
      <h2 className="text-lg font-semibold">Engine internals · TTL store</h2>
      <p className="text-sm text-slate-600">Hand-written in-memory key-value store; no TTL library.</p>
      <div className="grid sm:grid-cols-2 gap-3 mt-4 text-sm">
        <p><strong>Hits:</strong> {store.hits}</p>
        <p><strong>Misses:</strong> {store.misses}</p>
      </div>
      <div className="mt-4">
        {store.keys().map((entry) => (
          <div key={entry.key} className="flex justify-between border-t border-slate-100 py-2 text-sm">
            <code>{entry.key}</code>
            <span>{Math.ceil(entry.ttlMs / 1000)}s</span>
          </div>
        ))}
      </div>
    </section>
  );
}
