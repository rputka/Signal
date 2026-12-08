/*
 * The chart definition ("spec") shared by the browser and the Express server.
 *
 * The AI never draws a chart or calculates a number. It only fills in this
 * small object, which says WHAT to plot:
 *
 *   { type: "bar", title: "Average close by ticker", x: "ticker", y: "close",
 *     low: null, aggregate: "average", groupBy: null, dateUnit: null, filters: [],
 *     sort: "value_desc", limit: null, reason: "Compares the tickers." }
 *
 * A "range" chart draws a bar from the `low` column up to the `y` column, such
 * as each day's lowest to highest temperature. A "scatter3d" chart puts one
 * dot per row in three dimensions, using number columns `x`, `y` and `z`.
 *
 * validateChartSpec() checks it against the dataset's real columns, and
 * chartDataService.js turns it into numbers. Because a spec is plain JSON, it
 * can also be saved in Parse and redrawn when the dataset is reopened.
 */
export const CHART_TYPES = ["bar", "line", "range", "pie", "scatter", "scatter3d", "histogram"];
export const AGGREGATES = ["sum", "average", "median", "min", "max", "count"];
export const DATE_UNITS = ["day", "month", "year"];
export const SORTS = ["x", "value_desc", "value_asc"];
export const FILTER_OPERATORS = ["equals", "not_equals", "contains", "gt", "gte", "lt", "lte"];
export const MAX_LIMIT = 50;

const NUMBER_OPERATORS = ["gt", "gte", "lt", "lte"];

// Returns a list of problems. An empty list means the spec is safe to draw.
// `columnTypes` looks like { ticker: "string", close: "number", date: "date" }.
export function validateChartSpec(spec, columnTypes) {
  if (!spec || typeof spec !== "object") return ["The chart definition is missing."];

  const problems = [];
  const has = (column) => Object.hasOwn(columnTypes, column);
  const isNumber = (column) => has(column) && columnTypes[column] === "number";

  if (!CHART_TYPES.includes(spec.type)) {
    return [`"${spec.type}" is not a supported chart type.`];
  }

  if (typeof spec.title !== "string" || !spec.title.trim()) problems.push("title is required.");

  // Every column the chart mentions has to exist.
  for (const field of ["x", "y", "z", "low", "groupBy"]) {
    const column = spec[field];
    if (column !== null && column !== undefined && !has(column)) {
      problems.push(`${field} uses "${column}", which is not a column in this dataset.`);
    }
  }
  if (!spec.x) problems.push("x is required.");
  if (spec.groupBy && spec.groupBy === spec.x) problems.push("groupBy must differ from x.");

  if (spec.z && spec.type !== "scatter3d") problems.push("z only applies to a scatter3d chart.");

  if (spec.type === "scatter3d") {
    for (const field of ["x", "y", "z"]) {
      if (!isNumber(spec[field])) problems.push(`${field} must be a number column for a scatter3d.`);
    }
    if (new Set([spec.x, spec.y, spec.z]).size < 3) problems.push("x, y and z must be three different columns.");
    if (spec.groupBy && columnTypes[spec.groupBy] !== "string") problems.push("groupBy must be a text column for a scatter3d.");
  } else if (spec.type === "histogram" || spec.type === "scatter") {
    if (has(spec.x) && !isNumber(spec.x)) problems.push(`x must be a number column for a ${spec.type}.`);
    if (spec.type === "scatter" && !isNumber(spec.y)) problems.push("y must be a number column for a scatter.");
    if (spec.type === "histogram" && spec.groupBy) problems.push("A histogram cannot use groupBy.");
  } else if (spec.type === "range") {
    if (!isNumber(spec.y) || !isNumber(spec.low)) problems.push("A range needs number columns for both low and y.");
    if (spec.low && spec.low === spec.y) problems.push("low and y must be different columns.");
    if (spec.groupBy) problems.push("A range cannot use groupBy.");
  } else {
    // Bar, line and pie always summarize, so repeated x values are never
    // silently drawn on top of each other.
    if (!AGGREGATES.includes(spec.aggregate)) {
      problems.push(`aggregate must be one of ${AGGREGATES.join(", ")}.`);
    } else if (spec.aggregate !== "count" && !isNumber(spec.y)) {
      problems.push(`y must be a number column to calculate the ${spec.aggregate}.`);
    }
    if (spec.type === "pie") {
      if (!["sum", "count"].includes(spec.aggregate)) problems.push("A pie can only show a sum or a count.");
      if (spec.groupBy) problems.push("A pie cannot use groupBy.");
    }
  }

  if (spec.dateUnit !== null && spec.dateUnit !== undefined) {
    if (!DATE_UNITS.includes(spec.dateUnit)) problems.push("dateUnit must be day, month or year.");
    else if (columnTypes[spec.x] !== "date") problems.push("dateUnit only works when x is a date column.");
  }

  if (spec.sort && !SORTS.includes(spec.sort)) problems.push(`"${spec.sort}" is not a supported sort.`);

  if (
    spec.limit !== null &&
    spec.limit !== undefined &&
    !(Number.isInteger(spec.limit) && spec.limit >= 1 && spec.limit <= MAX_LIMIT)
  ) {
    problems.push(`limit must be a whole number from 1 to ${MAX_LIMIT}.`);
  }

  problems.push(...validateFilters(spec.filters, columnTypes));

  return problems;
}

// Shared by charts and analyses (shared/analysisSpec.js): filters choose rows.
export function validateFilters(filters, columnTypes) {
  const problems = [];
  const has = (column) => Object.hasOwn(columnTypes, column);
  if (filters !== undefined && !Array.isArray(filters)) return ["filters must be a list."];
  for (const filter of Array.isArray(filters) ? filters : []) {
    if (!has(filter.column)) {
      problems.push(`A filter uses "${filter.column}", which is not a column in this dataset.`);
    } else if (!FILTER_OPERATORS.includes(filter.operator)) {
      problems.push(`"${filter.operator}" is not a supported filter.`);
    } else if (columnTypes[filter.column] === "number" && !isNumericText(filter.value)) {
      problems.push(`The filter on "${filter.column}" needs a number.`);
    } else if (columnTypes[filter.column] === "string" && NUMBER_OPERATORS.includes(filter.operator)) {
      problems.push(`"${filter.column}" is text, so it cannot be compared with ${filter.operator}.`);
    }
  }
  return problems;
}

function isNumericText(value) {
  return String(value).trim() !== "" && Number.isFinite(Number(value));
}
