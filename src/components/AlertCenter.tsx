import { useEffect, useState } from "react";
import { useActiveSimulatorPreset } from "../utils/simulation";
import { alertStore, getAlertRecords, subscribeAlerts, type AlertRecord } from "../utils/alertPipeline";

export function AlertCenter() {
  const preset = useActiveSimulatorPreset();
  const [records, setRecords] = useState<AlertRecord[]>(getAlertRecords());
  useEffect(() => subscribeAlerts(() => setRecords([...getAlertRecords()])), []);
  return (
    <section className="bg-white border border-slate-200 rounded-xl p-5">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold">Alert Center</h2>
        {preset && <span className="px-2 py-1 rounded-full bg-amber-100 text-amber-800 text-xs font-semibold">SIMULATED</span>}
      </div>
      <p className="text-xs text-slate-500 mt-1">Suppressed duplicates: {alertStore.suppressedDuplicates}</p>
      {records.length === 0 && <p className="text-sm text-slate-600 mt-4">No persisted AlertRecords.</p>}
      {records.map((record) => (
        <article key={record.id} className="mt-4 border border-slate-200 rounded-lg p-4">
          <div className="flex justify-between gap-3">
            <p className="font-medium">{record.type} · {record.severity}</p>
            {record.simulated && <span className="text-xs font-semibold text-amber-800">SIMULATED</span>}
          </div>
          <p className="text-sm text-slate-600 mt-2">{record.reason}</p>
          <p className="text-sm mt-2"><strong>Why fired:</strong> {record.whyFired}</p>
          <p className="text-sm mt-1">P {record.keyNumbers.probability}% · α {record.keyNumbers.alpha.toFixed(2)} · confidence {record.confidence}</p>
          <p className="text-sm mt-1">Countdown: {record.countdownSnapshot}</p>
          <p className="text-sm mt-1">Deliveries: {record.deliveries.map((delivery) => `${delivery.channel}:${delivery.status}`).join(", ")}</p>
          <p className="text-sm mt-1">Ack: {record.ackStatus}</p>
          {record.helplineCard && <p className="text-sm mt-2 text-red-800">Helpline: {record.helplineCard}</p>}
        </article>
      ))}
    </section>
  );
}
