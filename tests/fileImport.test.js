import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import { cleanColumnNames, MAX_ROWS, readDatasetFile } from "../src/services/fileImportService";
import { parseDate, parseNumber } from "../src/services/columnTypeService";

const file = (name, text) => new File([text], name);

describe("reading files", () => {
  it("imports a CSV and converts numbers and dates", async () => {
    const result = await readDatasetFile(file("my_sales.csv", "day,region,amount\n1/5/2026,North,10\n1/6/2026,South,20\n1/7/2026,North,30\n"));

    expect(result.name).toBe("My sales");
    expect(result.columnTypes).toEqual({ day: "date", region: "string", amount: "number" });
    expect(result.rows[0]).toEqual({ day: "2026-01-05", region: "North", amount: 10 });
  });

  it("reads the bundled Seattle weather sample", async () => {
    const text = readFileSync("public/samples/seattle-weather.csv", "utf8");
    const { rows, columnTypes } = await readDatasetFile(file("seattle-weather.csv", text));

    expect(rows).toHaveLength(1461);
    expect(columnTypes).toEqual({
      date: "date", precipitation: "number", temp_max: "number", temp_min: "number", wind: "number", weather: "string",
    });
  });

  it("imports JSON lists, wrapped lists and rows with different keys", async () => {
    const list = await readDatasetFile(file("a.json", '[{"city":"Chicago","sales":10},{"city":"Gary","tax":"5%"}]'));
    expect(list.columns).toEqual(["city", "sales", "tax"]);
    expect(list.rows[1]).toEqual({ city: "Gary", sales: null, tax: 5 });

    const wrapped = await readDatasetFile(file("b.json", '{"data":[{"n":1}]}'));
    expect(wrapped.rows).toEqual([{ n: 1 }]);
  });

  it("keeps commas and line breaks inside quotes", async () => {
    const { rows } = await readDatasetFile(file("q.csv", 'name,note\n"Putka, Ryan","two\nlines"\n'));
    expect(rows).toEqual([{ name: "Putka, Ryan", note: "two\nlines" }]);
  });

  it.each([
    ["notes.txt", "a,b", "Choose a .csv or .json"],
    ["empty.csv", "  ", "empty"],
    ["header.csv", "a,b\n", "no data rows"],
    ["ragged.csv", "a,b\n1,2\n1,2,3\n", "Row 3 has 3 values, but there are 2 columns"],
    ["quote.csv", 'a,b\n"1,2\n', "quotation mark"],
    ["bad.json", "[{", "not valid JSON"],
    ["numbers.json", "[1,2]", "list of objects"],
    ["big.csv", `a\n${"1\n".repeat(MAX_ROWS + 1)}`, "2,001 rows"],
  ])("explains what is wrong with %s", async (name, text, message) => {
    await expect(readDatasetFile(file(name, text))).rejects.toThrow(message);
  });

  it("renames columns Parse cannot store", () => {
    expect(cleanColumnNames(["Price ($)", "a.b", "", "x", "x", "__type"])).toEqual([
      "Price (USD)", "a b", "Column 3", "x", "x 2", "type",
    ]);
  });
});

describe("detecting types", () => {
  it("never turns blanks or labels into zero", async () => {
    const { rows, columnTypes, warnings } = await readDatasetFile(
      file("m.csv", "good,mixed\n1,1\n,2\nN/A,3\n4,4\n5,5\n6,oops\n"),
    );
    expect(columnTypes).toEqual({ good: "number", mixed: "string" });
    expect(rows.map((row) => row.good)).toEqual([1, null, null, 4, 5, 6]);
    expect(warnings[0]).toContain('"oops"');
  });

  it.each([["$1,200.50", 1200.5], ["12%", 12], ["(300)", -300], ["-4e2", -400], [".5", 0.5]])("reads %s as %d", (text, number) => {
    expect(parseNumber(text)).toBe(number);
  });

  it.each(["00123", "1,23", "12345678901234567", "abc", "$", "1-2"])("keeps %s as text", (text) => {
    expect(parseNumber(text)).toBeNull();
  });

  it("reads common dates and rejects impossible ones", () => {
    expect(parseDate("2012/01/02")).toBe("2012-01-02");
    expect(parseDate("2026-12-06T10:30:00Z")).toBe("2026-12-06T10:30:00");
    expect(parseDate("2/30/2026")).toBeNull();
  });
});
