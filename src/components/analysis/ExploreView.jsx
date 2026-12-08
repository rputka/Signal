import { useMemo, useState } from "react";
import { CartesianGrid, ReferenceLine, ResponsiveContainer, Scatter, ScatterChart, Tooltip, XAxis, YAxis } from "recharts";

import { validateChartSpec } from "../../../shared/chartSpec.js";
import { buildProjection, fixed, percent, pText, strengthOf } from "../../services/analysisService";
import { formatX, shortNumber } from "../../services/chartDataService";
import { count } from "../../services/conversationService";
import { linearRegression, pearson, spearman } from "../../services/statisticsService";
import { EmptyView } from "../charts/ChartViews.jsx";
import { CHART_COLORS, rangeColor } from "../charts/chartStyle";
import { Icon } from "../layout/Icon.jsx";
import { StatusMessage } from "../layout/StatusMessage.jsx";
import { Scene } from "./Scene.jsx";

/*
 * The Explore tab: plot any columns yourself, in 2D or 3D, and see the
 * statistics for exactly what is on screen. No AI is involved.
 *
 * - 2D: X and Y, with a trend line, correlation and regression.
 * - 3D: X, Y and Z, with every pairwise correlation and Z explained by X and Y.
 * - All columns: principal components squeeze every chosen number column into
 *   three axes, and the legend says which columns drive each one.
 *
 * Color and dot size add a fourth and fifth column, and a filter narrows the
 * rows to one group.
 */
const OTHER = "#b8c4bf";
const MAX_CATEGORIES = CHART_COLORS.length;
const MAX_FILTER_VALUES = 30;
const TICK = { fill: "#55645f", fontSize: 13 };

const MODES = [
  ["2d", "2D"],
  ["3d", "3D"],
  ["all", "All columns"],
];

export function ExploreView({ rows, columns, columnTypes, outliers, onAddChart }) {
  const numbers = columns.filter((column) => columnTypes[column] === "number");
  const [mode, setMode] = useState("2d");
  const [axes, setAxes] = useState(() => numbers.slice(0, 3));
  const [chosen, setChosen] = useState(() => numbers.slice(0, 12));
  const [color, setColor] = useState(() => columns.find((column) => columnTypes[column] === "string") || "");
  const [size, setSize] = useState("");
  const [filter, setFilter] = useState({ column: "", value: "" });
  const [showTrend, setShowTrend] = useState(true);
  const [markOutliers, setMarkOutliers] = useState(true);

  // Text columns with few enough values to pick one from a list.
  const filterColumns = useMemo(
    () =>
      columns
        .filter((column) => columnTypes[column] === "string")
        .map((column) => ({ column, values: [...new Set(rows.map((row) => row[column]).filter((value) => value !== null && value !== undefined))].sort() }))
        .filter(({ values }) => values.length >= 2 && values.length <= MAX_FILTER_VALUES),
    [rows, columns, columnTypes],
  );

  const flagged = useMemo(() => new Set(outliers.rows.map((entry) => entry.row)), [outliers]);
  const dimensions = mode === "2d" ? 2 : 3;
  const picked = useMemo(() => axes.slice(0, dimensions), [axes, dimensions]);

  const scene = useMemo(() => {
    try {
      return buildScene({ rows, mode, picked, chosen, color, size, filter, columnTypes });
    } catch (error) {
      return { error: error.message };
    }
  }, [rows, mode, picked, chosen, color, size, filter, columnTypes]);

  if (numbers.length < 2) {
    return <EmptyView title="Not enough numbers to plot" text="Explore needs at least 2 number columns." />;
  }

  // Picking a column that is already on another axis swaps the two, so every
  // axis always shows a different column.
  const setAxis = (index, column) =>
    setAxes((current) => current.map((value, place) => (place === index ? column : value === column ? current[index] : value)));
  const toggleChosen = (column) =>
    setChosen((current) => (current.includes(column) ? current.filter((item) => item !== column) : numbers.filter((item) => current.includes(item) || item === column)));
  const filterValues = filterColumns.find((item) => item.column === filter.column)?.values || [];

  // What "Add to charts" would save. Charts color by text columns only, and
  // don't keep dot size.
  const chartSpec =
    mode === "all" || scene.error
      ? null
      : {
          type: mode === "2d" ? "scatter" : "scatter3d",
          title: mode === "2d" ? `${picked[1]} against ${picked[0]}` : `${picked[0]}, ${picked[1]} and ${picked[2]}`,
          reason: "Made in Explore",
          x: picked[0],
          y: picked[1],
          z: mode === "3d" ? picked[2] : null,
          low: null,
          aggregate: null,
          groupBy: color && columnTypes[color] === "string" ? color : null,
          dateUnit: null,
          filters: filter.column && filter.value ? [{ column: filter.column, operator: "equals", value: String(filter.value) }] : [],
          sort: null,
          limit: null,
        };
  const canAdd = chartSpec && validateChartSpec(chartSpec, columnTypes).length === 0;
  const loses = [size && "dot size", color && columnTypes[color] !== "string" && "number colors"].filter(Boolean);

  return (
    <section className="view explore">
      <div className="explore-controls">
        <div className="segmented" role="radiogroup" aria-label="Dimensions">
          {MODES.map(([value, label]) => (
            <button key={value} type="button" role="radio" aria-checked={mode === value} onClick={() => setMode(value)}>
              {label}
            </button>
          ))}
        </div>

        {mode === "all" ? (
          <fieldset className="column-chips">
            <legend>Columns</legend>
            {numbers.map((column) => (
              <label key={column} className="chip chip-check">
                <input type="checkbox" checked={chosen.includes(column)} onChange={() => toggleChosen(column)} />
                {column}
              </label>
            ))}
          </fieldset>
        ) : (
          ["X", "Y", "Z"].slice(0, dimensions).map((name, index) => (
            <Picker key={name} label={name} value={axes[index] || ""} options={numbers} onChange={(column) => setAxis(index, column)} />
          ))
        )}

        <Picker label="Color" value={color} options={columns} allowNone onChange={setColor} />
        <Picker label="Size" value={size} options={numbers} allowNone onChange={setSize} />

        {filterColumns.length > 0 && (
          <div className="explore-filter">
            <Picker
              label="Only rows where"
              value={filter.column}
              options={filterColumns.map((item) => item.column)}
              allowNone
              noneLabel="All rows"
              onChange={(column) => setFilter({ column, value: "" })}
            />
            {filter.column && (
              <Picker label="is" value={filter.value} options={filterValues} allowNone noneLabel="Any value" onChange={(value) => setFilter({ ...filter, value })} />
            )}
          </div>
        )}
      </div>

      {scene.error ? (
        <StatusMessage type="error">{scene.error}</StatusMessage>
      ) : (
        <div className="explore-body">
          <div className="explore-plot">
            <div className="explore-stage">
              {mode === "2d" ? (
                <Plot2D scene={scene} flagged={markOutliers ? flagged : null} showTrend={showTrend} rows={rows} columnTypes={columnTypes} />
              ) : (
                <Scene
                  points={scene.points}
                  axes={scene.axes}
                  flagged={markOutliers ? flagged : null}
                  label={`3D scatter of ${scene.axes.map((axis) => axis.name).join(", ")}, ${count(scene.points.length, "row")}`}
                  describe={(point) => describePoint(rows[point.row], point.row, scene.involved, columnTypes)}
                />
              )}
            </div>
            <Legend scene={scene} color={color} size={size} mode={mode} />
          </div>

          <aside className="explore-stats" aria-label="Statistics for this plot">
            <h2>What the numbers say</h2>
            <p className="chart-notes">
              {count(scene.points.length, "row")}
              {scene.filterText && ` where ${scene.filterText}`}
              {scene.skipped > 0 && `, ${scene.skipped} left out for blank values`}.
            </p>
            {mode === "all" ? <Loadings scene={scene} /> : <Statistics scene={scene} />}

            <div className="explore-toggles">
              {mode === "2d" && (
                <label className="toggle">
                  <input type="checkbox" checked={showTrend} onChange={(event) => setShowTrend(event.target.checked)} />
                  Show trend line
                </label>
              )}
              {outliers.flaggedCount > 0 && (
                <label className="toggle">
                  <input type="checkbox" checked={markOutliers} onChange={(event) => setMarkOutliers(event.target.checked)} />
                  Ring rows that don’t fit
                </label>
              )}
            </div>

            {chartSpec && (
              <div className="explore-add">
                <button type="button" className="button button-quiet" disabled={!canAdd} onClick={() => onAddChart(chartSpec)}>
                  <Icon name="save" size={18} />
                  Add to saved charts
                </button>
                {loses.length > 0 && <p className="chart-notes">Saved charts don’t keep {loses.join(" or ")}.</p>}
              </div>
            )}
          </aside>
        </div>
      )}
    </section>
  );
}

function Picker({ label, value, options, allowNone = false, noneLabel = "None", onChange }) {
  return (
    <label className="picker">
      <span>{label}</span>
      <select value={value} onChange={(event) => onChange(event.target.value)}>
        {allowNone && <option value="">{noneLabel}</option>}
        {options.map((option) => (
          <option key={option} value={option}>
            {option}
          </option>
        ))}
      </select>
    </label>
  );
}

// Turns the choices into dots, plus the raw values the statistics need.
function buildScene({ rows, mode, picked, chosen, color, size, filter, columnTypes }) {
  const kept = rows.flatMap((row, index) =>
    !filter.column || !filter.value || String(row[filter.column]) === String(filter.value) ? [index] : [],
  );
  const filterText = filter.column && filter.value ? `${filter.column} is ${filter.value}` : "";
  if (kept.length === 0) throw new Error("No rows match this filter.");

  let rowIndexes;
  let positions;
  let axes;
  let components = null;
  let values = null;

  if (mode === "all") {
    if (chosen.length < 3) throw new Error("Choose at least 3 columns to combine.");
    const subset = kept.map((index) => rows[index]);
    const projection = buildProjection(subset, chosen);
    rowIndexes = projection.rowIndexes.map((place) => kept[place]);
    // Keep 0 in the middle, so the center of the data is the center of the box.
    const reach = projection.components.map((_, axis) => Math.max(...projection.coordinates.map((point) => Math.abs(point[axis])), 1e-9));
    positions = projection.coordinates.map((point) => [0, 1, 2].map((axis) => (point[axis] ?? 0) / (reach[axis] || 1)));
    components = projection.components;
    axes = [0, 1, 2].map((axis) => ({ name: components[axis] ? `PC${axis + 1} (${percent(components[axis].explained)})` : "", low: "", high: "" }));
  } else {
    if (new Set(picked).size !== picked.length || picked.some((column) => !column)) throw new Error("Choose a different column for each axis.");
    rowIndexes = kept.filter((index) => picked.every((column) => typeof rows[index][column] === "number"));
    if (rowIndexes.length < 3) throw new Error("Fewer than 3 rows have all of these values.");
    values = picked.map((column) => rowIndexes.map((index) => rows[index][column]));
    const ranges = values.map(extent);
    positions = rowIndexes.map((_, place) => [0, 1, 2].map((axis) => (values[axis] ? scale(values[axis][place], ranges[axis]) : 0)));
    axes = [0, 1, 2].map((axis) => (picked[axis] ? { name: picked[axis], low: shortNumber(ranges[axis][0]), high: shortNumber(ranges[axis][1]) } : { name: "", low: "", high: "" }));
  }

  const paint = colorScale(rows, rowIndexes, color, columnTypes[color]);
  const sizeRange = size ? extent(rowIndexes.map((index) => rows[index][size]).filter((value) => typeof value === "number")) : null;
  const baseRadius = rowIndexes.length > 800 ? 3 : 4;

  const points = rowIndexes.map((row, place) => ({
    row,
    position: positions[place],
    color: paint.of(rows[row][color]),
    radius: size && typeof rows[row][size] === "number" ? 2 + 7 * Math.sqrt((scale(rows[row][size], sizeRange) + 1) / 2) : baseRadius,
  }));

  const involved = [...new Set([...(mode === "all" ? chosen : picked), color, size].filter(Boolean))];
  return { points, axes, components, values, picked, rowIndexes, skipped: kept.length - rowIndexes.length, legend: paint.legend, sizeRange, involved, filterText };
}

function extent(values) {
  let low = Infinity;
  let high = -Infinity;
  for (const value of values) {
    if (value < low) low = value;
    if (value > high) high = value;
  }
  return [low, high];
}

// A value's place from -1 to 1 within its range.
function scale(value, [low, high]) {
  return high === low ? 0 : ((value - low) / (high - low)) * 2 - 1;
}

function colorScale(rows, rowIndexes, column, type) {
  if (!column) return { of: () => CHART_COLORS[0], legend: null };

  if (type === "number" || type === "date") {
    const values = rowIndexes.map((index) => rows[index][column]).filter((value) => value !== null && value !== undefined);
    // Dates are colored by their order, earliest to latest.
    const sorted = type === "date" ? [...new Set(values)].sort() : null;
    const order = new Map(sorted?.map((value, index) => [value, index]));
    const [low, high] = type === "date" ? [sorted[0], sorted.at(-1)] : extent(values);
    const position = (value) => {
      if (value === null || value === undefined) return null;
      if (type === "date") return sorted.length > 1 ? order.get(value) / (sorted.length - 1) : 0.5;
      return high === low ? 0.5 : (value - low) / (high - low);
    };
    return {
      of: (value) => {
        const place = position(value);
        return place === null ? OTHER : rangeColor(place);
      },
      legend: { kind: "ramp", low: type === "date" ? formatX(low) : shortNumber(low), high: type === "date" ? formatX(high) : shortNumber(high) },
    };
  }

  const sizes = new Map();
  for (const index of rowIndexes) {
    const name = String(rows[index][column] ?? "(blank)");
    sizes.set(name, (sizes.get(name) || 0) + 1);
  }
  const top = [...sizes].sort((a, b) => b[1] - a[1]).slice(0, MAX_CATEGORIES).map(([name]) => name);
  const colors = new Map(top.map((name, index) => [name, CHART_COLORS[index]]));
  return {
    of: (value) => colors.get(String(value ?? "(blank)")) || OTHER,
    legend: { kind: "categories", items: [...colors], others: sizes.size - top.length },
  };
}

function describePoint(row, index, involved, columnTypes) {
  return {
    title: `Row ${index + 1}`,
    lines: involved.map((column) => {
      const value = row[column];
      const shown =
        value === null || value === undefined
          ? "blank"
          : columnTypes[column] === "date"
            ? formatX(value)
            : typeof value === "number"
              ? shortNumber(value)
              : String(value);
      return `${column}: ${shown}`;
    }),
  };
}

// The 2D plot, with Recharts like every other 2D chart in Signal.
function Plot2D({ scene, flagged, showTrend, rows, columnTypes }) {
  const [xs, ys] = scene.values;
  const data = scene.points.map((point, place) => ({ x: xs[place], y: ys[place], point }));
  const fit = useMemo(() => {
    try {
      const { intercept, slopes } = linearRegression(ys, [xs]);
      return { intercept: intercept.estimate, slope: slopes[0].estimate };
    } catch {
      return null;
    }
  }, [xs, ys]);
  const [low, high] = extent(xs);

  return (
    <div className="chart" role="img" aria-label={`${scene.picked[1]} against ${scene.picked[0]}, ${count(data.length, "row")}`}>
      <ResponsiveContainer width="100%" height="100%">
        <ScatterChart margin={{ top: 16, right: 0, bottom: 4, left: 4 }}>
          <CartesianGrid vertical={false} stroke="#d6ddda" />
          <XAxis
            type="number"
            dataKey="x"
            axisLine={false}
            tickLine={false}
            tick={TICK}
            height={46}
            domain={["auto", "auto"]}
            tickFormatter={shortNumber}
            label={{ value: scene.picked[0], position: "insideBottom", ...TICK }}
          />
          <YAxis
            type="number"
            dataKey="y"
            orientation="right"
            axisLine={false}
            tickLine={false}
            tick={TICK}
            width={56}
            domain={["auto", "auto"]}
            tickFormatter={shortNumber}
            label={{ value: scene.picked[1], angle: 90, position: "insideRight", ...TICK }}
          />
          <Tooltip
            isAnimationActive={false}
            cursor={false}
            content={({ active, payload }) => {
              const point = payload?.[0]?.payload?.point;
              if (!active || !point) return null;
              const tip = describePoint(rows[point.row], point.row, scene.involved, columnTypes);
              return (
                <div className="chart-tooltip">
                  <strong>{tip.title}</strong>
                  {tip.lines.map((line) => (
                    <span key={line}>{line}</span>
                  ))}
                </div>
              );
            }}
          />
          <Scatter data={data} isAnimationActive={false} shape={(props) => <ExploreDot {...props} flagged={flagged} />} />
          {showTrend && fit && (
            <ReferenceLine
              segment={[
                { x: low, y: fit.intercept + fit.slope * low },
                { x: high, y: fit.intercept + fit.slope * high },
              ]}
              stroke="#10211c"
              strokeWidth={2}
              strokeDasharray="6 4"
              ifOverflow="hidden"
            />
          )}
        </ScatterChart>
      </ResponsiveContainer>
    </div>
  );
}

function ExploreDot({ cx, cy, payload, flagged }) {
  const { point } = payload;
  return (
    <g>
      <circle cx={cx} cy={cy} r={point.radius} fill={point.color} fillOpacity={0.75} stroke="#ffffff" strokeWidth={0.8} />
      {flagged?.has(point.row) && <circle cx={cx} cy={cy} r={point.radius + 3} fill="none" stroke="#c4401c" strokeWidth={2} />}
    </g>
  );
}

// Correlation and regression for exactly the rows and columns on screen.
function Statistics({ scene }) {
  const stats = useMemo(() => {
    const [names, columns] = [scene.picked, scene.values];
    const pairs = [];
    for (let i = 0; i < columns.length; i += 1) {
      for (let j = i + 1; j < columns.length; j += 1) {
        try {
          pairs.push({ a: names[i], b: names[j], pearson: pearson(columns[i], columns[j]), spearman: spearman(columns[i], columns[j]) });
        } catch (error) {
          pairs.push({ a: names[i], b: names[j], error: error.message });
        }
      }
    }
    // The last axis explained by the others: Y from X in 2D, Z from X and Y in 3D.
    return { pairs, fit: tryRegression(columns.at(-1), columns.slice(0, -1)), y: names.at(-1), predictors: names.slice(0, -1) };
  }, [scene]);

  const { pairs, fit, y, predictors } = stats;
  const equation = fit.error
    ? null
    : `${y} = ${shortNumber(fit.intercept.estimate)}${fit.slopes.map((term, index) => ` ${term.estimate < 0 ? "−" : "+"} ${shortNumber(Math.abs(term.estimate))} × ${predictors[index]}`).join("")}`;

  return (
    <div className="explore-numbers">
      <section>
        <h3>How they move together</h3>
        <ul className="explore-pairs">
          {pairs.map((pair) => (
            <li key={`${pair.a}-${pair.b}`}>
              <strong>
                {pair.a} and {pair.b}
              </strong>
              {pair.error ? (
                <span>{pair.error}</span>
              ) : (
                <>
                  <span>
                    Pearson r = {fixed(pair.pearson.r)}, {strengthOf(pair.pearson.r)} {pair.pearson.r >= 0 ? "positive" : "negative"} ({pText(pair.pearson.pValue)})
                  </span>
                  <span>Spearman ρ = {fixed(pair.spearman.r)}</span>
                </>
              )}
            </li>
          ))}
        </ul>
      </section>

      <section>
        <h3>{predictors.length === 1 ? "Trend line" : `${y} from ${predictors.join(" and ")}`}</h3>
        {fit.error ? (
          <p className="chart-notes">{fit.error}</p>
        ) : (
          <>
            <p className="equation">{equation}</p>
            <dl className="stats stats-small">
              <div>
                <dt>R²</dt>
                <dd>{fixed(fit.rSquared, 3)}</dd>
              </div>
              <div>
                <dt>Typical error</dt>
                <dd>{shortNumber(fit.residualStandardError)}</dd>
              </div>
            </dl>
            <p className="chart-notes">
              {predictors.length === 1 ? `Each additional unit of ${predictors[0]}` : `Holding the other fixed, each additional unit of ${predictors[0]}`} goes with{" "}
              {shortNumber(Math.abs(fit.slopes[0].estimate))} {fit.slopes[0].estimate >= 0 ? "more" : "less"} {y}. The {predictors.length === 1 ? "line" : "fit"} explains {percent(fit.rSquared)} of the
              variation in {y}.
            </p>
          </>
        )}
      </section>
    </div>
  );
}

function tryRegression(ys, xColumns) {
  try {
    return linearRegression(ys, xColumns);
  } catch (error) {
    return { error: error.message };
  }
}

function Loadings({ scene }) {
  return (
    <div className="explore-numbers">
      {scene.components.map((component, axis) => (
        <section key={axis}>
          <h3>{scene.axes[axis].name}</h3>
          <p className="chart-notes">
            Mostly{" "}
            {component.loadings
              .slice(0, 3)
              .map(({ column, weight }) => `${column} (${weight >= 0 ? "+" : "−"}${fixed(Math.abs(weight))})`)
              .join(", ")}
          </p>
        </section>
      ))}
      <p className="chart-notes">
        Each axis mixes several columns. A + means rows further along the axis have more of that column, a − means less. Together the axes keep{" "}
        {percent(scene.components.reduce((total, component) => total + component.explained, 0))} of how rows differ.
      </p>
    </div>
  );
}

function Legend({ scene, color, size, mode }) {
  return (
    <div className="explore-legend">
      {mode !== "2d" && <p className="chart-notes">Drag to turn, scroll to zoom, or use the arrow keys.</p>}

      {scene.legend && (
        <div className="legend-row">
          <strong>{color}</strong>
          {scene.legend.kind === "ramp" ? (
            <span className="ramp">
              <span>{scene.legend.low}</span>
              <span className="ramp-bar" aria-hidden="true" />
              <span>{scene.legend.high}</span>
            </span>
          ) : (
            <span className="swatches">
              {scene.legend.items.map(([name, swatch]) => (
                <span key={name}>
                  <span className="swatch" style={{ background: swatch }} aria-hidden="true" />
                  {name}
                </span>
              ))}
              {scene.legend.others > 0 && (
                <span>
                  <span className="swatch" style={{ background: OTHER }} aria-hidden="true" />
                  {scene.legend.others} more
                </span>
              )}
            </span>
          )}
        </div>
      )}

      {size && scene.sizeRange && (
        <div className="legend-row">
          <strong>{size}</strong>
          <span>
            Small dots {shortNumber(scene.sizeRange[0])}, large dots {shortNumber(scene.sizeRange[1])}
          </span>
        </div>
      )}
    </div>
  );
}
