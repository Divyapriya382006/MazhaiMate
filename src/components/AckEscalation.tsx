import { useEffect, useRef, useState } from "react";
import { MAZHAIMATE_CONFIG } from "../config/defaults";
import { useActiveSimulatorPreset } from "../utils/simulation";

export function AckEscalation() {
  const preset = useActiveSimulatorPreset();
  const [remaining, setRemaining] = useState<number>(MAZHAIMATE_CONFIG.ackDemoMs);
  const [acknowledged, setAcknowledged] = useState(false);
  const [timeline, setTimeline] = useState<string[]>(["Critical alert emitted"]);
  const escalated = useRef(false);

  useEffect(() => {
    if (!preset || acknowledged) return;
    setRemaining(MAZHAIMATE_CONFIG.ackDemoMs);
    escalated.current = false;
    setTimeline(["Critical alert emitted"]);
  }, [preset, acknowledged]);

  useEffect(() => {
    if (!preset || acknowledged) return;
    const interval = window.setInterval(() => {
      setRemaining((value) => {
        const next = Math.max(0, value - 1000);
        if (next === 0 && !escalated.current) {
          escalated.current = true;
          setTimeline((items) => [
            ...items,
            "Stronger channel requested",
            "Voice alert requested",
            "Backup contact link available",
          ]);
        }
        return next;
      });
    }, 1000);
    return () => window.clearInterval(interval);
  }, [preset, acknowledged]);

  const acknowledge = () => {
    setAcknowledged(true);
    setTimeline((items) => [...items, "Acknowledged by organiser"]);
  };

  return (
    <section className="bg-white border border-slate-200 rounded-xl p-5">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold">Ack-or-Escalate</h2>
        {preset && <span className="text-xs font-semibold text-amber-800">SIMULATED</span>}
      </div>
      {preset ? (
        <>
          <p className="text-sm text-slate-600 mt-2">Acknowledgement countdown: {Math.ceil(remaining / 1000)}s</p>
          <button onClick={acknowledge} disabled={acknowledged} className="mt-3 px-4 py-2 rounded-lg bg-emerald-700 text-white disabled:opacity-60">
            {acknowledged ? "Got it" : "Got it"}
          </button>
          {remaining === 0 && (
            <div className="mt-3 text-sm">
              <p>Backup WhatsApp/SMS voice handoff:</p>
              <a className="text-blue-700 underline" href="sms:?body=Backup%3A%20MazhaiMate%20critical%20alert%20needs%20your%20attention">SMS backup</a>
              {" · "}
              <a className="text-blue-700 underline" href="https://wa.me/?text=Backup%3A%20MazhaiMate%20critical%20alert%20needs%20your%20attention" target="_blank" rel="noreferrer">WhatsApp backup</a>
            </div>
          )}
          <ol className="mt-4 text-sm list-decimal pl-5">
            {timeline.map((item) => <li key={item}>{item}</li>)}
          </ol>
        </>
      ) : <p className="text-sm text-slate-500 mt-2">Activate a simulator preset to start the demo acknowledgement chain.</p>}
    </section>
  );
}
