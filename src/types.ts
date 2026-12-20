export type LanguageMode = "en" | "ta" | "both";

export type RiskLevel = "clear" | "watch" | "action";

export interface EventLocation {
  name: string;
  admin1?: string;
  country?: string;
  latitude: number;
  longitude: number;
  timezone: string;
}

export interface PlannedEvent {
  id: string;
  title: string;
  category: string;
  location: EventLocation;
  startDate: string; // YYYY-MM-DDTHH:mm local time
  endDate: string; // YYYY-MM-DDTHH:mm local time
  guestCount: number;
  preventiveCost: number; // C (₹): shamiana / indoor hall / rain cover
  potentialLoss: number; // L (₹): loss if unprotected during rain
  decisionLeadHours: number; // Hours before startDate for go/no-go cutoff
  backupPlan: string;
  notes: string;
  fromDateTime?: string;
  toDateTime?: string;
  rainTolerance?: "light" | "moderate" | "heavy";
  costOfMoving?: number;
  lossIfRainedOut?: number;
  planBs?: Array<{ name: string; type: "venue" | "time" | "format"; cost: number; leadTimeHours: number }>;
  commitments?: Array<{ item: string; amount: number; cancelDeadline: string; refundable: boolean }>;
  contacts?: { organiser?: string; backup?: string };
  channels?: Array<"push" | "sms" | "email" | "voice">;
  language?: "en" | "ta";
  sessions?: Array<{ name: string; from: string; to: string; setupBufferMinutes: number; packUpBufferMinutes: number }>;
}

export interface HourlyForecastPoint {
  time: string; // ISO local timestamp YYYY-MM-DDTHH:mm
  timestamp: number;
  rainProbability: number; // 0..100 %
  precipitationMm: number; // mm
  temperatureC: number;
  humidityPct: number;
  windKmh: number;
  cloudPct?: number;
  apparentTemperatureC?: number;
  windGustKmh?: number;
  cape?: number;
  weatherCode: number;
  conditionEn: string;
  conditionTa: string;
}

export interface ForecastResult {
  fetchedAt: string;
  timezone: string;
  hourly: HourlyForecastPoint[];
  windowPoints: HourlyForecastPoint[];
  extendedPoints: HourlyForecastPoint[];
  sourceNote: string;
  outOfRange: boolean;
}

export interface BackupSlot {
  startTime: string;
  endTime: string;
  peakProbability: number;
  totalRainMm: number;
  avgTempC: number;
}

export interface RiskAssessment {
  thresholdPct: number; // p* = C / L * 100
  peakProbability: number; // p (%)
  avgProbability: number;
  totalRainMm: number;
  maxWindKmh: number;
  peakPoint: HourlyForecastPoint | null;
  hoursAboveThreshold: number;
  expectedLossUnprotected: number; // p * L
  netExpectedSaving: number; // p * L - C
  recommendation: RiskLevel;
  verdictEn: string;
  verdictTa: string;
  rationaleEn: string;
  rationaleTa: string;
  backupSlot: BackupSlot | null;
}

export interface CopilotMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  createdAt: string;
  error?: boolean;
}
