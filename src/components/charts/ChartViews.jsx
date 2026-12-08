import { useMemo } from "react";

import { buildChartData, describeChart } from "../../services/chartDataService";
import { Icon } from "../layout/Icon.jsx";
import { StatusMessage } from "../layout/StatusMessage.jsx";
import { DatasetChart } from "./DatasetChart.jsx";

/*
 * The chart tabs of the workspace: one large chart, a set of ideas, or
 * everything the user saved.
 */

// Calculates a chart's numbers once and draws it, or says why it can't.
export function ChartStage({ chart, rows, columnTypes, showNotes = false }) {
  const result = useMemo(() => {
    try {
      return { data: buildChartData(rows, chart, columnTypes) };
    } catch (error) {
      return { error: error.message };
    }
  }, [chart, rows, columnTypes]);

  if (result.error) return <StatusMessage type="error">{result.error}</StatusMessage>;

  return (
    <>
      <div className="chart-stage">
        <DatasetChart spec={chart} data={result.data} />
      </div>
      {showNotes && result.data.notes.length > 0 && <p className="chart-notes">{result.data.notes.join(" ")}</p>}
    </>
  );
}

function SaveButton({ chart, onToggleSave }) {
  return (
    <button
      type="button"
      className={`button button-icon ${chart.saved ? "button-primary" : "button-quiet"}`}
      aria-label={chart.saved ? `Remove ${chart.title} from saved charts` : `Save ${chart.title}`}
      aria-pressed={chart.saved}
      onClick={() => onToggleSave(chart.id)}
    >
      <Icon name="save" />
    </button>
  );
}

export function ChartView({ chart, rows, columnTypes }) {
  if (!chart) {
    return <EmptyView title="No chart yet" text="Describe one in the conversation, like “average by month”." />;
  }

  return (
    <section className="view view-fill">
      <div className="view-heading">
        <h1>{chart.title}</h1>
        <p>{describeChart(chart)}</p>
      </div>
      <ChartStage chart={chart} rows={rows} columnTypes={columnTypes} showNotes />
    </section>
  );
}

export function IdeasView({ charts, rows, columnTypes, isThinking, onOpenChart, onToggleSave, onRecommend }) {
  if (charts.length === 0) {
    return (
      <EmptyView title="Not sure where to start?" text="Signal can pick the most useful charts for this dataset.">
        <button type="button" className="button button-primary" disabled={isThinking} onClick={onRecommend}>
          {isThinking ? "Choosing charts..." : "Recommend charts"}
        </button>
      </EmptyView>
    );
  }

  return (
    <section className="view ideas" data-count={charts.length}>
      {charts.map((chart) => (
        <article key={chart.id} className="idea">
          <div className="idea-heading">
            <div>
              <h2>
                <button type="button" className="link-button" onClick={() => onOpenChart(chart.id)}>
                  {chart.title}
                </button>
              </h2>
              <p>{chart.reason || describeChart(chart)}</p>
            </div>
            <SaveButton chart={chart} onToggleSave={onToggleSave} />
          </div>
          <ChartStage chart={chart} rows={rows} columnTypes={columnTypes} />
        </article>
      ))}
    </section>
  );
}

export function SavedView({ charts, rows, columnTypes, onOpenChart, onToggleSave }) {
  if (charts.length === 0) {
    return <EmptyView title="No saved charts" text="Save a chart and it will be here when you come back." />;
  }

  return (
    <section className="view saved">
      {charts.map((chart) => (
        <article key={chart.id} className="idea">
          <div className="idea-heading">
            <div>
              <h2>
                <button type="button" className="link-button" onClick={() => onOpenChart(chart.id)}>
                  {chart.title}
                </button>
              </h2>
              <p>{describeChart(chart)}</p>
            </div>
            <SaveButton chart={chart} onToggleSave={onToggleSave} />
          </div>
          <ChartStage chart={chart} rows={rows} columnTypes={columnTypes} />
        </article>
      ))}
    </section>
  );
}

export function EmptyView({ title, text, children }) {
  return (
    <section className="view view-empty">
      <h1>{title}</h1>
      <p>{text}</p>
      {children}
    </section>
  );
}
