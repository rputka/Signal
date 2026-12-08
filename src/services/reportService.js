import { runAnalysis } from "./analysisService";

/*
 * The standard analyses behind a report. Signal runs them on every row, then
 * the AI chooses what is worth sharing and writes about it, citing these
 * results. Nothing here calls the AI.
 */
const MAX_COLUMNS = 8;

const analysis = (changes) => ({ columns: [], y: null, method: null, groupBy: null, filters: [], ...changes });

export function reportAnalyses(rows, columnTypes) {
  const columns = Object.keys(columnTypes);
  const numbers = columns.filter((column) => columnTypes[column] === "number").slice(0, MAX_COLUMNS);
  const others = columns.filter((column) => columnTypes[column] !== "number").slice(0, MAX_COLUMNS);
  const specs = [];

  if (numbers.length) specs.push(analysis({ type: "describe", title: "Number columns", columns: numbers }));
  if (others.length) specs.push(analysis({ type: "describe", title: "Text and date columns", columns: others }));
  if (numbers.length >= 2) specs.push(analysis({ type: "correlation", title: "Relationships between numbers", columns: numbers, method: "pearson" }));
  if (numbers.length) specs.push(analysis({ type: "outliers", title: "Rows that don't fit" }));

  // How the numbers differ between groups of the first text column with a
  // handful of values, such as weather type or region.
  const group = columns.find((column) => {
    if (columnTypes[column] !== "string") return false;
    const distinct = new Set(rows.map((row) => row[column]).filter((value) => value !== null && value !== undefined));
    return distinct.size >= 2 && distinct.size <= 12;
  });
  if (group && numbers.length) {
    specs.push(analysis({ type: "describe", title: `Numbers by ${group}`, columns: numbers.slice(0, 3), groupBy: group }));
  }
  return specs;
}

// Runs every standard analysis and numbers the ones that worked A1, A2...
// A regression is added for the strongest relationship, if there is one.
export function runReportAnalyses(rows, columnTypes) {
  const results = [];
  const add = (spec) => {
    try {
      results.push({ id: `A${results.length + 1}`, spec, result: runAnalysis(rows, spec, columnTypes) });
    } catch {
      // An analysis with nothing to say (no rows, no change) is left out.
    }
  };

  reportAnalyses(rows, columnTypes).forEach(add);

  const strongest = results.find(({ spec }) => spec.type === "correlation")?.result.pairs[0];
  if (strongest && Math.abs(strongest.r) >= 0.3) {
    add(analysis({ type: "regression", title: `${strongest.a} from ${strongest.b}`, y: strongest.a, columns: [strongest.b] }));
  }
  return results;
}
