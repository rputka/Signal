import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useLocation, useNavigate, useParams } from "react-router-dom";

import { getDatasetById } from "../models/DatasetModel";
import { getRecordsForDataset } from "../models/DataRecordModel";
import { getColumns, getColumnTypes } from "../services/dataAnalysisService";
import { count } from "../services/conversationService";
import { useDatasetUpload } from "../hooks/useDatasetUpload";
import { useWorkspace } from "../hooks/useWorkspace";

import { EvidenceView } from "../components/analysis/EvidenceView.jsx";
import { ExploreView } from "../components/analysis/ExploreView.jsx";
import { OutliersView } from "../components/analysis/OutliersView.jsx";
import { ReportView } from "../components/analysis/ReportView.jsx";
import { Composer } from "../components/chat/Composer.jsx";
import { Conversation } from "../components/chat/Conversation.jsx";
import { ChartView, IdeasView, SavedView } from "../components/charts/ChartViews.jsx";
import { DataView } from "../components/datasets/DataView.jsx";
import { Header } from "../components/layout/Header.jsx";
import { Icon } from "../components/layout/Icon.jsx";
import { StatusMessage } from "../components/layout/StatusMessage.jsx";

const RECOMMEND = "What's worth seeing?";

const TABS = [
  ["chart", "Chart", "chart"],
  ["ideas", "Ideas", "ideas"],
  ["saved", "Saved", "save"],
  ["data", "Data", "table"],
  ["explore", "Explore", "cube"],
  ["outliers", "Outliers", "flag"],
  ["report", "Report", "report"],
];

// Route "/datasets/:datasetId". Keying the loader by the id gives each dataset a
// fresh state, so moving between datasets never shows stale rows.
export default function DatasetAnalysisPage() {
  const { datasetId } = useParams();
  return <DatasetLoader key={datasetId} datasetId={datasetId} />;
}

// Loads one Dataset and its DataRecords from Parse at the same time.
function DatasetLoader({ datasetId }) {
  const [loaded, setLoaded] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let ignore = false;

    Promise.all([getDatasetById(datasetId), getRecordsForDataset(datasetId)])
      .then(([dataset, rows]) => {
        if (!ignore) setLoaded({ dataset, rows });
      })
      .catch((err) => {
        if (!ignore) setError(err.message || "This dataset could not be loaded.");
      });

    return () => {
      ignore = true;
    };
  }, [datasetId]);

  if (loaded) return <Workspace {...loaded} />;

  return (
    <div className="page">
      <Header />
      <main className="sheet">
        <h1>{error ? "Dataset not found" : "Opening your dataset"}</h1>
        {error ? (
          <StatusMessage type="error">
            {error} <Link to="/">Back to projects</Link>
          </StatusMessage>
        ) : (
          <StatusMessage>Loading rows...</StatusMessage>
        )}
      </main>
    </div>
  );
}

// Conversation on the left, the work on the right.
function Workspace({ dataset, rows }) {
  // Types come from the rows themselves, so they always match what is stored.
  const columnTypes = useMemo(() => getColumnTypes(rows), [rows]);
  const columns = useMemo(() => (dataset.columns.length ? dataset.columns : getColumns(rows)), [dataset, rows]);

  const work = useWorkspace({ dataset, rows, columnTypes });
  const { upload, status, error: uploadError, isUploading } = useDatasetUpload();
  useFirstRequest(work.send);

  const { view, activeChart, outliers } = work;
  const shared = { rows, columnTypes, onOpenChart: work.openChart, onToggleSave: work.toggleSave };
  // Evidence only gets a tab once a finding's source has been opened.
  const tabs = work.evidence ? [...TABS, ["evidence", "Evidence", "evidence"]] : TABS;

  return (
    <div className="workspace">
      <section className="workspace-chat" aria-label="Conversation">
        <Header />

        <Conversation
          messages={work.messages}
          charts={work.charts}
          rowLabel={`${count(rows.length, "row")}, ${count(columns.length, "column")}`}
          thinking={work.thinking}
          error={work.error}
          openMessageId={work.openMessageId}
          evidence={view === "evidence" ? work.evidence : null}
          onOpen={work.openMessage}
          onCite={work.openEvidence}
          onSuggest={work.send}
          onRetry={work.retry}
        />

        {status && <StatusMessage>{status}</StatusMessage>}
        {uploadError && <StatusMessage type="error">{uploadError}</StatusMessage>}
        {work.saveError && <StatusMessage type="error">{work.saveError}</StatusMessage>}

        <Composer
          placeholder="Ask a question or describe a chart"
          disabled={work.isThinking || isUploading}
          onFile={upload}
          onSend={work.send}
        />
      </section>

      <main className="workspace-main">
        <div className="toolbar">
          <div className="tabs" role="tablist" aria-label="Workspace">
            {tabs.map(([name, label, icon]) => (
              <button
                key={name}
                type="button"
                role="tab"
                className="tab"
                aria-selected={view === name}
                onClick={() => work.setView(name)}
              >
                <Icon name={icon} size={18} />
                {label}
                {name === "outliers" && outliers.flaggedCount > 0 && <span className="badge">{outliers.flaggedCount}</span>}
              </button>
            ))}
          </div>

          {view === "chart" && activeChart && (
            <button type="button" className="button button-primary" onClick={() => work.toggleSave(activeChart.id)}>
              <Icon name={activeChart.saved ? "check" : "save"} size={18} />
              {activeChart.saved ? "Saved" : "Save chart"}
            </button>
          )}
        </div>

        {view === "chart" && <ChartView chart={activeChart} {...shared} />}
        {view === "ideas" && (
          <IdeasView charts={work.ideas} isThinking={work.isThinking} onRecommend={() => work.send(RECOMMEND)} {...shared} />
        )}
        {view === "saved" && <SavedView charts={work.savedCharts} {...shared} />}
        {view === "data" && <DataView dataset={dataset} rows={rows} columns={columns} columnTypes={columnTypes} outliers={outliers} />}
        {view === "explore" && (
          <ExploreView rows={rows} columns={columns} columnTypes={columnTypes} outliers={outliers} onAddChart={work.addChart} />
        )}
        {view === "outliers" && (
          <OutliersView
            outliers={outliers}
            rows={rows}
            columns={columns}
            columnTypes={columnTypes}
            isThinking={work.isThinking}
            onAsk={work.send}
          />
        )}
        {view === "report" && (
          <ReportView
            report={work.report}
            dataset={dataset}
            rows={rows}
            columnTypes={columnTypes}
            isThinking={work.isThinking}
            error={work.reportError}
            evidence={work.evidence}
            onGenerate={work.generateReport}
            onCite={work.openEvidence}
          />
        )}
        {view === "evidence" && (
          <EvidenceView
            evidence={work.evidence}
            messages={work.messages}
            charts={work.charts}
            report={work.report}
            rows={rows}
            columnTypes={columnTypes}
            onCite={work.openEvidence}
          />
        )}
      </main>
    </div>
  );
}

// Sends what the user typed next to a new file, once, when its page opens.
function useFirstRequest(send) {
  const location = useLocation();
  const navigate = useNavigate();
  const isSent = useRef(false);
  const firstRequest = location.state?.firstRequest;

  useEffect(() => {
    if (!firstRequest || isSent.current) return;
    isSent.current = true;
    // Cleared so a refresh doesn't ask the same thing again.
    navigate(location.pathname, { replace: true, state: null });
    send(firstRequest);
  }, [firstRequest, location.pathname, navigate, send]);
}
