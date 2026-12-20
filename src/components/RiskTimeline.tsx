import { useState } from "react";
import {
  Bar,
  CartesianGrid,
  Cell,
  ComposedChart,
  Line,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { ArrowRight, RefreshCw } from "lucide-react";
import type {
  ForecastResult,
  LanguageMode,
  PlannedEvent,
  RiskAssessment,
} from "../types";
import { formatHourLabel, formatShortDateTime } from "../utils/messages";

interface RiskTimelineProps {
  event: PlannedEvent;
  forecast: ForecastResult | null;
  risk: RiskAssessment;
  loading: boolean;
  error: string | null;
  language: LanguageMode;
  onRefresh: () => void;
  onApplyBackupSlot: (startTime: string, endTime: string) => void;
}

interface ChartDatum {
  label: string;
  fullTime: string;
  rainProbability: number;
  precipitationMm: number;
  temperatureC: number;
  windKmh: number;
  humidityPct: number;
  conditionEn: string;
  conditionTa: string;
}

export function RiskTimeline({
  event,
  forecast,
  risk,
  loading,
  error,
  language,
  onRefresh,
  onApplyBackupSlot,
}: RiskTimelineProps) {
  const [rangeMode, setRangeMode] = useState<"window" | "extended">("window");

  const points =
    rangeMode === "window"
      ? forecast?.windowPoints ?? []
      : forecast?.extendedPoints ?? [];

  const chartData: ChartDatum[] = points.map((p) => ({
    label: formatHourLabel(p.time),
    fullTime: p.time,
    rainProbability: p.rainProbability,
    precipitationMm: p.precipitationMm,
    temperatureC: p.temperatureC,
    windKmh: p.windKmh,
    humidityPct: p.humidityPct,
    conditionEn: p.conditionEn,
    conditionTa: p.conditionTa,
  }));

  const barColor = (prob: number) => {
    if (prob >= risk.thresholdPct) return "#DC2626";
    if (prob >= Math.max(5, risk.thresholdPct - 12)) return "#D97706";
    return "#3B82F6";
  };

  return (
    <section
      id="timeline"
      className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col gap-6"
    >
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 border-b border-slate-100 pb-4">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">
            Live Open-Meteo Risk Timeline
          </h2>
          <p className="text-sm text-slate-600 mt-1">
            {forecast
              ? forecast.sourceNote
              : `Fetching hourly rain probability for ${event.location.name}…`}
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
            <button
              type="button"
              onClick={() => setRangeMode("window")}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                rangeMode === "window"
                  ? "bg-white text-slate-900 shadow-xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              Event Window
            </button>
            <button
              type="button"
              onClick={() => setRangeMode("extended")}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                rangeMode === "extended"
                  ? "bg-white text-slate-900 shadow-xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              ±24h Context
            </button>
          </div>
          <button
            type="button"
            onClick={onRefresh}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
            aria-label="Refresh live forecast"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
            Refresh
          </button>
        </div>
      </div>

      {error && (
        <div className="p-4 rounded-lg bg-red-50 border border-red-200 text-sm text-red-800 flex items-center justify-between gap-4">
          <span>Could not load live weather data: {error}</span>
          <button
            type="button"
            onClick={onRefresh}
            className="px-3 py-1.5 text-xs font-medium bg-white border border-red-200 rounded-md hover:bg-red-100 whitespace-nowrap shrink-0 cursor-pointer"
          >
            Retry
          </button>
        </div>
      )}

      {loading && !forecast && (
        <div className="h-[290px] w-full rounded-lg bg-slate-50 animate-pulse flex items-center justify-center text-sm text-slate-500">
          Loading Open-Meteo hourly forecast…
        </div>
      )}

      {!loading && chartData.length > 0 && (
        <div className="flex flex-col gap-3">
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-slate-600">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-xs bg-blue-500" />
              Below threshold
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-xs bg-amber-500" />
              Approaching ({Math.max(5, risk.thresholdPct - 12)}%–{risk.thresholdPct - 1}%)
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-xs bg-red-600" />
              Alert triggered (≥{risk.thresholdPct}%)
            </span>
            <span className="inline-flex items-center gap-1.5 font-mono">
              <span className="w-4 h-0 border-t-2 border-dashed border-blue-700" />
              Cost threshold p* ({risk.thresholdPct}%)
            </span>
          </div>

          <div className="h-[300px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart
                data={chartData}
                margin={{ top: 16, right: 16, left: -12, bottom: 8 }}
              >
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E2E8F0" />
                <XAxis
                  dataKey="label"
                  tick={{ fontSize: 11, fill: "#64748B" }}
                  tickLine={false}
                  axisLine={{ stroke: "#CBD5E1" }}
                  minTickGap={22}
                />
                <YAxis
                  yAxisId="prob"
                  domain={[0, 100]}
                  tickFormatter={(v) => `${v}%`}
                  tick={{ fontSize: 11, fill: "#64748B" }}
                  tickLine={false}
                  axisLine={false}
                />
                <YAxis
                  yAxisId="mm"
                  orientation="right"
                  tickFormatter={(v) => `${v}mm`}
                  tick={{ fontSize: 11, fill: "#64748B" }}
                  tickLine={false}
                  axisLine={false}
                  width={46}
                />
                <Tooltip
                  content={({ active, payload }) => {
                    if (!active || !payload || !payload.length) return null;
                    const d = payload[0].payload as ChartDatum;
                    const condition =
                      language === "ta" ? d.conditionTa : d.conditionEn;
                    const over = d.rainProbability >= risk.thresholdPct;
                    return (
                      <div className="bg-slate-900 text-white rounded-lg p-3 text-xs shadow-lg max-w-[240px]">
                        <div className="font-medium mb-1">
                          {formatShortDateTime(d.fullTime)}
                        </div>
                        <div className="text-slate-300 mb-2">{condition}</div>
                        <div className="grid grid-cols-2 gap-x-4 gap-y-1 font-mono tabular-nums">
                          <span className="text-slate-400">Rain chance</span>
                          <span className={over ? "text-red-300 font-semibold" : "text-white"}>
                            {d.rainProbability}%
                          </span>
                          <span className="text-slate-400">Volume</span>
                          <span>{d.precipitationMm.toFixed(1)} mm</span>
                          <span className="text-slate-400">Temp</span>
                          <span>{d.temperatureC.toFixed(1)} °C</span>
                          <span className="text-slate-400">Wind</span>
                          <span>{Math.round(d.windKmh)} km/h</span>
                          <span className="text-slate-400">Humidity</span>
                          <span>{d.humidityPct}%</span>
                        </div>
                      </div>
                    );
                  }}
                />
                <ReferenceLine
                  yAxisId="prob"
                  y={risk.thresholdPct}
                  stroke="#1D4ED8"
                  strokeDasharray="6 4"
                  strokeWidth={2}
                />
                <Bar
                  yAxisId="prob"
                  dataKey="rainProbability"
                  name="Rain probability"
                  radius={[4, 4, 0, 0]}
                  maxBarSize={36}
                >
                  {chartData.map((entry) => (
                    <Cell key={entry.fullTime} fill={barColor(entry.rainProbability)} />
                  ))}
                </Bar>
                <Line
                  yAxisId="mm"
                  type="monotone"
                  dataKey="precipitationMm"
                  name="Rainfall (mm)"
                  stroke="#0F172A"
                  strokeWidth={2}
                  dot={false}
                />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}

      {/* Backup drier slot recommendation */}
      {risk.backupSlot && (
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 p-4 rounded-lg bg-slate-50 border border-slate-200">
          <div>
            <div className="text-xs font-medium text-slate-500">
              Drier nearby window found in live forecast
            </div>
            <div className="text-sm font-semibold text-slate-900 mt-0.5">
              {formatShortDateTime(risk.backupSlot.startTime)} to{" "}
              {formatShortDateTime(risk.backupSlot.endTime)}
            </div>
            <div className="text-xs text-slate-600 mt-1 font-mono tabular-nums">
              Peak {risk.backupSlot.peakProbability}% · {risk.backupSlot.totalRainMm} mm · Avg{" "}
              {risk.backupSlot.avgTempC} °C
            </div>
          </div>
          <button
            type="button"
            onClick={() =>
              onApplyBackupSlot(risk.backupSlot!.startTime, risk.backupSlot!.endTime)
            }
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-slate-900 bg-white border border-slate-300 rounded-lg hover:bg-slate-100 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Test this slot
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Hourly Breakdown Table */}
      {forecast && forecast.windowPoints.length > 0 && (
        <div>
          <div className="flex items-baseline justify-between mb-3">
            <h3 className="text-sm font-semibold text-slate-900">
              Event Window Hourly Breakdown
            </h3>
            <span className="text-xs text-slate-500 font-mono tabular-nums">
              {forecast.windowPoints.length} hours · {risk.hoursAboveThreshold} above threshold
            </span>
          </div>
          <div className="overflow-x-auto border border-slate-200 rounded-lg">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs font-medium text-slate-600">
                  <th className="py-2.5 px-3 whitespace-nowrap">Time</th>
                  <th className="py-2.5 px-3 whitespace-nowrap">Condition</th>
                  <th className="py-2.5 px-3 text-right whitespace-nowrap">Rain %</th>
                  <th className="py-2.5 px-3 text-right whitespace-nowrap">Volume</th>
                  <th className="py-2.5 px-3 text-right whitespace-nowrap">Temp</th>
                  <th className="py-2.5 px-3 text-right whitespace-nowrap">Wind</th>
                  <th className="py-2.5 px-3 text-right whitespace-nowrap">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {forecast.windowPoints.map((pt) => {
                  const over = pt.rainProbability >= risk.thresholdPct;
                  const watch =
                    !over && pt.rainProbability >= Math.max(5, risk.thresholdPct - 12);
                  return (
                    <tr key={pt.time} className="hover:bg-slate-50/80 transition-colors">
                      <td className="py-2.5 px-3 font-mono text-xs tabular-nums text-slate-800 whitespace-nowrap">
                        {formatHourLabel(pt.time)}
                      </td>
                      <td className="py-2.5 px-3 text-xs text-slate-700 whitespace-nowrap">
                        {language === "ta"
                          ? pt.conditionTa
                          : language === "both"
                            ? `${pt.conditionEn} · ${pt.conditionTa}`
                            : pt.conditionEn}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono text-xs tabular-nums font-medium text-slate-900">
                        {pt.rainProbability}%
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono text-xs tabular-nums text-slate-600">
                        {pt.precipitationMm.toFixed(1)} mm
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono text-xs tabular-nums text-slate-600">
                        {pt.temperatureC.toFixed(1)}°
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono text-xs tabular-nums text-slate-600">
                        {Math.round(pt.windKmh)} km/h
                      </td>
                      <td className="py-2.5 px-3 text-right text-xs font-medium whitespace-nowrap">
                        {over ? (
                          <span className="text-red-700">Act</span>
                        ) : watch ? (
                          <span className="text-amber-700">Watch</span>
                        ) : (
                          <span className="text-emerald-700">Clear</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </section>
  );
}
