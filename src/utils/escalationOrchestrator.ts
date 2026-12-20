import { acknowledge, createEscalationState, escalate, startWaiting, type EscalationState } from "./escalationMachine";

export interface EscalationOrchestrator {
  state: EscalationState;
  gotIt(): void;
  cancel(): void;
  stop(): void;
}

export function runEscalationOrchestrator(
  timeoutMs: number,
  levelDelayMs: number,
  onState: (state: EscalationState) => void
): EscalationOrchestrator {
  let state = startWaiting(createEscalationState());
  let timers: Array<ReturnType<typeof setTimeout>> = [];
  onState(state);
  const schedule = (callback: () => void, delay: number) => timers.push(setTimeout(callback, delay));
  schedule(() => {
    if (state.cancelled) return;
    state = escalate(state, "level1");
    onState(state);
  }, timeoutMs);
  schedule(() => {
    if (state.cancelled) return;
    state = escalate(state, "level2");
    onState(state);
  }, timeoutMs + levelDelayMs);
  schedule(() => {
    if (state.cancelled) return;
    state = escalate(state, "level3");
    onState(state);
  }, timeoutMs + levelDelayMs * 2);
  const stopTimers = () => timers.forEach((timer) => clearTimeout(timer));
  return {
    get state() { return state; },
    gotIt() {
      state = acknowledge(state);
      stopTimers();
      onState(state);
    },
    cancel() {
      state = { ...state, cancelled: true };
      stopTimers();
      onState(state);
    },
    stop: stopTimers,
  };
}
