import { MAZHAIMATE_CONFIG } from "../config/defaults";
import type { HourlyForecastPoint, PlannedEvent } from "../types";

export interface EngineInput {
  event: PlannedEvent;
  points: HourlyForecastPoint[];
  probabilityOverride?: number;
}

export interface DecisionEngineResult {
  probability: number;
  alpha: number;
  verdict: "GO" | "WOBBLE" | "NO-GO";
  hazards: Array<"thunder" | "heat" | "wind">;
  wettestHour: string | null;
  driestSlots: Array<{ start: string; end: string }>;
  confidence: "Ensemble forecast" | "Live nowcast" | "Climatology only, low confidence";
}

export function runDecisionEngine(input: EngineInput): DecisionEngineResult {
  const cost = input.event.costOfMoving ?? input.event.preventiveCost;
  const loss = input.event.lossIfRainedOut ?? input.event.potentialLoss;
  const alpha = Math.min(
    MAZHAIMATE_CONFIG.regretThresholdMax,
    Math.max(MAZHAIMATE_CONFIG.regretThresholdMin, loss > 0 ? cost / loss : MAZHAIMATE_CONFIG.regretThresholdMin)
  );
  const probability = input.probabilityOverride ?? (
    input.points.length
      ? Math.max(...input.points.map((point) => point.rainProbability))
      : 0
  );
  const hazards: DecisionEngineResult["hazards"] = [];
  if (input.points.some((point) =>
    (point.weatherCode >= 95 && point.weatherCode <= 99) ||
    (point.cape ?? 0) >= MAZHAIMATE_CONFIG.thunderCapeThreshold
  )) hazards.push("thunder");
  if (input.points.some((point) =>
    (point.apparentTemperatureC ?? 0) >= MAZHAIMATE_CONFIG.heatCautionC
  )) hazards.push("heat");
  if (input.points.some((point) =>
    (point.windGustKmh ?? point.windKmh) >= MAZHAIMATE_CONFIG.windCautionKmh
  )) hazards.push("wind");

  let verdict: DecisionEngineResult["verdict"] = "GO";
  const thresholdPct = alpha * 100;
  if (probability >= thresholdPct || hazards.length > 0) verdict = "NO-GO";
  else if (probability >= thresholdPct - MAZHAIMATE_CONFIG.wobbleMargin * 100) verdict = "WOBBLE";

  const wettest = input.points.length
    ? [...input.points].sort((a, b) => b.rainProbability - a.rainProbability)[0]
    : null;
  const driestSlots: Array<{ start: string; end: string; score: number }> = [];
  for (let index = 0; index <= Math.max(0, input.points.length - 3); index += 1) {
    const slice = input.points.slice(index, index + 3);
    if (slice.length === 3) {
      const score = slice.reduce((sum, point) => sum + point.rainProbability, 0);
      driestSlots.push({ start: slice[0].time, end: slice[2].time, score });
    }
  }
  driestSlots.sort((a, b) => a.score - b.score);

  return {
    probability,
    alpha,
    verdict,
    hazards,
    wettestHour: wettest?.time ?? null,
    driestSlots: driestSlots.slice(0, 3).map(({ start, end }) => ({ start, end })),
    confidence: "Live nowcast",
  };
}
