import { describe, expect, it } from "vitest";

import { validateChartSpec } from "../shared/chartSpec";
import { buildChartData, buildPreview, describeChart, describePeak, pickPreviewSpec } from "../src/services/chartDataService";
import { getColumnTypes, summarizeColumn } from "../src/services/dataAnalysisService";

// Small enough to check every answer by hand.
const rows = [
  { day: "2025-01-01", region: "North", amount: 10, low: 1 },
  { day: "2025-01-20", region: "South", amount: 20, low: 2 },
  { day: "2025-02-03", region: "North", amount: 30, low: 3 },
  { day: "2026-02-03", region: null, amount: null, low: 4 },
];
const types = getColumnTypes(rows);
const spec = (changes) => ({ title: "Test", x: "region", y: "amount", low: null, aggregate: "sum", groupBy: null, dateUnit: null, filters: [], sort: null, limit: null, ...changes });
const values = (result) => result.points.map((point) => [point.x, point.s0]);

describe("chart math", () => {
  it("matches the known totals", () => {
    expect(summarizeColumn(rows, "amount")).toMatchObject({ count: 3, min: 10, max: 30, total: 60, average: 20 });
  });

  it.each([["sum", [["North", 40], ["South", 20]]], ["average", [["North", 20], ["South", 20]]], ["max", [["North", 30], ["South", 20]]]])(
    "calculates the %s per group and reports skipped rows",
    (aggregate, expected) => {
      const result = buildChartData(rows, spec({ type: "bar", aggregate }), types);
      expect(values(result)).toEqual(expected);
      expect(result.notes).toEqual(["1 row skipped: no value for amount."]);
    },
  );

  it("counts rows, including blank groups", () => {
    const result = buildChartData(rows, spec({ type: "bar", aggregate: "count", y: null, sort: "value_desc" }), types);
    expect(values(result)).toEqual([["North", 2], ["South", 1], ["(blank)", 1]]);
  });

  it("groups dates by month and filters by year", () => {
    const filters = [{ column: "day", operator: "gte", value: "2025-01-01" }, { column: "day", operator: "lt", value: "2026-01-01" }];
    const chart = spec({ type: "line", x: "day", dateUnit: "month", filters });
    const result = buildChartData(rows, chart, types);
    expect(values(result)).toEqual([["2025-01", 30], ["2025-02", 30]]);
    expect(result.rowCount).toBe(3);
    expect(describePeak(chart, result)).toBe("The highest is 30 in Jan 2025.");
  });

  it("splits a chart into series", () => {
    const result = buildChartData(rows, spec({ type: "line", x: "day", groupBy: "region" }), types);
    expect(result.series.map((series) => series.label)).toEqual(["North", "South"]);
  });

  it("draws a range from the low column to the high column", () => {
    const result = buildChartData(rows, spec({ type: "range", x: "day", low: "low", dateUnit: "month" }), types);
    expect(result.points).toEqual([{ x: "2025-01", low: 1, high: 20 }, { x: "2025-02", low: 3, high: 30 }]);
  });

  it("puts every value in exactly one histogram bar", () => {
    const result = buildChartData(rows, spec({ type: "histogram", x: "amount", y: null }), types);
    expect(result.points.reduce((total, point) => total + point.s0, 0)).toBe(3);
  });

  it("places a 3D scatter's rows inside the box, one color per group", () => {
    const result = buildChartData(rows, spec({ type: "scatter3d", x: "amount", y: "low", z: "amount", aggregate: null }), types);
    expect(result.points).toHaveLength(3);
    expect(result.points.flatMap((point) => point.position).every((value) => value >= -1 && value <= 1)).toBe(true);
    expect(result.axes.map((axis) => axis.name)).toEqual(["amount", "low", "amount"]);
    expect(result.notes.join(" ")).toContain("1 row");

    const grouped = buildChartData(rows, spec({ type: "scatter3d", x: "amount", y: "low", z: "amount", aggregate: null, groupBy: "region" }), types);
    expect(grouped.series.map((series) => series.label)).toEqual(["North", "South"]);
  });

  it("says when there is nothing to draw", () => {
    const filters = [{ column: "region", operator: "equals", value: "West" }];
    expect(() => buildChartData(rows, spec({ type: "bar", filters }), types)).toThrow("No rows match");
  });

  it("describes a chart from its definition", () => {
    expect(describeChart(spec({ type: "bar", aggregate: "average" }))).toBe("Average amount by region");
  });

  it("keeps previews small", () => {
    const many = Array.from({ length: 2000 }, (_, index) => ({ n: index, m: index }));
    const preview = buildPreview(many, spec({ type: "scatter", x: "n", y: "m" }), getColumnTypes(many));
    expect(preview.series[0].points.length).toBeLessThanOrEqual(160);
    expect(pickPreviewSpec(types).type).toBe("line");
  });
});

describe("checking what the AI returns", () => {
  it("accepts good definitions", () => {
    expect(validateChartSpec(spec({ type: "bar" }), types)).toEqual([]);
    expect(validateChartSpec(spec({ type: "range", x: "day", low: "low", aggregate: null }), types)).toEqual([]);
    const threeD = { type: "scatter3d", x: "amount", y: "low", z: "n", aggregate: null, groupBy: "region" };
    expect(validateChartSpec(spec(threeD), { ...types, n: "number" })).toEqual([]);
  });

  it.each([
    [{ type: "bar", y: "profit" }, "not a column"],
    [{ type: "bar", y: "region" }, "must be a number column"],
    [{ type: "bar", aggregate: null }, "aggregate must be"],
    [{ type: "radar" }, "not a supported chart type"],
    [{ type: "pie", aggregate: "average" }, "sum or a count"],
    [{ type: "scatter", x: "region" }, "must be a number column"],
    [{ type: "range", low: null }, "number columns for both"],
    [{ type: "bar", dateUnit: "month" }, "only works when x is a date"],
    [{ type: "bar", limit: 500 }, "limit must be"],
    [{ type: "bar", filters: [{ column: "amount", operator: "gt", value: "lots" }] }, "needs a number"],
    [{ type: "bar", x: "constructor" }, "not a column"],
    [{ type: "scatter3d", x: "amount", y: "low", z: "region", aggregate: null }, "z must be a number column"],
    [{ type: "scatter3d", x: "amount", y: "low", z: "low", aggregate: null }, "three different columns"],
    [{ type: "scatter3d", x: "amount", y: "low", z: "amount", aggregate: null, groupBy: "day" }, "groupBy must be a text column"],
    [{ type: "scatter", x: "amount", y: "low", z: "amount", aggregate: null }, "z only applies"],
  ])("rejects %j", (changes, problem) => {
    expect(validateChartSpec(spec(changes), types).join(" ")).toContain(problem);
  });
});
