import "dotenv/config";
import express from "express";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { GoogleGenAI } from "@google/genai";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === "production";

// Shared Gemini client for text copilot
const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: { headers: { "User-Agent": "aistudio-build" } },
});

// Dedicated v1beta Gemini client for TTS audio briefings
const audioAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  apiVersion: "v1beta",
  httpOptions: { headers: { "User-Agent": "aistudio-build" } },
});

const app = express();
app.use(express.json({ limit: "1mb" }));

interface CopilotRequestBody {
  question?: unknown;
  language?: unknown;
  eventContext?: unknown;
}

interface TtsRequestBody {
  text?: unknown;
  language?: unknown;
}

app.post("/api/copilot", async (req, res) => {
  try {
    if (!process.env.GEMINI_API_KEY) {
      res.status(503).json({
        error: "Gemini API key is not configured. Check your Settings > Secrets panel.",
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
      "Explain the cost-loss math in plain language when relevant: take preventive action when peak rain probability p meets or exceeds threshold p* = preventiveCost / potentialLoss.",
      languageDirective,
    ].join(" ");

    const prompt = [
      `Active event context (JSON): ${eventContext}`,
      "",
      `Organizer question: ${question}`,
    ].join("\n");

    const interaction = await ai.interactions.create({
      model: "gemini-helium",
      system_instruction: systemInstruction,
      input: prompt,
      store: false,
    });

    const answer = interaction.output_text?.trim();
    if (!answer) {
      res.status(502).json({
        error: "Received an empty response from Gemini. Please try again.",
      });
      return;
    }

    res.json({ answer });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to reach Gemini API.";
    console.error("[/api/copilot]", message);
    res.status(502).json({ error: message });
  }
});

app.post("/api/tts", async (req, res) => {
  try {
    if (!process.env.GEMINI_API_KEY) {
      res.status(503).json({
        error: "Gemini API key is not configured. Check your Settings > Secrets panel.",
      });
      return;
    }

    const body = (req.body ?? {}) as TtsRequestBody;
    const text = typeof body.text === "string" ? body.text.trim() : "";
    const language = body.language === "ta" ? "ta-IN" : "en-IN";

    if (!text) {
      res.status(400).json({ error: "No briefing text provided." });
      return;
    }

    const clippedText = text.slice(0, 1200);
    const style =
      language === "ta-IN"
        ? "Calm, clear, warm weather briefing voice in Tamil"
        : "Calm, clear, professional outdoor event weather briefing voice";

    const interaction = await audioAi.interactions.create({
      model: "gemini-3.8-flash-lite-tts",
      input: [
        {
          type: "text",
          text: clippedText,
          annotations: [
            {
              type: "speech_metadata",
              style,
            },
          ],
        },
      ],
      response_format: { type: "audio" },
      generation_config: {
        speech_config: [
          {
            language,
            voice: "Kore",
          },
        ],
      },
      store: false,
    });

    const audio = interaction.output_audio;
    if (!audio?.data) {
      res.status(502).json({
        error: "Voice briefing could not be generated for this message.",
      });
      return;
    }

    res.json({
      audioBase64: audio.data,
      mimeType: audio.mime_type || "audio/wav",
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Voice briefing generation failed.";
    console.error("[/api/tts]", message);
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
