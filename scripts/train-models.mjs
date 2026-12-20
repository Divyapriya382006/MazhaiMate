import fs from "node:fs";
import path from "node:path";
import Papa from "papaparse";

const root = process.cwd();
const dailyPath = path.join(root, "dataset", "chennai_daily.csv");
const hourlyPath = path.join(root, "dataset", "chennai_hourly.csv");
const outputPath = path.join(root, "public", "models", "chennai-model.json");

const readCsv = (file) => {
  const parsed = Papa.parse(fs.readFileSync(file, "utf8"), {
    header: true,
    dynamicTyping: true,
    skipEmptyLines: true,
  });
  if (parsed.errors.length) {
    throw new Error(`${path.basename(file)}: ${parsed.errors.slice(0, 3).map((e) => e.message).join("; ")}`);
  }
  return parsed.data;
};

const number = (value) => (Number.isFinite(Number(value)) ? Number(value) : 0);
const sigmoid = (x) => 1 / (1 + Math.exp(-Math.max(-30, Math.min(30, x))));

function mean(values) {
  return values.reduce((sum, value) => sum + value, 0) / Math.max(1, values.length);
}

function standardize(rows) {
  const means = rows[0].map((_, column) => mean(rows.map((row) => row[column])));
  const scales = rows[0].map((_, column) =>
    Math.sqrt(mean(rows.map((row) => (row[column] - means[column]) ** 2)) || 1)
  );
  return { means, scales, transform: (row) => row.map((value, index) => (value - means[index]) / scales[index]) };
}

function trainLogistic(rows, labels, trainEnd, lambda = 0.01) {
  const trainRows = rows.slice(0, trainEnd).map((row) => row);
  const scaler = standardize(trainRows);
  const weights = Array(rows[0].length + 1).fill(0);
  const learningRate = 0.08;

  for (let epoch = 0; epoch < 12; epoch += 1) {
    for (let i = 0; i < trainEnd; i += 1) {
      const features = [1, ...scaler.transform(rows[i])];
      const prediction = sigmoid(weights.reduce((sum, weight, j) => sum + weight * features[j], 0));
      const error = labels[i] - prediction;
      for (let j = 0; j < weights.length; j += 1) {
        const penalty = j === 0 ? 0 : lambda * weights[j];
        weights[j] += learningRate * (error * features[j] - penalty);
      }
    }
  }
  return { weights, scaler };
}

function predictLogistic(model, row) {
  const features = [1, ...model.scaler.transform(row)];
  return sigmoid(model.weights.reduce((sum, weight, index) => sum + weight * features[index], 0));
}

function metrics(labels, probabilities) {
  const brier = mean(probabilities.map((probability, index) => (probability - labels[index]) ** 2));
  const logLoss = mean(probabilities.map((probability, index) =>
    -(labels[index] * Math.log(Math.max(probability, 1e-6)) +
      (1 - labels[index]) * Math.log(Math.max(1 - probability, 1e-6)))
  ));
  const positives = labels.map((label, index) => ({ label, probability: probabilities[index] })).filter((item) => item.label === 1);
  const negatives = labels.map((label, index) => ({ label, probability: probabilities[index] })).filter((item) => item.label === 0);
  let concordant = 0;
  let pairs = 0;
  for (const positive of positives) {
    for (const negative of negatives) {
      pairs += 1;
      if (positive.probability > negative.probability) concordant += 1;
      if (positive.probability === negative.probability) concordant += 0.5;
    }
  }
  return {
    brier: Number(brier.toFixed(5)),
    logLoss: Number(logLoss.toFixed(5)),
    auc: pairs ? Number((concordant / pairs).toFixed(5)) : 0,
  };
}

const hourly = readCsv(hourlyPath).sort((a, b) => String(a.datetime).localeCompare(String(b.datetime)));
const hourlyRows = [];
const hourlyLabels = [];
for (let index = 1; index < hourly.length; index += 1) {
  const current = hourly[index - 1];
  const next = hourly[index];
  const date = new Date(String(next.datetime));
  if (Number.isNaN(date.getTime())) continue;
  const rainPrevious1 = number(current.rain);
  const rainPrevious3 = hourly.slice(Math.max(0, index - 4), index - 1).reduce((sum, row) => sum + number(row.rain), 0);
  const rainPrevious6 = hourly.slice(Math.max(0, index - 7), index - 1).reduce((sum, row) => sum + number(row.rain), 0);
  const rainPrevious24 = hourly.slice(Math.max(0, index - 25), index - 1).reduce((sum, row) => sum + number(row.rain), 0);
  hourlyRows.push([
    Math.sin((2 * Math.PI * date.getHours()) / 24),
    Math.cos((2 * Math.PI * date.getHours()) / 24),
    Math.sin((2 * Math.PI * date.getMonth()) / 12),
    Math.cos((2 * Math.PI * date.getMonth()) / 12),
    number(current.temperature_2m),
    number(current.relative_humidity_2m),
    number(current.cloud_cover),
    number(current.wind_speed_10m),
    rainPrevious1,
    rainPrevious3,
    rainPrevious6,
    rainPrevious24,
  ]);
  hourlyLabels.push(number(next.rain) >= 0.1 ? 1 : 0);
}

const trainEnd = Math.floor(hourlyRows.length * 0.7);
const validationEnd = Math.floor(hourlyRows.length * 0.85);
const hourlyModel = trainLogistic(hourlyRows, hourlyLabels, trainEnd);
const testLabels = hourlyLabels.slice(validationEnd);
const testProbabilities = hourlyRows.slice(validationEnd).map((row) => predictLogistic(hourlyModel, row));
const hourlyMetrics = metrics(testLabels, testProbabilities);

const hourlyClimatology = {};
for (let index = 0; index < hourlyRows.length; index += 1) {
  const row = hourly[index + 1];
  const date = new Date(String(row.datetime));
  if (Number.isNaN(date.getTime())) continue;
  const key = `${date.getMonth() + 1}-${date.getHours()}`;
  if (!hourlyClimatology[key]) hourlyClimatology[key] = { successes: 0, trials: 0 };
  hourlyClimatology[key].trials += 1;
  hourlyClimatology[key].successes += hourlyLabels[index];
}
const climatology = Object.fromEntries(Object.entries(hourlyClimatology).map(([key, value]) => {
  const { successes, trials } = value;
  return [key, Number(((successes + 1) / (trials + 2)).toFixed(5))];
}));
const climatologyTestProbabilities = hourlyRows.slice(validationEnd).map((_, offset) => {
  const row = hourly[validationEnd + offset + 1];
  const date = new Date(String(row.datetime));
  return climatology[`${date.getMonth() + 1}-${date.getHours()}`] ?? 0.5;
});
const climatologyMetrics = metrics(testLabels, climatologyTestProbabilities);
const climatologyLogLoss = Math.max(climatologyMetrics.logLoss, 1e-6);
const hourlyLogLoss = Math.max(hourlyMetrics.logLoss, 1e-6);
const inverseClimatology = 1 / climatologyLogLoss;
const inverseHourly = 1 / hourlyLogLoss;
const blendDenominator = inverseClimatology + inverseHourly;

const daily = readCsv(dailyPath).sort((a, b) => String(a.date).localeCompare(String(b.date)));
const dailyRows = [];
const dailyLabels = [];
for (let index = 3; index < daily.length; index += 1) {
  const row = daily[index];
  const date = new Date(`${row.date}T12:00:00`);
  if (Number.isNaN(date.getTime())) continue;
  const antecedent = daily.slice(index - 3, index).reduce((sum, item) => sum + number(item.rain_sum), 0);
  dailyRows.push([
    Math.sin((2 * Math.PI * date.getMonth()) / 12),
    Math.cos((2 * Math.PI * date.getMonth()) / 12),
    number(row.temperature_2m_mean),
    number(row.relative_humidity_2m_mean),
    number(row.cloud_cover_mean),
    number(row.wind_speed_10m_max),
    antecedent,
  ]);
  dailyLabels.push(number(row.rain_sum) >= 1 ? 1 : 0);
}
const dailyTrainEnd = Math.floor(dailyRows.length * 0.7);
const dailyValidationEnd = Math.floor(dailyRows.length * 0.85);
const dailyModel = trainLogistic(dailyRows, dailyLabels, dailyTrainEnd);
const dailyTestLabels = dailyLabels.slice(dailyValidationEnd);
const dailyTestProbabilities = dailyRows.slice(dailyValidationEnd).map((row) => predictLogistic(dailyModel, row));
const dailyMetrics = metrics(dailyTestLabels, dailyTestProbabilities);

const datasetHash = (input) => {
  let hash = 2166136261;
  for (let index = 0; index < input.length; index += 1) {
    hash ^= input.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(16).padStart(8, "0");
};

const artifact = {
  product: "MazhaiMate Chennai historical model",
  trainedAt: new Date().toISOString(),
  data: {
    dailyRows: daily.length,
    hourlyRows: hourly.length,
    dailyHash: datasetHash(fs.readFileSync(dailyPath, "utf8")),
    hourlyHash: datasetHash(fs.readFileSync(hourlyPath, "utf8")),
  },
  hourly: {
    target: "Rain >= 0.1 mm in next hour",
    features: ["sin(hour)", "cos(hour)", "sin(month)", "cos(month)", "temperature", "humidity", "cloud", "wind", "rain previous 1h", "rain previous 3h", "rain previous 6h", "rain previous 24h"],
    model: hourlyModel,
    climatology,
    metrics: hourlyMetrics,
    climatologyMetrics,
    brierSkillScore: Number((1 - hourlyMetrics.brier / Math.max(climatologyMetrics.brier, 1e-6)).toFixed(5)),
    historicalBlendWeights: {
      learned: Number((inverseHourly / blendDenominator).toFixed(5)),
      climatology: Number((inverseClimatology / blendDenominator).toFixed(5)),
    },
  },
  daily: {
    target: "Rain >= 1 mm",
    features: ["sin(month)", "cos(month)", "mean temperature", "humidity", "cloud", "wind", "3-day antecedent rain"],
    model: dailyModel,
    metrics: dailyMetrics,
  },
};

fs.mkdirSync(path.dirname(outputPath), { recursive: true });
fs.writeFileSync(outputPath, `${JSON.stringify(artifact, null, 2)}\n`);
console.log(`Trained Chennai models -> ${outputPath}`);
console.log(`Hourly test metrics: ${JSON.stringify(hourlyMetrics)}`);
console.log(`Daily test metrics: ${JSON.stringify(dailyMetrics)}`);
