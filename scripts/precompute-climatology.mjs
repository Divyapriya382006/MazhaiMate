import fs from "node:fs";
import path from "node:path";
import Papa from "papaparse";

const root = process.cwd();
const hourlyPath = path.join(root, "dataset", "chennai_hourly.csv");
const dailyPath = path.join(root, "dataset", "chennai_daily.csv");
const outputPath = path.join(root, "public", "data", "chennai-climatology.json");

const parse = (file) => {
  const parsed = Papa.parse(fs.readFileSync(file, "utf8"), { header: true, dynamicTyping: true, skipEmptyLines: true });
  if (parsed.errors.length) throw new Error(`${path.basename(file)}: ${parsed.errors[0].message}`);
  return parsed.data;
};

const hash = (text) => {
  let value = 2166136261;
  for (let i = 0; i < text.length; i += 1) value = Math.imul(value ^ text.charCodeAt(i), 16777619);
  return (value >>> 0).toString(16).padStart(8, "0");
};

const hourly = parse(hourlyPath);
const daily = parse(dailyPath);
const monthHour = {};
for (const row of hourly) {
  const date = new Date(String(row.datetime));
  if (Number.isNaN(date.getTime())) continue;
  const key = `${date.getMonth() + 1}-${date.getHours()}`;
  monthHour[key] ??= { wet: 0, trials: 0 };
  monthHour[key].trials += 1;
  if (Number(row.rain) >= 0.1) monthHour[key].wet += 1;
}

const monthWeek = {};
const monthWetDays = {};
for (const row of daily) {
  const date = new Date(`${row.date}T12:00:00`);
  if (Number.isNaN(date.getTime())) continue;
  const monthKey = String(date.getMonth() + 1);
  monthWetDays[monthKey] ??= { wet: 0, trials: 0 };
  monthWetDays[monthKey].trials += 1;
  if (Number(row.rain_sum) >= 1) monthWetDays[monthKey].wet += 1;
  const start = new Date(Date.UTC(date.getFullYear(), 0, 1));
  const week = Math.ceil((((date - start) / 86400000) + start.getUTCDay() + 1) / 7);
  const key = `${date.getMonth() + 1}-${week}`;
  monthWeek[key] ??= { wet: 0, trials: 0 };
  monthWeek[key].trials += 1;
  if (Number(row.rain_sum) >= 1) monthWeek[key].wet += 1;
}

const smooth = (cells) => Object.fromEntries(Object.entries(cells).map(([key, value]) => {
  const { wet, trials } = value;
  return [key, Number(((wet + 1) / (trials + 2)).toFixed(5))];
}));

const wetDays = daily.filter((row) => Number(row.rain_sum) >= 1).length;
const monsoonMonths = new Set([10, 11, 12]);
const monsoonRain = daily.filter((row) => {
  const date = new Date(`${row.date}T12:00:00`);
  return monsoonMonths.has(date.getMonth() + 1);
}).reduce((sum, row) => sum + Number(row.rain_sum || 0), 0);
const totalRain = daily.reduce((sum, row) => sum + Number(row.rain_sum || 0), 0);

const artifact = {
  source: "Open-Meteo historical reanalysis dataset bundled by MazhaiMate",
  trainedAt: new Date().toISOString(),
  datasetHash: hash(fs.readFileSync(hourlyPath, "utf8") + fs.readFileSync(dailyPath, "utf8")),
  dailyRows: daily.length,
  hourlyRows: hourly.length,
  dailyDateRange: [String(daily[0]?.date ?? ""), String(daily.at(-1)?.date ?? "")],
  hourlyDateRange: [String(hourly[0]?.datetime ?? ""), String(hourly.at(-1)?.datetime ?? "")],
  monthHourWetProbability: smooth(monthHour),
  monthWeekWetProbability: smooth(monthWeek),
  monthWetDayProbability: smooth(monthWetDays),
  wetDayFrequency: daily.length ? Number((wetDays / daily.length).toFixed(5)) : 0,
  monsoonShare: totalRain ? Number((monsoonRain / totalRain).toFixed(5)) : 0,
};

fs.mkdirSync(path.dirname(outputPath), { recursive: true });
fs.writeFileSync(outputPath, `${JSON.stringify(artifact, null, 2)}\n`);
console.log(outputPath);
