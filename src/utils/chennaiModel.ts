import type { HourlyForecastPoint } from "../types";

export interface ChennaiModelArtifact {
  trainedAt: string;
  data: { dailyRows: number; hourlyRows: number; dailyHash: string; hourlyHash: string };
  hourly: {
    climatology: Record<string, number>;
    model: {
      weights: number[];
      scaler: { means: number[]; scales: number[] };
    };
    metrics: { brier: number; logLoss: number; auc: number };
    climatologyMetrics: { brier: number; logLoss: number; auc: number };
    brierSkillScore: number;
    historicalBlendWeights: { learned: number; climatology: number };
  };
  daily: { metrics: { brier: number; logLoss: number; auc: number } };
}

export async function loadChennaiModel(): Promise<ChennaiModelArtifact> {
  const response = await fetch("/models/chennai-model.json");
  if (!response.ok) throw new Error(`Could not load trained Chennai model (HTTP ${response.status}).`);
  return (await response.json()) as ChennaiModelArtifact;
}

const sigmoid = (value: number) => 1 / (1 + Math.exp(-Math.max(-30, Math.min(30, value))));

function predictLogistic(model: ChennaiModelArtifact["hourly"]["model"], features: number[]) {
  const standardized = features.map((value, index) =>
    (value - model.scaler.means[index]) / model.scaler.scales[index]
  );
  const withIntercept = [1, ...standardized];
  const score = model.weights.reduce((sum, weight, index) => sum + weight * withIntercept[index], 0);
  return sigmoid(score);
}

export function predictHistoricalProbability(
  artifact: ChennaiModelArtifact,
  point: HourlyForecastPoint,
  hourly: HourlyForecastPoint[],
  index: number
) {
  const date = new Date(`${point.time}:00`);
  const hour = Number.isNaN(date.getTime()) ? 12 : date.getHours();
  const month = Number.isNaN(date.getTime()) ? 6 : date.getMonth();
  const prior = hourly.slice(Math.max(0, index - 24), index);
  const rainPrevious = (count: number) =>
    prior.slice(Math.max(0, prior.length - count)).reduce((sum, item) => sum + item.precipitationMm, 0);
  const features = [
    Math.sin((2 * Math.PI * hour) / 24),
    Math.cos((2 * Math.PI * hour) / 24),
    Math.sin((2 * Math.PI * month) / 12),
    Math.cos((2 * Math.PI * month) / 12),
    point.temperatureC,
    point.humidityPct,
    point.cloudPct ?? 0,
    point.windKmh,
    rainPrevious(1),
    rainPrevious(3),
    rainPrevious(6),
    rainPrevious(24),
  ];
  const learned = predictLogistic(artifact.hourly.model, features);
  const climatology = artifact.hourly.climatology[`${month + 1}-${hour}`] ?? 0.5;
  const weights = artifact.hourly.historicalBlendWeights;
  return learned * weights.learned + climatology * weights.climatology;
}

