import { describe, expect, it } from "vitest";

import { validateAnalysisSpec } from "../shared/analysisSpec";
import { checkClaims, numbersIn } from "../shared/claimCheck";
import { buildProjection, rowsUsed, runAnalysis, summarizeResult } from "../src/services/analysisService";
import { getColumnTypes } from "../src/services/dataAnalysisService";
import { findOutliers } from "../src/services/outlierService";
import {
  chiSquareCdf,
  describeNumbers,
  fDistributionCdf,
  linearRegression,
  pearson,
  principalComponents,
  rank,
  spearman,
  twoSidedTPValue,
} from "../src/services/statisticsService";

// Anscombe's quartet, set I. Published answers: r = 0.816, y = 3.00 + 0.500x,
// R² = 0.667, slope p = 0.00217.
const anscombeX = [10, 8, 13, 9, 11, 14, 6, 4, 12, 7, 5];
const anscombeY = [8.04, 6.95, 7.58, 8.81, 8.33, 9.96, 7.24, 4.26, 10.84, 4.82, 5.68];

describe("statistics", () => {
  it("describes a column", () => {
    const result = describeNumbers([1, 2, 3, 4, 100]);
    expect(result).toMatchObject({ count: 5, mean: 22, median: 3, min: 1, q1: 2, q3: 4, max: 100 });
    expect(result.standardDeviation).toBeCloseTo(43.6177, 3);
    expect(result.skewness).toBeGreaterThan(2);
  });

  it("matches Anscombe's published correlation and regression", () => {
    const { r, n, pValue } = pearson(anscombeX, anscombeY);
    expect(r).toBeCloseTo(0.8164, 4);
    expect(n).toBe(11);
    expect(pValue).toBeCloseTo(0.00217, 4);

    const fit = linearRegression(anscombeY, [anscombeX]);
    expect(fit.intercept.estimate).toBeCloseTo(3.0001, 3);
    expect(fit.slopes[0].estimate).toBeCloseTo(0.5001, 3);
    expect(fit.slopes[0].standardError).toBeCloseTo(0.1179, 3);
    expect(fit.rSquared).toBeCloseTo(0.6665, 3);
    expect(fit.fPValue).toBeCloseTo(0.00217, 4);
  });

  it("ranks ties together and measures any steady rise", () => {
    expect(rank([10, 20, 20, 30])).toEqual([1, 2.5, 2.5, 4]);
    // Perfectly monotonic but far from a straight line.
    const xs = [1, 2, 3, 4, 5, 6];
    const ys = xs.map((x) => x ** 5);
    expect(spearman(xs, ys).r).toBeCloseTo(1, 10);
    expect(pearson(xs, ys).r).toBeLessThan(0.95);
  });

  it("fits several predictors at once", () => {
    // y = 1 + 2a - 3b exactly.
    const a = [1, 2, 3, 4, 5, 6, 7, 8];
    const b = [2, 1, 4, 3, 6, 5, 8, 9];
    const y = a.map((value, index) => 1 + 2 * value - 3 * b[index]);
    const fit = linearRegression(y, [a, b]);
    expect(fit.intercept.estimate).toBeCloseTo(1, 8);
    expect(fit.slopes.map((term) => term.estimate)).toEqual([expect.closeTo(2, 8), expect.closeTo(-3, 8)]);
    expect(fit.rSquared).toBeCloseTo(1, 8);
  });

  it("refuses predictors that are copies of each other", () => {
    const a = [1, 2, 3, 4, 5];
    expect(() => linearRegression([2, 4, 5, 8, 9], [a, a.map((value) => value * 2)])).toThrow("move together too closely");
  });

  it("matches distribution tables", () => {
    expect(twoSidedTPValue(2.228, 10)).toBeCloseTo(0.05, 3);
    expect(chiSquareCdf(3.841, 1)).toBeCloseTo(0.95, 3);
    expect(chiSquareCdf(16.266, 3)).toBeCloseTo(0.999, 4);
    expect(fDistributionCdf(4.96, 1, 10)).toBeCloseTo(0.95, 3);
  });

  it("finds the direction of most variety", () => {
    const a = [1, 2, 3, 4, 5, 6];
    const { components, scores } = principalComponents([a, a.map((value) => value * 3 + 1), [5, 3, 6, 2, 4, 1]]);
    expect(components[0].explained).toBeGreaterThan(0.6);
    expect(components.reduce((total, component) => total + component.explained, 0)).toBeCloseTo(1, 6);
    expect(scores).toHaveLength(6);
    expect(scores[0]).toHaveLength(3);
  });
});

// 60 ordinary rows where b follows a, plus two rows that don't fit.
const ordinary = Array.from({ length: 60 }, (_, index) => ({
  id: `r${index}`,
  group: index % 2 ? "odd" : "even",
  a: 10 + (index % 10),
  b: 20 + 2 * (index % 10) + (index % 3) * 0.5,
}));
const rows = [...ordinary, { id: "huge", group: "odd", a: 400, b: 820 }, { id: "mixed", group: "even", a: 19, b: 20 }];
const types = getColumnTypes(rows);

describe("outliers", () => {
  it("flags an extreme value with the reason", () => {
    const found = findOutliers(rows, types);
    const huge = found.rows.find((entry) => entry.row === 60);
    expect(huge.reasons.map((reason) => reason.column).sort()).toEqual(["a", "b"]);
    expect(huge.reasons[0].direction).toBe("high");
  });

  it("flags a row whose values are only odd together", () => {
    // Without the huge row the spread is normal, so only the combination stands out.
    const subset = [...ordinary, rows[61]];
    const found = findOutliers(subset, getColumnTypes(subset));
    const mixed = found.rows.find((entry) => entry.row === 60);
    expect(mixed.reasons).toEqual([]);
    expect(mixed.combination.pValue).toBeLessThan(0.001);
    expect(found.flaggedCount).toBe(1);
  });

  it("flags nothing in ordinary data", () => {
    expect(findOutliers(ordinary, getColumnTypes(ordinary)).flaggedCount).toBe(0);
  });
});

const spec = (changes) => ({ title: "Test", columns: [], y: null, method: null, groupBy: null, filters: [], ...changes });

describe("analyses", () => {
  it("describes columns overall and by group", () => {
    const result = runAnalysis(ordinary, spec({ type: "describe", columns: ["a"], groupBy: "group" }), types);
    expect(result.columns[0]).toMatchObject({ column: "a", count: 60, mean: 14.5, min: 10, max: 19 });
    expect(result.groups.map((group) => group.group).sort()).toEqual(["even", "odd"]);
    expect(summarizeResult(spec({ type: "describe", columns: ["a"], groupBy: "group" }), result)[0]).toContain("averages 14.5");
  });

  it("correlates every pair, strongest first", () => {
    const result = runAnalysis(ordinary, spec({ type: "correlation", columns: ["a", "b"], method: "pearson" }), types);
    expect(result.pairs[0]).toMatchObject({ a: "a", b: "b", strength: "strong" });
    expect(result.pairs[0].r).toBeGreaterThan(0.99);
  });

  it("applies filters before calculating", () => {
    const filtered = spec({ type: "describe", columns: ["a"], filters: [{ column: "group", operator: "equals", value: "odd" }] });
    expect(rowsUsed(ordinary, filtered, types)).toHaveLength(30);
    expect(runAnalysis(ordinary, filtered, types).rowCount).toBe(30);
  });

  it("regresses and reports in words", () => {
    const regression = spec({ type: "regression", y: "b", columns: ["a"] });
    const result = runAnalysis(ordinary, regression, types);
    expect(result.coefficients[0].estimate).toBeCloseTo(2, 1);
    expect(summarizeResult(regression, result).at(-1)).toMatch(/explains 9\d\.\d% of the variation in b/);
  });

  it("projects many columns into three", () => {
    const projection = buildProjection(rows, ["a", "b"]);
    expect(projection.coordinates).toHaveLength(62);
    expect(projection.components).toHaveLength(2);
  });

  it.each([
    [spec({ type: "correlation", columns: ["a"], method: "pearson" }), "at least 2 columns"],
    [spec({ type: "correlation", columns: ["a", "group"], method: "pearson" }), "must be a number column"],
    [spec({ type: "correlation", columns: ["a", "b"], method: "kendall" }), "pearson or spearman"],
    [spec({ type: "regression", y: "b", columns: ["b"] }), "cannot also be a predictor"],
    [spec({ type: "regression", y: "group", columns: ["a"] }), "y must be a number"],
    [spec({ type: "describe", columns: ["price"] }), "not a column"],
    [spec({ type: "describe", columns: ["a"], groupBy: "b" }), "groupBy must be a text column"],
    [spec({ type: "outliers", columns: ["a"], y: "b" }), "only applies to a regression"],
    [spec({ type: "magic", columns: ["a"] }), "not a supported analysis"],
  ])("rejects %j", (bad, problem) => {
    expect(validateAnalysisSpec(bad, types).join(" ")).toContain(problem);
  });

  it("accepts good definitions", () => {
    expect(validateAnalysisSpec(spec({ type: "outliers" }), types)).toEqual([]);
    expect(validateAnalysisSpec(spec({ type: "regression", y: "b", columns: ["a"] }), types)).toEqual([]);
  });
});

describe("checking claims", () => {
  const sources = { A1: { pairs: [{ a: "a", b: "b", r: 0.81642, n: 1461, pValue: 0.0002 }] }, A2: { columns: [{ mean: 13.75 }] } };
  const finding = (text, cited = ["A1"]) => ({ kind: "finding", text, sources: cited });

  it("reads numbers the way people write them", () => {
    expect(numbersIn("r = 0.82 across 1,461 rows, 45% and 2.4k").map((number) => number.value)).toEqual([0.82, 1461, 45, 2400]);
  });

  it("accepts rounded numbers from the cited result", () => {
    const { problems } = checkClaims(
      [finding("a and b move together (r = 0.82, n = 1,461)."), finding("The average is 13.8.", ["A2"]), { kind: "note", text: "Here is what I found.", sources: [] }],
      sources,
    );
    expect(problems).toEqual([]);
  });

  it("rejects invented numbers, missing sources and unknown ids", () => {
    const { problems, passed } = checkClaims(
      [finding("r = 0.91"), finding("The average is 13.8.", []), finding("r is 0.82", ["A9"]), { kind: "note", text: "About 40 rows.", sources: [] }, finding("r = 0.82")],
      sources,
    );
    expect(problems).toHaveLength(4);
    expect(problems.join(" ")).toMatch(/0\.91.*without a source.*A9.*note but contains a number/s);
    expect(passed).toHaveLength(1);
  });

  it("accepts a size without its sign, but not an invented size", () => {
    const slope = { A1: { coefficients: [{ column: "wind", estimate: -0.513 }] } };
    expect(checkClaims([finding("Each unit of wind goes with 0.51 degrees lower temp_max.")], slope).problems).toEqual([]);
    expect(checkClaims([finding("Each unit of wind goes with 0.61 degrees lower temp_max.")], slope).problems).toHaveLength(1);
  });

  it("lets claims repeat numbers from the question", () => {
    expect(checkClaims([finding("In 2015, r = 0.82.")], sources, "how about 2015?").problems).toEqual([]);
    expect(checkClaims([finding("In 2015, r = 0.82.")], sources).problems).toHaveLength(1);
  });
});
