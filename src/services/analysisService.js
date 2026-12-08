import { applyFilters, formatX, shortNumber } from "./chartDataService";
import { explainOutlier, findOutliers } from "./outlierService";
import { describeNumbers, linearRegression, pearson, principalComponents, spearman } from "./statisticsService";

/*
 * Runs an analysis definition (shared/analysisSpec.js) on every row. The AI
 * chooses which analysis to run, but every number in the result is calculated
 * here, so the AI can only write about numbers that really exist.
 *
 * Results are plain JSON, saved with the message that cites them.
 */
const MAX_GROUPS = 12;
const MAX_TOP_VALUES = 5;

export function runAnalysis(rows, spec, columnTypes) {
  const indexes = rowsUsed(rows, spec, columnTypes);
  if (indexes.length === 0) throw new Error("No rows match this analysis's filters.");
  const run = { describe: runDescribe, correlation: runCorrelation, regression: runRegression, outliers: runOutliers }[spec.type];
  return tidy({ type: spec.type, rowCount: indexes.length, ...run(rows, indexes, spec, columnTypes) });
}

// Positions (in `rows`) of every row the analysis reads after its filters.
export function rowsUsed(rows, spec, columnTypes) {
  const kept = new Set(applyFilters(rows, spec.filters || [], columnTypes));
  return rows.flatMap((row, index) => (kept.has(row) ? [index] : []));
}

function numbersOf(rows, indexes, column) {
  return indexes.map((index) => rows[index][column]).filter((value) => typeof value === "number" && Number.isFinite(value));
}

// Rows where every listed column has a number.
function completeRows(rows, indexes, columns) {
  return indexes.filter((index) => columns.every((column) => typeof rows[index][column] === "number"));
}

function runDescribe(rows, indexes, spec, columnTypes) {
  const columns = spec.columns.map((column) => describeColumn(rows, indexes, column, columnTypes[column]));
  if (!spec.groupBy) return { columns };

  const groups = new Map();
  for (const index of indexes) {
    const value = rows[index][spec.groupBy];
    const name = value === null || value === undefined || value === "" ? "(blank)" : String(value);
    if (!groups.has(name)) groups.set(name, []);
    groups.get(name).push(index);
  }
  const ordered = [...groups].sort((a, b) => b[1].length - a[1].length);

  return {
    columns,
    groupBy: spec.groupBy,
    groupCount: ordered.length,
    groups: ordered.slice(0, MAX_GROUPS).map(([group, members]) => ({
      group,
      count: members.length,
      stats: Object.fromEntries(
        spec.columns.map((column) => {
          const { count, mean, median, min, max, standardDeviation } = describeNumbers(numbersOf(rows, members, column));
          return [column, { count, mean, median, min, max, standardDeviation }];
        }),
      ),
    })),
  };
}

function describeColumn(rows, indexes, column, type) {
  const present = indexes.map((index) => rows[index][column]).filter((value) => value !== null && value !== undefined && value !== "");
  const missing = indexes.length - present.length;

  if (type === "number") return { column, type, missing, ...describeNumbers(present) };

  if (type === "date") {
    const sorted = present.map(String).sort();
    return { column, type, count: present.length, missing, earliest: sorted[0] ?? null, latest: sorted.at(-1) ?? null };
  }

  const sizes = new Map();
  for (const value of present) sizes.set(String(value), (sizes.get(String(value)) || 0) + 1);
  const top = [...sizes]
    .sort((a, b) => b[1] - a[1])
    .slice(0, MAX_TOP_VALUES)
    .map(([value, count]) => ({ value, count, share: count / present.length }));
  return { column, type, count: present.length, missing, distinct: sizes.size, top };
}

function runCorrelation(rows, indexes, spec) {
  const measure = spec.method === "spearman" ? spearman : pearson;
  const pairs = [];
  const skipped = [];

  for (let i = 0; i < spec.columns.length; i += 1) {
    for (let j = i + 1; j < spec.columns.length; j += 1) {
      const a = spec.columns[i];
      const b = spec.columns[j];
      const complete = completeRows(rows, indexes, [a, b]);
      try {
        const { r, n, pValue } = measure(
          complete.map((index) => rows[index][a]),
          complete.map((index) => rows[index][b]),
        );
        pairs.push({ a, b, r, n, pValue, strength: strengthOf(r) });
      } catch (error) {
        skipped.push(`${a} and ${b}: ${error.message}`);
      }
    }
  }
  if (pairs.length === 0) throw new Error(skipped[0] || "No pair of columns could be compared.");

  pairs.sort((x, y) => Math.abs(y.r) - Math.abs(x.r));
  return { method: spec.method, pairs, skipped };
}

// Conventional labels (Cohen, 1988).
export function strengthOf(r) {
  const size = Math.abs(r);
  if (size >= 0.7) return "strong";
  if (size >= 0.5) return "moderate";
  if (size >= 0.3) return "weak";
  return "very weak";
}

function runRegression(rows, indexes, spec) {
  const complete = completeRows(rows, indexes, [spec.y, ...spec.columns]);
  const fit = linearRegression(
    complete.map((index) => rows[index][spec.y]),
    spec.columns.map((column) => complete.map((index) => rows[index][column])),
  );
  return {
    y: spec.y,
    n: fit.n,
    skipped: indexes.length - complete.length,
    intercept: fit.intercept,
    coefficients: fit.slopes.map((term, index) => ({ column: spec.columns[index], ...term })),
    rSquared: fit.rSquared,
    adjustedRSquared: fit.adjustedRSquared,
    residualStandardError: fit.residualStandardError,
    fStatistic: fit.fStatistic,
    fPValue: fit.fPValue,
  };
}

function runOutliers(rows, indexes, spec, columnTypes) {
  const found = findOutliers(rows, columnTypes, { columns: spec.columns, rowIndexes: indexes });
  if (found.columns.length === 0) throw new Error("This dataset has no number columns to check.");
  return {
    columns: found.columns,
    combinedColumns: found.combinedColumns,
    flaggedCount: found.flaggedCount,
    // The 20 most unusual rows, with why. The Outliers tab lists them all.
    rows: found.rows.slice(0, 20).map((entry) => ({ row: entry.row, score: entry.score, reasons: explainOutlier(entry) })),
    notes: found.notes,
  };
}

/*
 * The 3D view's "many columns" mode: principal components of the chosen
 * number columns. Returns the three coordinates of every complete row.
 */
export function buildProjection(rows, columns) {
  const complete = completeRows(rows, rows.map((_, index) => index), columns);
  const { components, scores } = principalComponents(columns.map((column) => complete.map((index) => rows[index][column])));
  return {
    rowIndexes: complete,
    skipped: rows.length - complete.length,
    coordinates: scores,
    components: components.map(({ loadings, explained }) => ({
      explained,
      loadings: columns.map((column, index) => ({ column, weight: loadings[index] })).sort((a, b) => Math.abs(b.weight) - Math.abs(a.weight)),
    })),
  };
}

/* Words */

const ANALYSIS_NAMES = {
  describe: "Summary statistics",
  correlation: "Correlation",
  regression: "Linear regression",
  outliers: "Outlier check",
};

export const analysisName = (spec) =>
  spec.type === "correlation" ? `${spec.method === "spearman" ? "Spearman" : "Pearson"} correlation` : ANALYSIS_NAMES[spec.type];

// One sentence saying exactly what was calculated, built from the definition.
export function describeAnalysis(spec) {
  let text;
  if (spec.type === "describe") {
    text = `${ANALYSIS_NAMES.describe} for ${joinWords(spec.columns)}${spec.groupBy ? `, for each ${spec.groupBy}` : ""}`;
  } else if (spec.type === "correlation") {
    text = `${analysisName(spec)} between ${spec.columns.length === 2 ? joinWords(spec.columns) : `each pair of ${joinWords(spec.columns)}`}`;
  } else if (spec.type === "regression") {
    text = `${spec.y} predicted from ${joinWords(spec.columns)} by least squares`;
  } else {
    text = `Rows that don't fit the pattern in ${spec.columns.length ? joinWords(spec.columns) : "every number column"}`;
  }
  if (spec.filters?.length) {
    text += `, where ${spec.filters.map(({ column, operator, value }) => `${column} ${OPERATOR_WORDS[operator]} ${formatX(value)}`).join(" and ")}`;
  }
  return text;
}

const OPERATOR_WORDS = { equals: "is", not_equals: "is not", contains: "contains", gt: "is above", gte: "is at least", lt: "is below", lte: "is at most" };

// The main results as short calculated sentences. Used when the AI's answer
// fails or nothing it wrote checks out, so the results still reach the user.
export function summarizeResult(spec, result) {
  if (result.type === "describe") {
    const lines = result.columns.slice(0, 4).map((column) => {
      if (column.type === "number") {
        return `${column.column} averages ${shortNumber(column.mean)} (median ${shortNumber(column.median)}, from ${shortNumber(column.min)} to ${shortNumber(column.max)}).`;
      }
      if (column.type === "date") return `${column.column} runs from ${formatX(column.earliest)} to ${formatX(column.latest)}.`;
      const top = column.top[0];
      return top ? `${column.column} has ${column.distinct} values; the most common is ${top.value} (${percent(top.share)}).` : `${column.column} is empty.`;
    });
    if (result.groups?.length) {
      const column = spec.columns[0];
      const ranked = [...result.groups].filter((group) => group.stats[column]?.count).sort((a, b) => b.stats[column].mean - a.stats[column].mean);
      if (ranked.length > 1) {
        lines.push(`By ${result.groupBy}, ${column} averages highest for ${ranked[0].group} (${shortNumber(ranked[0].stats[column].mean)}) and lowest for ${ranked.at(-1).group} (${shortNumber(ranked.at(-1).stats[column].mean)}).`);
      }
    }
    return lines;
  }

  if (result.type === "correlation") {
    return result.pairs.slice(0, 3).map(
      ({ a, b, r, n, pValue, strength }) => `${a} and ${b}: r = ${fixed(r)}, a ${strength} ${r >= 0 ? "positive" : "negative"} relationship (n = ${n.toLocaleString("en-US")}, ${pText(pValue)}).`,
    );
  }

  if (result.type === "regression") {
    const lines = result.coefficients.map(
      ({ column, estimate, pValue }) =>
        `Each additional unit of ${column} goes with ${shortNumber(Math.abs(estimate))} ${estimate >= 0 ? "more" : "less"} ${result.y} (${pText(pValue)}).`,
    );
    lines.push(`The model explains ${percent(result.rSquared)} of the variation in ${result.y} (R² = ${fixed(result.rSquared)}, n = ${result.n.toLocaleString("en-US")}).`);
    return lines;
  }

  return [
    result.flaggedCount === 0
      ? `No rows stand out among ${result.rowCount.toLocaleString("en-US")}.`
      : `${result.flaggedCount.toLocaleString("en-US")} of ${result.rowCount.toLocaleString("en-US")} rows don't fit the pattern.`,
  ];
}

export const fixed = (value, digits = 2) => (Number.isFinite(value) ? value.toFixed(digits) : String(value));
export const percent = (share) => `${Math.round(share * 1000) / 10}%`;
export const pText = (p) => (p < 0.001 ? "p < 0.001" : `p = ${fixed(p, 3)}`);

function joinWords(words) {
  if (words.length < 2) return words.join("");
  return `${words.slice(0, -1).join(", ")} and ${words.at(-1)}`;
}

// Six significant digits are plenty to show and to check, and keep saved
// messages small.
function tidy(value) {
  if (typeof value === "number") return Number.isFinite(value) ? Number(value.toPrecision(6)) : value;
  if (Array.isArray(value)) return value.map(tidy);
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, tidy(item)]));
  return value;
}
