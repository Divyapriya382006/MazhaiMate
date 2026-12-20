import { useEffect, useMemo, useState } from "react";
import { MAZHAIMATE_CONFIG } from "../config/defaults";
import { runDecisionEngine } from "../utils/decisionEngine";
import { applySimulatorOverride, simulatorOverrides, useActiveSimulatorPreset } from "../utils/simulation";
import type { ForecastResult, PlannedEvent } from "../types";
import { processEngineResult } from "../utils/alertPipeline";

interface AlertMonitorProps {
  event: PlannedEvent;
  forecast: ForecastResult | null;
}

export function AlertMonitor({ event, forecast }: AlertMonitorProps) {
  const preset = useActiveSimulatorPreset();
  const [alertCount, setAlertCount] = useState(0);
  const [message, setMessage] = useState("Monitoring active.");

  const result = useMemo(() => {
    const points = applySimulatorOverride(forecast?.windowPoints ?? [], preset);
    return runDecisionEngine({
      event,
      points,
      probabilityOverride: preset ? simulatorOverrides[preset].probability : undefined,
    });
  }, [event, forecast, preset]);

  useEffect(() => {
    if (!event.id || (!preset && !forecast?.windowPoints.length)) return;
    const interval = window.setInterval(() => {
      const record = processEngineResult(event, result, preset !== null, ["in-app", "push", "ntfy"]);
      if (record) {
        setAlertCount((count) => count + 1);
        setMessage(record.type === "all-clear" ? "All-clear: conditions recovered." : `${record.type} alert emitted.`);
      }
    }, MAZHAIMATE_CONFIG.alertPollDemoMs);
    return () => window.clearInterval(interval);
  }, [result, preset, event, forecast]);

  return (
    <section className="bg-white border border-slate-200 rounded-xl p-5">
      <h2 className="text-lg font-semibold">Monitoring loop · SIMULATED where active</h2>
      <p className="text-sm text-slate-600">Event: {event.title || "Unsaved event"} · {preset ? "SIMULATED" : "LIVE"} · interval {MAZHAIMATE_CONFIG.alertPollDemoMs / 1000}s · state {result.verdict}</p>
      <p className="text-sm mt-3">{message}</p>
      <p className="text-xs text-slate-500 mt-2">State-change alerts emitted: {alertCount}</p>
    </section>
  );
}
