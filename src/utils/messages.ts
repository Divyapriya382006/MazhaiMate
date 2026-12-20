import type { PlannedEvent, RiskAssessment } from "../types";

export function formatINR(amount: number): string {
  return `₹${Math.round(amount).toLocaleString("en-IN")}`;
}

export function formatShortDateTime(isoLocal: string): string {
  if (!isoLocal) return "—";
  const [datePart, timePart = "00:00"] = isoLocal.split("T");
  const [y, m, d] = datePart.split("-").map(Number);
  const [hh, mm] = timePart.split(":").map(Number);
  const dt = new Date(y, (m || 1) - 1, d || 1, hh || 0, mm || 0);
  if (Number.isNaN(dt.getTime())) return isoLocal;
  return dt.toLocaleString("en-IN", {
    weekday: "short",
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  });
}

export function formatHourLabel(isoLocal: string): string {
  const [datePart, timePart = "00:00"] = isoLocal.split("T");
  const [y, m, d] = datePart.split("-").map(Number);
  const [hh, mm] = timePart.split(":").map(Number);
  const dt = new Date(y, (m || 1) - 1, d || 1, hh || 0, mm || 0);
  if (Number.isNaN(dt.getTime())) return timePart;
  return dt.toLocaleString("en-IN", {
    day: "numeric",
    month: "short",
    hour: "numeric",
    hour12: true,
  });
}

export function formatCountdownParts(diffMs: number): {
  expired: boolean;
  label: string;
  compact: string;
} {
  if (diffMs <= 0) {
    return {
      expired: true,
      label: "Decision window closed",
      compact: "00:00:00",
    };
  }
  const totalSeconds = Math.floor(diffMs / 1000);
  const days = Math.floor(totalSeconds / 86400);
  const hours = Math.floor((totalSeconds % 86400) / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  const pad = (n: number) => String(n).padStart(2, "0");

  const compact =
    days > 0
      ? `${days}d ${pad(hours)}:${pad(minutes)}:${pad(seconds)}`
      : `${pad(hours)}:${pad(minutes)}:${pad(seconds)}`;

  return {
    expired: false,
    label: days > 0 ? `${days} days left to decide` : "Final hours to decide",
    compact,
  };
}

export interface MessagePack {
  guest: { en: string; ta: string };
  vendor: { en: string; ta: string };
  summary: { en: string; ta: string };
  voiceScript: { en: string; ta: string };
}

export function generateMessages(
  event: PlannedEvent,
  risk: RiskAssessment
): MessagePack {
  const startLabel = formatShortDateTime(event.startDate);
  const peakLabel = risk.peakPoint ? formatShortDateTime(risk.peakPoint.time) : startLabel;
  const backupText = risk.backupSlot
    ? `${formatShortDateTime(risk.backupSlot.startTime)} (${risk.backupSlot.peakProbability}% rain chance)`
    : "no drier nearby slot found yet";

  if (risk.recommendation === "action") {
    return {
      guest: {
        en: `Update for ${event.title}: We expect showers around ${peakLabel} in ${event.location.name} (${risk.peakProbability}% chance, ${risk.totalRainMm} mm). For everyone's comfort, we are activating our backup plan: ${event.backupPlan}. Doors open as scheduled at ${startLabel}. Looking forward to seeing you!`,
        ta: `${event.title} முக்கிய அறிவிப்பு: ${event.location.name} பகுதியில் ${peakLabel} மணியளவில் மழை பெய்ய வாய்ப்பு உள்ளது (${risk.peakProbability}%, ${risk.totalRainMm} மி.மீ.). விருந்தினர்களின் வசதிக்காக மாற்று ஏற்பாடு செய்யப்பட்டுள்ளது: ${event.backupPlan}. நிகழ்ச்சி திட்டமிட்டபடி ${startLabel} மணிக்கு தொடங்கும். உங்கள் வருகையை ஆவலுடன் எதிர்பார்க்கிறோம்!`,
      },
      vendor: {
        en: `CREW ALERT — ${event.title} (${event.location.name}). Rain risk crossed our ${risk.thresholdPct}% threshold (forecast peak ${risk.peakProbability}%, ${risk.totalRainMm} mm, wind up to ${risk.maxWindKmh} km/h). Please execute backup setup immediately: ${event.backupPlan}. Confirm readiness before the decision cutoff.`,
        ta: `ஏற்பாட்டாளர் அவசர தகவல் — ${event.title} (${event.location.name}). மழை வாய்ப்பு நமது ${risk.thresholdPct}% வரம்பைத் தாண்டி ${risk.peakProbability}% ஆக உள்ளது (${risk.totalRainMm} மி.மீ., காற்று ${risk.maxWindKmh} கி.மீ/மணி). உடனடியாக மாற்று ஏற்பாட்டைத் தொடங்குங்கள்: ${event.backupPlan}. தயாரானதும் உறுதிப்படுத்தவும்.`,
      },
      summary: {
        en: `Go/No-Go Decision for ${event.title}: Activate Rain Backup. Peak Open-Meteo chance is ${risk.peakProbability}% vs. cost-loss threshold ${risk.thresholdPct}% (C=${formatINR(event.preventiveCost)} / L=${formatINR(event.potentialLoss)}). Expected unprotected loss is ${formatINR(risk.expectedLossUnprotected)}. Alternative drier window: ${backupText}.`,
        ta: `${event.title} முடிவு சுருக்கம்: மழை மாற்று ஏற்பாட்டைச் செயல்படுத்தவும். அதிகபட்ச மழை வாய்ப்பு ${risk.peakProbability}% (வரம்பு ${risk.thresholdPct}%). எதிர்பார்க்கப்படும் இழப்பு ${formatINR(risk.expectedLossUnprotected)}, பாதுகாப்பு செலவு ${formatINR(event.preventiveCost)}. மாற்று உலர்ந்த நேரம்: ${backupText}.`,
      },
      voiceScript: {
        en: `MazhaiMate briefing for ${event.title} in ${event.location.name}. Action is recommended. Rain probability reaches ${risk.peakProbability} percent around ${peakLabel}, which crosses your ${risk.thresholdPct} percent cost-based threshold. Expected loss without protection is ${Math.round(risk.expectedLossUnprotected)} rupees, higher than your ${Math.round(event.preventiveCost)} rupee backup cost. Activate your backup plan: ${event.backupPlan}.`,
        ta: `${event.location.name} பகுதியில் நடைபெறும் ${event.title} நிகழ்ச்சிக்கான மழைமேட் வானிலை தகவல். மாற்று ஏற்பாடு செய்ய பரிந்துரைக்கப்படுகிறது. ${peakLabel} மணியளவில் மழை வாய்ப்பு ${risk.peakProbability} சதவீதமாக உள்ளது. இது உங்கள் ${risk.thresholdPct} சதவீத வரம்பைத் தாண்டுகிறது. எனவே, ${event.backupPlan} என்ற மாற்று ஏற்பாட்டை உடனடியாக செயல்படுத்தவும்.`,
      },
    };
  }

  if (risk.recommendation === "watch") {
    return {
      guest: {
        en: `Reminder for ${event.title} in ${event.location.name} on ${startLabel}: skies may be cloudy with a ${risk.peakProbability}% chance of passing rain around ${peakLabel}. We are monitoring the live forecast closely and have a rain-ready plan on standby. We will share any updates before the event.`,
        ta: `${event.location.name} நகரில் ${startLabel} அன்று நடைபெறும் ${event.title} நிகழ்ச்சிக்கான நினைவூட்டல்: ${peakLabel} மணியளவில் மேகமூட்டத்துடன் ${risk.peakProbability}% மழை வாய்ப்பு உள்ளது. நேரடி வானிலையை தொடர்ந்து கண்காணிக்கிறோம். தேவைப்பட்டால் மாற்று ஏற்பாடு தயாராக உள்ளது.`,
      },
      vendor: {
        en: `STANDBY NOTICE — ${event.title} (${event.location.name}). Peak rain chance is ${risk.peakProbability}%, approaching our ${risk.thresholdPct}% alert threshold (${risk.totalRainMm} mm expected). Keep tarps, side walls, and cable covers on site and ready to deploy within 30 minutes.`,
        ta: `தயார் நிலை தகவல் — ${event.title} (${event.location.name}). மழை வாய்ப்பு ${risk.peakProbability}% ஆக உள்ளது; இது நமது ${risk.thresholdPct}% வரம்பை நெருங்குகிறது (${risk.totalRainMm} மி.மீ.). தார்பாய், மின் வயர் பாதுகாப்பு மற்றும் பக்கவாட்டு கவர்களை தயாராக வைத்திருக்கவும்.`,
      },
      summary: {
        en: `Go/No-Go Decision for ${event.title}: Monitor Closely. Peak chance is ${risk.peakProbability}%, just below your ${risk.thresholdPct}% threshold. Total expected rainfall is ${risk.totalRainMm} mm. Re-check before cutoff and keep backup option ready: ${backupText}.`,
        ta: `${event.title} முடிவு சுருக்கம்: கவனத்துடன் கண்காணிக்கவும். அதிகபட்ச மழை வாய்ப்பு ${risk.peakProbability}%, உங்கள் வரம்பு ${risk.thresholdPct}%. எதிர்பார்க்கப்படும் மொத்த மழை ${risk.totalRainMm} மி.மீ. மாற்று நேரம்: ${backupText}.`,
      },
      voiceScript: {
        en: `MazhaiMate briefing for ${event.title} in ${event.location.name}. Monitor closely. Forecast rain probability peaks at ${risk.peakProbability} percent around ${peakLabel}, approaching your ${risk.thresholdPct} percent threshold. Keep your backup vendors on standby and re-check before the decision cutoff.`,
        ta: `${event.location.name} பகுதியில் நடைபெறும் ${event.title} நிகழ்ச்சிக்கான மழைமேட் தகவல். கவனத்துடன் கண்காணிக்கவும். அதிகபட்ச மழை வாய்ப்பு ${risk.peakProbability} சதவீதமாக உள்ளது. இது உங்கள் ${risk.thresholdPct} சதவீத வரம்பை நெருங்குகிறது. ஏற்பாட்டாளர்களை தயார் நிலையில் வைத்திருக்கவும்.`,
      },
    };
  }

  return {
    guest: {
      en: `We are all set for ${event.title} in ${event.location.name} at ${startLabel}! Forecast skies look favorable with only a ${risk.peakProbability}% chance of rain during the event. See you there!`,
      ta: `${event.location.name} நகரில் ${startLabel} அன்று நடைபெறும் ${event.title} நிகழ்ச்சி திட்டமிட்டபடி நடைபெறும்! வானிலை சாதகமாக உள்ளது; மழை வாய்ப்பு ${risk.peakProbability}% மட்டுமே. அனைவரையும் அன்புடன் வரவேற்கிறோம்!`,
    },
    vendor: {
      en: `GREEN LIGHT — ${event.title} (${event.location.name}). Rain probability stays at ${risk.peakProbability}%, below our ${risk.thresholdPct}% threshold (${risk.totalRainMm} mm expected, max wind ${risk.maxWindKmh} km/h). Proceed with standard outdoor setup as scheduled.`,
      ta: `திட்டப்படி தொடரலாம் — ${event.title} (${event.location.name}). மழை வாய்ப்பு ${risk.peakProbability}% மட்டுமே (வரம்பு ${risk.thresholdPct}%, காற்று ${risk.maxWindKmh} கி.மீ/மணி). வழக்கமான திறந்தவெளி ஏற்பாடுகளைத் தொடரலாம்.`,
    },
    summary: {
      en: `Go/No-Go Decision for ${event.title}: Proceed as Planned. Peak rain chance (${risk.peakProbability}%) is well below the ${risk.thresholdPct}% cost-loss threshold, saving an estimated ${formatINR(Math.max(0, event.preventiveCost - risk.expectedLossUnprotected))} in unnecessary backup spending.`,
      ta: `${event.title} முடிவு சுருக்கம்: திட்டப்படி நடத்தலாம். அதிகபட்ச மழை வாய்ப்பு ${risk.peakProbability}% என்பது ${risk.thresholdPct}% வரம்பை விட மிகவும் குறைவு. தேவையற்ற மாற்று ஏற்பாடு செலவு தவிர்க்கப்பட்டுள்ளது.`,
    },
    voiceScript: {
      en: `MazhaiMate briefing for ${event.title} in ${event.location.name}. Conditions look clear to proceed as planned. Peak rain probability is only ${risk.peakProbability} percent, well below your ${risk.thresholdPct} percent cost-based alert threshold. Standard outdoor setup is recommended.`,
      ta: `${event.location.name} பகுதியில் நடைபெறும் ${event.title} நிகழ்ச்சிக்கான மழைமேட் தகவல். வானிலை தெளிவாக உள்ளது, திட்டப்படி நடத்தலாம். அதிகபட்ச மழை வாய்ப்பு ${risk.peakProbability} சதவீதம் மட்டுமே, இது உங்கள் ${risk.thresholdPct} சதவீத வரம்பை விட குறைவு.`,
    },
  };
}
