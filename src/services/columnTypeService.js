/*
 * Detects what kind of data each column of an uploaded file holds, then
 * converts the cells to match.
 *
 * A CSV file is only text, so "1200" has to become 1200 before any math works.
 * The rule is strict on purpose: a column is a number (or date) only when
 * EVERY filled cell is one. One stray label keeps the whole column as text,
 * so a bad value is never silently turned into zero.
 *
 * Pure functions only: no React and no Parse.
 */

// Common ways of writing "no value". Ignored when detecting a type.
const MISSING = new Set(["", "na", "n/a", "nan", "null", "none", "-"]);

const NUMBER = /^[-+]?(\d+|\d{1,3}(,\d{3})+)?(\.\d+)?(e[-+]?\d+)?$/i;
const ISO_DATE = /^(\d{4})[-/](\d{1,2})(?:[-/](\d{1,2}))?(?:[T ](\d{2}:\d{2}(?::\d{2})?)(?:\.\d+)?(?:Z|[-+]\d{2}:?\d{2})?)?$/;
const US_DATE = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/;

export function isMissing(value) {
  return (
    value === null ||
    value === undefined ||
    (typeof value === "string" && MISSING.has(value.trim().toLowerCase()))
  );
}

// "$1,200.50" -> 1200.5, "12%" -> 12, "(300)" -> -300. Returns null if the
// text is not a number.
export function parseNumber(value) {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (typeof value !== "string") return null;

  let text = value.trim();

  // Accounting style: parentheses mean a negative amount.
  const isNegative = /^\(.+\)$/.test(text);
  if (isNegative) text = text.slice(1, -1);

  text = text.replace(/^([-+]?)\s*[$€£]\s*/, "$1").replace(/\s*%$/, "");

  if (!/\d/.test(text) || !NUMBER.test(text)) return null;

  // "00123" is an ID or ZIP code, and 16+ digits would lose precision.
  if (/^[-+]?0\d/.test(text) || text.replace(/\D/g, "").length > 15) return null;

  const number = Number(text.replace(/,/g, ""));
  if (!Number.isFinite(number)) return null;
  return isNegative ? -number : number;
}

// Returns dates in one sortable format ("2026-01-05"), or null. Slash dates
// are read the US way: month/day/year.
export function parseDate(value) {
  if (typeof value !== "string") return null;
  const text = value.trim();

  const iso = text.match(ISO_DATE);
  if (iso) return buildDate(iso[1], iso[2], iso[3] || "1", iso[4]);

  const us = text.match(US_DATE);
  if (us) return buildDate(us[3], us[1], us[2]);

  return null;
}

// Rejects impossible dates such as February 30.
function buildDate(year, month, day, time) {
  const date = new Date(Date.UTC(Number(year), Number(month) - 1, Number(day)));
  if (date.getUTCMonth() !== Number(month) - 1 || date.getUTCDate() !== Number(day)) return null;

  const dayText = date.toISOString().slice(0, 10);
  return time ? `${dayText}T${time}` : dayText;
}

// Labels one column "number", "date" or "string" from all of its values.
export function detectType(values) {
  const filled = values.filter((value) => !isMissing(value));
  if (filled.length === 0) return "string";
  if (filled.every((value) => parseNumber(value) !== null)) return "number";
  if (filled.every((value) => parseDate(value) !== null)) return "date";
  return "string";
}

// Detects every column's type and converts the cells to match.
export function convertRows(rawRows, columns) {
  const columnTypes = {};
  const warnings = [];

  for (const column of columns) {
    const values = rawRows.map((row) => row[column]);
    columnTypes[column] = detectType(values);

    const warning = columnTypes[column] === "string" && describeAlmostNumeric(column, values);
    if (warning) warnings.push(warning);
  }

  const rows = rawRows.map((row) =>
    Object.fromEntries(columns.map((column) => [column, convertCell(row[column], columnTypes[column])])),
  );

  return { rows, columnTypes, warnings };
}

function convertCell(value, type) {
  if (type === "number") return isMissing(value) ? null : parseNumber(value);
  if (type === "date") return isMissing(value) ? null : parseDate(value);

  // Text columns keep words like "NA", which can be a real value there.
  if (value === null || value === undefined || value === "") return null;
  return typeof value === "object" ? JSON.stringify(value) : String(value);
}

// Explains why a mostly numeric column became text, so it can be fixed.
function describeAlmostNumeric(column, values) {
  const filled = values.filter((value) => !isMissing(value));
  const bad = filled.filter((value) => parseNumber(value) === null);
  if (bad.length === 0 || bad.length / filled.length > 0.2) return null;

  return `"${column}" is treated as text because ${bad.length} of ${filled.length} values ${
    bad.length === 1 ? "is" : "are"
  } not a number (for example "${String(bad[0]).slice(0, 30)}").`;
}
