import { useEffect, useMemo, useRef, useState } from "react";

import { saveWorkspace } from "../models/DatasetModel";
import { runAnalysis, summarizeResult } from "../services/analysisService";
import { askAnalyst, askForReport, askSignal } from "../services/chartAiService";
import { buildChartData, buildPreview } from "../services/chartDataService";
import { buildDatasetProfile } from "../services/datasetProfileService";
import { findOutliers } from "../services/outlierService";
import { runReportAnalyses } from "../services/reportService";
import { MAX_MESSAGES, newChart, replyMessage, toHistory, userMessage } from "../services/conversationService";

/*
 * Everything that happens inside one open dataset: the conversation, its
 * charts and analyses, the report, which tab is showing, and saving all of it
 * to Parse.
 */
export function useWorkspace({ dataset, rows, columnTypes }) {
  const [work, setWork] = useState({ messages: dataset.messages, charts: dataset.charts, report: dataset.report });
  // What Signal is doing right now, shown in the conversation, or "".
  const [thinking, setThinking] = useState("");
  const [error, setError] = useState("");
  const [saveError, setSaveError] = useState("");
  const [failedRequest, setFailedRequest] = useState("");
  const [reportError, setReportError] = useState("");

  // Reopening shows saved charts first, then the latest chart, then the data.
  const [view, setView] = useState(() => {
    if (dataset.charts.some((chart) => chart.saved)) return "saved";
    return dataset.charts.length > 0 ? "chart" : "data";
  });
  const [activeChartId, setActiveChartId] = useState(() => dataset.charts.at(-1)?.id || "");
  // Which claim's source is open: { origin: "message" | "report", messageId, sourceId }.
  const [evidence, setEvidence] = useState(null);

  const profile = useMemo(() => buildDatasetProfile(dataset, rows, columnTypes), [dataset, rows, columnTypes]);
  // Checked once when the dataset opens, and shown in the Data and Outliers tabs.
  const outliers = useMemo(() => findOutliers(rows, columnTypes), [rows, columnTypes]);

  const { messages, charts, report } = work;
  const activeChart = charts.find((chart) => chart.id === activeChartId) || null;
  const savedCharts = charts.filter((chart) => chart.saved);
  const ideasMessage = messages.findLast((message) => message.kind === "ideas");
  const ideas = (ideasMessage?.chartIds || []).map((id) => charts.find((chart) => chart.id === id)).filter(Boolean);

  // Save after every change. Saves run one after another, so an older one can
  // never finish last and overwrite a newer one.
  const lastSaved = useRef(work);
  const saving = useRef(Promise.resolve());

  useEffect(() => {
    if (work === lastSaved.current || !dataset.isMine) return;
    lastSaved.current = work;

    const main = work.charts.findLast((chart) => chart.saved) || work.charts.at(-1);
    let preview = null;
    try {
      preview = main && buildPreview(rows, main, columnTypes);
    } catch {
      // A chart with nothing to draw just leaves the old picture in place.
    }

    saving.current = saving.current
      .then(() => saveWorkspace(dataset.id, { ...work, preview }))
      .then(() => setSaveError(""))
      .catch((err) => setSaveError(`Your latest changes are not saved: ${err.message}`));
  }, [work, dataset, rows, columnTypes]);

  async function send(request, { isRetry = false } = {}) {
    if (thinking) return;
    setError("");
    setThinking("Choosing what to show");

    const history = toHistory(isRetry ? messages.slice(0, -1) : messages, charts);
    if (!isRetry) addMessages([userMessage(request)]);

    try {
      const reply = await askSignal({ profile, request, history, currentChart: view === "chart" ? activeChart : null });

      // Calculate each chart now, so one that has nothing to show is dropped
      // before the user sees it.
      const ready = [];
      let problem = "";
      for (const spec of reply.charts) {
        try {
          ready.push({ chart: newChart(spec), result: buildChartData(rows, spec, columnTypes) });
        } catch (err) {
          problem = err.message;
        }
      }

      // Run every analysis on every row. One that fails keeps its reason, so
      // the answer can say why.
      const analyses = (reply.analyses || []).map((spec, index) => {
        const id = `A${index + 1}`;
        try {
          return { id, spec, result: runAnalysis(rows, spec, columnTypes) };
        } catch (err) {
          return { id, spec, error: err.message };
        }
      });

      const { answer, warnings } = analyses.length ? await answerFrom(analyses, request, history) : { answer: null, warnings: [] };

      const newCharts = ready.map((item) => item.chart);
      const message = replyMessage(
        newCharts.length === 0 && problem && analyses.length === 0 ? { ...reply, message: problem } : reply,
        newCharts,
        ready.map((item) => item.result),
        { analyses, answer, warnings },
      );

      addMessages([message], newCharts);
      if (newCharts.length > 0 || analyses.length > 0) openMessage(message);
    } catch (err) {
      setError(err.message);
      setFailedRequest(request);
    } finally {
      setThinking("");
    }
  }

  // Step 2: the analyst writes the answer from the results. If that fails, or
  // nothing it wrote checks out, Signal states the results itself.
  async function answerFrom(analyses, request, history) {
    setThinking(`Running ${analyses.length === 1 ? "the analysis" : `${analyses.length} analyses`} on every row`);
    const ran = analyses.filter((analysis) => analysis.result);
    const warnings = analyses.filter((analysis) => analysis.error).map(({ spec, error }) => `${spec.title} could not run: ${error}`);
    const ownWords = () => ({
      claims: ran.flatMap(({ id, spec, result }) => summarizeResult(spec, result).slice(0, 2).map((text) => ({ kind: "finding", text, sources: [id] }))),
      suggestions: [],
    });
    if (ran.length === 0) return { answer: ownWords(), warnings };

    try {
      const answer = await askAnalyst({ profile, request, history, results: ran });
      if (answer.removed > 0) {
        warnings.push(`${answer.removed === 1 ? "1 statement was" : `${answer.removed} statements were`} left out because ${answer.removed === 1 ? "it" : "they"} didn't match the calculations.`);
      }
      if (!answer.claims.some((claim) => claim.kind === "finding")) return { answer: { ...ownWords(), suggestions: answer.suggestions }, warnings };
      return { answer, warnings };
    } catch (err) {
      return { answer: ownWords(), warnings: [...warnings, `The written answer failed (${err.message}), so here are the results.`] };
    }
  }

  async function generateReport() {
    if (thinking) return;
    setReportError("");
    setThinking("Writing the report");
    try {
      const results = runReportAnalyses(rows, columnTypes);
      if (results.length === 0) throw new Error("This dataset has nothing Signal can analyze yet.");
      const written = await askForReport({ profile, results });
      // Each chart is checked again against the rows, and dropped if it can't be drawn.
      const sections = written.sections.map((section) => {
        if (!section.chart) return section;
        try {
          buildChartData(rows, section.chart, columnTypes);
          return section;
        } catch {
          return { ...section, chart: null };
        }
      });
      setWork((current) => ({
        ...current,
        report: { ...written, sections, analyses: results, rowCount: rows.length, createdAt: new Date().toISOString() },
      }));
    } catch (err) {
      setReportError(err.message);
    } finally {
      setThinking("");
    }
  }

  function addMessages(newMessages, newCharts = []) {
    setWork((current) => {
      const kept = [...current.messages, ...newMessages].slice(-MAX_MESSAGES);
      // Charts nobody saved go away with the message that showed them.
      const shown = new Set(kept.flatMap((message) => message.chartIds || []));
      return {
        ...current,
        messages: kept,
        charts: [...current.charts, ...newCharts].filter((chart) => chart.saved || shown.has(chart.id)),
      };
    });
  }

  // Opens whatever a message produced.
  function openMessage(message) {
    if (message.kind === "analysis") {
      openEvidence({ origin: "message", messageId: message.id, sourceId: message.analyses[0].id });
      return;
    }
    if (message.kind === "chart") setActiveChartId(message.chartIds[0]);
    setView(message.kind);
  }

  function openChart(chartId) {
    setActiveChartId(chartId);
    setView("chart");
  }

  function openEvidence(target) {
    setEvidence(target);
    setView("evidence");
  }

  // A chart made by hand in Explore goes straight to Saved charts.
  function addChart(spec) {
    const chart = { ...newChart(spec), saved: true };
    setWork((current) => ({ ...current, charts: [...current.charts, chart] }));
    openChart(chart.id);
  }

  function toggleSave(chartId) {
    setWork((current) => ({
      ...current,
      charts: current.charts.map((chart) => (chart.id === chartId ? { ...chart, saved: !chart.saved } : chart)),
    }));
  }

  // The card to highlight in the conversation: the one whose result is showing.
  const openMessageId =
    view === "evidence"
      ? evidence?.messageId
      : messages.findLast((message) =>
          view === "chart" ? message.kind === "chart" && message.chartIds[0] === activeChartId : message.kind === view,
        )?.id;

  return {
    messages, charts, report, activeChart, savedCharts, ideas, outliers, view, evidence, openMessageId,
    isThinking: Boolean(thinking), thinking, error, saveError, reportError,
    send, setView, openMessage, openChart, openEvidence, toggleSave, addChart, generateReport,
    retry: () => send(failedRequest, { isRetry: true }),
  };
}
