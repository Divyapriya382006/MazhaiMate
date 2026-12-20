import { useCallback, useEffect, useMemo, useState } from "react";
import { Plus } from "lucide-react";
import type { ForecastResult, LanguageMode, PlannedEvent } from "./types";
import {
  evaluateRisk,
  fetchEventForecast,
  getDecisionCutoffMs,
  toLocalInputValue,
} from "./utils/weather";
import {
  formatCountdownParts,
  formatINR,
  formatShortDateTime,
} from "./utils/messages";
import { EventEditorPanel } from "./components/EventEditorPanel";
import { RiskTimeline } from "./components/RiskTimeline";
import { MessagesPanel } from "./components/MessagesPanel";
import { CopilotPanel } from "./components/CopilotPanel";
import {
  loadChennaiModel,
  predictHistoricalProbability,
  type ChennaiModelArtifact,
} from "./utils/chennaiModel";
import { ProductScreens, type ProductScreen } from "./components/ProductScreens";
import { QuickCheck } from "./components/QuickCheck";

const STORAGE_EVENTS_KEY = "mazhaimate_events_v1";
const STORAGE_LANG_KEY = "mazhaimate_lang_v1";

function loadInitialEvents(): PlannedEvent[] {
  try {
    const raw = window.localStorage.getItem(STORAGE_EVENTS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as PlannedEvent[];
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((event) => !["evt-reception", "evt-cultural"].includes(event.id));
  } catch {
    return [];
  }
}

function createBlankEvent(): PlannedEvent {
  const start = new Date();
  start.setDate(start.getDate() + 1);
  start.setHours(16, 0, 0, 0);
  const end = new Date(start);
  end.setHours(end.getHours() + 1);
  return {
    id: "",
    title: "",
    category: "",
    location: { name: "", latitude: Number.NaN, longitude: Number.NaN, timezone: "" },
    startDate: toLocalInputValue(start),
    endDate: toLocalInputValue(end),
    guestCount: 0,
    preventiveCost: 0,
    potentialLoss: 0,
    decisionLeadHours: 0,
    backupPlan: "",
    notes: "",
  };
}

function loadInitialLanguage(): LanguageMode {
  try {
    const raw = window.localStorage.getItem(STORAGE_LANG_KEY);
    if (raw === "en" || raw === "ta" || raw === "both") return raw;
    return "both";
  } catch {
    return "both";
  }
}

export default function App() {
  const [events, setEvents] = useState<PlannedEvent[]>(() => loadInitialEvents());
  const [activeId, setActiveId] = useState<string>(() => loadInitialEvents()[0]?.id ?? "");
  const [language, setLanguage] = useState<LanguageMode>(() => loadInitialLanguage());
  const [forecast, setForecast] = useState<ForecastResult | null>(null);
  const [forecastLoading, setForecastLoading] = useState(false);
  const [forecastError, setForecastError] = useState<string | null>(null);
  const [refreshTick, setRefreshTick] = useState(0);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [chennaiModel, setChennaiModel] = useState<ChennaiModelArtifact | null>(null);
  const [modelError, setModelError] = useState<string | null>(null);
  const [screen, setScreen] = useState<ProductScreen>("Quick");

  useEffect(() => {
    let cancelled = false;
    loadChennaiModel()
      .then((model) => {
        if (!cancelled) setChennaiModel(model);
      })
      .catch((error) => {
        if (!cancelled) setModelError(error instanceof Error ? error.message : "Could not load Chennai model.");
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const activeEvent = useMemo(() => {
    return events.find((e) => e.id === activeId) ?? events[0] ?? createBlankEvent();
  }, [events, activeId]);

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_EVENTS_KEY, JSON.stringify(events));
    } catch {
      // Ignore storage quota errors
    }
  }, [events]);

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_LANG_KEY, language);
    } catch {
      // Ignore storage errors
    }
  }, [language]);

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  // Fetch live Open-Meteo data when location or date window changes
  const fetchKey = `${activeEvent.location.latitude}|${activeEvent.location.longitude}|${activeEvent.location.timezone}|${activeEvent.startDate}|${activeEvent.endDate}|${refreshTick}`;

  useEffect(() => {
    if (!activeEvent.location.name || !Number.isFinite(activeEvent.location.latitude) || !Number.isFinite(activeEvent.location.longitude)) {
      setForecast(null);
      setForecastLoading(false);
      return;
    }
    let cancelled = false;
    const timer = window.setTimeout(async () => {
      setForecastLoading(true);
      setForecastError(null);
      try {
        const result = await fetchEventForecast(activeEvent);
        if (!cancelled) {
          setForecast(result);
        }
      } catch (err) {
        if (!cancelled) {
          setForecastError(
            err instanceof Error ? err.message : "Could not reach Open-Meteo."
          );
        }
      } finally {
        if (!cancelled) {
          setForecastLoading(false);
        }
      }
    }, 180);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fetchKey]);

  const blendedForecast = useMemo(() => {
    if (!forecast) return null;
    const blend = (points: typeof forecast.hourly) =>
      points.map((point, index) => {
        if (!chennaiModel) return point;
        const historical = predictHistoricalProbability(chennaiModel, point, points, index);
        const now = Date.now();
        const leadHours = Math.max(0, (point.timestamp - now) / 3600_000);
        const liveWeight = leadHours <= 72 ? 0.65 : leadHours <= 240 ? 0.5 : 0.35;
        return { ...point, rainProbability: Number((point.rainProbability / 100 * liveWeight + historical * (1 - liveWeight) * 100).toFixed(1)) };
      });

    const hourly = blend(forecast.hourly);
    const windowTimestamps = new Set(forecast.windowPoints.map((point) => point.timestamp));
    const extendedTimestamps = new Set(forecast.extendedPoints.map((point) => point.timestamp));
    return {
      ...forecast,
      hourly,
      windowPoints: hourly.filter((point) => windowTimestamps.has(point.timestamp)),
      extendedPoints: hourly.filter((point) => extendedTimestamps.has(point.timestamp)),
    };
  }, [forecast, chennaiModel]);

  const risk = useMemo(() => evaluateRisk(activeEvent, blendedForecast), [activeEvent, blendedForecast]);

  const cutoffMs = useMemo(() => getDecisionCutoffMs(activeEvent), [activeEvent]);
  const countdown = useMemo(
    () => formatCountdownParts(cutoffMs - nowMs),
    [cutoffMs, nowMs]
  );

  const handleUpdateEvent = useCallback((next: PlannedEvent) => {
    setEvents((prev) => prev.map((e) => (e.id === next.id ? next : e)));
  }, []);

  const handleCreateEvent = () => setScreen("Quick");

  const handleSaveQuickEvent = (draft: PlannedEvent) => {
    const saved: PlannedEvent = { ...draft, id: `evt-${Date.now()}` };
    setEvents((previous) => [saved, ...previous]);
    setActiveId(saved.id);
    setScreen("Event");
  };

  const handleDeleteEvent = () => {
    if (events.length <= 1) return;
    const remaining = events.filter((e) => e.id !== activeEvent.id);
    setEvents(remaining);
    setActiveId(remaining[0].id);
  };

  const handleApplyBackupSlot = (startTime: string, endTime: string) => {
    handleUpdateEvent({
      ...activeEvent,
      startDate: startTime.slice(0, 16),
      endDate: endTime.slice(0, 16),
    });
  };

  const verdictSurface =
    risk.recommendation === "action"
      ? "bg-red-50 border-red-200 text-red-900"
      : risk.recommendation === "watch"
        ? "bg-amber-50 border-amber-200 text-amber-950"
        : "bg-emerald-50 border-emerald-200 text-emerald-950";

  const verdictTagColor =
    risk.recommendation === "action"
      ? "text-red-700"
      : risk.recommendation === "watch"
        ? "text-amber-700"
        : "text-emerald-700";

  const verdictTagLabel =
    risk.recommendation === "action"
      ? "Action required"
      : risk.recommendation === "watch"
        ? "Watch closely"
        : "Low rain risk";

  return (
    <div className="min-h-screen bg-[#F5F7FA] text-[#0F172A] flex flex-col">
      {/* Top Bar Contract: exactly 3 zones separated by gap-8 */}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-sm border-b border-slate-200">
        <div className="max-w-[1360px] mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-8">
          <a
            href="#top"
            className="text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0"
            style={{ fontFamily: "var(--font-display)" }}
          >
            MazhaiMate
          </a>

          <nav className="hidden lg:flex items-center gap-1 text-xs font-medium text-slate-600 overflow-x-auto">
            {(["Quick", "Home", "Event", "Events", "Planner", "Weather Insights", "Alerts", "Helplines"] as ProductScreen[]).map((item) => (
              <button
                key={item}
                type="button"
                onClick={() => setScreen(item)}
                className={`px-2 py-2 rounded-md whitespace-nowrap ${screen === item ? "bg-slate-900 text-white" : "hover:text-slate-900"}`}
              >
                {item}
              </button>
            ))}
          </nav>

          <select
            value={screen}
            onChange={(event) => setScreen(event.target.value as ProductScreen)}
            className="lg:hidden max-w-28 border border-slate-300 rounded-lg px-2 py-2 text-xs"
            aria-label="Navigate"
          >
            {(["Quick", "Home", "Event", "Events", "Planner", "Weather Insights", "Alerts", "Helplines"] as ProductScreen[]).map((item) => (
              <option key={item} value={item}>{item}</option>
            ))}
          </select>

          <button
            type="button"
            onClick={handleCreateEvent}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            New Event
          </button>
        </div>
      </header>

      <main
        id="top"
        className="flex-1 max-w-[1360px] w-full mx-auto px-4 sm:px-6 lg:px-8 py-8 flex flex-col gap-6"
      >
        {screen === "Quick" || (screen === "Event" && events.length === 0) ? (
          <QuickCheck
            onOpenEvent={() => setScreen(events.length ? "Event" : "Quick")}
            onSaveEvent={handleSaveQuickEvent}
            onOpenFeature={(feature) => {
              const mapping: Record<string, ProductScreen> = {
                Timeline: "Event",
                "Ripple Plan": "Planner",
                Map: "Planner",
                Messages: "Event",
                Alerts: "Alerts",
                "Live Day": "Event",
                Receipt: "Events",
                Planner: "Planner",
                Copilot: "Event",
                Helplines: "Helplines",
              };
              setScreen(mapping[feature] ?? "Event");
            }}
          />
        ) : screen !== "Event" ? (
          <ProductScreens
            screen={screen}
            events={events}
            activeEvent={activeEvent}
            forecast={blendedForecast}
            onSelectEvent={setActiveId}
            onOpenEvent={() => setScreen("Event")}
            onCreateEvent={handleCreateEvent}
          />
        ) : (
          <>
        {/* Workspace Toolbar: Saved events switcher + Language selector */}
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
          <div className="flex items-center gap-2 overflow-x-auto pb-1 md:pb-0">
            {events.map((evt) => {
              const selected = evt.id === activeEvent.id;
              return (
                <button
                  key={evt.id}
                  type="button"
                  onClick={() => setActiveId(evt.id)}
                  className={`px-3.5 py-2 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer max-w-[240px] truncate ${
                    selected
                      ? "bg-slate-900 text-white border-slate-900"
                      : "bg-white text-slate-700 border-slate-200 hover:border-slate-300 hover:text-slate-900"
                  }`}
                >
                  {evt.title}
                </button>
              );
            })}
          </div>

          <div
            className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg self-start md:self-auto shrink-0"
            role="group"
            aria-label="Message and forecast language"
          >
            {(
              [
                { id: "en", label: "English" },
                { id: "ta", label: "தமிழ்" },
                { id: "both", label: "Both" },
              ] as Array<{ id: LanguageMode; label: string }>
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setLanguage(opt.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  language === opt.id
                    ? "bg-white text-slate-900 shadow-xs"
                    : "text-slate-600 hover:text-slate-900"
                } ${opt.id === "ta" ? "font-tamil" : ""}`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
          {chennaiModel ? (
            <span className="px-2.5 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-800">
              Dataset-trained · hourly rows {chennaiModel.data.hourlyRows.toLocaleString("en-IN")} · v{chennaiModel.data.hourlyHash}
            </span>
          ) : (
            <span className="px-2.5 py-1 rounded-full bg-amber-50 border border-amber-200 text-amber-800">
              {modelError ?? "Loading trained Chennai model"}
            </span>
          )}
          {chennaiModel && (
            <span className="px-2.5 py-1 rounded-full bg-white border border-slate-200">
              Test Brier {chennaiModel.hourly.metrics.brier} · AUC {chennaiModel.hourly.metrics.auc}
            </span>
          )}
        </div>

        {/* Hero Summary & Dominant Decision Verdict */}
        <section className="flex flex-col gap-5">
          <div className="flex flex-col lg:flex-row lg:items-end lg:justify-between gap-4">
            <div className="max-w-3xl">
              <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 mb-2">
                <span>{activeEvent.category}</span>
                <span aria-hidden="true">·</span>
                <span>
                  {activeEvent.location.name}
                  {activeEvent.location.admin1 ? `, ${activeEvent.location.admin1}` : ""}
                </span>
                <span aria-hidden="true">·</span>
                <span className="font-mono tabular-nums">
                  {activeEvent.guestCount.toLocaleString("en-IN")} guests
                </span>
              </div>
              <h1
                className="text-3xl sm:text-4xl font-semibold tracking-tight text-slate-900"
                style={{ textWrap: "balance" }}
              >
                {activeEvent.title}
              </h1>
              <p className="text-sm text-slate-600 mt-2 font-mono tabular-nums">
                {formatShortDateTime(activeEvent.startDate)} →{" "}
                {formatShortDateTime(activeEvent.endDate)}
              </p>
            </div>
          </div>

          <div className={`border rounded-xl p-6 ${verdictSurface}`}>
            <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
              <div className="max-w-3xl">
                <div className={`text-xs font-semibold mb-1.5 ${verdictTagColor}`}>
                  {verdictTagLabel} · Peak {risk.peakProbability}% vs Threshold {risk.thresholdPct}%
                </div>
                <h2 className="text-2xl font-semibold tracking-tight">
                  {language === "ta"
                    ? risk.verdictTa
                    : language === "both"
                      ? `${risk.verdictEn} / ${risk.verdictTa}`
                      : risk.verdictEn}
                </h2>
                <p className="text-sm mt-2 leading-relaxed opacity-90">
                  {language === "ta" ? risk.rationaleTa : risk.rationaleEn}
                </p>
                {language === "both" && (
                  <p className="text-sm mt-1.5 leading-relaxed opacity-85 font-tamil">
                    {risk.rationaleTa}
                  </p>
                )}
              </div>

              <div className="shrink-0 flex flex-col lg:items-end gap-1 pt-2 lg:pt-0 border-t lg:border-t-0 border-current/15">
                <span className="text-xs opacity-75">Decision countdown</span>
                <span className="text-3xl font-semibold font-mono tabular-nums tracking-tight">
                  {countdown.compact}
                </span>
                <span className="text-xs opacity-75 font-mono tabular-nums">
                  {countdown.expired
                    ? "Cutoff passed"
                    : `Cutoff ${formatShortDateTime(
                        toLocalInputValue(new Date(cutoffMs))
                      )}`}
                </span>
              </div>
            </div>
          </div>

          {/* 4-column tabular KPI row directly beneath hero verdict */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 bg-white border border-slate-200 rounded-xl divide-y sm:divide-y-0 sm:divide-x divide-slate-200 overflow-hidden">
            <div className="p-5">
              <div className="text-xs text-slate-500">Alert threshold (C / L)</div>
              <div className="text-2xl font-semibold font-mono tabular-nums text-slate-900 mt-1">
                {risk.thresholdPct}%
              </div>
              <div className="text-xs text-slate-600 mt-1 font-mono tabular-nums">
                {formatINR(activeEvent.preventiveCost)} / {formatINR(activeEvent.potentialLoss)}
              </div>
            </div>

            <div className="p-5">
              <div className="text-xs text-slate-500">Peak rain probability</div>
              <div className="text-2xl font-semibold font-mono tabular-nums text-slate-900 mt-1">
                {forecast ? `${risk.peakProbability}%` : "—"}
              </div>
              <div className="text-xs text-slate-600 mt-1">
                {risk.hoursAboveThreshold} {risk.hoursAboveThreshold === 1 ? "hour" : "hours"} above
                threshold
              </div>
            </div>

            <div className="p-5">
              <div className="text-xs text-slate-500">Expected unprotected loss</div>
              <div className="text-2xl font-semibold font-mono tabular-nums text-slate-900 mt-1">
                {formatINR(risk.expectedLossUnprotected)}
              </div>
              <div className="text-xs text-slate-600 mt-1 font-mono tabular-nums">
                vs {formatINR(activeEvent.preventiveCost)} backup cost
              </div>
            </div>

            <div className="p-5">
              <div className="text-xs text-slate-500">Peak wet window</div>
              <div className="text-lg font-semibold font-mono tabular-nums text-slate-900 mt-1.5 truncate">
                {risk.peakPoint ? formatShortDateTime(risk.peakPoint.time) : "—"}
              </div>
              <div className="text-xs text-slate-600 mt-1 font-mono tabular-nums">
                {risk.totalRainMm.toFixed(1)} mm total · Wind {risk.maxWindKmh} km/h
              </div>
            </div>
          </div>
        </section>

        {/* Main 2-column split: Event & Cost Form + Live Timeline */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-5">
            <EventEditorPanel
              event={activeEvent}
              risk={risk}
              canDelete={events.length > 1}
              onChange={handleUpdateEvent}
              onDelete={handleDeleteEvent}
            />
          </div>
          <div className="lg:col-span-7">
            <RiskTimeline
              event={activeEvent}
              forecast={blendedForecast}
              risk={risk}
              loading={forecastLoading}
              error={forecastError}
              language={language}
              onRefresh={() => setRefreshTick((t) => t + 1)}
              onApplyBackupSlot={handleApplyBackupSlot}
            />
          </div>
        </div>

        {/* Bilingual Messages + Voice Briefing & Gemini Copilot */}
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
          <div className="xl:col-span-7">
            <MessagesPanel
              event={activeEvent}
              risk={risk}
              language={language}
            />
          </div>
          <div className="xl:col-span-5">
            <CopilotPanel
              event={activeEvent}
              forecast={blendedForecast}
              risk={risk}
              language={language}
            />
          </div>
        </div>
          </>
        )}
      </main>

      <footer className="border-t border-slate-200 bg-white mt-8">
        <div className="max-w-[1360px] mx-auto px-4 sm:px-6 lg:px-8 py-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 text-xs text-slate-500">
          <span>MazhaiMate · Outdoor event rain-risk planning in Tamil and English</span>
          <span>Live forecast data powered by Open-Meteo</span>
        </div>
      </footer>
    </div>
  );
}
