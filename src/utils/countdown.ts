import type { PlannedEvent } from "../types";

export interface DeadlineResult {
  deadlineMs: number;
  item: string;
  refundableNowInr: number;
  lockedInr: number;
  committedInr: number;
}

export function getDecisionDeadline(event: PlannedEvent, nowMs = Date.now(), planLeadTimeHours = 24): DeadlineResult {
  const candidates: Array<{ ms: number; item: string }> = [];
  const eventStart = new Date(event.startDate).getTime();
  if (Number.isFinite(eventStart)) candidates.push({ ms: eventStart - planLeadTimeHours * 3600000, item: `Chosen Plan B lead time (${planLeadTimeHours}h)` });
  for (const commitment of event.commitments ?? []) {
    const ms = new Date(commitment.cancelDeadline).getTime();
    if (Number.isFinite(ms)) candidates.push({ ms, item: commitment.item });
  }
  const earliest = candidates.sort((a, b) => a.ms - b.ms)[0];
  const deadlineMs = earliest?.ms ?? eventStart - planLeadTimeHours * 3600000;
  const commitments = event.commitments ?? [];
  const committedInr = commitments.reduce((sum, item) => sum + item.amount, 0);
  const refundableNowInr = commitments.filter((item) => item.refundable && new Date(item.cancelDeadline).getTime() > nowMs).reduce((sum, item) => sum + item.amount, 0);
  const lockedInr = commitments.filter((item) => new Date(item.cancelDeadline).getTime() <= nowMs).reduce((sum, item) => sum + item.amount, 0);
  return { deadlineMs, item: earliest?.item ?? "Chosen Plan B lead time", refundableNowInr, lockedInr, committedInr };
}
