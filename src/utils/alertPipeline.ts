import { MAZHAIMATE_CONFIG } from "../config/defaults";
import type { DecisionEngineResult } from "./decisionEngine";
import type { PlannedEvent } from "../types";
import { TtlStore } from "./ttlStore";

export type AlertType = "threshold" | "hazard" | "deadline" | "all-clear";
export interface AlertRecord {
  id: string;
  eventId: string;
  type: AlertType;
  severity: "info" | "warning" | "critical";
  reason: string;
  keyNumbers: { probability: number; alpha: number; hazards: string[] };
  confidence: string;
  countdownSnapshot: string;
  planBs: Array<{ name: string; impactInr: number }>;
  helplineCard: string | null;
  whyFired: string;
  simulated: boolean;
  language: "en" | "ta";
  createdAt: string;
  deliveries: Array<{ channel: string; status: string }>;
  ackStatus: "pending" | "acknowledged" | "expired";
  suppressedDuplicates: number;
}

const STORE_KEY = "mazhaimate_alert_records_v1";
const STATE_KEY = "mazhaimate_alert_previous_state_v1";
export const alertStore = new TtlStore();
let records: AlertRecord[] = [];
let previousState: Record<string, string> = {};
const listeners = new Set<() => void>();

if (typeof localStorage !== "undefined") {
  try {
    records = JSON.parse(localStorage.getItem(STORE_KEY) ?? "[]") as AlertRecord[];
    previousState = JSON.parse(localStorage.getItem(STATE_KEY) ?? "{}") as Record<string, string>;
  } catch {}
}

export function getAlertRecords() { return records; }
export function subscribeAlerts(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
function emit() {
  listeners.forEach((listener) => listener());
  if (typeof localStorage !== "undefined") {
    try { localStorage.setItem(STORE_KEY, JSON.stringify(records)); } catch {}
  }
}

export function getPreviousState(eventId: string) { return previousState[eventId] ?? "GO"; }

async function deliverNtfyAlert(record: AlertRecord) {
  const delivery = record.deliveries.find((item) => item.channel === "ntfy");
  if (!delivery) return;
  delivery.status = "sending";
  emit();

  try {
    const response = await fetch("/api/alerts/ntfy", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        title: `${record.simulated ? "SIMULATED · " : ""}MazhaiMate ${record.type} alert`,
        message: [
          record.reason,
          `Probability ${record.keyNumbers.probability}% · threshold ${Math.round(record.keyNumbers.alpha * 100)}%.`,
          record.keyNumbers.hazards.length ? `Hazards: ${record.keyNumbers.hazards.join(", ")}.` : "",
          record.simulated ? "SIMULATED — not a live weather alert." : "",
        ].filter(Boolean).join(" "),
        priority: record.severity === "critical" ? "5" : record.severity === "warning" ? "4" : "3",
      }),
    });
    const responseText = await response.text();
    let responseData: { error?: string } = {};
    try {
      responseData = JSON.parse(responseText) as { error?: string };
    } catch {
      if (!response.ok) throw new Error(`ntfy endpoint returned HTTP ${response.status} with a non-JSON response.`);
    }
    if (!response.ok) throw new Error(responseData.error || `ntfy endpoint returned HTTP ${response.status}.`);
    delivery.status = "sent";
  } catch (error) {
    delivery.status = `failed: ${error instanceof Error ? error.message : "ntfy delivery failed"}`;
  }
  emit();
}

export function resetAlertPipelineForTests() {
  records = [];
  previousState = {};
  alertStore.clear();
  alertStore.hits = 0;
  alertStore.misses = 0;
  alertStore.suppressedDuplicates = 0;
  emit();
}

function persistState() {
  if (typeof localStorage !== "undefined") {
    try { localStorage.setItem(STATE_KEY, JSON.stringify(previousState)); } catch {}
  }
}

export function processEngineResult(
  event: PlannedEvent,
  engine: DecisionEngineResult,
  simulated = false,
  enabledChannels: string[] = ["in-app"]
) {
  const previous = getPreviousState(event.id);
  const next = engine.verdict;
  let type: AlertType | null = null;
  let why = "";
  let severity: AlertRecord["severity"] = "info";

  if (next === "GO" && previous !== "GO") {
    type = "all-clear";
    why = "Verdict remained below threshold through hysteresis.";
    cancelEventAlerts(event.id);
  } else if (next !== previous && (next === "NO-GO" || next === "WOBBLE")) {
    type = "threshold";
    why = `Verdict changed from ${previous} to ${next}; probability ${engine.probability}% crossed the decision threshold.`;
    severity = next === "NO-GO" ? "critical" : "warning";
  } else if (engine.hazards.length > 0 && previous !== "HAZARD") {
    type = "hazard";
    why = `Hazard onset detected: ${engine.hazards.join(", ")}.`;
    severity = "critical";
  }

  if (!type) return null;
  const stateForKey = type === "all-clear" ? "clear" : next;
  const dedupeKey = `${event.id}:${type}:${stateForKey}`;
  if (alertStore.get(dedupeKey) !== undefined) {
    alertStore.suppressedDuplicates += 1;
    emit();
    return null;
  }
  alertStore.set(dedupeKey, true, MAZHAIMATE_CONFIG.alertDedupTtlMs);

  const severe = severity === "critical";
  const record: AlertRecord = {
    id: `${Date.now()}-${dedupeKey}`,
    eventId: event.id,
    type,
    severity,
    reason: type === "all-clear"
      ? "Conditions recovered; the active risk is below the all-clear threshold."
      : `${next} decision triggered by probability and/or hazard state.`,
    keyNumbers: { probability: engine.probability, alpha: engine.alpha, hazards: engine.hazards },
    confidence: simulated ? "SIMULATED" : engine.confidence,
    countdownSnapshot: "Decision countdown unavailable until Plan B and commitments are configured",
    planBs: (event.planBs ?? []).slice(0, 3).map((plan) => ({ name: plan.name, impactInr: plan.cost })),
    helplineCard: severe ? "Emergency: 112" : null,
    whyFired: why,
    simulated,
    language: event.language ?? "en",
    createdAt: new Date().toISOString(),
    deliveries: enabledChannels.map((channel) => ({ channel, status: "queued" })),
    ackStatus: severe ? "pending" : "acknowledged",
    suppressedDuplicates: alertStore.suppressedDuplicates,
  };
  records = [record, ...records].slice(0, 200);
  previousState[event.id] = engine.hazards.length > 0 ? "HAZARD" : next;
  persistState();
  emit();
  if (enabledChannels.includes("ntfy")) void deliverNtfyAlert(record);
  return record;
}

export function cancelEventAlerts(eventId: string) {
  alertStore.keys().filter((entry) => entry.key.startsWith(`${eventId}:`)).forEach((entry) => {
    alertStore.delete(entry.key);
  });
}

