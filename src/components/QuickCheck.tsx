import { useEffect, useMemo, useState } from "react";
import type { EventLocation, PlannedEvent } from "../types";
import { fetchEnsembleProbability, fetchEventForecast, searchLocations, toLocalInputValue } from "../utils/weather";
import { MAZHAIMATE_CONFIG } from "../config/defaults";
import { applySimulatorOverride, simulatorOverrides, useActiveSimulatorPreset } from "../utils/simulation";
import { runDecisionEngine } from "../utils/decisionEngine";

interface QuickCheckProps {
  onOpenEvent: () => void;
  onSaveEvent: (event: PlannedEvent) => void;
  onOpenFeature: (feature: string) => void;
}

const eventTypes = ["Sports", "Stage/Cultural", "Tech fest", "Run/Walk", "Outdoor screening", "Other"];

interface Climatology {
  trainedAt: string;
  datasetHash: string;
  monthHourWetProbability: Record<string, number>;
  dailyRows: number;
  hourlyRows: number;
  wetDayFrequency: number;
  monsoonShare: number;
}

function presetWindow(preset: "Tomorrow" | "Weekend" | "Next 7 days") {
  const start = new Date();
  if (preset === "Tomorrow") start.setDate(start.getDate() + 1);
  if (preset === "Weekend") start.setDate(start.getDate() + ((MAZHAIMATE_CONFIG.quickCheckWeekendDay - start.getDay() + 7) % 7 || 7));
  if (preset === "Next 7 days") start.setDate(start.getDate() + 7);
  start.setHours(MAZHAIMATE_CONFIG.quickCheckStartHour, 0, 0, 0);
  const end = new Date(start);
  end.setHours(end.getHours() + MAZHAIMATE_CONFIG.quickCheckEventDurationHours);
  return { start: toLocalInputValue(start), end: toLocalInputValue(end) };
}

export function QuickCheck({ onOpenEvent, onSaveEvent, onOpenFeature }: QuickCheckProps) {
  const [eventType, setEventType] = useState("Sports");
  const [place, setPlace] = useState<string>(MAZHAIMATE_CONFIG.defaultCity);
  const [resolvedLocation, setResolvedLocation] = useState<EventLocation | null>(null);
  const [preset, setPreset] = useState<"Tomorrow" | "Weekend" | "Next 7 days">("Tomorrow");
  const [windowValue, setWindowValue] = useState(() => presetWindow("Tomorrow"));
  const [headcount, setHeadcount] = useState<number>(MAZHAIMATE_CONFIG.quickCheckDefaultHeadcount);
  const [costLevel, setCostLevel] = useState<"low" | "medium" | "high">("medium");
  const [forecast, setForecast] = useState<Awaited<ReturnType<typeof fetchEventForecast>> | null>(null);
  const [ensemble, setEnsemble] = useState<Awaited<ReturnType<typeof fetchEnsembleProbability>> | null>(null);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState("");
  const [eventSaved, setEventSaved] = useState(false);
  const [climatology, setClimatology] = useState<Climatology | null>(null);
  const activePreset = useActiveSimulatorPreset();

  useEffect(() => {
    fetch("/data/chennai-climatology.json")
      .then((response) => (response.ok ? response.json() : Promise.reject(new Error("Bundled climatology unavailable"))))
      .then((data) => setClimatology(data as Climatology))
      .catch((error) => setNotice(error instanceof Error ? error.message : "Bundled climatology unavailable"));
  }, []);

  useEffect(() => {
    let cancelled = false;
    if (/^-?\d+(\.\d+)?,\s*-?\d+(\.\d+)?$/.test(place.trim())) return;
    setResolvedLocation(null);
    if (place.trim().length < 2) return;
    setLoading(true);
    setNotice("");
    const timer = window.setTimeout(() => {
      searchLocations(place).then((locations) => {
        if (!cancelled) {
          setResolvedLocation(locations[0] ?? null);
          if (!locations[0]) setNotice("No matching place found. Enter another place name.");
          setLoading(false);
        }
      }).catch((error) => {
        if (!cancelled) {
          setResolvedLocation(null);
          setNotice(error instanceof Error ? error.message : "Could not resolve location.");
          setLoading(false);
        }
      });
    }, 350);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [place]);

  const event = useMemo<PlannedEvent>(() => {
    const cost = MAZHAIMATE_CONFIG.quickCheckRiskLevels[costLevel].movingCost;
    const loss = MAZHAIMATE_CONFIG.quickCheckRiskLevels[costLevel].rainOutLoss;
    return {
      id: "quick-check",
      title: `${eventType} quick check`,
      category: eventType,
      location: resolvedLocation ?? { name: place, latitude: Number.NaN, longitude: Number.NaN, timezone: "" },
      startDate: windowValue.start,
      endDate: windowValue.end,
      guestCount: headcount,
      preventiveCost: cost,
      potentialLoss: loss,
      decisionLeadHours: MAZHAIMATE_CONFIG.quickCheckDecisionLeadHours,
      backupPlan: MAZHAIMATE_CONFIG.planBDescription,
      notes: "Created in Quick Check",
      rainTolerance: eventType === "Stage/Cultural" || eventType === "Tech fest" ? "light" : "moderate",
      costOfMoving: cost,
      lossIfRainedOut: loss,
    };
  }, [costLevel, eventType, headcount, place, resolvedLocation, windowValue]);

  useEffect(() => {
    let cancelled = false;
    if (!resolvedLocation) {
      setLoading(true);
      return () => { cancelled = true; };
    }
    setLoading(true);
    setNotice("");
    const timer = window.setTimeout(async () => {
      try {
        const [live, ensembleResult] = await Promise.all([
          fetchEventForecast(event),
          fetchEnsembleProbability(event, event.rainTolerance ?? "moderate"),
        ]);
        if (!cancelled) {
          setForecast(live);
          setEnsemble(ensembleResult);
        }
      } catch (error) {
        if (!cancelled) setNotice(error instanceof Error ? error.message : "Weather request failed.");
      } finally {
        if (!cancelled) setLoading(false);
      }
    }, 200);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [event, resolvedLocation]);

  const enginePoints = useMemo(
    () => applySimulatorOverride(forecast?.windowPoints ?? [], activePreset),
    [forecast, activePreset]
  );
  const engine = useMemo(
    () => runDecisionEngine({
      event,
      points: enginePoints,
      probabilityOverride: activePreset
        ? simulatorOverrides[activePreset].probability
        : ensemble?.used ? ensemble.probability : undefined,
    }),
    [event, enginePoints, activePreset, ensemble]
  );
  const alpha = engine.alpha;
  const probability = engine.probability;
  const verdict = engine.verdict;
  const windowStart = new Date(windowValue.start);
  const climatologyPercent = climatology
    ? Math.round((climatology.monthHourWetProbability[`${windowStart.getMonth() + 1}-${windowStart.getHours()}`] ?? 0) * 100)
    : null;
  const heatPoints = enginePoints;
  const driestPoint = heatPoints.length
    ? [...heatPoints].sort((a, b) => a.rainProbability - b.rainProbability).slice(0, 3)
    : [];
  const worstPoint = heatPoints.length
    ? [...heatPoints].sort((a, b) => b.rainProbability - a.rainProbability)[0]
    : null;
  const hazards = heatPoints.filter((point) =>
    (point.apparentTemperatureC ?? 0) >= MAZHAIMATE_CONFIG.heatCautionC ||
    (point.windGustKmh ?? 0) >= MAZHAIMATE_CONFIG.windCautionKmh ||
    (point.cape ?? 0) > 0 ||
    (point.weatherCode >= 95 && point.weatherCode <= 99)
  );
  const deadlineMs = Math.max(0, new Date(windowValue.start).getTime() - 24 * 3600000);
  const deadlineRemaining = deadlineMs - Date.now();

  const useLocation = () => {
    if (!navigator.geolocation) {
      setNotice("Browser location is unavailable. Chennai is used.");
      return;
    }
    navigator.geolocation.getCurrentPosition(
      async (position) => {
        const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone;
        const location = {
          name: `${position.coords.latitude.toFixed(4)}, ${position.coords.longitude.toFixed(4)}`,
          latitude: position.coords.latitude,
          longitude: position.coords.longitude,
          timezone,
        };
        setPlace(location.name);
        setResolvedLocation(location);
        setNotice("Using browser location.");
      },
      () => setNotice("Location permission was not granted. Chennai is used.")
    );
  };

  const choosePreset = (next: "Tomorrow" | "Weekend" | "Next 7 days") => {
    setPreset(next);
    setWindowValue(presetWindow(next));
  };

  const copyMessage = async () => {
    const message = `${event.title}: ${verdict}. Rain risk ${probability}%. Cheapest current Plan B: ${event.backupPlan}.`;
    await navigator.clipboard?.writeText(message);
    if (!eventSaved && resolvedLocation) {
      onSaveEvent(event);
      setEventSaved(true);
    }
  };

  const enableAlert = async () => {
    if (!("Notification" in window)) return;
    await Notification.requestPermission();
    if (!eventSaved && resolvedLocation) {
      onSaveEvent(event);
      setEventSaved(true);
    }
  };

  const saveAndOpen = () => {
    if (!resolvedLocation) {
      setNotice("Resolve a place before saving the event.");
      return;
    }
    if (!eventSaved) {
      onSaveEvent(event);
      setEventSaved(true);
    } else {
      onOpenEvent();
    }
  };

  return (
    <div className="grid xl:grid-cols-[minmax(0,1fr)_280px] gap-5">
      <div className="flex flex-col gap-5">
        <section className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="flex items-center justify-between gap-3">
            <div>
              <p className="text-xs font-semibold text-blue-700">QUICK CHECK · FIRST-OPEN TASK</p>
              <h1 className="text-2xl font-semibold mt-1">Check my event and get the decision</h1>
            </div>
            <span className="text-xs text-slate-500">No sign-up</span>
          </div>
          <div className="mt-5">
            <p className="text-sm font-medium mb-2">What?</p>
            <div className="flex flex-wrap gap-2">
              {eventTypes.map((type) => (
                <button key={type} onClick={() => setEventType(type)} className={`px-3 py-2 rounded-lg border text-sm ${eventType === type ? "bg-slate-900 text-white border-slate-900" : "bg-white border-slate-300"}`}>{type}</button>
              ))}
            </div>
          </div>
          <div className="grid md:grid-cols-2 gap-4 mt-5">
            <label className="text-sm">Where?
              <div className="flex gap-2 mt-1">
                <input value={place} onChange={(event) => setPlace(event.target.value)} className="w-full border border-slate-300 rounded-lg px-3 py-2" />
                <button onClick={useLocation} className="px-3 border rounded-lg text-xs whitespace-nowrap">Use my location</button>
              </div>
            </label>
            <label className="text-sm">How many? (optional)
              <input type="number" min="0" value={headcount} onChange={(event) => setHeadcount(Number(event.target.value) || 0)} className="mt-1 w-full border border-slate-300 rounded-lg px-3 py-2" />
            </label>
          </div>
          <div className="mt-5">
            <p className="text-sm font-medium mb-2">When?</p>
            <div className="flex flex-wrap gap-2">
              {(["Tomorrow", "Weekend", "Next 7 days"] as const).map((item) => (
                <button key={item} onClick={() => choosePreset(item)} className={`px-3 py-2 rounded-lg border text-sm ${preset === item ? "bg-blue-50 border-blue-400 text-blue-800" : "border-slate-300"}`}>{item}</button>
              ))}
            </div>
            <div className="grid sm:grid-cols-2 gap-3 mt-3">
              <input type="datetime-local" value={windowValue.start} onChange={(event) => setWindowValue((value) => ({ ...value, start: event.target.value }))} className="border border-slate-300 rounded-lg px-3 py-2" />
              <input type="datetime-local" value={windowValue.end} onChange={(event) => setWindowValue((value) => ({ ...value, end: event.target.value }))} className="border border-slate-300 rounded-lg px-3 py-2" />
            </div>
          </div>
          {notice && <p className="text-sm text-amber-700 mt-4">{notice}</p>}
        </section>

        <section className="rounded-xl border border-slate-200 bg-slate-950 text-white p-6">
          {loading ? <p>Resolving the place and loading live weather…</p> : !resolvedLocation ? (
            <p className="text-amber-300">{notice || "Enter a place name to load its live weather."}</p>
          ) : (
            <>
              <div className="flex items-start justify-between gap-4">
                <div>
                  <p className="text-xs text-slate-300">
                    Verdict · {activePreset ? "SIMULATED" : ensemble?.used ? "Ensemble forecast" : "Live nowcast / deterministic fallback"}
                  </p>
                  <p className="text-4xl font-semibold mt-2">{verdict}</p>
                  <p className="text-sm text-slate-300 mt-2">{probability}% harmful-rain probability; regret threshold {Math.round(alpha * 100)}%.</p>
                </div>
                <div className="w-24 h-24 rounded-full border-8 border-blue-400 flex items-center justify-center text-xl font-semibold">{probability}%</div>
              </div>
              <p className="text-sm mt-4">Cheapest Plan B: {event.backupPlan} · ASSUMPTION impact ₹{event.preventiveCost.toLocaleString("en-IN")}.</p>
              <p className="text-xs text-slate-400 mt-2">{ensemble?.sourceNote ?? "Open-Meteo live forecast"} · fetched {ensemble?.fetchedAt ? new Date(ensemble.fetchedAt).toLocaleTimeString("en-IN") : "now"}</p>
              {ensemble && !ensemble.used && <p className="text-xs text-amber-300 mt-2">Ensemble unavailable; deterministic forecast is used as fallback.</p>}
              {!forecast && <p className="text-sm text-amber-300 mt-3">Live forecast unavailable. Bundled Chennai historical results remain available; no upload is required.</p>}
              {climatologyPercent !== null && (
                <p className="text-sm text-blue-200 mt-3">
                  In Chennai history since 2010, this time of year and hour was wet {climatologyPercent}% of the time.
                  <span className="ml-2 text-xs">LEARNED · dataset v{climatology?.datasetHash}, trained {climatology ? new Date(climatology.trainedAt).toLocaleDateString("en-IN") : ""}</span>
                </p>
              )}
            </>
          )}
        </section>

        <section className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-lg font-semibold">Hourly risk · source and fetch time</h2>
            <span className="text-xs text-slate-500">{activePreset ? "SIMULATED" : "LIVE-API"} · {ensemble?.fetchedAt ? new Date(ensemble.fetchedAt).toLocaleTimeString("en-IN") : "not fetched"}</span>
          </div>
          {heatPoints.length ? (
            <>
              <div className="grid gap-1 mt-4" style={{ gridTemplateColumns: `repeat(${heatPoints.length}, minmax(8px, 1fr))` }}>
                {heatPoints.map((point) => (
                  <div
                    key={point.time}
                    title={`${point.time}: ${point.rainProbability}% rain; ${point.precipitationMm} mm; ${activePreset ? "SIMULATED" : "LIVE-API"}`}
                    className={`h-10 rounded ${point.rainProbability >= alpha * 100 ? "bg-red-400" : point.rainProbability >= (alpha * 100 - MAZHAIMATE_CONFIG.wobbleMargin * 100) ? "bg-amber-300" : "bg-emerald-300"}`}
                  />
                ))}
              </div>
              <div className="grid sm:grid-cols-3 gap-3 mt-4 text-sm">
                <p><strong>Worst hour:</strong> {worstPoint?.time ?? "—"} <span className="text-xs">{activePreset ? "SIMULATED" : "LIVE-API"}</span></p>
                <p><strong>Driest 3-hour slot:</strong> {driestPoint.map((point) => point.time.slice(11, 16)).join(", ") || "—"} <span className="text-xs">{activePreset ? "SIMULATED" : "LIVE-API"}</span></p>
                <p><strong>Hazard points:</strong> {hazards.length} <span className="text-xs">{activePreset ? "SIMULATED" : "LIVE-API"}</span></p>
              </div>
            </>
          ) : <p className="text-sm text-slate-500 mt-3">Hourly heat-strip appears when live forecast points are available.</p>}
        </section>

        <section className="bg-white border border-slate-200 rounded-xl p-5">
          <h2 className="text-lg font-semibold">Decide</h2>
          <p className="text-sm text-slate-600 mt-1">How bad is a rain-out?</p>
          <div className="flex gap-2 mt-3">
            {(["low", "medium", "high"] as const).map((level) => (
              <button key={level} onClick={() => setCostLevel(level)} className={`px-3 py-2 border rounded-lg text-sm ${costLevel === level ? "bg-blue-50 border-blue-400" : "border-slate-300"}`}>{level}</button>
            ))}
          </div>
          <div className="flex flex-wrap gap-2 mt-5">
            <button onClick={copyMessage} className="px-4 py-2 rounded-lg bg-blue-700 text-white">Copy message</button>
            <button onClick={enableAlert} className="px-4 py-2 rounded-lg border border-slate-300">Alert me</button>
            <button onClick={saveAndOpen} className="px-4 py-2 rounded-lg border border-slate-300">{eventSaved ? "Open full event" : "Save event"}</button>
          </div>
          <div className="grid sm:grid-cols-3 gap-3 mt-5 text-sm">
            <p><strong>Decision countdown:</strong> {deadlineRemaining > 0 ? `${Math.floor(deadlineRemaining / 3600000)}h ${Math.floor((deadlineRemaining % 3600000) / 60000)}m` : "deadline passed"} <span className="text-xs">USER / ASSUMPTION</span></p>
            <p><strong>Committed:</strong> ₹{event.preventiveCost.toLocaleString("en-IN")} <span className="text-xs">ASSUMPTION</span></p>
            <p><strong>Refundable / locked:</strong> ₹0 / ₹{event.preventiveCost.toLocaleString("en-IN")} <span className="text-xs">ASSUMPTION</span></p>
          </div>
          <details className="mt-5">
            <summary className="cursor-pointer font-medium">Explain this verdict</summary>
            <p className="text-sm text-slate-600 mt-2">
              Harmful rain probability P is {probability}%. Regret threshold α = clamp(cost of moving / loss if rained out, 0.05–0.95)
              = clamp(₹{event.preventiveCost.toLocaleString("en-IN")} / ₹{event.potentialLoss.toLocaleString("en-IN")}, 0.05–0.95) = {alpha.toFixed(2)}.
              GO if P &lt; α − margin, WOBBLE within the margin, otherwise NO-GO. Sources: P LIVE-API/LEARNED fallback; C/L USER or ASSUMPTION.
            </p>
          </details>
        </section>
      </div>

      <aside className="xl:sticky xl:top-20 h-fit bg-white border border-slate-200 rounded-xl p-4">
        <h2 className="font-semibold">Feature launcher</h2>
        <p className="text-xs text-slate-500 mt-1">Every capability, 2 taps away</p>
        <div className="mt-3 flex flex-col">
          {["Timeline", "Ripple Plan", "Map", "Messages", "Alerts", "Live Day", "Receipt", "Planner", "Chennai Insights", "Copilot", "Helplines"].map((feature) => (
            <button key={feature} onClick={() => onOpenFeature(feature)} className="text-left px-2 py-2.5 border-b border-slate-100 hover:bg-slate-50 text-sm">{feature}</button>
          ))}
        </div>
      </aside>
    </div>
  );
}
