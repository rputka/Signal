import { chiSquareCdf, mahalanobis, median, medianAbsoluteDeviation, quantile, skewness } from "./statisticsService";
import { formatX, shortNumber } from "./chartDataService";

/*
 * Finds rows that don't fit the rest of the dataset, in two ways:
 *
 * 1. One column at a time. A value is flagged when its robust z-score is
 *    above 3.5 (Iglewicz and Hoaglin's rule). It uses the median and the
 *    median absolute deviation, so the outliers themselves can't hide by
 *    stretching the average. Columns where most values are identical fall
 *    back to Tukey's far-out fences (3 times the interquartile range).
 *    Strongly skewed columns that can't go below zero (rainfall, prices,
 *    counts) are tested on a log scale, so their ordinary long tail isn't
 *    mistaken for a list of errors.
 * 2. Several columns together. A row is flagged when its Mahalanobis distance
 *    is so large that it would happen by chance less than 1 time in 1,000.
 *    This catches rows whose values are each ordinary but whose combination
 *    is not, like a warm day with a cold night.
 *
 * Every flag carries the reason, so the app can explain it in plain words.
 */
export const ROBUST_Z_LIMIT = 3.5;
export const FENCE_MULTIPLIER = 3;
export const COMBINATION_P_LIMIT = 0.001;
const MIN_VALUES = 8;

export function findOutliers(rows, columnTypes, { columns = null, rowIndexes = null } = {}) {
  const checked = (columns?.length ? columns : Object.keys(columnTypes)).filter((column) => columnTypes[column] === "number");
  const indexes = rowIndexes || rows.map((_, index) => index);
  const flags = new Map();
  const notes = [];
  const flag = (row) => {
    if (!flags.has(row)) flags.set(row, { row, score: 0, reasons: [], combination: null });
    return flags.get(row);
  };

  // 1. Each column on its own.
  const typical = {};
  const onLogScale = new Set();
  for (const column of checked) {
    const present = indexes.filter((row) => typeof rows[row][column] === "number");
    const values = present.map((row) => rows[row][column]);
    if (values.length < MIN_VALUES) continue;

    const middle = median(values);
    typical[column] = middle;
    const isLog = values.every((value) => value >= 0) && skewness(values) > 1;
    const scaled = isLog ? values.map(Math.log1p) : values;
    if (isLog) onLogScale.add(column);
    const center = median(scaled);
    const mad = medianAbsoluteDeviation(scaled);
    const q1 = quantile(scaled, 0.25);
    const q3 = quantile(scaled, 0.75);
    const iqr = q3 - q1;

    let test;
    if (mad > 0) {
      test = (value) => {
        const z = (0.6745 * (value - center)) / mad;
        return Math.abs(z) > ROBUST_Z_LIMIT ? { z, method: "robust z-score", severity: Math.abs(z) / ROBUST_Z_LIMIT } : null;
      };
    } else if (iqr > 0) {
      const low = q1 - FENCE_MULTIPLIER * iqr;
      const high = q3 + FENCE_MULTIPLIER * iqr;
      test = (value) =>
        value < low || value > high
          ? { z: null, method: "interquartile fence", severity: 1 + Math.abs(value - (value > high ? high : low)) / iqr }
          : null;
    } else {
      notes.push(`${column}: almost every value is the same, so single values were not checked.`);
      continue;
    }

    present.forEach((row, place) => {
      const found = test(scaled[place]);
      if (!found) return;
      const entry = flag(row);
      entry.reasons.push({
        column,
        value: values[place],
        typical: middle,
        direction: values[place] > middle ? "high" : "low",
        ...found,
        method: isLog ? `${found.method} on a log scale` : found.method,
      });
      entry.score = Math.max(entry.score, found.severity);
    });
  }

  // 2. All columns together, on rows that have every value, on the same
  // scales as step 1 so the two checks agree.
  const combined = checked.filter((column) => typical[column] !== undefined);
  const complete = indexes.filter((row) => combined.every((column) => typeof rows[row][column] === "number"));
  let combinationChecked = false;

  if (combined.length >= 2 && complete.length >= Math.max(20, combined.length * 5)) {
    const scale = (column, value) => (onLogScale.has(column) ? Math.log1p(value) : value);
    const distances = mahalanobis(combined.map((column) => complete.map((row) => scale(column, rows[row][column]))));
    if (!distances) {
      notes.push("Some columns are exact copies or combinations of others, so combinations were not checked.");
    } else {
      combinationChecked = true;
      const limit = chiSquareInverse(1 - COMBINATION_P_LIMIT, combined.length);
      distances.forEach((distance, place) => {
        if (distance.pValue >= COMBINATION_P_LIMIT) return;
        const row = complete[place];
        const drivers = combined
          .map((column, index) => ({ column, share: distance.shares[index], value: rows[row][column], typical: typical[column] }))
          .filter((driver) => driver.share > 0)
          .sort((a, b) => b.share - a.share)
          .slice(0, 3);
        const entry = flag(row);
        entry.combination = { distance: Math.sqrt(distance.squared), pValue: distance.pValue, drivers };
        entry.score = Math.max(entry.score, distance.squared / limit);
      });
    }
  }

  const flagged = [...flags.values()].sort((a, b) => b.score - a.score);
  return {
    columns: checked,
    combinedColumns: combinationChecked ? combined : [],
    rowCount: indexes.length,
    flaggedCount: flagged.length,
    rows: flagged,
    notes,
  };
}

// Plain-English reasons for one flagged row.
export function explainOutlier(entry) {
  const lines = entry.reasons.map(
    ({ column, value, typical, direction }) =>
      `${column} is ${shortNumber(value)}, far ${direction === "high" ? "above" : "below"} the usual ${shortNumber(typical)}.`,
  );
  if (entry.combination && entry.reasons.length === 0) {
    const parts = entry.combination.drivers.map(({ column, value }) => `${column} ${formatX(value)}`);
    lines.push(`Unusual combination: ${parts.join(", ")}. No single value is extreme, but together they are unlike the other rows.`);
  } else if (entry.combination) {
    lines.push("The row as a whole is also unlike the others.");
  }
  return lines;
}

// The x where chiSquareCdf(x, k) reaches `p`, by bisection.
function chiSquareInverse(p, k) {
  let low = 0;
  let high = Math.max(k * 10, 100);
  for (let step = 0; step < 80; step += 1) {
    const middle = (low + high) / 2;
    if (chiSquareCdf(middle, k) < p) low = middle;
    else high = middle;
  }
  return (low + high) / 2;
}
