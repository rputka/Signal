import { useEffect, useMemo, useRef, useState } from "react";

import { saveWorkspace } from "../models/DatasetModel";
import { askSignal } from "../services/chartAiService";
import { buildChartData, buildPreview } from "../services/chartDataService";
import { buildDatasetProfile } from "../services/datasetProfileService";
import { MAX_MESSAGES, newChart, replyMessage, toHistory, userMessage } from "../services/conversationService";

/*
 * Everything that happens inside one open dataset: the conversation, its
 * charts, which tab is showing, and saving all of it to Parse.
 */
export function useWorkspace({ dataset, rows, columnTypes }) {
  const [work, setWork] = useState({ messages: dataset.messages, charts: dataset.charts });
  const [isThinking, setIsThinking] = useState(false);
  const [error, setError] = useState("");
  const [saveError, setSaveError] = useState("");
  const [failedRequest, setFailedRequest] = useState("");

  // Reopening shows saved charts first, then the latest chart, then the data.
  const [view, setView] = useState(() => {
    if (dataset.charts.some((chart) => chart.saved)) return "saved";
    return dataset.charts.length > 0 ? "chart" : "data";
  });
  const [activeChartId, setActiveChartId] = useState(() => dataset.charts.at(-1)?.id || "");

  const profile = useMemo(() => buildDatasetProfile(dataset, rows, columnTypes), [dataset, rows, columnTypes]);

  const { messages, charts } = work;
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
    if (isThinking) return;
    setError("");
    setIsThinking(true);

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

      const newCharts = ready.map((item) => item.chart);
      const message = replyMessage(
        newCharts.length === 0 && problem ? { ...reply, message: problem } : reply,
        newCharts,
        ready.map((item) => item.result),
      );

      addMessages([message], newCharts);
      if (newCharts.length > 0) openMessage(message);
    } catch (err) {
      setError(err.message);
      setFailedRequest(request);
    } finally {
      setIsThinking(false);
    }
  }

  function addMessages(newMessages, newCharts = []) {
    setWork((current) => {
      const kept = [...current.messages, ...newMessages].slice(-MAX_MESSAGES);
      // Charts nobody saved go away with the message that showed them.
      const shown = new Set(kept.flatMap((message) => message.chartIds || []));
      return {
        messages: kept,
        charts: [...current.charts, ...newCharts].filter((chart) => chart.saved || shown.has(chart.id)),
      };
    });
  }

  // Opens whatever a message produced.
  function openMessage(message) {
    if (message.kind === "chart") setActiveChartId(message.chartIds[0]);
    setView(message.kind);
  }

  function openChart(chartId) {
    setActiveChartId(chartId);
    setView("chart");
  }

  function toggleSave(chartId) {
    setWork((current) => ({
      ...current,
      charts: current.charts.map((chart) => (chart.id === chartId ? { ...chart, saved: !chart.saved } : chart)),
    }));
  }

  // The card to highlight in the conversation: the one whose result is showing.
  const openMessageId = messages.findLast((message) =>
    view === "chart" ? message.kind === "chart" && message.chartIds[0] === activeChartId : message.kind === view,
  )?.id;

  return {
    messages, charts, activeChart, savedCharts, ideas, view, openMessageId, isThinking, error, saveError,
    send, setView, openMessage, openChart, toggleSave,
    retry: () => send(failedRequest, { isRetry: true }),
  };
}
