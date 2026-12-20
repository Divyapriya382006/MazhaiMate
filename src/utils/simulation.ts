import { useSyncExternalStore } from "react";
import type { HourlyForecastPoint } from "../types";

export type SimulatorPreset = "clear" | "wobble" | "thunderstorm" | "heatWave" | "heavyRain" | "forecastFlip";

export interface SimulatorOverride {
  probability: number;
  windKmh: number;
  apparentTemperatureC: number;
  weatherCode: number;
  cape: number;
}

let activePreset: SimulatorPreset | null = null;
const listeners = new Set<() => void>();

export const simulatorOverrides: Record<SimulatorPreset, SimulatorOverride> = {
  clear: { probability: 5, windKmh: 12, apparentTemperatureC: 29, weatherCode: 0, cape: 0 },
  wobble: { probability: 35, windKmh: 22, apparentTemperatureC: 34, weatherCode: 3, cape: 100 },
  thunderstorm: { probability: 82, windKmh: 48, apparentTemperatureC: 31, weatherCode: 95, cape: 2500 },
  heatWave: { probability: 8, windKmh: 18, apparentTemperatureC: 43, weatherCode: 0, cape: 0 },
  heavyRain: { probability: 92, windKmh: 38, apparentTemperatureC: 30, weatherCode: 65, cape: 500 },
  forecastFlip: { probability: 88, windKmh: 30, apparentTemperatureC: 32, weatherCode: 61, cape: 200 },
};

export function setActiveSimulatorPreset(preset: SimulatorPreset | null) {
  activePreset = preset;
  listeners.forEach((listener) => listener());
}

export function getActiveSimulatorPreset() {
  return activePreset;
}

export function useActiveSimulatorPreset() {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    getActiveSimulatorPreset,
    getActiveSimulatorPreset
  );
}

export function applySimulatorOverride(points: HourlyForecastPoint[], preset: SimulatorPreset | null) {
  if (!preset) return points;
  const override = simulatorOverrides[preset];
  return points.map((point) => ({
    ...point,
    rainProbability: override.probability,
    windKmh: override.windKmh,
    windGustKmh: override.windKmh,
    apparentTemperatureC: override.apparentTemperatureC,
    weatherCode: override.weatherCode,
    cape: override.cape,
  }));
}
