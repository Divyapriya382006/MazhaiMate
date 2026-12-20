# 🌧️ MazhaiMate

**Rain alerts that know what your event costs you.**

*"Other apps tell you it will rain. MazhaiMate tells you whether to care, and by when you must decide."*

An event-weather alerts service for college club organisers in Chennai. *Mazhai* (மழை) means rain in Tamil.

> Built for the **Blind Build** hackathon · Project brief: **PrintHelloWorld** · Builder: **Divya Priya R K**
> Dataset: Chennai rainfall & weather · Target user: college club organiser · Format: alerts service

---

## The problem

A college club organiser runs events on a tiny budget, needs footfall, and is always short on time. Weather decides whether the event works, but:

- Weather apps give a single-day, single-location forecast and leave the decision to you.
- Alert apps fire on fixed thresholds, so everyone gets the same noise, and people stop reading.
- Flood tools for Chennai serve residents, not organisers.
- Organisers need to know **when they must decide**, not just that rain is likely: deposits, bookings and food orders all have cut-off times.

## What MazhaiMate does

1. The organiser creates an event with **from and to dates**, location, headcount, money already committed, and what a Plan B would cost.
2. MazhaiMate analyses **every hour of the window** with live forecasts plus Chennai climatology learned from the dataset.
3. It alerts only when the chance of rain ruining the event is higher than the organiser's own **cost-to-loss ratio** (the *Regret Threshold*).
4. Each alert says **by when to decide**, what it costs to wait, and the cheapest Plan B options nearby.
5. It drafts WhatsApp-ready messages in English and Tamil, and can speak the alert aloud in Tamil or English.
6. If the organiser doesn't acknowledge, it escalates to a backup co-organiser.

## Feature overview

| Area | Highlights |
|---|---|
| **Risk analysis** | From–to window timeline, per-session verdicts (Go / Wobble / No-Go), confidence labels, wet-ground memory, thunder, heat and wind hazards |
| **Decision support** | Regret Threshold (cost-loss rule), Decision Countdown, cost-at-risk tracker, cheapest-mitigation comparison, authority-holiday risk flag |
| **Planning** | Best-slot finder, Chennai season guide, venue advisor, event-type presets |
| **Plan B & supports (Ripple Plan)** | Nearby grounds and covered courts, halls, stays (floors, higher ground, backup power, basement parking), rain-day food within budget, transport, rentals, hospitals and shelters |
| **Alerts** | Push, SMS and email previews and deep links, WhatsApp share, ElevenLabs voice, quiet hours, de-duplication, all-clear messages, Ack-or-Escalate |
| **Communication kit** | Messages for participants, volunteers, guests, faculty, vendors, sponsors and visiting teams, in English and Tamil |
| **Event-day mode** | Nowcast ticker, lightning 30-minute resume timer, heat protocol, pack-up alarm, resume advisor |
| **After the event** | Weather Receipt, turnout feedback that recalibrates the club's rain sensitivity, post-event digest |
| **AI Copilot** | Gemini assistant that answers with the event's real weather data and helplines |
| **Dataset module** | Upload, column mapping, cleaning, in-browser training, model cards, backtest |

## How the dataset is used

The dataset is **historical** (daily data since 2010, hourly from 2023), so it is used for what history can do:

- **Climatology:** smoothed rain probability by month × hour and month × week.
- **Learned models:** hourly and daily rain classifiers, tested on later years than they trained on, compared with plain climatology.
- **Learned local thresholds** for heat and wind.
- **Best-slot finder and season guide.**
- **Backtest:** random event slots, naive slot vs driest slot. Computed from the data, never typed in.

**Live forecasts come from Open-Meteo.** The app blends live ensemble probability with the learned models, with weights chosen from validation results. Beyond the forecast horizon it uses climatology only and labels it *low confidence*.

## Data sources

| Source | Used for |
|---|---|
| Uploaded Chennai dataset | Climatology, training, backtest |
| [Open-Meteo](https://open-meteo.com) forecast and ensemble APIs | Live probabilities, nowcast |
| Open-Meteo archive and geocoding | Observed rain for receipts, place search, elevation |
| [OpenStreetMap](https://www.openstreetmap.org) via Overpass | Nearby grounds, halls, stays, food, hospitals |
| ElevenLabs text-to-speech | Tamil and English voice alerts |
| Google Gemini | Copilot, message drafting |

Weather data by Open-Meteo.com. Map data © OpenStreetMap contributors. Open-Meteo's free tier is for non-commercial use.

## Tech stack

- React + TypeScript + Tailwind (built in Google AI Studio)
- Leaflet + OpenStreetMap for maps
- Recharts for charts
- PapaParse and JSZip for dataset ingestion; Web Worker for training
- IndexedDB / localStorage for persistence
- Gemini (`@google/genai`) and ElevenLabs REST API

No custom backend: everything runs in the browser.

## Getting started

### Run in AI Studio
1. Open the project in Google AI Studio.
2. Make sure a Gemini key is linked to the project (never paste keys into the code).
3. Press Run.

### Run locally (after exporting the code)
```bash
npm install
npm run dev
```
Set your Gemini key in the environment variable the template uses (for example `GEMINI_API_KEY` in `.env.local`). Do not commit it.

### First-time setup in the app
1. **Settings → Dataset:** upload the Chennai dataset zip or CSVs, confirm the column mapping, then press **Train models**.
2. **Settings → Voice:** paste your ElevenLabs API key and voice ID (kept in memory or your browser only).
3. Allow browser notifications to see real push alerts.
4. Press **Try demo** to load an event created from today's date, then use **Simulate a weather turn** to watch an alert fire, the voice speak, and escalation start.

## Using it

1. **Create event:** name, type, from/to, location pin, headcount, commitments with cancel deadlines, Plan B options with lead times, contacts.
2. Open the **Event** page: check the verdict, timeline and Decision Countdown.
3. Open the **Ripple Plan** to see every dependent decision (venue, time, stay, food, transport, kit, messages).
4. Use **Messages** to copy or share announcements.
5. After the event, open the **Receipt** and enter actual turnout.

## Important limitations (read before the demo)

- **Not an official warning service.** Follow IMD and local authorities. The helpline numbers in the app should be verified before use.
- **Alerts run while the app is open.** A hosted backend would be needed for 24/7 monitoring.
- **SMS and phone calls are previews or deep links.** Real delivery needs a gateway and a server. Push notifications, `sms:`, `mailto:`, WhatsApp links and in-app voice are real.
- **OpenStreetMap data is incomplete.** Floors, capacity and prices may be missing. The app says "unknown, confirm by phone" and never invents them.
- **Turnout-sensitivity values are assumptions** until you record real turnout.
- **Trained models give climatology and calibration, not forecasts.** Backtests use historical observations, not past forecasts.
- Any item marked **SIMULATED** in the app is demo data.

## Research and prior art

The app has a *Research & Prior Art* page. In short:

- Event-weather hackathon projects are mostly single-day and probability-only.
- Chennai rain tools focus on floods and residents, not organisers.
- Kaggle rainfall notebooks predict "rain tomorrow, yes or no" and stop there.
- Industry research (DTN, 2026) reports that most event weather decisions are made within 48 hours and that organisers want clearer thresholds and decision triggers.
- Forecast-value research supports acting when the forecast probability exceeds the ratio of protection cost to potential loss, which is the basis of the Regret Threshold.

## Engineering notes

- All defaults live in one config module and are shown in **Settings → Assumptions** with a source badge (USER, LEARNED, DEFAULT-ASSUMPTION, LIVE-API).
- Alert de-duplication and quiet hours use a small hand-written in-memory key-value store with TTL expiry.
- **CodeCrafters:** *[Fill in exactly what you built or completed on CodeCrafters and how it relates to this project, or delete this line. Do not claim an integration that doesn't exist.]*

## Project status

Tick what is truly working before you submit.

- [ ] Event form with from/to window
- [ ] Live forecast and probability engine
- [ ] Regret Threshold and Decision Countdown
- [ ] Alert Center (push, previews, deep links)
- [ ] Tamil and English messages
- [ ] Dataset upload, training and model cards
- [ ] Nearby places and Ripple Plan
- [ ] ElevenLabs voice alerts
- [ ] Ack-or-Escalate
- [ ] Weather Receipt and turnout feedback
- [ ] Backtest panel

## Roadmap

- Hosted backend for 24/7 monitoring and real SMS, email and phone-call delivery
- IMD official alert integration
- Per-club learning across many events
- Shared campus booking calendar for Plan B venues
- More Indian languages

## Credits

- Weather data: Open-Meteo.com · Maps: © OpenStreetMap contributors
- Voice: ElevenLabs · AI: Google Gemini
- Hackathon: Blind Build

## Team

**Divya Priya R K**

## Licence

*[Choose a licence, for example MIT, or state "All rights reserved".]*
