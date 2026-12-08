import { fixed, percent, pText } from "../../services/analysisService";
import { formatX, shortNumber } from "../../services/chartDataService";

/*
 * The calculated result of one analysis, in full: every number the AI was
 * given to write from, laid out so a person can check it.
 */
export function AnalysisResult({ result }) {
  if (result.type === "describe") return <DescribeResult result={result} />;
  if (result.type === "correlation") return <CorrelationResult result={result} />;
  if (result.type === "regression") return <RegressionResult result={result} />;
  return <OutlierResult result={result} />;
}

const show = (value) => (Number.isFinite(value) ? shortNumber(value) : "–");

function DescribeResult({ result }) {
  const numbers = result.columns.filter((column) => column.type === "number");
  const others = result.columns.filter((column) => column.type !== "number");

  return (
    <div className="result">
      {numbers.length > 0 && (
        <table className="result-table">
          <thead>
            <tr>
              {["Column", "Values", "Average", "Median", "Std. dev.", "Lowest", "Q1", "Q3", "Highest"].map((label) => (
                <th key={label} scope="col">{label}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {numbers.map((column) => (
              <tr key={column.column}>
                <th scope="row">{column.column}</th>
                <td>{column.count.toLocaleString("en-US")}{column.missing > 0 && <span className="blank"> ({column.missing} blank)</span>}</td>
                {["mean", "median", "standardDeviation", "min", "q1", "q3", "max"].map((key) => (
                  <td key={key}>{show(column[key])}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      )}

      {others.length > 0 && (
        <table className="result-table">
          <thead>
            <tr>
              <th scope="col">Column</th>
              <th scope="col">Values</th>
              <th scope="col">Summary</th>
            </tr>
          </thead>
          <tbody>
            {others.map((column) => (
              <tr key={column.column}>
                <th scope="row">{column.column}</th>
                <td>{column.count.toLocaleString("en-US")}</td>
                <td>
                  {column.type === "date"
                    ? `${formatX(column.earliest)} to ${formatX(column.latest)}`
                    : `${column.distinct} different; most common ${column.top.map((top) => `${top.value} (${percent(top.share)})`).join(", ")}`}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      {result.groups && (
        <table className="result-table">
          <caption>
            Average for each {result.groupBy}
            {result.groupCount > result.groups.length && ` (the ${result.groups.length} largest of ${result.groupCount})`}
          </caption>
          <thead>
            <tr>
              <th scope="col">{result.groupBy}</th>
              <th scope="col">Rows</th>
              {Object.keys(result.groups[0]?.stats || {}).map((column) => (
                <th key={column} scope="col">{column}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {result.groups.map((group) => (
              <tr key={group.group}>
                <th scope="row">{group.group}</th>
                <td>{group.count.toLocaleString("en-US")}</td>
                {Object.entries(group.stats).map(([column, stats]) => (
                  <td key={column}>{show(stats.mean)}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}

function CorrelationResult({ result }) {
  return (
    <div className="result">
      <table className="result-table">
        <thead>
          <tr>
            {["Columns", result.method === "spearman" ? "Spearman ρ" : "Pearson r", "", "Strength", "Rows", "p-value"].map((label, index) => (
              <th key={index} scope="col">{label}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {result.pairs.map((pair) => (
            <tr key={`${pair.a}-${pair.b}`}>
              <th scope="row">{pair.a} and {pair.b}</th>
              <td>{fixed(pair.r)}</td>
              <td>
                <span className="r-bar" aria-hidden="true">
                  <span style={{ [pair.r >= 0 ? "left" : "right"]: "50%", width: `${Math.abs(pair.r) * 50}%` }} />
                </span>
              </td>
              <td>{pair.strength}, {pair.r >= 0 ? "positive" : "negative"}</td>
              <td>{pair.n.toLocaleString("en-US")}</td>
              <td>{pText(pair.pValue)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {result.skipped?.length > 0 && <p className="chart-notes">Not compared: {result.skipped.join(" ")}</p>}
    </div>
  );
}

function RegressionResult({ result }) {
  const terms = [{ column: "Intercept", ...result.intercept }, ...result.coefficients];
  const equation = result.coefficients
    .map(({ column, estimate }) => ` ${estimate < 0 ? "−" : "+"} ${shortNumber(Math.abs(estimate))} × ${column}`)
    .join("");

  return (
    <div className="result">
      <p className="equation">
        {result.y} = {shortNumber(result.intercept.estimate)}
        {equation}
      </p>
      <dl className="stats">
        {[
          ["R²", fixed(result.rSquared, 3)],
          ["Adjusted R²", fixed(result.adjustedRSquared, 3)],
          ["Typical error", show(result.residualStandardError)],
          ["Rows used", result.n.toLocaleString("en-US")],
          ["Model p-value", pText(result.fPValue).replace("p ", "").replace("= ", "")],
        ].map(([label, value]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      <table className="result-table">
        <thead>
          <tr>
            {["Term", "Estimate", "Std. error", "t", "p-value"].map((label) => (
              <th key={label} scope="col">{label}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {terms.map((term) => (
            <tr key={term.column}>
              <th scope="row">{term.column}</th>
              <td>{show(term.estimate)}</td>
              <td>{show(term.standardError)}</td>
              <td>{fixed(term.t)}</td>
              <td>{pText(term.pValue)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {result.skipped > 0 && <p className="chart-notes">{result.skipped} rows were left out because a value was blank.</p>}
    </div>
  );
}

function OutlierResult({ result }) {
  return (
    <div className="result">
      <dl className="stats">
        <div>
          <dt>Rows that don&apos;t fit</dt>
          <dd>{result.flaggedCount.toLocaleString("en-US")}</dd>
        </div>
        <div>
          <dt>Rows checked</dt>
          <dd>{result.rowCount.toLocaleString("en-US")}</dd>
        </div>
        <div>
          <dt>Columns checked</dt>
          <dd>{result.columns.length}</dd>
        </div>
      </dl>
      {result.rows.length > 0 && (
        <table className="result-table">
          <thead>
            <tr>
              <th scope="col">Row</th>
              <th scope="col">Why it stands out</th>
            </tr>
          </thead>
          <tbody>
            {result.rows.map((entry) => (
              <tr key={entry.row}>
                <th scope="row">{entry.row + 1}</th>
                <td className="wrap">{entry.reasons.join(" ")}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {result.notes?.length > 0 && <p className="chart-notes">{result.notes.join(" ")}</p>}
    </div>
  );
}
