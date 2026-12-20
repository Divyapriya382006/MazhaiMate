import { MAZHAIMATE_CONFIG } from "../config/defaults";
import { setActiveSimulatorPreset, useActiveSimulatorPreset } from "../utils/simulation";

type Preset = keyof typeof MAZHAIMATE_CONFIG["simulator"];

const presetLabels: Record<Preset, string> = {
  clear: "Clear",
  wobble: "Wobble",
  thunderstorm: "Thunderstorm",
  heatWave: "Heat wave",
  heavyRain: "Heavy rain",
  forecastFlip: "Forecast flips Go to No-Go",
};

export function WeatherSimulator() {
  const active = useActiveSimulatorPreset();
  const values = active ? MAZHAIMATE_CONFIG.simulator[active] : null;

  return (
    <section className="bg-white border border-slate-200 rounded-xl p-5">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold">Weather simulator</h2>
          <p className="text-sm text-slate-600">Overrides are for demo/testing and are never mixed into live results.</p>
        </div>
        {active && <span className="px-2 py-1 rounded-full bg-amber-100 text-amber-800 text-xs font-semibold">SIMULATED</span>}
      </div>
      <div className="flex flex-wrap gap-2 mt-4">
        {(Object.keys(presetLabels) as Preset[]).map((preset) => (
          <button
            key={preset}
            onClick={() => setActiveSimulatorPreset(preset)}
            className={`px-3 py-2 rounded-lg border text-sm ${active === preset ? "bg-slate-900 text-white border-slate-900" : "border-slate-300"}`}
          >
            {presetLabels[preset]}
          </button>
        ))}
        {active && (
          <button onClick={() => setActiveSimulatorPreset(null)} className="px-3 py-2 rounded-lg border border-slate-300 text-sm">
            Clear override
          </button>
        )}
      </div>
      {values ? (
        <div className="mt-5 grid sm:grid-cols-4 gap-3">
          <div className="p-3 rounded-lg bg-slate-50"><span className="text-xs text-slate-500 block">Active input · SIMULATED</span><strong>{active}</strong></div>
          <div className="p-3 rounded-lg bg-slate-50"><span className="text-xs text-slate-500 block">Rain probability · SIMULATED</span><strong>{values.probability}%</strong></div>
          <div className="p-3 rounded-lg bg-slate-50"><span className="text-xs text-slate-500 block">Wind · SIMULATED</span><strong>{values.windKmh} km/h</strong></div>
          <div className="p-3 rounded-lg bg-slate-50"><span className="text-xs text-slate-500 block">Apparent temperature · SIMULATED</span><strong>{values.apparentTemperatureC} °C</strong></div>
        </div>
      ) : (
        <p className="text-sm text-slate-500 mt-4">No override active. Live or deterministic fallback results remain in use.</p>
      )}
    </section>
  );
}
