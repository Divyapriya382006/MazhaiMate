import test from "node:test";
import assert from "node:assert/strict";
import { runDecisionEngine } from "../src/utils/decisionEngine";
import { applySimulatorOverride } from "../src/utils/simulation";
import type { HourlyForecastPoint, PlannedEvent } from "../src/types";
import { processEngineResult, resetAlertPipelineForTests, getAlertRecords } from "../src/utils/alertPipeline";
import { runEscalationOrchestrator } from "../src/utils/escalationOrchestrator";
import { getDecisionDeadline } from "../src/utils/countdown";

const event: PlannedEvent = {
  id: "test",
  title: "Test event",
  category: "Stage/Cultural",
  location: { name: "Chennai", latitude: 13.0827, longitude: 80.2707, timezone: "Asia/Kolkata" },
  startDate: "2026-12-21T16:00",
  endDate: "2026-12-21T21:00",
  guestCount: 100,
  preventiveCost: 15000,
  potentialLoss: 30000,
  decisionLeadHours: 24,
  backupPlan: "Covered venue",
  notes: "",
};

const point: HourlyForecastPoint = {
  time: "2026-12-21T16:00",
  timestamp: 0,
  rainProbability: 20,
  precipitationMm: 0,
  temperatureC: 30,
  humidityPct: 70,
  windKmh: 10,
  weatherCode: 0,
  conditionEn: "Clear",
  conditionTa: "Clear",
};

test("Clear simulator preset gives GO through the shared engine", () => {
  const points = applySimulatorOverride([point], "clear");
  const result = runDecisionEngine({ event, points, probabilityOverride: 5 });
  assert.equal(result.verdict, "GO");
});

test("Thunderstorm simulator preset gives NO-GO through the shared engine", () => {
  const points = applySimulatorOverride([point], "thunderstorm");
  const result = runDecisionEngine({ event, points, probabilityOverride: 82 });
  assert.equal(result.verdict, "NO-GO");
});

test("Thunderstorm produces one deduplicated alert record", () => {
  resetAlertPipelineForTests();
  const points = applySimulatorOverride([point], "thunderstorm");
  const result = runDecisionEngine({ event, points, probabilityOverride: 82 });
  const first = processEngineResult({ ...event, id: "dedupe-test" }, result, true);
  const second = processEngineResult({ ...event, id: "dedupe-test" }, result, true);
  assert.ok(first);
  assert.equal(second, null);
  assert.equal(getAlertRecords().filter((record) => record.eventId === "dedupe-test").length, 1);
});

test("ntfy alert delivery is marked sent and omits event details", async () => {
  resetAlertPipelineForTests();
  const originalFetch = globalThis.fetch;
  let published: { title: string; message: string } | undefined;
  globalThis.fetch = async (_input, init) => {
    published = JSON.parse(String(init?.body)) as { title: string; message: string };
    return new Response('{"ok":true}', { status: 200, headers: { "Content-Type": "application/json" } });
  };
  try {
    const privateEvent = { ...event, id: "ntfy-test", title: "Private event", location: { ...event.location, name: "Private venue" } };
    const points = applySimulatorOverride([point], "thunderstorm");
    const result = runDecisionEngine({ event: privateEvent, points, probabilityOverride: 82 });
    const record = processEngineResult(privateEvent, result, true, ["in-app", "ntfy"]);
    assert.ok(record);
    for (let attempt = 0; attempt < 10 && record.deliveries.find((item) => item.channel === "ntfy")?.status !== "sent"; attempt += 1) {
      await new Promise((resolve) => setTimeout(resolve, 0));
    }
    assert.equal(record.deliveries.find((item) => item.channel === "ntfy")?.status, "sent");
    assert.match(published?.title ?? "", /SIMULATED/);
    assert.doesNotMatch(published?.message ?? "", /Private event|Private venue/);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("Got it stops escalation", (context) => {
  context.mock.timers.enable({ apis: ["setTimeout"] });
  let finalLevel = "";
  const machine = runEscalationOrchestrator(100, 100, (state) => { finalLevel = state.level; });
  context.mock.timers.tick(50);
  machine.gotIt();
  context.mock.timers.tick(500);
  assert.equal(machine.state.level, "acknowledged");
  assert.equal(finalLevel, "acknowledged");
});

test("Escalation advances voice then backup", (context) => {
  context.mock.timers.enable({ apis: ["setTimeout"] });
  const levels: string[] = [];
  runEscalationOrchestrator(100, 100, (state) => levels.push(state.level));
  context.mock.timers.tick(201);
  assert.deepEqual(levels, ["waiting", "level1", "level2"]);
  context.mock.timers.tick(100);
  assert.ok(levels.includes("level3"));
});

test("Countdown chooses earliest lead-time or commitment deadline", () => {
  const withCommitments: PlannedEvent = {
    ...event,
    startDate: "2026-12-21T16:00",
    decisionLeadHours: 24,
    commitments: [{ item: "Food deposit", amount: 4000, cancelDeadline: "2026-12-20T12:00", refundable: true }],
  };
  const deadline = getDecisionDeadline(withCommitments, new Date("2026-12-19T12:00").getTime(), 24);
  assert.equal(deadline.item, "Food deposit");
});

test("Clear after thunder emits one all-clear", () => {
  resetAlertPipelineForTests();
  const stormEvent = { ...event, id: "all-clear-test" };
  const stormPoints = applySimulatorOverride([point], "thunderstorm");
  const storm = runDecisionEngine({ event: stormEvent, points: stormPoints, probabilityOverride: 82 });
  processEngineResult(stormEvent, storm, true);
  const clearPoints = applySimulatorOverride([point], "clear");
  const clear = runDecisionEngine({ event: stormEvent, points: clearPoints, probabilityOverride: 5 });
  const record = processEngineResult(stormEvent, clear, true);
  assert.equal(record?.type, "all-clear");
  assert.equal(getAlertRecords().filter((item) => item.eventId === "all-clear-test" && item.type === "all-clear").length, 1);
});
