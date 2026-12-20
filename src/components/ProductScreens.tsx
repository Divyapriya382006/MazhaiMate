import { useEffect, useState } from "react";
import type { EventLocation, ForecastResult, PlannedEvent } from "../types";
import { MAZHAIMATE_CONFIG } from "../config/defaults";
import { WeatherSimulator } from "./WeatherSimulator";
import { AlertMonitor } from "./AlertMonitor";
import { AlertCenter } from "./AlertCenter";
import { AlertChannels } from "./AlertChannels";
import { EngineInternals } from "./EngineInternals";
import { AckEscalation } from "./AckEscalation";
import { WeatherInsights } from "./WeatherInsights";

export type ProductScreen = "Quick" | "Home" | "Event" | "Events" | "Planner" | "Weather Insights" | "Alerts" | "Helplines";

interface ProductScreensProps {
  screen: ProductScreen;
  events: PlannedEvent[];
  activeEvent: PlannedEvent;
  forecast: ForecastResult | null;
  onSelectEvent: (id: string) => void;
  onOpenEvent: () => void;
  onCreateEvent: () => void;
}

interface GooglePlace {
  id: string;
  name: string;
  address: string;
  phone?: string;
  priceLevel?: string;
  rating?: number;
  types: string[];
}

function Card({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="bg-white border border-slate-200 rounded-xl p-5">
      <h2 className="text-lg font-semibold text-slate-900 mb-3">{title}</h2>
      {children}
    </section>
  );
}

export function ProductScreens({ screen, events, activeEvent, forecast, onSelectEvent, onOpenEvent, onCreateEvent }: ProductScreensProps) {
  if (screen === "Home") {
    return (
      <div className="flex flex-col gap-6">
        <section className="rounded-2xl bg-slate-950 text-white p-8 sm:p-10">
          <p className="text-sm text-blue-300 font-semibold">MazhaiMate for event organisers</p>
          <h1 className="text-3xl sm:text-5xl font-semibold mt-3 max-w-4xl" style={{ textWrap: "balance" }}>
            Other apps tell you it will rain. MazhaiMate tells you whether to care, and by when you must decide.
          </h1>
          <div className="flex flex-wrap gap-3 mt-7">
            <button onClick={onCreateEvent} className="px-4 py-2.5 rounded-lg bg-blue-600 hover:bg-blue-500 font-medium">Quick check</button>
            <button onClick={onOpenEvent} className="px-4 py-2.5 rounded-lg border border-slate-600 hover:bg-slate-800 font-medium">Open event workspace</button>
          </div>
        </section>
        <div className="grid md:grid-cols-3 gap-4">
          <Card title="Decision, not a forecast">The trained Chennai model provides historical context alongside live weather.</Card>
          <Card title="One plan ripples">Weather risk supports venue, timing and communications decisions.</Card>
          <Card title="Talk through the plan">Use the organizer copilot for event-specific suggestions.</Card>
        </div>
      </div>
    );
  }

  if (screen === "Events") {
    return (
      <div className="grid gap-4">
        <div className="flex items-center justify-between">
          <h1 className="text-2xl font-semibold">Events</h1>
          <button onClick={onCreateEvent} className="px-4 py-2 rounded-lg bg-blue-700 text-white">New event</button>
        </div>
        {events.length ? events.map((event) => (
          <button key={event.id} onClick={() => { onSelectEvent(event.id); onOpenEvent(); }} className="text-left bg-white border border-slate-200 rounded-xl p-4 hover:border-blue-400">
            <p className="font-semibold">{event.title}</p>
            <p className="text-sm text-slate-600">{event.location.name} · {event.startDate} – {event.endDate}</p>
          </button>
        )) : <Card title="No saved events">Create an event in Quick Check. No sample events are loaded.</Card>}
      </div>
    );
  }

  if (screen === "Planner") {
    return (
      <div className="grid lg:grid-cols-2 gap-5">
        <Card title="Chennai season guide">
          <SeasonGuide />
        </Card>
        <Card title="Live map and nearby places">
          {Number.isFinite(activeEvent.location.latitude) && Number.isFinite(activeEvent.location.longitude) ? (
            <GoogleMapFrame location={activeEvent.location} />
          ) : <p className="text-sm text-slate-600">Save an event with a resolved map location to show its actual map.</p>}
          <NearbyPlaces location={activeEvent.location} />
        </Card>
        <Card title="Best-slot finder">
          <p className="text-sm text-slate-600">The event workspace timeline ranks lower-risk slots from the live forecast. Historical context is computed from the bundled Chennai dataset.</p>
          <p className="text-xs text-slate-500 mt-2">No venue prices or availability are inferred.</p>
        </Card>
        <Card title="Ripple Plan">
          <p className="text-sm text-slate-600">Use the live event verdict to assess venue, time, communications and safety. Unknown prices and availability must be confirmed with providers.</p>
        </Card>
      </div>
    );
  }

  if (screen === "Weather Insights") {
    return <WeatherInsights />;
  }

  if (screen === "Alerts") {
    return (
      <div className="grid gap-5">
        <WeatherSimulator />
        <AlertMonitor event={activeEvent} forecast={forecast} />
        <AlertCenter />
        <AlertChannels />
        <EngineInternals />
        <AckEscalation />
      </div>
    );
  }

  if (screen === "Helplines") {
    return (
      <Card title="Emergency contacts">
        <p className="text-sm text-slate-600">Use locally verified emergency services. This product is not an official warning service.</p>
        <a href="tel:112" className="inline-block mt-3 font-semibold text-blue-700">Emergency number: 112</a>
      </Card>
    );
  }

  return <Card title="Not found">Choose Quick Check to begin.</Card>;
}

function GoogleMapFrame({ location }: { location: EventLocation }) {
  const [url, setUrl] = useState("");
  const [error, setError] = useState("");
  useEffect(() => {
    let cancelled = false;
    const params = new URLSearchParams({
      latitude: String(location.latitude),
      longitude: String(location.longitude),
    });
    fetch(`/api/google/map-config?${params}`)
      .then(async (response) => {
        const data = await parseApiJson<{ embedUrl?: string; error?: string }>(response, "Google Maps");
        if (!response.ok) throw new Error(data.error ?? "Google Maps configuration unavailable.");
        if (!cancelled) setUrl(data.embedUrl ?? "");
      })
      .catch((caught) => {
        if (!cancelled) setError(caught instanceof Error ? caught.message : "Google Maps unavailable.");
      });
    return () => { cancelled = true; };
  }, [location.latitude, location.longitude]);
  if (error) return <p className="text-sm text-amber-800">{error}</p>;
  if (!url) return <p className="text-sm text-slate-500">Loading Google Maps…</p>;
  return <iframe title={`Google map for ${location.name}`} src={url} className="h-72 w-full rounded-lg border-0" loading="lazy" referrerPolicy="no-referrer-when-downgrade" />;
}

async function parseApiJson<T>(response: Response, service: string): Promise<T> {
  const text = await response.text();
  try {
    return JSON.parse(text) as T;
  } catch {
    const contentType = response.headers.get("content-type") ?? "unknown content type";
    throw new Error(`${service} API returned HTTP ${response.status} with ${contentType}, not JSON. Check that the MazhaiMate server API is available.`);
  }
}

function SeasonGuide() {
  const [data, setData] = useState<{ monthHourWetProbability: Record<string, number>; datasetHash: string } | null>(null);
  useEffect(() => {
    fetch("/data/chennai-climatology.json").then((response) => response.json()).then(setData).catch(() => setData(null));
  }, []);
  if (!data) return <p className="text-sm text-slate-500">Bundled Chennai climatology is unavailable.</p>;
  const hours = Array.from({ length: 24 }, (_, hour) => hour);
  return (
    <>
      <p className="text-xs text-slate-500 mb-3">LEARNED · dataset v{data.datasetHash}</p>
      <div className="grid grid-cols-12 gap-1">
        {Array.from({ length: 12 }, (_, month) => (
          <div key={month} className="contents">
            {hours.filter((_, hour) => hour % 2 === 0).map((hour) => {
              const probability = data.monthHourWetProbability[`${month + 1}-${hour}`] ?? 0;
              return <div key={`${month}-${hour}`} title={`Month ${month + 1}, hour ${hour}: ${(probability * 100).toFixed(1)}% wet · dataset`} className="h-5 rounded-sm" style={{ backgroundColor: `rgba(37,99,235,${Math.max(0.08, probability)})` }} />;
            })}
          </div>
        ))}
      </div>
      <p className="text-xs text-slate-500 mt-2">Historical wet frequency by month × hour; computed from the bundled dataset.</p>
    </>
  );
}

function NearbyPlaces({ location }: { location: EventLocation }) {
  const [places, setPlaces] = useState<GooglePlace[]>([]);
  const [error, setError] = useState("");
  const [category, setCategory] = useState("restaurant");
  const [loading, setLoading] = useState(false);

  const search = async () => {
    setLoading(true);
    setError("");
    try {
      const params = new URLSearchParams({
        latitude: String(location.latitude),
        longitude: String(location.longitude),
        category,
        radius: String(MAZHAIMATE_CONFIG.placesSearchRadiusMeters),
      });
      const response = await fetch(`/api/google/nearby?${params}`);
      const body = await parseApiJson<{ places?: GooglePlace[]; error?: string }>(response, "Google Places");
      if (!response.ok) throw new Error(body.error ?? `Places search failed (HTTP ${response.status}).`);
      setPlaces(body.places ?? []);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Nearby search failed.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="mt-4">
      <div className="flex gap-2">
        <select value={category} onChange={(event) => setCategory(event.target.value)} className="border rounded-lg px-2 py-2 text-sm">
          <option value="restaurant">Restaurants</option>
          <option value="sports_complex">Grounds and sports venues</option>
          <option value="stadium">Stadiums</option>
          <option value="event_venue">Event venues</option>
        </select>
        <button onClick={search} disabled={loading} className="px-3 py-2 rounded-lg bg-blue-700 text-white text-sm">{loading ? "Searching…" : "Find nearby"}</button>
      </div>
      {error && <p className="text-sm text-amber-800 mt-2">{error}</p>}
      {places.map((place) => (
        <article key={place.id} className="border-t py-3 mt-3 text-sm">
          <p className="font-semibold">{place.name}</p>
          <p>{place.address}</p>
          <p>Phone: {place.phone ?? "Not listed by provider; confirm directly."}</p>
          <p>Price: {place.priceLevel ?? "Not supplied; contact venue for current pricing."}</p>
          {place.rating !== undefined && <p>Google rating: {place.rating}</p>}
        </article>
      ))}
      {!places.length && !error && <p className="text-xs text-slate-500 mt-2">Search uses Google Places when GOOGLE_MAPS_API_KEY is configured. Unknown contacts/prices are never fabricated.</p>}
    </div>
  );
}
