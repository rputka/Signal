import { describeAnalysis, summarizeResult } from "../../services/analysisService";
import { describeChart } from "../../services/chartDataService";
import { count } from "../../services/conversationService";
import { ChartStage, EmptyView } from "../charts/ChartViews.jsx";
import { Icon } from "../layout/Icon.jsx";
import { StatusMessage } from "../layout/StatusMessage.jsx";
import { Claims } from "./Claims.jsx";

/*
 * A shareable write-up of the key findings: a summary, a few sections with a
 * chart each, and at the end every calculation the findings cite. Printing
 * (or saving as PDF) leaves out the rest of the app.
 */
export function ReportView({ report, dataset, rows, columnTypes, isThinking, error, evidence, onGenerate, onCite }) {
  if (!report) {
    return (
      <EmptyView
        title="Share what matters"
        text="Signal runs standard analyses on every row, then writes up the key findings with charts. Every number links to the calculation behind it."
      >
        {error && <StatusMessage type="error">{error}</StatusMessage>}
        <button type="button" className="button button-primary" disabled={isThinking} onClick={onGenerate}>
          <Icon name="report" size={18} />
          {isThinking ? "Writing the report..." : "Write a report"}
        </button>
      </EmptyView>
    );
  }

  // Numbered in the order Signal ran them, the same as the list at the end.
  const numbers = new Map(report.analyses.map(({ id }, index) => [id, index + 1]));
  const titles = Object.fromEntries(report.analyses.map(({ id, spec }) => [id, spec.title]));
  const cite = (sourceId) => onCite({ origin: "report", sourceId });
  const activeSourceId = evidence?.origin === "report" ? evidence.sourceId : null;
  const shared = { numbers, titles, activeSourceId, onCite: cite };

  return (
    <section className="view report-view">
      <div className="report-actions">
        <button type="button" className="button button-primary" onClick={() => window.print()}>
          <Icon name="print" size={18} />
          Print or save as PDF
        </button>
        <button type="button" className="button button-quiet" disabled={isThinking} onClick={onGenerate}>
          {isThinking ? "Writing..." : "Write it again"}
        </button>
      </div>
      {error && <StatusMessage type="error">{error}</StatusMessage>}

      <article className="report">
        <header className="report-header">
          <p className="eyebrow">
            {dataset.name} · {count(report.rowCount, "row")} · {new Date(report.createdAt).toLocaleDateString("en-US", { dateStyle: "long" })}
          </p>
          <h1>{report.title}</h1>
          <Claims claims={report.summary} as="p" {...shared} />
        </header>

        {report.sections.map((section, index) => (
          <section key={index} className="report-section">
            <h2>{section.heading}</h2>
            <Claims claims={section.claims} {...shared} />
            {section.chart && (
              <figure className="report-chart">
                <div className="report-chart-stage">
                  <ChartStage chart={section.chart} rows={rows} columnTypes={columnTypes} />
                </div>
                <figcaption>
                  <strong>{section.chart.title}.</strong> {describeChart(section.chart)}.
                </figcaption>
              </figure>
            )}
          </section>
        ))}

        <section className="report-sources">
          <h2>How each number was calculated</h2>
          <p>
            Signal calculated these from all {count(report.rowCount, "row")} of {dataset.fileName || dataset.name}. The AI chose what to write about but
            did not calculate anything, and every number in the findings above was checked against these results.
            {report.removed > 0 && ` ${count(report.removed, "statement")} that didn’t match were left out.`}
          </p>
          <ol>
            {report.analyses.map(({ id, spec, result }) => (
              <li key={id} className={id === activeSourceId ? "is-active" : ""}>
                <button type="button" className="link-button" onClick={() => cite(id)}>
                  {spec.title}
                </button>
                <span>{describeAnalysis(spec)}.</span>
                <span>{summarizeResult(spec, result).join(" ")}</span>
              </li>
            ))}
          </ol>
        </section>
      </article>
    </section>
  );
}
