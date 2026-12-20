import { useEffect, useRef, useState } from "react";
import { Check, Copy, Download, Square, Volume2 } from "lucide-react";
import type { LanguageMode, PlannedEvent, RiskAssessment } from "../types";
import { generateMessages } from "../utils/messages";

interface MessagesPanelProps {
  event: PlannedEvent;
  risk: RiskAssessment;
  language: LanguageMode;
}

type MessageChannel = "guest" | "vendor" | "summary";

export function MessagesPanel({ event, risk, language }: MessagesPanelProps) {
  const [channel, setChannel] = useState<MessageChannel>("guest");
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [voiceLoading, setVoiceLoading] = useState<"en" | "ta" | null>(null);
  const [playingLang, setPlayingLang] = useState<"en" | "ta" | null>(null);
  const [voiceNote, setVoiceNote] = useState<string | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  const pack = generateMessages(event, risk);
  const current = pack[channel];

  useEffect(() => {
    return () => {
      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current = null;
      }
      if (typeof window !== "undefined" && "speechSynthesis" in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  const stopAudio = () => {
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.currentTime = 0;
      audioRef.current = null;
    }
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }
    setPlayingLang(null);
  };

  const copyText = async (text: string, key: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey(null), 1800);
    } catch {
      setVoiceNote("Clipboard permission was blocked. Select and copy the text manually.");
    }
  };

  const downloadMessages = () => {
    const content = [
      `MazhaiMate Alert Pack — ${event.title}`,
      `Location: ${event.location.name}`,
      `Decision: ${risk.verdictEn} / ${risk.verdictTa}`,
      "",
      "--- Guest Notice (English) ---",
      pack.guest.en,
      "",
      "--- Guest Notice (Tamil) ---",
      pack.guest.ta,
      "",
      "--- Vendor & Crew Brief (English) ---",
      pack.vendor.en,
      "",
      "--- Vendor & Crew Brief (Tamil) ---",
      pack.vendor.ta,
      "",
      "--- Organizer Decision Summary (English) ---",
      pack.summary.en,
      "",
      "--- Organizer Decision Summary (Tamil) ---",
      pack.summary.ta,
    ].join("\n");

    const blob = new Blob([content], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${event.title.toLowerCase().replace(/[^a-z0-9]+/g, "-") || "mazhaimate"}-alerts.txt`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const playVoiceBriefing = async (lang: "en" | "ta") => {
    if (playingLang === lang) {
      stopAudio();
      return;
    }
    stopAudio();
    setVoiceNote(null);
    setVoiceLoading(lang);

    const scriptText = pack.voiceScript[lang];

    try {
      const elevenModel = localStorage.getItem("mazhaimate_elevenlabs_model") ?? "eleven_flash_v2_5";
      const elevenResponse = await fetch("/api/elevenlabs/tts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ modelId: elevenModel, text: scriptText, language: lang }),
      });
      if (elevenResponse.ok) {
        const blob = await elevenResponse.blob();
        const url = URL.createObjectURL(blob);
        const audio = new Audio(url);
        audioRef.current = audio;
        setPlayingLang(lang);
        audio.onended = () => {
          setPlayingLang(null);
          URL.revokeObjectURL(url);
        };
        await audio.play();
        setVoiceNote("Playing via ElevenLabs.");
        return;
      }
      const elevenError = await elevenResponse.json() as { error?: string };
      setVoiceNote(elevenError.error || "ElevenLabs unavailable; trying configured fallback.");
    } catch (err) {
      const message = err instanceof Error ? err.message : "Server TTS unavailable.";
      if (typeof window !== "undefined" && "speechSynthesis" in window) {
        const utterance = new SpeechSynthesisUtterance(scriptText);
        utterance.lang = lang === "ta" ? "ta-IN" : "en-IN";
        utterance.onend = () => setPlayingLang(null);
        utterance.onerror = () => setPlayingLang(null);
        setPlayingLang(lang);
        window.speechSynthesis.speak(utterance);
        setVoiceNote(`Playing via browser speech (${message})`);
      } else {
        setVoiceNote(message);
      }
    } finally {
      setVoiceLoading(null);
    }
  };

  const showEn = language === "en" || language === "both";
  const showTa = language === "ta" || language === "both";

  return (
    <section
      id="messages"
      className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col gap-5"
    >
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 border-b border-slate-100 pb-4">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">
            Tamil & English Messages
          </h2>
          <p className="text-sm text-slate-600 mt-1">
            Ready-to-send alerts tailored to your live rain verdict and backup plan.
          </p>
        </div>

        <button
          type="button"
          onClick={downloadMessages}
          className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Download className="w-3.5 h-3.5" />
          Download All
        </button>
      </div>

      {/* Channel selector + Voice Briefing controls */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
          {(
            [
              { id: "guest", label: "Guest Notice" },
              { id: "vendor", label: "Vendor Brief" },
              { id: "summary", label: "Decision Summary" },
            ] as Array<{ id: MessageChannel; label: string }>
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setChannel(item.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                channel === item.id
                  ? "bg-white text-slate-900 shadow-xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => playVoiceBriefing("en")}
            disabled={voiceLoading !== null}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-800 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
          >
            {playingLang === "en" ? (
              <Square className="w-3 h-3 fill-current" />
            ) : (
              <Volume2 className="w-3.5 h-3.5" />
            )}
            {voiceLoading === "en"
              ? "Preparing…"
              : playingLang === "en"
                ? "Stop English"
                : "Listen (EN)"}
          </button>
          <button
            type="button"
            onClick={() => playVoiceBriefing("ta")}
            disabled={voiceLoading !== null}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-800 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60 font-tamil"
          >
            {playingLang === "ta" ? (
              <Square className="w-3 h-3 fill-current" />
            ) : (
              <Volume2 className="w-3.5 h-3.5" />
            )}
            {voiceLoading === "ta"
              ? "தயாராகிறது…"
              : playingLang === "ta"
                ? "நிறுத்து"
                : "கேட்க (தமிழ்)"}
          </button>
        </div>
      </div>

      {voiceNote && (
        <p className="text-xs text-slate-600 bg-slate-50 border border-slate-200 rounded-lg px-3 py-2">
          {voiceNote}
        </p>
      )}

      <div
        className={`grid grid-cols-1 gap-4 ${showEn && showTa ? "lg:grid-cols-2" : ""}`}
      >
        {showEn && (
          <div className="p-4 rounded-lg bg-slate-50 border border-slate-200 flex flex-col justify-between gap-4">
            <div>
              <div className="flex items-center justify-between gap-2 mb-2">
                <span className="text-xs font-semibold text-slate-700">English</span>
                <button
                  type="button"
                  onClick={() => copyText(current.en, `${channel}-en`)}
                  className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 hover:text-blue-800 cursor-pointer whitespace-nowrap"
                >
                  {copiedKey === `${channel}-en` ? (
                    <>
                      <Check className="w-3.5 h-3.5" />
                      Copied
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" />
                      Copy
                    </>
                  )}
                </button>
              </div>
              <p className="text-sm text-slate-800 leading-relaxed">{current.en}</p>
            </div>
          </div>
        )}

        {showTa && (
          <div className="p-4 rounded-lg bg-slate-50 border border-slate-200 flex flex-col justify-between gap-4">
            <div>
              <div className="flex items-center justify-between gap-2 mb-2">
                <span className="text-xs font-semibold text-slate-700 font-tamil">
                  தமிழ் (Tamil)
                </span>
                <button
                  type="button"
                  onClick={() => copyText(current.ta, `${channel}-ta`)}
                  className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 hover:text-blue-800 cursor-pointer whitespace-nowrap"
                >
                  {copiedKey === `${channel}-ta` ? (
                    <>
                      <Check className="w-3.5 h-3.5" />
                      Copied
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" />
                      Copy
                    </>
                  )}
                </button>
              </div>
              <p className="text-sm text-slate-800 leading-relaxed font-tamil">
                {current.ta}
              </p>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
