import "dotenv/config";
import express from "express";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === "production";

const app = express();
app.use(express.json({ limit: "1mb" }));

interface CopilotRequestBody {
  question?: unknown;
  language?: unknown;
  eventContext?: unknown;
}

app.post("/api/copilot", async (req, res) => {
  try {
    const apiKey = process.env.GROQ_API_KEY?.trim();
    if (!apiKey) {
      res.status(503).json({
        error: "Groq API key is not configured. Set GROQ_API_KEY in the server environment.",
      });
      return;
    }

    const body = (req.body ?? {}) as CopilotRequestBody;
    const question = typeof body.question === "string" ? body.question.trim() : "";
    const language =
      body.language === "ta" || body.language === "both" ? body.language : "en";
    const eventContext =
      body.eventContext && typeof body.eventContext === "object"
        ? JSON.stringify(body.eventContext).slice(0, 6000)
        : "{}";

    if (!question) {
      res.status(400).json({ error: "Please enter a question for the copilot." });
      return;
    }
    if (question.length > 1000) {
      res.status(400).json({ error: "Question must be under 1000 characters." });
      return;
    }

    const languageDirective =
      language === "ta"
        ? "Respond clearly in natural, everyday Tamil (தமிழ்) that event organizers in Tamil Nadu use. Keep numbers, currency (₹), and timestamps crisp."
        : language === "both"
          ? "Respond briefly in English first, then provide the matching Tamil (தமிழ்) translation directly below."
          : "Respond clearly in concise, practical English. If the user writes in Tamil, answer in Tamil.";

    const systemInstruction = [
      "You are MazhaiMate Copilot, a practical outdoor event rain-risk advisor.",
      "Always ground your answer strictly in the provided live event context (dates, location, Open-Meteo peak rain probability, rainfall mm, wind, cost-loss threshold p* = C/L, decision countdown, and best backup window).",
      "Be direct, actionable, and concise (under 180 words unless asked for a message draft).",
      "The organizer may describe their actual event plan. Review the plan as a collaborator: identify weather/safety and timeline risks, suggest practical low-cost alternatives, state unknown prices or availability explicitly, and do not invent venue contacts, prices, or bookings.",
      "Explain the cost-loss math in plain language when relevant: take preventive action when peak rain probability p meets or exceeds threshold p* = preventiveCost / potentialLoss.",
      languageDirective,
    ].join(" ");

    const prompt = [
      `Active event context (JSON): ${eventContext}`,
      "",
      `Organizer question: ${question}`,
    ].join("\n");

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 30000);
    const groqResponse = await fetch("https://api.groq.com/openai/v1/chat/completions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: process.env.GROQ_MODEL?.trim() || "llama-3.3-70b-versatile",
        messages: [
          { role: "system", content: systemInstruction },
          { role: "user", content: prompt },
        ],
        max_tokens: 700,
      }),
      signal: controller.signal,
    });
    clearTimeout(timeout);
    if (!groqResponse.ok) {
      const detail = await groqResponse.text();
      res.status(502).json({ error: `Groq returned HTTP ${groqResponse.status}: ${detail.slice(0, 300)}` });
      return;
    }
    const completion = await groqResponse.json() as {
      choices?: Array<{ message?: { content?: string | Array<{ type?: string; text?: string }> } }>;
    };
    const content = completion.choices?.[0]?.message?.content;
    const answer = typeof content === "string"
      ? content.trim()
      : content?.map((part) => part.text ?? "").join("").trim();
    if (!answer) {
      res.status(502).json({
        error: "Received an empty response from Groq. Please try again.",
      });
      return;
    }

    res.json({ answer });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to reach Groq API.";
    console.error("[/api/copilot]", message);
    res.status(502).json({ error: message });
  }
});

const elevenLabsAudioCache = new Map<string, Buffer>();

app.post("/api/elevenlabs/tts", async (req, res) => {
  try {
    const body = (req.body ?? {}) as { text?: unknown; voiceId?: unknown; modelId?: unknown; language?: unknown };
    const apiKey = (process.env.ELEVENLABS_API_KEY ?? "").trim();
    const text = typeof body.text === "string" ? body.text.trim() : "";
    let voiceId = (typeof body.voiceId === "string" && body.voiceId.trim()) || (process.env.ELEVENLABS_VOICE_ID ?? "").trim();
    if (!apiKey) {
      res.status(503).json({ error: "ElevenLabs API key is not configured." });
      return;
    }
    if (!text) {
      res.status(400).json({ error: "No voice text was provided." });
      return;
    }
    if (!voiceId) {
      const voicesResponse = await fetch("https://api.elevenlabs.io/v1/voices", {
        headers: { "xi-api-key": apiKey, Accept: "application/json" },
      });
      if (!voicesResponse.ok) {
        res.status(voicesResponse.status).json({ error: `ElevenLabs voice lookup returned HTTP ${voicesResponse.status}; set ELEVENLABS_VOICE_ID on the server.` });
        return;
      }
      const voicesData = await voicesResponse.json() as { voices?: Array<{ voice_id?: string }> };
      voiceId = voicesData.voices?.find((voice) => voice.voice_id)?.voice_id ?? "";
      if (!voiceId) {
        res.status(400).json({ error: "No usable ElevenLabs voice was returned. Set ELEVENLABS_VOICE_ID on the server." });
        return;
      }
    }
    const modelId = typeof body.modelId === "string" ? body.modelId : "eleven_flash_v2_5";
    const cacheKey = `${voiceId}:${modelId}:${text}`;
    const cached = elevenLabsAudioCache.get(cacheKey);
    if (cached) {
      res.setHeader("Content-Type", "audio/mpeg");
      res.send(cached);
      return;
    }

    const response = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(voiceId)}?output_format=mp3_44100_128`, {
      method: "POST",
      headers: {
        "xi-api-key": apiKey,
        "Content-Type": "application/json",
        Accept: "audio/mpeg",
      },
      body: JSON.stringify({
        text: text.slice(0, 1200),
        model_id: modelId,
        language_code: body.language === "ta" ? "ta" : "en",
      }),
    });
    if (!response.ok) {
      const detail = await response.text();
      res.status(response.status).json({ error: `ElevenLabs returned HTTP ${response.status}${detail ? `: ${detail.slice(0, 300)}` : "."}` });
      return;
    }
    const bytes = Buffer.from(await response.arrayBuffer());
    elevenLabsAudioCache.set(cacheKey, bytes);
    res.setHeader("Content-Type", "audio/mpeg");
    res.send(bytes);
  } catch (err) {
    const message = err instanceof Error ? err.message : "ElevenLabs request failed.";
    console.error("[/api/elevenlabs/tts]", message);
    res.status(502).json({ error: message });
  }
});

app.post("/api/alerts/ntfy", async (req, res) => {
  const body = (req.body ?? {}) as { title?: unknown; message?: unknown; priority?: unknown };
  const title = typeof body.title === "string" ? body.title.trim().replace(/[\r\n]/g, " ").slice(0, 100) : "";
  const message = typeof body.message === "string" ? body.message.trim().slice(0, 1000) : "";
  const priority = typeof body.priority === "string" && ["1", "2", "3", "4", "5"].includes(body.priority)
    ? body.priority
    : "3";
  if (!title || !message) {
    res.status(400).json({ error: "A title and message are required for an ntfy alert." });
    return;
  }

  const topic = (process.env.NTFY_TOPIC ?? "mazhaimate").trim();
  if (!/^[A-Za-z0-9_-]{1,64}$/.test(topic)) {
    res.status(500).json({ error: "NTFY_TOPIC must contain only letters, numbers, underscores, or hyphens." });
    return;
  }

  try {
    const response = await fetch(`https://ntfy.sh/${encodeURIComponent(topic)}`, {
      method: "POST",
      headers: { Title: title, Priority: priority },
      body: message,
    });
    if (!response.ok) {
      res.status(502).json({ error: `ntfy.sh returned HTTP ${response.status}.` });
      return;
    }
    res.json({ ok: true, topic });
  } catch (error) {
    const detail = error instanceof Error ? error.message : "ntfy.sh request failed.";
    console.error("[/api/alerts/ntfy]", detail);
    res.status(502).json({ error: detail });
  }
});

app.get("/api/google/map-config", (req, res) => {
  const key = process.env.GOOGLE_MAPS_API_KEY;
  if (!key) {
    res.status(503).json({ error: "Google Maps is not configured. Set GOOGLE_MAPS_API_KEY on the server." });
    return;
  }
  const latitude = Number(req.query.latitude);
  const longitude = Number(req.query.longitude);
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) {
    res.status(400).json({ error: "A valid event location is required to show the map." });
    return;
  }
  const params = new URLSearchParams({
    key,
    center: `${latitude},${longitude}`,
    zoom: "15",
    maptype: "roadmap",
  });
  res.json({ embedUrl: `https://www.google.com/maps/embed/v1/view?${params}` });
});

app.get("/api/google/nearby", async (req, res) => {
  try {
    const key = process.env.GOOGLE_MAPS_API_KEY;
    if (!key) {
      res.status(503).json({ error: "Google Places is not configured. Set GOOGLE_MAPS_API_KEY on the server." });
      return;
    }
    const latitude = Number(req.query.latitude);
    const longitude = Number(req.query.longitude);
    const category = typeof req.query.category === "string" ? req.query.category : "restaurant";
    const radius = Number(req.query.radius);
    const supported = new Set(["restaurant", "sports_complex", "stadium", "event_venue"]);
    if (!Number.isFinite(latitude) || !Number.isFinite(longitude) || !Number.isFinite(radius) || radius <= 0 || !supported.has(category)) {
      res.status(400).json({ error: "Valid location and supported place category are required." });
      return;
    }
    const response = await fetch("https://places.googleapis.com/v1/places:searchNearby", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Goog-Api-Key": key,
        "X-Goog-FieldMask": "places.id,places.displayName,places.formattedAddress,places.nationalPhoneNumber,places.priceLevel,places.rating,places.types,places.location",
      },
      body: JSON.stringify({
        includedTypes: [category],
        maxResultCount: 20,
        locationRestriction: {
          circle: {
            center: { latitude, longitude },
            radius,
          },
        },
      }),
    });
    if (!response.ok) {
      const detail = await response.text();
      res.status(response.status).json({ error: `Google Places returned HTTP ${response.status}: ${detail.slice(0, 300)}` });
      return;
    }
    const data = await response.json() as { places?: Array<{
      id: string;
      displayName?: { text?: string };
      formattedAddress?: string;
      nationalPhoneNumber?: string;
      priceLevel?: string;
      rating?: number;
      types?: string[];
    }> };
    res.json({
      places: (data.places ?? []).map((place) => ({
        id: place.id,
        name: place.displayName?.text ?? "Unnamed place",
        address: place.formattedAddress ?? "Address not listed",
        phone: place.nationalPhoneNumber,
        priceLevel: place.priceLevel,
        rating: place.rating,
        types: place.types ?? [],
      })),
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Google Places request failed.";
    console.error("[/api/google/nearby]", message);
    res.status(502).json({ error: message });
  }
});

async function startServer() {
  if (!isProduction) {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, "dist");
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get("*", (_req, res) => {
        res.sendFile(path.join(distDir, "index.html"));
      });
    }
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`MazhaiMate server running on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error("Failed to start server:", err);
  process.exit(1);
});
