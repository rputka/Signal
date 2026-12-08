import { validateFilters } from "./chartSpec.js";

/*
 * The analysis definition shared by the browser and the Express server.
 *
 * Like a chart spec, the AI only says WHICH analysis to run. The browser runs
 * it on every row (src/services/analysisService.js) and the AI then writes
 * about the calculated results, citing each one by its id.
 *
 *   { type: "regression", title: "temp_max explained by wind", y: "temp_max",
 *     columns: ["wind"], method: null, groupBy: null, filters: [] }
 *
 * - describe: count, average, median, spread and range of each column. With
 *   groupBy, the same numbers for every group of a text column.
 * - correlation: Pearson (straight-line) or Spearman (any steady rise or
 *   fall) between every pair of `columns`.
 * - regression: ordinary least squares of y on one or more `columns`.
 * - outliers: rows that don't fit the rest, in `columns` (or every number
 *   column when the list is empty).
 */
export const ANALYSIS_TYPES = ["describe", "correlation", "regression", "outliers"];
export const CORRELATION_METHODS = ["pearson", "spearman"];

export const MAX_ANALYSIS_COLUMNS = { describe: 8, correlation: 8, regression: 5, outliers: 12 };

// Returns a list of problems. An empty list means the analysis can run.
export function validateAnalysisSpec(spec, columnTypes) {
  if (!spec || typeof spec !== "object") return ["The analysis definition is missing."];
  if (!ANALYSIS_TYPES.includes(spec.type)) return [`"${spec.type}" is not a supported analysis.`];

  const problems = [];
  const has = (column) => typeof column === "string" && Object.hasOwn(columnTypes, column);
  const isNumber = (column) => has(column) && columnTypes[column] === "number";
  const columns = Array.isArray(spec.columns) ? spec.columns : null;

  if (typeof spec.title !== "string" || !spec.title.trim()) problems.push("title is required.");
  if (!columns) return [...problems, "columns must be a list."];

  for (const column of columns) {
    if (!has(column)) problems.push(`columns uses "${column}", which is not a column in this dataset.`);
  }
  if (new Set(columns).size !== columns.length) problems.push("columns lists the same column twice.");
  if (columns.length > MAX_ANALYSIS_COLUMNS[spec.type]) {
    problems.push(`A ${spec.type} analysis can use at most ${MAX_ANALYSIS_COLUMNS[spec.type]} columns.`);
  }

  const numbersOnly = (why) => {
    for (const column of columns) if (has(column) && !isNumber(column)) problems.push(`"${column}" must be a number column ${why}.`);
  };

  if (spec.type === "describe") {
    if (columns.length === 0) problems.push("describe needs at least 1 column.");
    if (spec.groupBy) {
      if (!has(spec.groupBy)) problems.push(`groupBy uses "${spec.groupBy}", which is not a column in this dataset.`);
      else if (columnTypes[spec.groupBy] !== "string") problems.push("groupBy must be a text column.");
      if (columns.includes(spec.groupBy)) problems.push("groupBy must differ from columns.");
      numbersOnly("to compare groups");
    }
  } else if (spec.groupBy) {
    problems.push(`groupBy only works with describe.`);
  }

  if (spec.type === "correlation") {
    if (columns.length < 2) problems.push("A correlation needs at least 2 columns.");
    if (!CORRELATION_METHODS.includes(spec.method)) problems.push("method must be pearson or spearman.");
    numbersOnly("for a correlation");
  } else if (spec.method) {
    problems.push("method only applies to a correlation.");
  }

  if (spec.type === "regression") {
    if (!isNumber(spec.y)) problems.push("y must be a number column for a regression.");
    if (columns.length < 1) problems.push("A regression needs at least 1 predictor in columns.");
    if (columns.includes(spec.y)) problems.push("y cannot also be a predictor.");
    numbersOnly("to be a predictor");
  } else if (spec.y) {
    problems.push("y only applies to a regression.");
  }

  if (spec.type === "outliers") numbersOnly("to look for outliers");

  problems.push(...validateFilters(spec.filters, columnTypes));
  return problems;
}

// Every column an analysis reads, in a stable order. The Evidence tab shows
// these columns of the rows it used.
export function analysisColumns(spec) {
  return [...new Set([spec.y, ...(spec.columns || []), spec.groupBy, ...(spec.filters || []).map((filter) => filter.column)].filter(Boolean))];
}
