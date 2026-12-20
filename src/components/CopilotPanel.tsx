import { useState, type FormEvent } from "react";
import { Mic, Send } from "lucide-react";
import type {
  CopilotMessage,
  ForecastResult,
  LanguageMode,
  PlannedEvent,
  RiskAssessment,
} from "../types";
import { formatShortDateTime } from "../utils/messages";

interface SpeechRecognitionResultEvent extends Event {
  results: ArrayLike<ArrayLike<{ transcript: string }>>;
}

interface SpeechRecognitionLike {
  lang: string;
  continuous: boolean;
  onresult: ((event: SpeechRecognitionResultEvent) => void) | null;
  onerror: ((event: Event) => void) | null;
  start(): void;
}

declare global {
  interface Window {
    SpeechRecognition?: new () => SpeechRecognitionLike;
    webkitSpeechRecognition?: new () => SpeechRecognitionLike;
  }
}

interface CopilotPanelProps {
  event: PlannedEvent;
  forecast: ForecastResult | null;
  risk: RiskAssessment;
  language: LanguageMode;
}

const SUGGESTED_PROMPTS = [
  "Should we book the rain backup right now?",
  "Draft a short WhatsApp update in Tamil for elders.",
  "What if guest count doubles or decor loss rises by 50%?",
  "மழை வந்தால் எத்தனை மணிக்கு நிகழ்ச்சியை மாற்ற வேண்டும்?",
];

export function CopilotPanel({
  event,
  forecast,
  risk,
  language,
}: CopilotPanelProps) {
  const [messages, setMessages] = useState<CopilotMessage[]>([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [speechNote, setSpeechNote] = useState("");

  const startVoiceInput = () => {
    const SpeechRecognition = window.SpeechRecognition ?? window.webkitSpeechRecognition;
    if (!SpeechRecognition) {
      setSpeechNote("Speech input is not supported by this browser.");
      return;
    }
    const recognition = new SpeechRecognition();
    recognition.lang = language === "ta" ? "ta-IN" : "en-IN";
    recognition.continuous = false;
    recognition.onresult = (event) => {
      const transcript = event.results[0]?.[0]?.transcript;
      if (transcript) {
        setInput((value) => `${value}${value ? " " : ""}${transcript}`);
        setSpeechNote("Speech recognized. Review before sending.");
      }
    };
    recognition.onerror = () => setSpeechNote("Speech recognition failed; type your plan instead.");
    setSpeechNote("Listening…");
    recognition.start();
  };

  const sendQuestion = async (rawQuestion: string) => {
    const question = rawQuestion.trim();
    if (!question || loading) return;

    const userMsg: CopilotMessage = {
      id: `u-${Date.now()}`,
      role: "user",
      content: question,
      createdAt: new Date().toLocaleTimeString("en-IN", {
        hour: "2-digit",
        minute: "2-digit",
      }),
    };

    setMessages((prev) => [...prev, userMsg]);
    setInput("");
    setLoading(true);

    const eventContext = {
      title: event.title,
      category: event.category,
      location: `${event.location.name}, ${event.location.admin1 || event.location.country || ""}`,
      startDate: formatShortDateTime(event.startDate),
      endDate: formatShortDateTime(event.endDate),
      guestCount: event.guestCount,
      preventiveCostINR: event.preventiveCost,
      potentialLossINR: event.potentialLoss,
      costLossThresholdPct: risk.thresholdPct,
      decisionLeadHours: event.decisionLeadHours,
      backupPlan: event.backupPlan,
      forecastOutOfRange: forecast?.outOfRange ?? false,
      peakRainProbabilityPct: risk.peakProbability,
      peakTime: risk.peakPoint ? formatShortDateTime(risk.peakPoint.time) : null,
      totalExpectedRainMm: risk.totalRainMm,
      maxWindKmh: risk.maxWindKmh,
      hoursAboveThreshold: risk.hoursAboveThreshold,
      expectedLossUnprotectedINR: risk.expectedLossUnprotected,
      netExpectedSavingINR: risk.netExpectedSaving,
      recommendation: risk.recommendation,
      verdict: risk.verdictEn,
      drierBackupSlot: risk.backupSlot
        ? `${formatShortDateTime(risk.backupSlot.startTime)} (${risk.backupSlot.peakProbability}% rain, ${risk.backupSlot.totalRainMm} mm)`
        : null,
    };

    try {
      const response = await fetch("/api/copilot", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ question, language, eventContext }),
      });

      const responseText = await response.text();
      let data: { answer?: string; error?: string };
      try {
        data = JSON.parse(responseText) as { answer?: string; error?: string };
      } catch {
        const contentType = response.headers.get("content-type") ?? "unknown content type";
        throw new Error(
          `Copilot server returned HTTP ${response.status} (${contentType}), not JSON. Start the app server and configure GROQ_API_KEY.`
        );
      }
      if (!response.ok || !data.answer) {
        throw new Error(data.error || `Groq request failed (HTTP ${response.status}).`);
      }

      setMessages((prev) => [
        ...prev,
        {
          id: `a-${Date.now()}`,
          role: "assistant",
          content: data.answer!,
          createdAt: new Date().toLocaleTimeString("en-IN", {
            hour: "2-digit",
            minute: "2-digit",
          }),
        },
      ]);
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        {
          id: `e-${Date.now()}`,
          role: "assistant",
          content:
            err instanceof Error
              ? err.message
              : "Could not reach MazhaiMate Copilot.",
          createdAt: new Date().toLocaleTimeString("en-IN", {
            hour: "2-digit",
            minute: "2-digit",
          }),
          error: true,
        },
      ]);
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    void sendQuestion(input);
  };

  return (
    <section
      id="copilot"
      className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col gap-5"
    >
      <div className="border-b border-slate-100 pb-4">
        <h2 className="text-lg font-semibold text-slate-900">
          Planning Copilot
        </h2>
        <p className="text-sm text-slate-600 mt-1">
          Ask questions in English or Tamil using your live Open-Meteo forecast and cost-loss
          threshold.
        </p>
      </div>

      {/* Quick prompts */}
      <div className="flex flex-wrap gap-2">
        {SUGGESTED_PROMPTS.map((prompt) => (
          <button
            key={prompt}
            type="button"
            disabled={loading}
            onClick={() => void sendQuestion(prompt)}
            className="text-left px-3 py-1.5 text-xs text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors cursor-pointer disabled:opacity-50"
          >
            {prompt}
          </button>
        ))}
      </div>

      {/* Messages area */}
      <div className="min-h-[160px] max-h-[340px] overflow-y-auto flex flex-col gap-3 pr-1">
        {messages.length === 0 ? (
          <div className="py-8 text-center text-sm text-slate-500 border border-dashed border-slate-200 rounded-lg">
            Ask a timing, budget, or guest communication question for{" "}
            <span className="font-medium text-slate-700">{event.title}</span>.
          </div>
        ) : (
          messages.map((msg) => (
            <div
              key={msg.id}
              className={`rounded-lg px-4 py-3 text-sm leading-relaxed ${
                msg.role === "user"
                  ? "bg-slate-900 text-white self-end max-w-[85%]"
                  : msg.error
                    ? "bg-red-50 text-red-800 border border-red-200 self-start max-w-[90%]"
                    : "bg-slate-50 text-slate-800 border border-slate-200 self-start max-w-[90%]"
              }`}
            >
              <div className="whitespace-pre-wrap">{msg.content}</div>
              <div
                className={`text-[11px] font-mono mt-1.5 ${
                  msg.role === "user" ? "text-slate-300" : "text-slate-400"
                }`}
              >
                {msg.createdAt}
              </div>
            </div>
          ))
        )}
        {loading && (
          <div className="rounded-lg px-4 py-3 text-sm text-slate-500 bg-slate-50 border border-slate-200 self-start">
            Analyzing forecast and cost threshold…
          </div>
        )}
      </div>

      <form onSubmit={handleSubmit} className="flex items-center gap-2">
        <input
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Ask in English or தமிழ் (e.g., Should we rent a tent?)"
          className="flex-1 px-3.5 py-2.5 text-sm text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
        />
        <button type="button" onClick={startVoiceInput} aria-label="Speak your event plan" className="p-2.5 rounded-lg border border-slate-300">
          <Mic className="w-4 h-4" />
        </button>
        <button
          type="submit"
          disabled={loading || !input.trim()}
          className="inline-flex items-center gap-1.5 px-4 py-2.5 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
        >
          <Send className="w-4 h-4" />
          Ask
        </button>
      </form>
      {speechNote && <p className="text-xs text-slate-500">{speechNote} · Speech input may be processed by the browser's speech service.</p>}
    </section>
  );
}
