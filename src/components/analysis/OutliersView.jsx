import { useState } from "react";

import { count } from "../../services/conversationService";
import { COMBINATION_P_LIMIT, ROBUST_Z_LIMIT, explainOutlier } from "../../services/outlierService";
import { EmptyView } from "../charts/ChartViews.jsx";
import { Cell } from "../datasets/Cell.jsx";

const PAGE = 30;
const ASK = "Which rows don't fit the pattern, and why?";

/*
 * Every row that doesn't fit the rest of the data, most unusual first, with
 * the reason in plain words and the row itself, unusual values marked.
 */
export function OutliersView({ outliers, rows, columns, columnTypes, isThinking, onAsk }) {
  const [filter, setFilter] = useState("all");
  const [limit, setLimit] = useState(PAGE);

  if (outliers.columns.length === 0) {
    return <EmptyView title="Nothing to check" text="Signal looks for unusual rows in number columns, and this dataset has none." />;
  }
  if (outliers.flaggedCount === 0) {
    return (
      <EmptyView
        title="Nothing stands out"
        text={`Signal checked ${count(outliers.rowCount, "row")} across ${count(outliers.columns.length, "number column")}, alone and together, and every row fits the pattern.`}
      />
    );
  }

  // Filters: every flag, one column's flags, or unusual combinations.
  const byColumn = new Map();
  let combinations = 0;
  for (const entry of outliers.rows) {
    for (const reason of entry.reasons) byColumn.set(reason.column, (byColumn.get(reason.column) || 0) + 1);
    if (entry.combination && entry.reasons.length === 0) combinations += 1;
  }
  const filters = [
    ["all", `All (${outliers.flaggedCount})`],
    ...[...byColumn].sort((a, b) => b[1] - a[1]).map(([column, total]) => [column, `${column} (${total})`]),
    ...(combinations ? [["combination", `Combinations (${combinations})`]] : []),
  ];
  const shown = outliers.rows.filter((entry) => {
    if (filter === "all") return true;
    if (filter === "combination") return entry.combination && entry.reasons.length === 0;
    return entry.reasons.some((reason) => reason.column === filter);
  });

  // A date or name column makes each row easy to recognize.
  const label = columns.find((column) => columnTypes[column] === "date") || columns.find((column) => columnTypes[column] === "string");

  return (
    <section className="view outliers">
      <div className="view-heading view-heading-row">
        <div>
          <h1>Rows that don’t fit</h1>
          <p>
            {count(outliers.flaggedCount, "row")} of {outliers.rowCount.toLocaleString("en-US")} stand out. They may be data errors, or cases worth a closer look.
          </p>
        </div>
        <button type="button" className="button button-quiet" disabled={isThinking} onClick={() => onAsk(ASK)}>
          Ask Signal about these
        </button>
      </div>

      <details className="method">
        <summary>How Signal decides</summary>
        <ul>
          <li>
            <strong>One column at a time.</strong> A value is flagged when it is more than {ROBUST_Z_LIMIT} robust standard deviations from the
            column’s median (Iglewicz and Hoaglin’s rule). It uses the median and median absolute deviation, so a few extreme values can’t hide each
            other. Skewed columns that can’t go below zero, like rainfall or prices, are compared on a log scale.
          </li>
          {outliers.combinedColumns.length > 0 && (
            <li>
              <strong>All columns together.</strong> A row is flagged when its Mahalanobis distance from the rest is so large it would happen by chance
              less than 1 time in {Math.round(1 / COMBINATION_P_LIMIT).toLocaleString("en-US")} (p &lt; {COMBINATION_P_LIMIT}). This finds rows whose values
              are each ordinary but unusual together. Checked: {outliers.combinedColumns.join(", ")}.
            </li>
          )}
          {outliers.notes.map((note) => (
            <li key={note}>{note}</li>
          ))}
        </ul>
      </details>

      <div className="chips" role="group" aria-label="Show">
        {filters.map(([name, text]) => (
          <button
            key={name}
            type="button"
            className="chip"
            aria-pressed={filter === name}
            onClick={() => {
              setFilter(name);
              setLimit(PAGE);
            }}
          >
            {text}
          </button>
        ))}
      </div>

      <ol className="outlier-list">
        {shown.slice(0, limit).map((entry) => {
          const unusual = new Set([
            ...entry.reasons.map((reason) => reason.column),
            ...(entry.reasons.length === 0 ? entry.combination?.drivers.map((driver) => driver.column) || [] : []),
          ]);
          const row = rows[entry.row];
          return (
            <li key={entry.row} className="outlier">
              <div className="outlier-heading">
                <h2>
                  Row {entry.row + 1}
                  {label && row[label] != null && (
                    <span>
                      {" "}
                      · <Cell value={row[label]} type={columnTypes[label]} />
                    </span>
                  )}
                </h2>
                <span className="outlier-kind">{entry.reasons.length ? "Extreme value" : "Unusual combination"}</span>
              </div>
              {explainOutlier(entry).map((line) => (
                <p key={line}>{line}</p>
              ))}
              <div className="table-scroll table-row">
                <table className="result-table">
                  <thead>
                    <tr>
                      {columns.map((column) => (
                        <th key={column} scope="col">{column}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    <tr>
                      {columns.map((column) => (
                        <td key={column} className={unusual.has(column) ? "is-unusual" : ""}>
                          <Cell value={row[column]} type={columnTypes[column]} />
                        </td>
                      ))}
                    </tr>
                  </tbody>
                </table>
              </div>
            </li>
          );
        })}
      </ol>

      {shown.length > limit && (
        <button type="button" className="button button-quiet more" onClick={() => setLimit(limit + PAGE)}>
          Show {Math.min(PAGE, shown.length - limit)} more
        </button>
      )}
    </section>
  );
}
