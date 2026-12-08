import { useMemo } from "react";

import { analysisColumns } from "../../../shared/analysisSpec.js";
import { analysisName, describeAnalysis, rowsUsed, runAnalysis } from "../../services/analysisService";
import { describeChart } from "../../services/chartDataService";
import { citationNumbers, count } from "../../services/conversationService";
import { ChartStage, EmptyView } from "../charts/ChartViews.jsx";
import { Cell } from "../datasets/Cell.jsx";
import { Icon } from "../layout/Icon.jsx";
import { StatusMessage } from "../layout/StatusMessage.jsx";
import { AnalysisResult } from "./AnalysisResult.jsx";

const VISIBLE_ROWS = 100;

/*
 * Where a claim came from: the analysis (or chart) it cites, every number that
 * analysis produced, a fresh recalculation to prove it, and the rows it read.
 */
export function EvidenceView({ evidence, messages, charts, report, rows, columnTypes, onCite }) {
  const found = resolveEvidence(evidence, messages, charts, report);

  if (!found) {
    return <EmptyView title="Nothing to check yet" text="Click a numbered marker next to a finding to see where it came from." />;
  }

  const { claims, analyses, chart, source } = found;
  // A report numbers its sources in the order they were run, like its own list.
  const numbers =
    evidence.origin === "report"
      ? new Map(analyses.filter(({ id }) => claims.some((claim) => claim.sources?.includes(id))).map(({ id }) => [id, analyses.findIndex((item) => item.id === id) + 1]))
      : citationNumbers(claims);
  const citing = claims.filter((claim) => claim.sources?.includes(evidence.sourceId));
  const sources = [...numbers.keys()];

  return (
    <section className="view evidence">
      {sources.length > 1 && (
        <nav className="source-tabs" aria-label="Sources in this answer">
          {sources.map((sourceId) => (
            <button
              key={sourceId}
              type="button"
              className="chip"
              aria-pressed={sourceId === evidence.sourceId}
              onClick={() => onCite({ ...evidence, sourceId })}
            >
              <span className="cite" aria-hidden="true">{numbers.get(sourceId)}</span>
              {sourceId.startsWith("C") ? chart?.title : analyses.find((item) => item.id === sourceId)?.spec.title}
            </button>
          ))}
        </nav>
      )}

      {source.kind === "chart" ? (
        <ChartEvidence chart={source.chart} rows={rows} columnTypes={columnTypes} />
      ) : (
        <AnalysisEvidence analysis={source.analysis} rows={rows} columnTypes={columnTypes} />
      )}

      {citing.length > 0 && (
        <section className="evidence-section">
          <h2>What Signal said from this</h2>
          {citing.map((claim, index) => (
            <blockquote key={index}>{claim.text}</blockquote>
          ))}
        </section>
      )}
    </section>
  );
}

function resolveEvidence(evidence, messages, charts, report) {
  if (!evidence) return null;

  let claims;
  let analyses;
  let chart = null;
  if (evidence.origin === "report") {
    if (!report) return null;
    claims = [...report.summary, ...report.sections.flatMap((section) => section.claims)];
    analyses = report.analyses;
  } else {
    const message = messages.find((item) => item.id === evidence.messageId);
    if (!message) return null;
    claims = message.claims?.length ? message.claims : (message.analyses || []).map(({ id }) => ({ kind: "finding", text: "", sources: [id] }));
    analyses = message.analyses || [];
    chart = charts.find((item) => item.id === message.chartIds?.[0]) || null;
  }

  if (evidence.sourceId.startsWith("C")) return chart ? { claims, analyses, chart, source: { kind: "chart", chart } } : null;
  const analysis = analyses.find((item) => item.id === evidence.sourceId);
  return analysis ? { claims, analyses, chart, source: { kind: "analysis", analysis } } : null;
}

function AnalysisEvidence({ analysis, rows, columnTypes }) {
  const { spec, result, error } = analysis;

  // Run it again now, from the rows on screen, to show the saved numbers are real.
  const check = useMemo(() => {
    if (!result) return null;
    try {
      return JSON.stringify(runAnalysis(rows, spec, columnTypes)) === JSON.stringify(result) ? "same" : "different";
    } catch {
      return "different";
    }
  }, [rows, spec, result, columnTypes]);

  const used = useMemo(() => {
    if (!result) return [];
    if (result.type === "outliers") return result.rows.map((entry) => entry.row);
    return rowsUsed(rows, spec, columnTypes);
  }, [rows, spec, result, columnTypes]);

  const columns = spec.type === "outliers" && result ? result.columns : analysisColumns(spec);
  const reasons = result?.type === "outliers" ? new Map(result.rows.map((entry) => [entry.row, entry.reasons.join(" ")])) : null;

  return (
    <>
      <div className="view-heading">
        <span className="eyebrow">
          <Icon name="stats" size={16} />
          {analysisName(spec)}
        </span>
        <h1>{spec.title}</h1>
        <p>
          {describeAnalysis(spec)}
          {result && `, using ${count(result.rowCount, "row")}`}.
        </p>
      </div>

      {error && <StatusMessage type="error">This analysis could not run: {error}</StatusMessage>}

      {check && (
        <p className={`verified${check === "same" ? "" : " is-stale"}`}>
          <Icon name={check === "same" ? "check" : "flag"} size={18} />
          {check === "same"
            ? "Signal just recalculated this from your rows, and every number matches."
            : "Recalculating from your rows now gives a different result. The rows may have changed since this answer."}
        </p>
      )}

      {result && (
        <section className="evidence-section">
          <h2>The calculation</h2>
          <AnalysisResult result={result} />
        </section>
      )}

      {result && (
        <RowsUsed
          title={result.type === "outliers" ? "The rows it flagged" : "The rows it used"}
          rows={rows}
          indexes={used}
          columns={columns}
          columnTypes={columnTypes}
          reasons={reasons}
        />
      )}
    </>
  );
}

function ChartEvidence({ chart, rows, columnTypes }) {
  const used = useMemo(() => rowsUsed(rows, chart, columnTypes), [rows, chart, columnTypes]);
  const columns = [...new Set([chart.x, chart.low, chart.y, chart.z, chart.groupBy, ...(chart.filters || []).map((filter) => filter.column)].filter(Boolean))];

  return (
    <>
      <div className="view-heading">
        <span className="eyebrow">
          <Icon name="chart" size={16} />
          Chart
        </span>
        <h1>{chart.title}</h1>
        <p>{describeChart(chart)}. Signal calculated every point from {count(used.length, "row")}.</p>
      </div>
      <div className="evidence-chart">
        <ChartStage chart={chart} rows={rows} columnTypes={columnTypes} showNotes />
      </div>
      <RowsUsed title="The rows it used" rows={rows} indexes={used} columns={columns} columnTypes={columnTypes} />
    </>
  );
}

function RowsUsed({ title, rows, indexes, columns, columnTypes, reasons = null }) {
  return (
    <section className="evidence-section">
      <h2>{title}</h2>
      <p className="chart-notes">
        {indexes.length > VISIBLE_ROWS ? `First ${VISIBLE_ROWS} of ${count(indexes.length, "row")}` : count(indexes.length, "row")}, showing only the columns it read.
      </p>
      <div className="table-scroll table-short">
        <table className="result-table">
          <thead>
            <tr>
              <th scope="col">Row</th>
              {columns.map((column) => (
                <th key={column} scope="col">{column}</th>
              ))}
              {reasons && <th scope="col">Why</th>}
            </tr>
          </thead>
          <tbody>
            {indexes.slice(0, VISIBLE_ROWS).map((index) => (
              <tr key={index}>
                <th scope="row">{index + 1}</th>
                {columns.map((column) => (
                  <td key={column}>
                    <Cell value={rows[index][column]} type={columnTypes[column]} />
                  </td>
                ))}
                {reasons && <td className="wrap">{reasons.get(index)}</td>}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
