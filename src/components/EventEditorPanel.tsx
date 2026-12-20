import { useEffect, useRef, useState } from "react";
import { MapPin, Search, Trash2 } from "lucide-react";
import type { EventLocation, PlannedEvent, RiskAssessment } from "../types";
import { searchLocations } from "../utils/weather";
import { formatINR } from "../utils/messages";
import { MAZHAIMATE_CONFIG } from "../config/defaults";

interface EventEditorPanelProps {
  event: PlannedEvent;
  risk: RiskAssessment;
  canDelete: boolean;
  onChange: (next: PlannedEvent) => void;
  onDelete: () => void;
}

const LEAD_HOUR_OPTIONS = [6, 12, 18, 24, 48];

export function EventEditorPanel({
  event,
  risk,
  canDelete,
  onChange,
  onDelete,
}: EventEditorPanelProps) {
  const [query, setQuery] = useState(event.location.name);
  const [results, setResults] = useState<EventLocation[]>([]);
  const [searching, setSearching] = useState(false);
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setQuery(event.location.name);
  }, [event.id, event.location.name]);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setDropdownOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  useEffect(() => {
    if (!dropdownOpen) return;
    const trimmed = query.trim();
    if (trimmed.length < 2 || trimmed.toLowerCase() === event.location.name.toLowerCase()) {
      setResults([]);
      setSearchError(null);
      return;
    }

    let cancelled = false;
    const timer = window.setTimeout(async () => {
      setSearching(true);
      setSearchError(null);
      try {
        const list = await searchLocations(trimmed);
        if (!cancelled) setResults(list);
      } catch (err) {
        if (!cancelled) {
          setSearchError(err instanceof Error ? err.message : "Search failed.");
        }
      } finally {
        if (!cancelled) setSearching(false);
      }
    }, 320);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [query, dropdownOpen, event.location.name]);

  const update = <K extends keyof PlannedEvent>(key: K, value: PlannedEvent[K]) => {
    onChange({ ...event, [key]: value });
  };

  const handleStartChange = (nextStart: string) => {
    if (!nextStart) return;
    let nextEnd = event.endDate;
    if (nextEnd <= nextStart) {
      const dt = new Date(nextStart);
      if (!Number.isNaN(dt.getTime())) {
        dt.setHours(dt.getHours() + 4);
        const pad = (n: number) => String(n).padStart(2, "0");
        nextEnd = `${dt.getFullYear()}-${pad(dt.getMonth() + 1)}-${pad(
          dt.getDate()
        )}T${pad(dt.getHours())}:${pad(dt.getMinutes())}`;
      }
    }
    onChange({ ...event, startDate: nextStart, endDate: nextEnd });
  };

  const thresholdRatio = Math.min(100, Math.max(0, risk.thresholdPct));
  const peakPosition = Math.min(100, Math.max(0, risk.peakProbability));

  return (
    <section
      id="planner"
      className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col gap-6"
    >
      <div className="flex items-start justify-between gap-4 border-b border-slate-100 pb-4">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">Event & Alert Rules</h2>
          <p className="text-sm text-slate-600 mt-1">
            Adjust dates, venue, and cost-loss values to calibrate the live threshold.
          </p>
        </div>
        {canDelete && (
          <button
            type="button"
            onClick={onDelete}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-600 hover:text-red-700 hover:bg-red-50 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            aria-label="Delete event"
          >
            <Trash2 className="w-3.5 h-3.5" />
            Delete
          </button>
        )}
      </div>

      <div className="flex flex-col gap-4">
        <div>
          <label htmlFor="event-title" className="block text-xs font-medium text-slate-700 mb-1.5">
            Event name
          </label>
          <input
            id="event-title"
            type="text"
            value={event.title}
            onChange={(e) => update("title", e.target.value)}
            placeholder="Enter event name"
            className="w-full px-3 py-2 text-sm text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label
              htmlFor="event-category"
              className="block text-xs font-medium text-slate-700 mb-1.5"
            >
              Event type
            </label>
            <input
              id="event-category"
              type="text"
              value={event.category}
              onChange={(e) => update("category", e.target.value)}
              placeholder="Club event, workshop, fest"
              className="w-full px-3 py-2 text-sm text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
            />
          </div>
          <div>
            <label
              htmlFor="event-guests"
              className="block text-xs font-medium text-slate-700 mb-1.5"
            >
              Expected guests
            </label>
            <input
              id="event-guests"
              type="number"
              min={1}
              max={100000}
              value={event.guestCount}
              onChange={(e) => update("guestCount", Math.max(1, Number(e.target.value) || 0))}
              className="w-full px-3 py-2 text-sm font-mono tabular-nums text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
            />
          </div>
        </div>

        <div ref={containerRef} className="relative">
          <label
            htmlFor="location-search"
            className="block text-xs font-medium text-slate-700 mb-1.5"
          >
            City or venue location
          </label>
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              id="location-search"
              type="text"
              value={query}
              onFocus={() => setDropdownOpen(true)}
              onChange={(e) => {
                setQuery(e.target.value);
                setDropdownOpen(true);
              }}
              placeholder="Search any city worldwide..."
              className="w-full pl-9 pr-3 py-2 text-sm text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
            />
          </div>
          <p className="text-xs text-slate-500 mt-1.5 font-mono tabular-nums">
            {event.location.name}
            {event.location.admin1 ? `, ${event.location.admin1}` : ""} ·{" "}
            {event.location.latitude.toFixed(2)}°N, {event.location.longitude.toFixed(2)}°E
          </p>

          {dropdownOpen && (
            <div className="absolute z-20 left-0 right-0 mt-1 bg-white border border-slate-200 rounded-lg shadow-lg max-h-60 overflow-y-auto">
              {searching && (
                <div className="px-3 py-2.5 text-xs text-slate-500">Searching Open-Meteo…</div>
              )}
              {searchError && (
                <div className="px-3 py-2.5 text-xs text-red-700">{searchError}</div>
              )}
              {!searching && !searchError && results.length === 0 && (
                <div className="px-3 py-2.5 text-xs text-slate-500">
                  No matching city found. Try another spelling.
                </div>
              )}
              {!searching &&
                results.map((loc) => (
                  <button
                    key={`${loc.name}-${loc.latitude}-${loc.longitude}`}
                    type="button"
                    onClick={() => {
                      update("location", loc);
                      setQuery(loc.name);
                      setDropdownOpen(false);
                    }}
                    className="w-full text-left px-3 py-2.5 hover:bg-slate-50 flex items-center justify-between gap-2 text-sm cursor-pointer border-b border-slate-100 last:border-b-0"
                  >
                    <span className="inline-flex items-center gap-2 text-slate-900 truncate">
                      <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      <span className="font-medium truncate">{loc.name}</span>
                      <span className="text-xs text-slate-500 truncate">
                        {[loc.admin1, loc.country].filter(Boolean).join(", ")}
                      </span>
                    </span>
                    <span className="text-[11px] font-mono text-slate-400 shrink-0">
                      {loc.timezone}
                    </span>
                  </button>
                ))}
            </div>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label
              htmlFor="event-start"
              className="block text-xs font-medium text-slate-700 mb-1.5"
            >
              From (date & time)
            </label>
            <input
              id="event-start"
              type="datetime-local"
              value={event.startDate}
              onChange={(e) => handleStartChange(e.target.value)}
              className="w-full px-3 py-2 text-sm font-mono tabular-nums text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
            />
          </div>
          <div>
            <label htmlFor="event-end" className="block text-xs font-medium text-slate-700 mb-1.5">
              To (date & time)
            </label>
            <input
              id="event-end"
              type="datetime-local"
              value={event.endDate}
              min={event.startDate}
              onChange={(e) => update("endDate", e.target.value)}
              className="w-full px-3 py-2 text-sm font-mono tabular-nums text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
            />
          </div>
        </div>

        <div>
          <div className="flex items-center justify-between">
            <span className="block text-xs font-medium text-slate-700">Sessions + buffers</span>
            <button
              type="button"
              onClick={() => update("sessions", [...(event.sessions ?? []), {
                name: `Session ${(event.sessions?.length ?? 0) + 1}`,
                from: event.startDate,
                to: event.endDate,
                setupBufferMinutes: MAZHAIMATE_CONFIG.sessionSetupBufferMinutes,
                packUpBufferMinutes: MAZHAIMATE_CONFIG.sessionPackUpBufferMinutes,
              }])}
              className="text-xs text-blue-700"
            >
              Add session
            </button>
          </div>
          {(event.sessions ?? []).map((session, index) => (
            <div key={`${session.name}-${index}`} className="grid sm:grid-cols-5 gap-2 mt-2">
              <input aria-label="Session name" value={session.name} onChange={(e) => {
                const sessions = [...(event.sessions ?? [])];
                sessions[index] = { ...session, name: e.target.value };
                update("sessions", sessions);
              }} className="px-2 py-2 border rounded text-xs" />
              <input aria-label="Session from" type="datetime-local" value={session.from} onChange={(e) => {
                const sessions = [...(event.sessions ?? [])]; sessions[index] = { ...session, from: e.target.value }; update("sessions", sessions);
              }} className="px-2 py-2 border rounded text-xs" />
              <input aria-label="Session to" type="datetime-local" value={session.to} onChange={(e) => {
                const sessions = [...(event.sessions ?? [])]; sessions[index] = { ...session, to: e.target.value }; update("sessions", sessions);
              }} className="px-2 py-2 border rounded text-xs" />
              <input aria-label="Setup buffer minutes" type="number" value={session.setupBufferMinutes} onChange={(e) => {
                const sessions = [...(event.sessions ?? [])]; sessions[index] = { ...session, setupBufferMinutes: Number(e.target.value) || 0 }; update("sessions", sessions);
              }} className="px-2 py-2 border rounded text-xs" />
              <input aria-label="Pack-up buffer minutes" type="number" value={session.packUpBufferMinutes} onChange={(e) => {
                const sessions = [...(event.sessions ?? [])]; sessions[index] = { ...session, packUpBufferMinutes: Number(e.target.value) || 0 }; update("sessions", sessions);
              }} className="px-2 py-2 border rounded text-xs" />
            </div>
          ))}
        </div>

        <div>
          <span className="block text-xs font-medium text-slate-700 mb-1.5">
            Decision cutoff (hours before start)
          </span>
          <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg">
            {LEAD_HOUR_OPTIONS.map((hrs) => {
              const active = event.decisionLeadHours === hrs;
              return (
                <button
                  key={hrs}
                  type="button"
                  onClick={() => update("decisionLeadHours", hrs)}
                  className={`flex-1 px-2.5 py-1.5 text-xs font-mono font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    active
                      ? "bg-white text-slate-900 shadow-xs"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  {hrs}h
                </button>
              );
            })}
          </div>
        </div>

        <div>
          <label htmlFor="backup-plan" className="block text-xs font-medium text-slate-700 mb-1.5">
            Rain backup plan
          </label>
          <input
            id="backup-plan"
            type="text"
            value={event.backupPlan}
            onChange={(e) => update("backupPlan", e.target.value)}
            placeholder="e.g., Shift to adjacent hall or waterproof shamiana"
            className="w-full px-3 py-2 text-sm text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
          />
        </div>
      </div>

      {/* Cost-Loss Threshold Model */}
      <div className="pt-5 border-t border-slate-200 flex flex-col gap-4">
        <div className="flex items-baseline justify-between gap-2">
          <h3 className="text-sm font-semibold text-slate-900">Cost-Based Alert Threshold</h3>
          <span className="text-xs font-mono tabular-nums text-blue-700 font-semibold">
            p* = C / L = {risk.thresholdPct}%
          </span>
        </div>

        <p className="text-xs text-slate-600 leading-relaxed">
          Act on rain protection whenever peak forecast probability meets or exceeds the ratio of
          backup cost to unprotected loss.
        </p>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label htmlFor="cost-c" className="block text-xs font-medium text-slate-700 mb-1">
              Backup cost C (₹)
            </label>
            <input
              id="cost-c"
              type="number"
              min={0}
              step={1000}
              value={event.preventiveCost}
              onChange={(e) => update("preventiveCost", Math.max(0, Number(e.target.value) || 0))}
              className="w-full px-3 py-2 text-sm font-mono tabular-nums text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
            />
          </div>
          <div>
            <label htmlFor="loss-l" className="block text-xs font-medium text-slate-700 mb-1">
              Loss if unprotected L (₹)
            </label>
            <input
              id="loss-l"
              type="number"
              min={1000}
              step={5000}
              value={event.potentialLoss}
              onChange={(e) =>
                update("potentialLoss", Math.max(1000, Number(e.target.value) || 1000))
              }
              className="w-full px-3 py-2 text-sm font-mono tabular-nums text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
            />
          </div>
        </div>

        {/* Visual comparison meter */}
        <div className="pt-1">
          <div className="flex items-center justify-between text-xs text-slate-600 mb-1.5 font-mono tabular-nums">
            <span>0%</span>
            <span>Peak {risk.peakProbability}%</span>
            <span>100%</span>
          </div>
          <div className="relative h-3 bg-slate-100 rounded-full overflow-visible">
            <div
              className={`h-full rounded-full transition-all duration-200 ${
                risk.recommendation === "action"
                  ? "bg-red-600"
                  : risk.recommendation === "watch"
                    ? "bg-amber-500"
                    : "bg-emerald-600"
              }`}
              style={{ width: `${peakPosition}%` }}
            />
            <div
              className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-0.5 h-5 bg-blue-700"
              style={{ left: `${thresholdRatio}%` }}
              title={`Alert threshold: ${risk.thresholdPct}%`}
            />
          </div>
          <div className="flex items-center justify-between text-xs text-slate-500 mt-2">
            <span>Threshold marker at {risk.thresholdPct}%</span>
            <span className="font-mono tabular-nums">
              {risk.netExpectedSaving >= 0
                ? `Save ${formatINR(risk.netExpectedSaving)} by acting`
                : `Wait saves ${formatINR(Math.abs(risk.netExpectedSaving))}`}
            </span>
          </div>
        </div>
      </div>
    </section>
  );
}
