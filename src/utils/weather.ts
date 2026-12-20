import type {
  BackupSlot,
  EventLocation,
  ForecastResult,
  HourlyForecastPoint,
  PlannedEvent,
  RiskAssessment,
  RiskLevel,
} from "../types";
import { MAZHAIMATE_CONFIG } from "../config/defaults";

export interface EnsembleResult {
  used: boolean;
  probability: number;
  hourly: number[];
  ruinProbability: number;
  wettestHour: string | null;
  expectedMm: number;
  sessionPruin: Array<{ name: string; probability: number }>;
  fetchedAt: string;
  sourceNote: string;
}

export async function fetchEnsembleProbability(
  event: PlannedEvent,
  rainTolerance: "light" | "moderate" | "heavy"
): Promise<EnsembleResult> {
  const fetchedAt = new Date().toISOString();
  const threshold = MAZHAIMATE_CONFIG.rainThresholdsMmPerHour[rainTolerance];
  const params = new URLSearchParams({
    latitude: event.location.latitude.toFixed(4),
    longitude: event.location.longitude.toFixed(4),
    hourly: "precipitation",
    models: MAZHAIMATE_CONFIG.ensembleModel,
    forecast_days: "16",
    timezone: event.location.timezone || "Asia/Kolkata",
  });
  try {
    const response = await fetch(`${MAZHAIMATE_CONFIG.ensembleUrl}?${params}`);
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const data = await response.json() as { hourly?: Record<string, unknown[]> };
    const time = (data.hourly?.time as string[] | undefined) ?? [];
    const memberKeys = Object.keys(data.hourly ?? {}).filter((key) => /^precipitation_member\d+/i.test(key));
    if (!time.length || !memberKeys.length) throw new Error("No ensemble member series returned");
    const start = parseLocalDateTimeMs(event.startDate);
    const end = parseLocalDateTimeMs(event.endDate);
    const probabilities: number[] = [];
    const hourlyTimes: string[] = [];
    const hourlyMemberValues: Array<number[]> = [];
    time.forEach((timeString, hourIndex) => {
      const timestamp = parseLocalDateTimeMs(timeString);
      if (timestamp < start - MAZHAIMATE_CONFIG.setupBufferHours * 3600_000 || timestamp > end + MAZHAIMATE_CONFIG.setupBufferHours * 3600_000) return;
      const harmfulMembers = memberKeys.filter((key) => Number((data.hourly?.[key] as number[])[hourIndex] ?? 0) >= threshold).length;
      probabilities.push(memberKeys.length ? harmfulMembers / memberKeys.length : 0);
      hourlyTimes.push(timeString);
      hourlyMemberValues.push(memberKeys.map((key) => Number((data.hourly?.[key] as number[])[hourIndex] ?? 0)));
    });
    const memberRuins = memberKeys.map((_, memberIndex) => {
      const values = hourlyMemberValues.map((hour) => hour[memberIndex] ?? 0);
      return values.some((value) => value >= threshold);
    });
    const ruinProbability = memberKeys.length ? memberRuins.filter(Boolean).length / memberKeys.length : 0;
    const sessionPruin = (event.sessions ?? []).map((session) => {
      const from = parseLocalDateTimeMs(session.from) - session.setupBufferMinutes * 60000;
      const to = parseLocalDateTimeMs(session.to) + session.packUpBufferMinutes * 60000;
      const memberRuined = memberKeys.map((_, memberIndex) => {
        return time.some((timeString, hourIndex) => {
          const timestamp = parseLocalDateTimeMs(timeString);
          return timestamp >= from && timestamp <= to &&
            Number((data.hourly?.[memberKeys[memberIndex]] as number[])[hourIndex] ?? 0) >= threshold;
        });
      });
      return { name: session.name, probability: memberKeys.length ? memberRuined.filter(Boolean).length / memberKeys.length : 0 };
    });
    const wettestIndex = hourlyMemberValues.length
      ? hourlyMemberValues
          .map((hour, index) => ({ index, value: hour.reduce((sum, value) => sum + value, 0) / hour.length }))
          .sort((a, b) => b.value - a.value)[0].index
      : -1;
    const expectedMm = hourlyMemberValues.length
      ? hourlyMemberValues.reduce((sum, hour) => sum + hour.reduce((total, value) => total + value, 0) / hour.length, 0)
      : 0;
    return {
      used: true,
      probability: Math.round(ruinProbability * 100),
      hourly: probabilities,
      ruinProbability,
      wettestHour: wettestIndex >= 0 ? hourlyTimes[wettestIndex] : null,
      expectedMm: Number(expectedMm.toFixed(1)),
      sessionPruin,
      fetchedAt,
      sourceNote: `Open-Meteo ensemble ${MAZHAIMATE_CONFIG.ensembleModel}`,
    };
  } catch (error) {
    return {
      used: false,
      probability: 0,
      hourly: [],
      ruinProbability: 0,
      wettestHour: null,
      expectedMm: 0,
      sessionPruin: [],
      fetchedAt,
      sourceNote: `Ensemble unavailable (${error instanceof Error ? error.message : "request failed"}); fallback to deterministic precipitation probability`,
    };
  }
}

export function decodeWeatherCode(code: number): { en: string; ta: string } {
  if (code === 0) return { en: "Clear sky", ta: "தெளிவான வானம்" };
  if (code === 1) return { en: "Mainly clear", ta: "பெரும்பாலும் தெளிவு" };
  if (code === 2) return { en: "Partly cloudy", ta: "சற்று மேகமூட்டம்" };
  if (code === 3) return { en: "Overcast", ta: "முழு மேகமூட்டம்" };
  if (code === 45 || code === 48) return { en: "Fog or mist", ta: "பனிமூட்டம்" };
  if (code >= 51 && code <= 55) return { en: "Light drizzle", ta: "லேசான தூறல்" };
  if (code === 56 || code === 57) return { en: "Cold drizzle", ta: "குளிர் தூறல்" };
  if (code === 61) return { en: "Light rain", ta: "லேசான மழை" };
  if (code === 63) return { en: "Moderate rain", ta: "மிதமான மழை" };
  if (code === 65) return { en: "Heavy rain", ta: "கனமழை" };
  if (code === 66 || code === 67) return { en: "Freezing rain", ta: "குளிர் மழை" };
  if (code === 80) return { en: "Light showers", ta: "லேசான மழைத்தூறல்" };
  if (code === 81) return { en: "Passing showers", ta: "விட்டுவிட்டு மழை" };
  if (code === 82) return { en: "Heavy downpour", ta: "பலத்த மழை" };
  if (code >= 95 && code <= 99) return { en: "Thunderstorm", ta: "இடி மின்னல் மழை" };
  return { en: "Variable clouds", ta: "மாறும் வானிலை" };
}

export async function searchLocations(query: string): Promise<EventLocation[]> {
  const trimmed = query.trim();
  if (trimmed.length < 2) return [];

  const url = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(
    trimmed
  )}&count=6&language=en&format=json`;

  const response = await fetch(url);
  if (!response.ok) {
    throw new Error("Could not search locations right now.");
  }

  const data = (await response.json()) as {
    results?: Array<{
      name: string;
      admin1?: string;
      country?: string;
      latitude: number;
      longitude: number;
      timezone?: string;
    }>;
  };

  if (!data.results || data.results.length === 0) return [];

  return data.results.map((item) => ({
    name: item.name,
    admin1: item.admin1,
    country: item.country,
    latitude: item.latitude,
    longitude: item.longitude,
    timezone: item.timezone || "Asia/Kolkata",
  }));
}

function parseLocalDateTimeMs(value: string): number {
  const [datePart, timePart = "00:00"] = value.split("T");
  const [y, m, d] = datePart.split("-").map(Number);
  const [hh, mm] = timePart.split(":").map(Number);
  return Date.UTC(y, (m || 1) - 1, d || 1, hh || 0, mm || 0, 0);
}

export function toLocalInputValue(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(
    date.getDate()
  )}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export async function fetchEventForecast(
  event: PlannedEvent
): Promise<ForecastResult> {
  const { latitude, longitude, timezone } = event.location;
  const tz = timezone || "Asia/Kolkata";

  const params = new URLSearchParams({
    latitude: latitude.toFixed(4),
    longitude: longitude.toFixed(4),
    hourly:
      "temperature_2m,apparent_temperature,relative_humidity_2m,precipitation_probability,precipitation,weather_code,wind_speed_10m,wind_gusts_10m,cape,cloud_cover",
    forecast_days: "16",
    timezone: tz,
  });

  const url = `https://api.open-meteo.com/v1/forecast?${params.toString()}`;
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`Open-Meteo returned HTTP ${response.status}.`);
  }

  const data = (await response.json()) as {
    timezone?: string;
    hourly?: {
      time: string[];
      temperature_2m: number[];
      apparent_temperature: number[];
      relative_humidity_2m: number[];
      precipitation_probability: number[];
      precipitation: number[];
      weather_code: number[];
      wind_speed_10m: number[];
      wind_gusts_10m: number[];
      cape: number[];
      cloud_cover: number[];
    };
  };

  if (!data.hourly?.time?.length) {
    throw new Error("Open-Meteo returned no hourly forecast points.");
  }

  const hourly: HourlyForecastPoint[] = data.hourly.time.map((timeStr, idx) => {
    const code = data.hourly!.weather_code?.[idx] ?? 0;
    const decoded = decodeWeatherCode(code);
    return {
      time: timeStr,
      timestamp: parseLocalDateTimeMs(timeStr),
      rainProbability: Number(data.hourly!.precipitation_probability?.[idx] ?? 0),
      precipitationMm: Number(data.hourly!.precipitation?.[idx] ?? 0),
      temperatureC: Number(data.hourly!.temperature_2m?.[idx] ?? 0),
      apparentTemperatureC: Number(data.hourly!.apparent_temperature?.[idx] ?? 0),
      humidityPct: Number(data.hourly!.relative_humidity_2m?.[idx] ?? 0),
      windKmh: Number(data.hourly!.wind_speed_10m?.[idx] ?? 0),
      windGustKmh: Number(data.hourly!.wind_gusts_10m?.[idx] ?? 0),
      cape: Number(data.hourly!.cape?.[idx] ?? 0),
      cloudPct: Number(data.hourly!.cloud_cover?.[idx] ?? 0),
      weatherCode: code,
      conditionEn: decoded.en,
      conditionTa: decoded.ta,
    };
  });

  const startMs = parseLocalDateTimeMs(event.startDate);
  const endMs = Math.max(startMs + 3600_000, parseLocalDateTimeMs(event.endDate));
  const lastForecastMs = hourly[hourly.length - 1].timestamp;
  const firstForecastMs = hourly[0].timestamp;

  const outOfRange = startMs > lastForecastMs || endMs < firstForecastMs;

  let windowPoints = hourly.filter(
    (p) => p.timestamp >= startMs - 3600_000 && p.timestamp <= endMs + 1000
  );

  if (windowPoints.length === 0) {
    windowPoints = hourly.slice(0, Math.min(8, hourly.length));
  }

  const contextStart = startMs - 24 * 3600_000;
  const contextEnd = endMs + 24 * 3600_000;
  let extendedPoints = hourly.filter(
    (p) => p.timestamp >= contextStart && p.timestamp <= contextEnd
  );
  if (extendedPoints.length === 0) {
    extendedPoints = hourly.slice(0, Math.min(72, hourly.length));
  }

  const sourceNote = outOfRange
    ? "Selected dates fall outside Open-Meteo's live 16-day forecast horizon. Showing nearest available window."
    : `Live Open-Meteo hourly forecast (${data.timezone || tz})`;

  return {
    fetchedAt: new Date().toISOString(),
    timezone: data.timezone || tz,
    hourly,
    windowPoints,
    extendedPoints,
    sourceNote,
    outOfRange,
  };
}

function findBestBackupSlot(
  hourly: HourlyForecastPoint[],
  windowPoints: HourlyForecastPoint[],
  eventStartMs: number
): BackupSlot | null {
  const durationHours = Math.max(2, Math.min(12, windowPoints.length));
  if (hourly.length < durationHours + 1) return null;

  const startHourOfDay = new Date(eventStartMs).getUTCHours();
  let best: BackupSlot | null = null;
  let bestScore = Number.POSITIVE_INFINITY;

  const maxSearchEnd = Math.min(hourly.length - durationHours, 24 * 7);
  for (let i = 0; i <= maxSearchEnd; i++) {
    const slice = hourly.slice(i, i + durationHours);
    const sliceStart = slice[0].timestamp;
    // Skip overlapping slots close to original window start
    if (Math.abs(sliceStart - eventStartMs) < 4 * 3600_000) continue;

    // Prefer similar time of day (within 4 hours) so backup feels realistic
    const slotHour = new Date(sliceStart).getUTCHours();
    const hourDiff = Math.min(
      Math.abs(slotHour - startHourOfDay),
      24 - Math.abs(slotHour - startHourOfDay)
    );
    if (hourDiff > 4) continue;

    const peakProbability = Math.max(...slice.map((p) => p.rainProbability));
    const totalRainMm = slice.reduce((acc, p) => acc + p.precipitationMm, 0);
    const avgTempC = slice.reduce((acc, p) => acc + p.temperatureC, 0) / slice.length;

    const score = peakProbability * 1.6 + totalRainMm * 8 + hourDiff * 1.5;
    if (score < bestScore) {
      bestScore = score;
      best = {
        startTime: slice[0].time,
        endTime: slice[slice.length - 1].time,
        peakProbability,
        totalRainMm: Number(totalRainMm.toFixed(1)),
        avgTempC: Number(avgTempC.toFixed(1)),
      };
    }
  }

  return best;
}

export function evaluateRisk(
  event: PlannedEvent,
  forecast: ForecastResult | null
): RiskAssessment {
  const safeLoss = Math.max(1, event.potentialLoss);
  const safeCost = Math.max(0, event.preventiveCost);
  const rawRatio = safeCost / safeLoss;
  const thresholdPct = Math.min(100, Math.max(1, Math.round(rawRatio * 100)));

  if (!forecast || forecast.windowPoints.length === 0) {
    return {
      thresholdPct,
      peakProbability: 0,
      avgProbability: 0,
      totalRainMm: 0,
      maxWindKmh: 0,
      peakPoint: null,
      hoursAboveThreshold: 0,
      expectedLossUnprotected: 0,
      netExpectedSaving: -safeCost,
      recommendation: "clear",
      verdictEn: "Loading forecast data",
      verdictTa: "வானிலை தகவல் ஏற்றப்படுகிறது",
      rationaleEn: "Waiting for live Open-Meteo probabilities to compare against your alert threshold.",
      rationaleTa: "நேரடி மழை வாய்ப்புகள் கிடைத்ததும் முடிவு கணக்கிடப்படும்.",
      backupSlot: null,
    };
  }

  const pts = forecast.windowPoints;
  let peakPoint = pts[0];
  let sumProb = 0;
  let totalRainMm = 0;
  let maxWindKmh = 0;
  let hoursAboveThreshold = 0;

  for (const p of pts) {
    if (p.rainProbability > peakPoint.rainProbability) {
      peakPoint = p;
    } else if (
      p.rainProbability === peakPoint.rainProbability &&
      p.precipitationMm > peakPoint.precipitationMm
    ) {
      peakPoint = p;
    }
    sumProb += p.rainProbability;
    totalRainMm += p.precipitationMm;
    if (p.windKmh > maxWindKmh) maxWindKmh = p.windKmh;
    if (p.rainProbability >= thresholdPct) hoursAboveThreshold += 1;
  }

  const peakProbability = peakPoint.rainProbability;
  const avgProbability = Math.round(sumProb / pts.length);
  const pFraction = peakProbability / 100;
  const expectedLossUnprotected = Math.round(pFraction * safeLoss);
  const netExpectedSaving = Math.round(expectedLossUnprotected - safeCost);

  const watchFloor = Math.max(5, thresholdPct - 12);
  let recommendation: RiskLevel = "clear";
  if (peakProbability >= thresholdPct) {
    recommendation = "action";
  } else if (peakProbability >= watchFloor || totalRainMm >= 1.5) {
    recommendation = "watch";
  }

  const startMs = parseLocalDateTimeMs(event.startDate);
  const backupSlot = findBestBackupSlot(forecast.hourly, pts, startMs);

  let verdictEn = "Proceed as Planned";
  let verdictTa = "திட்டப்படி நடத்தலாம்";
  let rationaleEn = `Peak rain chance (${peakProbability}%) stays comfortably below your cost-based threshold (${thresholdPct}%). Holding off on backup spend saves an estimated ₹${Math.max(0, Math.round(safeCost - expectedLossUnprotected)).toLocaleString("en-IN")}.`;
  let rationaleTa = `அதிகபட்ச மழை வாய்ப்பு (${peakProbability}%) உங்கள் எச்சரிக்கை வரம்பான ${thresholdPct}% ஐ விட குறைவாக உள்ளது. மாற்று ஏற்பாட்டின் தேவையில்லை.`;

  if (recommendation === "watch") {
    verdictEn = "Monitor Closely";
    verdictTa = "கவனத்துடன் கண்காணிக்கவும்";
    rationaleEn = `Peak rain chance (${peakProbability}%) is approaching your ${thresholdPct}% alert threshold (${totalRainMm.toFixed(1)} mm expected). Keep your vendor on standby before the cutoff.`;
    rationaleTa = `மழை வாய்ப்பு (${peakProbability}%) உங்கள் ${thresholdPct}% வரம்பை நெருங்குகிறது (${totalRainMm.toFixed(1)} மி.மீ.). இறுதி நேரத்திற்கு முன் ஏற்பாட்டாளர்களை தயார் நிலையில் வைக்கவும்.`;
  } else if (recommendation === "action") {
    verdictEn = "Activate Rain Backup";
    verdictTa = "மழை மாற்று ஏற்பாட்டைச் செயல்படுத்தவும்";
    rationaleEn = `Peak rain chance (${peakProbability}%) exceeds your ${thresholdPct}% cost-loss threshold. Expected unprotected loss (₹${expectedLossUnprotected.toLocaleString("en-IN")}) exceeds backup cost (₹${safeCost.toLocaleString("en-IN")}) by ₹${Math.max(0, netExpectedSaving).toLocaleString("en-IN")}.`;
    rationaleTa = `அதிகபட்ச மழை வாய்ப்பு (${peakProbability}%) உங்கள் ${thresholdPct}% வரம்பைத் தாண்டிவிட்டது. எதிர்பார்க்கப்படும் இழப்பு (₹${expectedLossUnprotected.toLocaleString("en-IN")}) பாதுகாப்பு செலவை (₹${safeCost.toLocaleString("en-IN")}) விட அதிகம்.`;
  }

  return {
    thresholdPct,
    peakProbability,
    avgProbability,
    totalRainMm: Number(totalRainMm.toFixed(1)),
    maxWindKmh: Math.round(maxWindKmh),
    peakPoint,
    hoursAboveThreshold,
    expectedLossUnprotected,
    netExpectedSaving,
    recommendation,
    verdictEn,
    verdictTa,
    rationaleEn,
    rationaleTa,
    backupSlot,
  };
}

export function getDecisionCutoffMs(event: PlannedEvent): number {
  const [datePart, timePart = "00:00"] = event.startDate.split("T");
  const [y, m, d] = datePart.split("-").map(Number);
  const [hh, mm] = timePart.split(":").map(Number);
  const startLocal = new Date(y, (m || 1) - 1, d || 1, hh || 0, mm || 0, 0).getTime();
  return startLocal - Math.max(0, event.decisionLeadHours) * 3600_000;
}
