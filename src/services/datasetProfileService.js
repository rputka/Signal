import { getAverage, getColumnValues, getMax, getMin } from "./dataAnalysisService";

/*
 * Summarizes a dataset for the AI. Sending this instead of every row keeps
 * requests small, fast and cheap, and most of the user's data stays put.
 */
const SAMPLE_ROWS = 5;
const EXAMPLE_VALUES = 12;
const MAX_TEXT = 60;

export function buildDatasetProfile(dataset, rows, columnTypes) {
  return {
    name: dataset.name,
    description: (dataset.description || "").slice(0, 300),
    rowCount: rows.length,
    columns: Object.entries(columnTypes).map(([name, type]) => profileColumn(rows, name, type)),
    sampleRows: rows.slice(0, SAMPLE_ROWS).map((row) =>
      Object.fromEntries(Object.entries(row).map(([key, value]) => [key, shorten(value)])),
    ),
  };
}

function profileColumn(rows, name, type) {
  const values = getColumnValues(rows, name).filter((value) => value !== null && value !== undefined);
  const distinct = [...new Set(values)];
  const profile = { name, type, missing: rows.length - values.length, distinct: distinct.length };

  if (values.length === 0) return profile;

  if (type === "number") {
    return {
      ...profile,
      min: getMin(rows, name),
      max: getMax(rows, name),
      average: Number(getAverage(rows, name).toPrecision(6)),
    };
  }
  if (type === "date") {
    const sorted = distinct.sort();
    return { ...profile, min: sorted[0], max: sorted.at(-1) };
  }
  // Real values let the AI match "apple" to "AAPL" when filtering.
  return { ...profile, examples: distinct.slice(0, EXAMPLE_VALUES).map(shorten) };
}

function shorten(value) {
  return typeof value === "string" && value.length > MAX_TEXT ? `${value.slice(0, MAX_TEXT)}...` : value;
}
