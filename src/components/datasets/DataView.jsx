import { useMemo, useState } from "react";

import { buildChartData, formatX, shortNumber } from "../../services/chartDataService";
import { getColumnValues, summarizeColumn } from "../../services/dataAnalysisService";
import { count } from "../../services/conversationService";

const VISIBLE_ROWS = 100;

// The Data tab: every column with its detected type and a small picture of its
// values, then the rows. Picking a number column shows its statistics.
export function DataView({ dataset, rows, columns, columnTypes }) {
  const numberColumns = columns.filter((column) => columnTypes[column] === "number");
  const [selected, setSelected] = useState(numberColumns[0] || "");

  const details = useMemo(
    () => Object.fromEntries(columns.map((column) => [column, describeColumn(rows, column, columnTypes[column])])),
    [rows, columns, columnTypes],
  );

  return (
    <section className="view view-data">
      <div className="view-heading">
        <h1>{dataset.name}</h1>
        <p>
          {rows.length > VISIBLE_ROWS
            ? `First ${VISIBLE_ROWS} of ${count(rows.length, "row")}`
            : count(rows.length, "row")}
          {dataset.fileName && ` from ${dataset.fileName}`}
        </p>
      </div>

      {selected && <ColumnStats summary={summarizeColumn(rows, selected)} />}

      <div className="table-scroll">
        <table>
          <thead>
            <tr>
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
            {rows.slice(0, VISIBLE_ROWS).map((row, index) => (
              <tr key={index}>
                {columns.map((column) => (
                  <td key={column}>{formatCell(row[column], columnTypes[column])}</td>
                ))}
              </tr>
            ))}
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

function formatCell(value, type) {
  if (value === null || value === undefined) return <span className="blank">blank</span>;
  if (type === "date") return formatX(value);
  if (type === "number") return value.toLocaleString("en-US", { maximumFractionDigits: 4 });
  return String(value);
}
