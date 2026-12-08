import { useMemo, useState } from "react";

import { buildChartData, formatX, shortNumber } from "../../services/chartDataService";
import { getColumnValues, summarizeColumn } from "../../services/dataAnalysisService";
import { count } from "../../services/conversationService";
import { explainOutlier } from "../../services/outlierService";
import { Icon } from "../layout/Icon.jsx";
import { Cell } from "./Cell.jsx";

const VISIBLE_ROWS = 100;

// The Data tab: every column with its detected type and a small picture of its
// values, then the rows. Picking a number column shows its statistics. Rows
// that don't fit the pattern (see outlierService) are marked, with the reason.
export function DataView({ dataset, rows, columns, columnTypes, outliers }) {
  const numberColumns = columns.filter((column) => columnTypes[column] === "number");
  const [selected, setSelected] = useState(numberColumns[0] || "");
  const [onlyFlagged, setOnlyFlagged] = useState(false);

  const flags = useMemo(() => new Map(outliers.rows.map((entry) => [entry.row, entry])), [outliers]);
  const shown = onlyFlagged ? [...flags.keys()].sort((a, b) => a - b) : rows.map((_, index) => index);

  const details = useMemo(
    () => Object.fromEntries(columns.map((column) => [column, describeColumn(rows, column, columnTypes[column])])),
    [rows, columns, columnTypes],
  );

  return (
    <section className="view view-data">
      <div className="view-heading">
        <h1>{dataset.name}</h1>
        <p>
          {shown.length > VISIBLE_ROWS
            ? `First ${VISIBLE_ROWS} of ${count(shown.length, "row")}`
            : count(shown.length, "row")}
          {onlyFlagged ? " that don’t fit the pattern" : dataset.fileName && ` from ${dataset.fileName}`}
        </p>
      </div>

      {outliers.flaggedCount > 0 && (
        <label className="toggle">
          <input type="checkbox" checked={onlyFlagged} onChange={(event) => setOnlyFlagged(event.target.checked)} />
          Only rows that don’t fit ({outliers.flaggedCount.toLocaleString("en-US")})
        </label>
      )}

      {selected && <ColumnStats summary={summarizeColumn(rows, selected)} />}

      <div className="table-scroll">
        <table>
          <thead>
            <tr>
              <th scope="col" className="row-number">
                <span className="column-name">Row</span>
              </th>
              {columns.map((column) => (
                <th key={column} scope="col" className={column === selected ? "is-selected" : ""}>
                  {columnTypes[column] === "number" ? (
                    <button type="button" className="link-button" aria-pressed={column === selected} onClick={() => setSelected(column)}>
                      {column}
                    </button>
                  ) : (
                    <span className="column-name">{column}</span>
                  )}
                  <span className="column-detail">{details[column].text}</span>
                  <Spark bars={details[column].bars} />
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {shown.slice(0, VISIBLE_ROWS).map((index) => {
              const flag = flags.get(index);
              const flaggedColumns = new Set(flag?.reasons.map((reason) => reason.column));
              return (
                <tr key={index} className={flag ? "is-flagged" : ""}>
                  <th scope="row" className="row-number">
                    {index + 1}
                    {flag && (
                      <span className="flag" title={explainOutlier(flag).join(" ")}>
                        <Icon name="flag" size={15} />
                        <span className="visually-hidden">{explainOutlier(flag).join(" ")}</span>
                      </span>
                    )}
                  </th>
                  {columns.map((column) => (
                    <td key={column} className={flaggedColumns.has(column) ? "is-unusual" : ""}>
                      <Cell value={rows[index][column]} type={columnTypes[column]} />
                    </td>
                  ))}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function ColumnStats({ summary }) {
  const stats = [
    ["Average", summary.average],
    ["Lowest", summary.min],
    ["Highest", summary.max],
    ["Total", summary.total],
    ["Values", summary.count],
  ];

  return (
    <dl className="stats" aria-label={`Statistics for ${summary.column}`}>
      <div>
        <dt>Column</dt>
        <dd>{summary.column}</dd>
      </div>
      {stats.map(([label, value]) => (
        <div key={label}>
          <dt>{label}</dt>
          <dd>{shortNumber(value)}</dd>
        </div>
      ))}
    </dl>
  );
}

// The line under a column name, and the heights of its small bar picture.
function describeColumn(rows, column, type) {
  const values = getColumnValues(rows, column).filter((value) => value !== null && value !== undefined);
  if (values.length === 0) return { text: "Empty", bars: [] };

  if (type === "number") {
    const { min, max } = summarizeColumn(rows, column);
    const { points } = buildChartData(rows, { type: "histogram", x: column }, { [column]: type });
    return { text: `Number, ${shortNumber(min)} to ${shortNumber(max)}`, bars: points.map((point) => point.s0) };
  }

  if (type === "date") {
    const sorted = [...values].sort();
    return { text: `Date, ${formatX(sorted[0].slice(0, 7))} to ${formatX(sorted.at(-1).slice(0, 7))}`, bars: [] };
  }

  const sizes = new Map();
  for (const value of values) sizes.set(value, (sizes.get(value) || 0) + 1);
  return {
    text: `Text, ${count(sizes.size, "value")}`,
    // A column of unique names has no pattern to draw.
    bars: sizes.size <= 20 ? [...sizes.values()].sort((a, b) => b - a) : [],
  };
}

function Spark({ bars }) {
  const tallest = Math.max(...bars, 1);
  return (
    <span className="spark" aria-hidden="true">
      {bars.map((bar, index) => (
        <span key={index} style={{ height: `${Math.max((bar / tallest) * 100, 4)}%` }} />
      ))}
    </span>
  );
}
