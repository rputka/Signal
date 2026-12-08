import { formatColumnName } from "./dataAnalysisService";

/*
 * Turns a chart spec (see shared/chartSpec.js) plus the dataset's rows into
 * the points Recharts draws. All of the math happens here in plain
 * JavaScript, so every number on a chart comes from the data, not from the AI.
 */
const MAX_CATEGORIES = 30;
const MAX_SERIES = 8;
const MAX_SLICES = 8;
const BLANK = "(blank)";

const CALCULATE = {
  count: (numbers) => numbers.length,
  sum: (numbers) => numbers.reduce((total, number) => total + number, 0),
  average: (numbers) => CALCULATE.sum(numbers) / numbers.length,
  min: (numbers) => Math.min(...numbers),
  max: (numbers) => Math.max(...numbers),
  median: (numbers) => {
    const sorted = [...numbers].sort((a, b) => a - b);
    const middle = Math.floor(sorted.length / 2);
    return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
  },
};

// Returns { points, series, notes, rowCount, peak }. `series` lists the bars or
// lines to draw, `notes` tells the user about anything left out, and `peak` is
// the highest point, which the chart labels.
export function buildChartData(rows, spec, columnTypes) {
  const kept = applyFilters(rows, spec.filters || [], columnTypes);
  if (kept.length === 0) throw new Error("No rows match this chart's filters.");

  const build = { histogram: buildHistogram, scatter: buildScatter, scatter3d: buildScatter3d, range: buildRange }[spec.type] || buildSummary;
  return { ...build(kept, spec, columnTypes), rowCount: kept.length };
}

export function applyFilters(rows, filters, columnTypes) {
  return rows.filter((row) =>
    filters.every(({ column, operator, value }) => {
      const cell = row[column];
      if (cell === null || cell === undefined) return operator === "not_equals";

      // Numbers compare as numbers. Dates are stored as "2026-01-05", so
      // comparing them as text also puts them in the right order.
      const isNumber = columnTypes[column] === "number";
      const left = isNumber ? cell : String(cell).toLowerCase();
      const right = isNumber ? Number(value) : String(value).trim().toLowerCase();

      switch (operator) {
        case "equals": return left === right;
        case "not_equals": return left !== right;
        case "contains": return String(left).includes(String(right));
        case "gt": return left > right;
        case "gte": return left >= right;
        case "lt": return left < right;
        case "lte": return left <= right;
        default: return false;
      }
    }),
  );
}

// Bar, line and pie: group the rows by x (and groupBy), then summarize y.
function buildSummary(rows, spec, columnTypes) {
  const notes = [];
  const countsRows = spec.aggregate === "count";
  const usable = countsRows ? rows : rows.filter((row) => typeof row[spec.y] === "number");
  noteSkipped(notes, rows.length - usable.length, spec.y);
  if (usable.length === 0) throw new Error(`No rows have a value for ${spec.y}.`);

  // Decide which lines or bar colors to draw, keeping the most common ones.
  let groups = [null];
  if (spec.groupBy) {
    const sizes = new Map();
    for (const row of usable) {
      const name = labelOf(row[spec.groupBy]);
      sizes.set(name, (sizes.get(name) || 0) + 1);
    }
    groups = [...sizes.keys()].sort((a, b) => sizes.get(b) - sizes.get(a));
    if (groups.length > MAX_SERIES) {
      notes.push(`Showing the ${MAX_SERIES} most common of ${groups.length} ${spec.groupBy} values.`);
      groups = groups.slice(0, MAX_SERIES);
    }
  }

  // Series use safe keys (s0, s1...) because Recharts reads a dot in a key as
  // a path, and group names can contain anything.
  const series = groups.map((group, index) => ({ key: `s${index}`, label: group ?? valueLabel(spec) }));
  const keyOf = new Map(groups.map((group, index) => [group, `s${index}`]));

  const buckets = new Map();
  for (const row of usable) {
    const key = keyOf.get(spec.groupBy ? labelOf(row[spec.groupBy]) : null);
    if (!key) continue;

    const x = bucketOf(row[spec.x], spec, columnTypes);
    if (!buckets.has(x)) buckets.set(x, { x, all: [], byKey: {} });

    const bucket = buckets.get(x);
    const value = countsRows ? 1 : row[spec.y];
    bucket.all.push(value);
    (bucket.byKey[key] ||= []).push(value);
  }

  let points = [...buckets.values()].map(({ x, all, byKey }) => ({
    x,
    total: CALCULATE[spec.aggregate](all),
    ...Object.fromEntries(
      Object.entries(byKey).map(([key, numbers]) => [key, CALCULATE[spec.aggregate](numbers)]),
    ),
  }));

  if (spec.type === "pie" && points.some((point) => point.total < 0)) {
    throw new Error("A pie chart cannot show negative values. Try a bar chart.");
  }

  // A line must run left to right, so it ignores value sorting.
  const sort = spec.type === "line" ? "x" : spec.sort || (spec.type === "pie" ? "value_desc" : "x");
  points.sort(compareBy(sort));
  points = limitPoints(points, spec, notes, columnTypes);

  return { points, series, notes, peak: findPeak(points, series) };
}

// The highest value across every bar or line, and which one it belongs to.
function findPeak(points, series) {
  let peak = null;
  points.forEach((point, index) => {
    for (const { key, label } of series) {
      if (point[key] !== undefined && (!peak || point[key] > peak.value)) {
        peak = { index, key, label, x: point.x, value: point[key] };
      }
    }
  });
  return peak;
}

function limitPoints(points, spec, notes, columnTypes) {
  // Dates and numbers have a natural order, so every point can be drawn.
  // "Last 12 months" style limits keep the most recent ones.
  const isOrdered = columnTypes[spec.x] !== "string" && !["value_desc", "value_asc"].includes(spec.sort);
  if (spec.type === "line" || (spec.type === "bar" && isOrdered)) {
    return spec.limit ? points.slice(-spec.limit) : points;
  }

  if (spec.type === "pie") {
    const limited = spec.limit ? points.slice(0, spec.limit) : points;
    if (limited.length < points.length) {
      notes.push(`Showing ${limited.length} of ${points.length} values, so percentages are of those shown.`);
    }
    if (limited.length <= MAX_SLICES) return limited;

    // Pies only show sums and counts, so small slices can be added together.
    const rest = limited.slice(MAX_SLICES - 1);
    const total = CALCULATE.sum(rest.map((point) => point.total));
    return [...limited.slice(0, MAX_SLICES - 1), { x: `Other (${rest.length})`, total, s0: total }];
  }

  const limit = Math.min(spec.limit || MAX_CATEGORIES, 50);
  if (points.length > limit) notes.push(`Showing ${limit} of ${points.length} ${spec.x} values.`);
  return points.slice(0, limit);
}

function buildHistogram(rows, spec) {
  const notes = [];
  const numbers = rows.map((row) => row[spec.x]).filter((value) => typeof value === "number");
  noteSkipped(notes, rows.length - numbers.length, spec.x);
  if (numbers.length === 0) throw new Error(`No rows have a value for ${spec.x}.`);

  const min = Math.min(...numbers);
  const max = Math.max(...numbers);

  // Sturges' rule: a standard way to pick the number of bars from the row count.
  const binCount = min === max ? 1 : Math.ceil(Math.log2(numbers.length)) + 1;
  const width = (max - min) / binCount || 1;
  const bins = Array.from({ length: binCount }, (_, index) => ({
    x: min === max ? shortNumber(min) : `${shortNumber(min + index * width)} to ${shortNumber(min + (index + 1) * width)}`,
    s0: 0,
  }));

  // The largest value belongs in the last bar, not in one past the end.
  for (const number of numbers) bins[Math.min(Math.floor((number - min) / width), binCount - 1)].s0 += 1;

  return { points: bins, series: [{ key: "s0", label: "Rows" }], notes };
}

// One bar from the lowest `low` to the highest `y` for each x. With one row per
// day that is simply the day's own low and high.
function buildRange(rows, spec, columnTypes) {
  const notes = [];
  const usable = rows.filter((row) => typeof row[spec.y] === "number" && typeof row[spec.low] === "number");
  noteSkipped(notes, rows.length - usable.length, `${spec.low} or ${spec.y}`);
  if (usable.length === 0) throw new Error(`No rows have both ${spec.low} and ${spec.y}.`);

  const buckets = new Map();
  for (const row of usable) {
    const x = bucketOf(row[spec.x], spec, columnTypes);
    const point = buckets.get(x) || { x, low: Infinity, high: -Infinity };
    point.low = Math.min(point.low, row[spec.low], row[spec.y]);
    point.high = Math.max(point.high, row[spec.low], row[spec.y]);
    buckets.set(x, point);
  }

  const points = limitPoints([...buckets.values()].sort(compareBy("x")), { ...spec, type: "bar", sort: "x" }, notes, columnTypes);
  const series = [{ key: "high", label: spec.y }];
  return { points, series, notes, peak: findPeak(points, series) };
}

function buildScatter(rows, spec) {
  const notes = [];
  const usable = rows.filter((row) => typeof row[spec.x] === "number" && typeof row[spec.y] === "number");
  noteSkipped(notes, rows.length - usable.length, `${spec.x} or ${spec.y}`);
  if (usable.length === 0) throw new Error(`No rows have both ${spec.x} and ${spec.y}.`);

  const groups = new Map();
  for (const row of usable) {
    const name = spec.groupBy ? labelOf(row[spec.groupBy]) : `${spec.y} vs ${spec.x}`;
    if (!groups.has(name)) groups.set(name, []);
    groups.get(name).push({ x: row[spec.x], y: row[spec.y] });
  }

  const sorted = [...groups].sort((a, b) => b[1].length - a[1].length);
  if (sorted.length > MAX_SERIES) {
    notes.push(`Showing the ${MAX_SERIES} most common of ${sorted.length} ${spec.groupBy} values.`);
  }

  const series = sorted
    .slice(0, MAX_SERIES)
    .map(([label, points], index) => ({ key: `s${index}`, label, points }));
  return { points: series.flatMap((item) => item.points), series, notes };
}

// One dot per row in three dimensions. Each axis runs from -1 to 1 across its
// column's range, so columns in very different units share one box.
function buildScatter3d(rows, spec) {
  const notes = [];
  const usable = rows.filter((row) => [spec.x, spec.y, spec.z].every((column) => typeof row[column] === "number"));
  noteSkipped(notes, rows.length - usable.length, `${spec.x}, ${spec.y} or ${spec.z}`);
  if (usable.length === 0) throw new Error(`No rows have ${spec.x}, ${spec.y} and ${spec.z}.`);

  const columns = [spec.x, spec.y, spec.z];
  const ranges = columns.map((column) => {
    const values = usable.map((row) => row[column]);
    return [Math.min(...values), Math.max(...values)];
  });
  const place = (value, [low, high]) => (high === low ? 0 : ((value - low) / (high - low)) * 2 - 1);

  // The most common groups get their own color, like a 2D scatter.
  let labels = [`${spec.y} vs ${spec.x} and ${spec.z}`];
  if (spec.groupBy) {
    const sizes = new Map();
    for (const row of usable) sizes.set(labelOf(row[spec.groupBy]), (sizes.get(labelOf(row[spec.groupBy])) || 0) + 1);
    labels = [...sizes.keys()].sort((a, b) => sizes.get(b) - sizes.get(a));
    if (labels.length > MAX_SERIES) {
      notes.push(`Showing the ${MAX_SERIES} most common of ${labels.length} ${spec.groupBy} values.`);
      labels = labels.slice(0, MAX_SERIES);
    }
  }
  const keyOf = new Map(labels.map((label, index) => [label, `s${index}`]));
  const series = labels.map((label, index) => ({ key: `s${index}`, label }));

  const points = usable.flatMap((row, index) => {
    const key = spec.groupBy ? keyOf.get(labelOf(row[spec.groupBy])) : "s0";
    if (!key) return [];
    return [{ row: index, key, position: columns.map((column, axis) => place(row[column], ranges[axis])), values: columns.map((column) => row[column]) }];
  });

  const axes = columns.map((column, axis) => ({ name: column, low: shortNumber(ranges[axis][0]), high: shortNumber(ranges[axis][1]) }));
  return { points, series, axes, notes };
}

// One sentence saying exactly what is plotted, built from the spec itself so
// it always matches the chart.
export function describeChart(spec) {
  const words = {
    equals: "is", not_equals: "is not", contains: "contains",
    gt: "is above", gte: "is at least", lt: "is below", lte: "is at most",
  };

  let text;
  if (spec.type === "histogram") text = `How often each range of ${spec.x} occurs`;
  else if (spec.type === "range") text = `Each bar runs from ${spec.low} to ${spec.y}, by ${spec.x}${spec.dateUnit ? ` (per ${spec.dateUnit})` : ""}`;
  else if (spec.type === "scatter") text = `${spec.y} against ${spec.x}, one dot per row`;
  else if (spec.type === "scatter3d") text = `${spec.x}, ${spec.y} and ${spec.z} in 3D, one dot per row`;
  else text = `${valueLabel(spec)} by ${spec.x}${spec.dateUnit ? ` (per ${spec.dateUnit})` : ""}`;

  if (spec.groupBy) text += `, split by ${spec.groupBy}`;
  if (spec.filters?.length) {
    const dateWords = { ...words, gt: "is after", gte: "is from", lt: "is before", lte: "is up to" };
    const parts = spec.filters.map(({ column, operator, value }) => {
      const isDate = /^\d{4}-\d{2}-\d{2}/.test(value);
      return `${column} ${(isDate ? dateWords : words)[operator]} ${isDate ? formatX(value) : value}`;
    });
    text += `, where ${parts.join(" and ")}`;
  }
  return text;
}

// "Average close" or "Number of rows".
export function valueLabel(spec) {
  if (spec.type === "histogram" || spec.aggregate === "count") return "Number of rows";
  if (spec.type === "scatter" || spec.type === "scatter3d" || spec.type === "range") return spec.y;
  const name = { sum: "Total", average: "Average", median: "Median", min: "Minimum", max: "Maximum" };
  return `${name[spec.aggregate]} ${formatColumnName(spec.y)}`;
}

export function shortNumber(value) {
  return new Intl.NumberFormat("en-US", {
    notation: Math.abs(value) >= 10000 ? "compact" : "standard",
    maximumFractionDigits: Math.abs(value) < 1 ? 3 : 2,
  }).format(value);
}

// "2014-08-11" -> "Aug 11, 2014", "2014-08" -> "Aug 2014". Other values pass
// through, with numbers shortened.
export function formatX(value) {
  if (typeof value === "number") return Number.isInteger(value) && Math.abs(value) < 10000 ? String(value) : shortNumber(value);

  const match = /^(\d{4})-(\d{2})(?:-(\d{2})(?:T(\d{2}:\d{2}))?)?/.exec(value);
  if (!match) return String(value);

  const [, year, month, day, time] = match;
  const name = new Date(Date.UTC(2000, Number(month) - 1, 1)).toLocaleString("en-US", { month: "short", timeZone: "UTC" });
  return `${name}${day ? ` ${Number(day)},` : ""} ${year}${time ? ` ${time}` : ""}`;
}

// One calculated sentence about a chart. The AI writes the rest of a reply, but
// never the numbers.
export function describePeak(spec, { peak }) {
  if (!peak || !["bar", "line", "range"].includes(spec.type)) return "";
  const isDate = /^\d{4}-\d{2}/.test(String(peak.x));
  const where = `${isDate ? (/^\d{4}-\d{2}$/.test(peak.x) ? "in" : "on") : "for"} ${formatX(peak.x)}`;
  return `The highest is ${shortNumber(peak.value)} ${where}${spec.groupBy ? ` (${peak.label})` : ""}.`;
}

// A small copy of a chart's points, saved with the dataset so the Projects page
// can draw previews without loading every row.
const PREVIEW_POINTS = 160;

export function buildPreview(rows, spec, columnTypes) {
  const { points, series, axes } = buildChartData(rows, spec, columnTypes);
  const thin = (list, most = PREVIEW_POINTS) => {
    const step = Math.ceil(list.length / most);
    return list.filter((_, index) => index % step === 0);
  };
  return {
    spec,
    // A 3D cloud needs a few more dots than a line to keep its shape.
    points: spec.type === "scatter" ? [] : thin(points, spec.type === "scatter3d" ? PREVIEW_POINTS * 2 : PREVIEW_POINTS),
    series: series.map((item) => (item.points ? { ...item, points: thin(item.points) } : item)),
    ...(axes ? { axes } : {}),
  };
}

// The picture a new dataset gets before anyone has asked for a chart.
export function pickPreviewSpec(columnTypes) {
  const columns = Object.keys(columnTypes);
  const number = columns.find((column) => columnTypes[column] === "number");
  const date = columns.find((column) => columnTypes[column] === "date");
  const text = columns.find((column) => columnTypes[column] === "string");

  if (number && date) return { type: "line", title: "Preview", x: date, y: number, aggregate: "average" };
  if (number) return { type: "histogram", title: "Preview", x: number };
  if (text) return { type: "bar", title: "Preview", x: text, aggregate: "count", sort: "value_desc", limit: 8 };
  return null;
}

function labelOf(value) {
  return value === null || value === undefined || value === "" ? BLANK : String(value);
}

function bucketOf(value, spec, columnTypes) {
  if (typeof value === "number") return value;
  const label = labelOf(value);
  if (columnTypes[spec.x] !== "date" || label === BLANK || !spec.dateUnit) return label;
  return label.slice(0, { day: 10, month: 7, year: 4 }[spec.dateUnit]);
}

function compareBy(sort) {
  if (sort === "value_desc") return (a, b) => b.total - a.total;
  if (sort === "value_asc") return (a, b) => a.total - b.total;
  return ({ x: a }, { x: b }) => {
    if (a === BLANK || b === BLANK) return (a === BLANK) - (b === BLANK);
    if (typeof a === "number" && typeof b === "number") return a - b;
    return String(a).localeCompare(String(b), undefined, { numeric: true });
  };
}

function noteSkipped(notes, count, column) {
  if (count > 0) notes.push(`${count} ${count === 1 ? "row" : "rows"} skipped: no value for ${column}.`);
}
