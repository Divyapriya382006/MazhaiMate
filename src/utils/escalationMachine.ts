export type EscalationLevel = "sent" | "waiting" | "level1" | "level2" | "level3" | "acknowledged";
export interface EscalationState { level: EscalationLevel; timeline: string[]; cancelled: boolean }

export function createEscalationState(): EscalationState {
  return { level: "sent", timeline: ["Critical alert sent"], cancelled: false };
}

export function startWaiting(state: EscalationState) {
  if (state.cancelled) return state;
  return { ...state, level: "waiting" as const, timeline: [...state.timeline, "Waiting for acknowledgement"] };
}

export function escalate(state: EscalationState, level: "level1" | "level2" | "level3") {
  if (state.cancelled || state.level === "acknowledged") return state;
  const labels = { level1: "Stronger channel", level2: "ElevenLabs voice to organiser", level3: "Backup contact" };
  return { ...state, level, timeline: [...state.timeline, labels[level]] };
}

export function acknowledge(state: EscalationState) {
  if (state.cancelled) return state;
  return { ...state, level: "acknowledged" as const, timeline: [...state.timeline, "Acknowledged; escalation stopped"], cancelled: true };
}
