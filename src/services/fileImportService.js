import Papa from "papaparse";

import { convertRows } from "./columnTypeService";

/*
 * Turns an uploaded CSV or JSON file into the plain rows Signal stores.
 *
 * Everything is checked here, BEFORE anything is written to Parse. A bad file
 * throws an Error whose message tells the user what to fix.
 */
export const MAX_ROWS = 2000;
export const MAX_COLUMNS = 100;
export const MAX_FILE_BYTES = 5 * 1024 * 1024;

export async function readDatasetFile(file) {
  const extension = file.name.split(".").pop().toLowerCase();

  if (!["csv", "json"].includes(extension)) {
    throw new Error("Choose a .csv or .json file. Excel files can be exported as CSV first.");
  }
  if (file.size > MAX_FILE_BYTES) {
    throw new Error("This file is larger than 5 MB. Try a smaller extract.");
  }

  const text = await file.text();
  if (!text.trim()) throw new Error("This file is empty.");

  const { headers, records } = extension === "csv" ? parseCsv(text) : parseJson(text);

  if (records.length === 0) throw new Error("This file has column names but no data rows.");
  if (records.length > MAX_ROWS) {
    throw new Error(
      `This file has ${records.length.toLocaleString()} rows. Signal can save up to ${MAX_ROWS.toLocaleString()}.`,
    );
  }
  if (headers.length > MAX_COLUMNS) {
    throw new Error(`This file has ${headers.length} columns. Signal can save up to ${MAX_COLUMNS}.`);
  }

  const columns = cleanColumnNames(headers);
  const rawRows = records.map((cells) =>
    Object.fromEntries(columns.map((column, index) => [column, cells[index]])),
  );

  return {
    name: nameFromFile(file.name),
    fileName: file.name,
    columns,
    ...convertRows(rawRows, columns),
  };
}

// "seattle-weather.csv" -> "Seattle weather"
function nameFromFile(fileName) {
  const name = fileName.replace(/\.[^.]+$/, "").replace(/[_-]+/g, " ").trim() || "Untitled dataset";
  return name[0].toUpperCase() + name.slice(1);
}

// Papa Parse handles the hard parts of CSV: quotes, commas inside quotes and
// line breaks inside cells.
function parseCsv(text) {
  const { data, errors } = Papa.parse(text, { skipEmptyLines: "greedy" });

  const quoteError = errors.find((error) => error.type === "Quotes");
  if (quoteError) {
    throw new Error(`Row ${quoteError.row + 1} has a quotation mark that is never closed or is misplaced.`);
  }

  const [headers, ...records] = data;
  const badIndex = records.findIndex((cells) => cells.length !== headers.length);
  if (badIndex !== -1) {
    // +2: one for the header and one because people count rows from 1.
    throw new Error(
      `Row ${badIndex + 2} has ${records[badIndex].length} values, but there are ${headers.length} columns.`,
    );
  }

  return { headers, records };
}

// Accepts a list of objects, or an object wrapping one as "rows" or "data".
function parseJson(text) {
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error("This file is not valid JSON. Check for a missing comma, quote or bracket.");
  }

  const list = Array.isArray(parsed) ? parsed : (parsed?.rows ?? parsed?.data);
  const isRow = (item) => item !== null && typeof item === "object" && !Array.isArray(item);

  if (!Array.isArray(list) || !list.every(isRow)) {
    throw new Error('JSON must be a list of objects, like [{"city": "Chicago", "sales": 10}].');
  }

  // Rows may have different keys, so collect every key that appears.
  const headers = [...new Set(list.flatMap((row) => Object.keys(row)))];
  if (list.length > 0 && headers.length === 0) throw new Error("The rows in this file have no fields.");

  return { headers, records: list.map((row) => headers.map((header) => row[header])) };
}

// Parse rejects object keys that contain "." or "$" and reserves names that
// start with "_", so column names are cleaned. Blanks and repeats get a name.
export function cleanColumnNames(headers) {
  const used = new Set();

  return headers.map((header, index) => {
    const base =
      String(header)
        .replace(/\$/g, "USD")
        .replace(/\./g, " ")
        .replace(/\s+/g, " ")
        .trim()
        .replace(/^_+/, "") || `Column ${index + 1}`;

    let name = base;
    for (let copy = 2; used.has(name); copy += 1) name = `${base} ${copy}`;
    used.add(name);
    return name;
  });
}
