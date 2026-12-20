import { useMemo, useState } from "react";
import type { EventLocation, ForecastResult, PlannedEvent } from "../types";
import { MAZHAIMATE_CONFIG } from "../config/defaults";
import { fetchEventForecast, searchLocations } from "../utils/weather";
import { runDecisionEngine } from "../utils/decisionEngine";

interface ChennaiClimatology {
  trainedAt: string;
  datasetHash: string;
  monthHourWetProbability: Record<string, number>;
  monthWeekWetProbability: Record<string, number>;
  monthWetDayProbability?: Record<string, number>;
}

interface CityArchive {
  monthWetDayProbability: Record<string, number>;
  monthWeekWetDayProbability: Record<string, number>;
  fetchedAt: string;
}

interface DailyOutlook {
  date: string;
  probability: number | null;
  verdict: string;
  hazards: string[];
  source: string;
  rainMm?: number;
}

function localDateValue(date: Date) {
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function addDays(value: string, count: number) {
  const date = new Date(`${value}T12:00:00`);
  date.setDate(date.getDate() + count);
  return localDateValue(date);
}

function weekOfYear(value: string) {
  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  const yearStart = new Date(Date.UTC(year, 0, 1));
  return Math.ceil(((date.getTime() - yearStart.getTime()) / 86400000 + yearStart.getUTCDay() + 1) / 7);
}

async function readJson<T>(response: Response, label: string): Promise<T> {
  const text = await response.text();
  try {
    return JSON.parse(text) as T;
  } catch {
    throw new Error(`${label} returned HTTP ${response.status} with a non-JSON response.`);
  }
}

async function fetchCityArchive(location: EventLocation): Promise<CityArchive> {
  const endYear = new Date().getFullYear() - 1;
  const startYear = endYear - MAZHAIMATE_CONFIG.weatherInsightsHistoryYears + 1;
  const params = new URLSearchParams({
    latitude: String(location.latitude),
    longitude: String(location.longitude),
    start_date: `${startYear}-01-01`,
    end_date: `${endYear}-12-31`,
    daily: "precipitation_sum",
    timezone: location.timezone || "auto",
  });
  const response = await fetch(`https://archive-api.open-meteo.com/v1/archive?${params}`);
  const data = await readJson<{
    daily?: { time?: string[]; precipitation_sum?: Array<number | null> };
  }>(response, "Open-Meteo historical archive");
  if (!response.ok) throw new Error(`Open-Meteo historical archive returned HTTP ${response.status}.`);
  const time = data.daily?.time ?? [];
  const rain = data.daily?.precipitation_sum ?? [];
  const monthCounts: Record<string, { wet: number; total: number }> = {};
  const weekCounts: Record<string, { wet: number; total: number }> = {};
  time.forEach((date, index) => {
    const month = String(Number(date.slice(5, 7)));
    const wet = Number(rain[index] ?? 0) >= MAZHAIMATE_CONFIG.weatherInsightsWetDayThresholdMm;
    monthCounts[month] ??= { wet: 0, total: 0 };
    monthCounts[month].total += 1;
    if (wet) monthCounts[month].wet += 1;
    const weekKey = `${month}-${weekOfYear(date)}`;
    weekCounts[weekKey] ??= { wet: 0, total: 0 };
    weekCounts[weekKey].total += 1;
    if (wet) weekCounts[weekKey].wet += 1;
  });
  const smooth = (counts: Record<string, { wet: number; total: number }>) =>
    Object.fromEntries(Object.entries(counts).map(([key, value]) => [
      key,
      (value.wet + 1) / (value.total + 2),
    ]));
  return {
    monthWetDayProbability: smooth(monthCounts),
    monthWeekWetDayProbability: smooth(weekCounts),
    fetchedAt: new Date().toISOString(),
  };
}

function isChennai(location: EventLocation) {
  return location.name.trim().toLowerCase() === "chennai";
}

function probabilityLabel(probability: number | null) {
  if (probability === null) return "No forecast or climatology available";
  if (probability >= MAZHAIMATE_CONFIG.weatherInsightsRainThresholdPct) return "Rain caution";
  if (probability >= MAZHAIMATE_CONFIG.weatherInsightsRainThresholdPct - MAZHAIMATE_CONFIG.wobbleMargin * 100) return "Watch";
  return "Lower rain risk";
}

export function WeatherInsights() {
  const today = localDateValue(new Date());
  const [city, setCity] = useState<string>(MAZHAIMATE_CONFIG.defaultCity);
  const [month, setMonth] = useState(new Date().getMonth() + 1);
  const [fromDate, setFromDate] = useState(today);
  const [toDate, setToDate] = useState(addDays(today, 6));
  const [location, setLocation] = useState<EventLocation | null>(null);
  const [forecast, setForecast] = useState<ForecastResult | null>(null);
  const [chennaiData, setChennaiData] = useState<ChennaiClimatology | null>(null);
  const [archive, setArchive] = useState<CityArchive | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [historyError, setHistoryError] = useState("");

  const loadInsights = async () => {
    setLoading(true);
    setError("");
    setHistoryError("");
    setForecast(null);
    setArchive(null);
    try {
      if (!fromDate || !toDate || fromDate > toDate) throw new Error("Choose a valid timeline.");
      const days = Math.floor((new Date(`${toDate}T12:00:00`).getTime() - new Date(`${fromDate}T12:00:00`).getTime()) / 86400000) + 1;
      if (days > 31) throw new Error("Choose a timeline of 31 days or less.");
      const matches = await searchLocations(city);
      const resolved = matches[0];
      if (!resolved) throw new Error("No matching city was found. Try a more specific name.");
      setLocation(resolved);

      const event: PlannedEvent = {
        id: "weather-insights",
        title: "Weather insights",
        category: "Outdoor event",
        location: resolved,
        startDate: `${fromDate}T00:00`,
        endDate: `${toDate}T23:00`,
        guestCount: 0,
        preventiveCost: MAZHAIMATE_CONFIG.weatherInsightsRainThresholdPct * 10,
        potentialLoss: 1000,
        decisionLeadHours: 0,
        backupPlan: "",
        notes: "",
      };
      const [forecastResult, modelResult] = await Promise.allSettled([
        fetchEventForecast(event),
        isChennai(resolved) ? Promise.resolve(null) : fetchCityArchive(resolved),
      ]);
      if (forecastResult.status === "fulfilled") setForecast(forecastResult.value);
      else setError(forecastResult.reason instanceof Error ? forecastResult.reason.message : "Live forecast unavailable.");
      if (modelResult.status === "fulfilled" && modelResult.value) setArchive(modelResult.value);
      else if (modelResult.status === "rejected") {
        setHistoryError(modelResult.reason instanceof Error ? modelResult.reason.message : "Historical archive unavailable.");
      }

      if (isChennai(resolved)) {
        try {
          const response = await fetch("/data/chennai-climatology.json");
          if (!response.ok) throw new Error(`Bundled Chennai dataset returned HTTP ${response.status}.`);
          setChennaiData(await readJson<ChennaiClimatology>(response, "Bundled Chennai dataset"));
        } catch (caught) {
          setHistoryError(caught instanceof Error ? caught.message : "Bundled Chennai climatology unavailable.");
        }
      }
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not load weather insights.");
    } finally {
      setLoading(false);
    }
  };

  const outlook = useMemo<DailyOutlook[]>(() => {
    if (!location || !fromDate || !toDate || fromDate > toDate) return [];
    const days: DailyOutlook[] = [];
    for (let date = fromDate, count = 0; date <= toDate && count < 31; date = addDays(date, 1), count += 1) {
      const points = (forecast?.hourly ?? []).filter((point) => point.time.slice(0, 10) === date);
      if (points.length) {
        const event: PlannedEvent = {
          id: `weather-insights-${date}`,
          title: "Weather insights",
          category: "Outdoor event",
          location,
          startDate: `${date}T00:00`,
          endDate: `${date}T23:00`,
          guestCount: 0,
          preventiveCost: MAZHAIMATE_CONFIG.weatherInsightsRainThresholdPct * 10,
          potentialLoss: 1000,
          decisionLeadHours: 0,
          backupPlan: "",
          notes: "",
        };
        const result = runDecisionEngine({ event, points });
        days.push({
          date,
          probability: result.probability,
          verdict: result.verdict === "NO-GO" ? "Avoid / prepare an indoor plan" : result.verdict === "WOBBLE" ? "Watch conditions" : "Lower weather risk",
          hazards: result.hazards,
          source: "LIVE-API · Open-Meteo forecast",
          rainMm: Number(points.reduce((sum, point) => sum + point.precipitationMm, 0).toFixed(1)),
        });
        continue;
      }
      const weekKey = `${Number(date.slice(5, 7))}-${weekOfYear(date)}`;
      const learnedProbability = isChennai(location)
        ? chennaiData?.monthWeekWetProbability[weekKey]
        : archive?.monthWeekWetDayProbability[weekKey];
      const probability = typeof learnedProbability === "number" ? Math.round(learnedProbability * 100) : null;
      days.push({
        date,
        probability,
        verdict: probability === null ? "Unavailable beyond forecast horizon" : probabilityLabel(probability),
        hazards: [],
        source: isChennai(location) && chennaiData
          ? `Climatology only, low confidence · dataset v${chennaiData.datasetHash}`
          : archive
            ? "Climatology only, low confidence · Open-Meteo historical archive"
            : "No forecast or historical data",
      });
    }
    return days;
  }, [location, fromDate, toDate, forecast, chennaiData, archive]);

  const monthlyWetProbability = location && isChennai(location)
    ? chennaiData?.monthWetDayProbability?.[String(month)]
    : archive?.monthWetDayProbability[String(month)];
  const monthSource = location && isChennai(location) && chennaiData
    ? `LEARNED · dataset v${chennaiData.datasetHash}, trained ${new Date(chennaiData.trainedAt).toLocaleDateString("en-IN")}`
    : archive
      ? `LIVE-API · Open-Meteo historical archive, fetched ${new Date(archive.fetchedAt).toLocaleTimeString("en-IN")}`
      : "";

  return (
    <div className="grid gap-5">
      <section className="bg-white border border-slate-200 rounded-xl p-5">
        <p className="text-xs font-semibold text-blue-700">WEATHER INSIGHTS</p>
        <h1 className="text-2xl font-semibold mt-1">Monthly outlook and daily event timeline</h1>
        <p className="text-sm text-slate-600 mt-2">A rain-risk outlook, not a guarantee of safety. Forecasts are live within their horizon; farther dates use labeled historical climatology.</p>
        <div className="grid md:grid-cols-2 xl:grid-cols-4 gap-3 mt-5">
          <label className="text-sm">City
            <input value={city} onChange={(event) => setCity(event.target.value)} className="block w-full border rounded-lg px-3 py-2 mt-1" />
          </label>
          <label className="text-sm">Month
            <select value={month} onChange={(event) => setMonth(Number(event.target.value))} className="block w-full border rounded-lg px-3 py-2 mt-1">
              {Array.from({ length: 12 }, (_, index) => (
                <option key={index + 1} value={index + 1}>{new Intl.DateTimeFormat("en", { month: "long" }).format(new Date(2020, index, 1))}</option>
              ))}
            </select>
          </label>
          <label className="text-sm">Timeline from
            <input type="date" value={fromDate} onChange={(event) => setFromDate(event.target.value)} className="block w-full border rounded-lg px-3 py-2 mt-1" />
          </label>
          <label className="text-sm">Timeline to
            <input type="date" value={toDate} onChange={(event) => setToDate(event.target.value)} className="block w-full border rounded-lg px-3 py-2 mt-1" />
          </label>
        </div>
        <button type="button" onClick={loadInsights} disabled={loading} className="mt-4 px-4 py-2 rounded-lg bg-blue-700 text-white disabled:opacity-50">
          {loading ? "Loading weather…" : "Load insights"}
        </button>
        {error && <p role="alert" className="text-sm text-amber-800 mt-3">{error}</p>}
        {historyError && <p role="alert" className="text-sm text-amber-800 mt-3">Historical context unavailable: {historyError}</p>}
      </section>

      {location && (
        <>
          <section className="bg-white border border-slate-200 rounded-xl p-5">
            <h2 className="text-lg font-semibold">{new Intl.DateTimeFormat("en", { month: "long" }).format(new Date(2020, month - 1, 1))} historical insight · {location.name}</h2>
            {monthlyWetProbability !== undefined ? (
              <>
                <p className="text-3xl font-semibold mt-3">{Math.round(monthlyWetProbability * 100)}% wet-day frequency</p>
                <p className="text-xs text-slate-500 mt-1">Historical share of days with at least {MAZHAIMATE_CONFIG.weatherInsightsWetDayThresholdMm} mm rain. This is climatology, not a forecast.</p>
                <p className="text-xs text-slate-500 mt-2">{monthSource}</p>
              </>
            ) : (
              <p className="text-sm text-slate-600 mt-3">{historyError || "Load historical context to see this city's month-level wet-day frequency."}</p>
            )}
          </section>

          <section className="bg-white border border-slate-200 rounded-xl p-5">
            <div className="flex flex-wrap justify-between gap-2">
              <h2 className="text-lg font-semibold">Per-day weather outlook</h2>
              <p className="text-xs text-slate-500">ASSUMPTION threshold: {MAZHAIMATE_CONFIG.weatherInsightsRainThresholdPct}% harmful-rain probability</p>
            </div>
            <div className="divide-y mt-3">
              {outlook.map((day) => (
                <article key={day.date} className="py-3 grid md:grid-cols-[150px_1fr_180px] gap-2">
                  <p className="font-medium">{new Date(`${day.date}T12:00:00`).toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short" })}</p>
                  <div>
                    <p className="text-sm">{day.verdict}{day.probability !== null ? ` · ${day.probability}% rain probability` : ""}</p>
                    {day.rainMm !== undefined && <p className="text-xs text-slate-600">Forecast precipitation: {day.rainMm} mm</p>}
                    {day.hazards.length > 0 && <p className="text-xs text-amber-800">Hazards: {day.hazards.join(", ")}</p>}
                  </div>
                  <p className="text-xs text-slate-500">{day.source}</p>
                </article>
              ))}
              {outlook.length === 0 && <p className="py-3 text-sm text-slate-600">Enter a city and timeline, then load insights.</p>}
            </div>
            <p className="text-xs text-slate-500 mt-3">A GO / lower-risk outlook does not certify safety. Follow official local weather warnings and venue safety procedures.</p>
          </section>
        </>
      )}
    </div>
  );
}
