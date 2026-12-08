import { describeAnalysis } from "./analysisService";
import { describeChart, describePeak } from "./chartDataService";

/*
 * Builds the messages shown in the conversation. A message is plain JSON so it
 * can be saved with the dataset:
 *
 *   { id, role: "user" | "assistant", text, steps, chartIds, kind, suggestions,
 *     analyses, claims }
 *
 * `kind` says what the message opens in the workspace: "data", "chart",
 * "ideas" or "analysis". The steps list what the app really did, so it is
 * written here from the result and not by the AI.
 *
 * `analyses` are the calculations behind an answer, [{ id: "A1", spec,
 * result }], and `claims` are its sentences, [{ kind, text, sources }]. A
 * source is an analysis id, or "C1" for the message's first chart, so every
 * finding can open the evidence it came from.
 */
export const MAX_MESSAGES = 80;

const TYPE_NAMES = { number: "number", date: "date", string: "text" };

export const CHART_NAMES = {
  bar: "Bar chart",
  line: "Line chart",
  range: "Range chart",
  pie: "Pie chart",
  scatter: "Scatter chart",
  scatter3d: "3D scatter chart",
  histogram: "Histogram",
};

const newId = () => crypto.randomUUID();

export const userMessage = (text, fileName = "") => ({ id: newId(), role: "user", text, fileName });

export const assistantMessage = (message) => ({ id: newId(), role: "assistant", ...message });

export const newChart = (spec) => ({ ...spec, id: newId(), saved: false });

// The first two messages of every dataset: the upload and what was found in it.
export function introMessages({ fileName, rows, columns, columnTypes, warnings }) {
  const blanks = rows.reduce(
    (total, row) => total + columns.filter((column) => row[column] === null || row[column] === undefined).length,
    0,
  );

  const counts = Object.entries(TYPE_NAMES)
    .map(([type, name]) => [columns.filter((column) => columnTypes[column] === type).length, name])
    .filter(([count]) => count > 0)
    .map(([count, name]) => `${count} ${name}`);

  return [
    userMessage("", fileName),
    assistantMessage({
      kind: "data",
      steps: [`Read ${fileName}`, `Found ${count(columns.length, "column")}: ${joinWords(counts)}`, "Saved it to your account"],
      text: `Your data is ready: ${count(rows.length, "row")} and ${count(columns.length, "column")}, ${
        blanks === 0 ? "with no blanks" : `with ${count(blanks, "blank cell")}`
      }.`,
      warnings: warnings.slice(0, 3),
      suggestions: ["What's worth seeing?"],
    }),
  ];
}

// Turns a reply from the server, plus the numbers the app calculated for its
// charts and analyses, into one assistant message. `answer` is the analyst's
// cited answer when analyses ran.
export function replyMessage(reply, charts, results, { analyses = [], answer = null, warnings = [] } = {}) {
  const isSingle = charts.length === 1;
  const columns = [
    ...new Set([
      ...charts.flatMap((chart) => [chart.x, chart.low, chart.y, chart.z, chart.groupBy]),
      ...analyses.flatMap(({ spec }) => [spec.y, ...spec.columns, spec.groupBy]),
    ].filter(Boolean)),
  ];
  const ran = analyses.filter((analysis) => analysis.result);

  // The one calculated sentence about a single chart cites the chart itself.
  const fact = isSingle && analyses.length === 0 ? describePeak(charts[0], results[0]) : "";
  const claims = answer ? answer.claims : fact ? [{ kind: "finding", text: fact, sources: ["C1"] }] : [];

  const steps = [];
  if (columns.length > 0) steps.push(`Used ${columns.length > 4 ? `${columns.slice(0, 3).join(", ")} and more` : joinWords(columns)}`);
  if (ran.length > 0) {
    steps.push(`Ran ${joinWords(ran.map(({ spec }) => spec.title.toLowerCase()))} on ${count(ran[0].result.rowCount, "row")}`);
    if (answer) steps.push("Checked every number against the results");
  } else if (charts.length > 0) {
    steps.push(isSingle ? `Read ${count(results[0].rowCount, "row")}` : `Checked ${charts.length} charts against your data`);
  }

  return assistantMessage({
    kind: charts.length === 0 ? (analyses.length > 0 ? "analysis" : "message") : isSingle ? "chart" : "ideas",
    text: answer ? "" : reply.message,
    claims,
    analyses,
    steps,
    warnings,
    chartIds: charts.map((chart) => chart.id),
    suggestions: answer?.suggestions?.length ? answer.suggestions : reply.suggestions,
  });
}

// Numbers each source in the order a message first cites it, so markers read
// 1, 2, 3 from top to bottom.
export function citationNumbers(claims = []) {
  const numbers = new Map();
  for (const claim of claims) for (const source of claim.sources || []) if (!numbers.has(source)) numbers.set(source, numbers.size + 1);
  return numbers;
}

// The words of a message, for history and for search: its text, or its claims.
export function messageText(message) {
  return [message.text, message.fact, ...(message.claims || []).map((claim) => claim.text)].filter(Boolean).join(" ");
}

// What the server gets for context: only the words, plus what each chart showed.
export function toHistory(messages, charts) {
  return messages
    .filter((message) => messageText(message))
    .slice(-8)
    .map((message) => {
      const shown = (message.chartIds || [])
        .map((id) => charts.find((chart) => chart.id === id))
        .filter(Boolean)
        .map((chart) => `${chart.title}: ${describeChart(chart)}`);
      const ran = (message.analyses || []).map(({ spec }) => `${spec.title}: ${describeAnalysis(spec)}`);
      return {
        role: message.role,
        text: [
          messageText(message),
          shown.length > 0 && `[Charts shown: ${shown.join("; ")}]`,
          ran.length > 0 && `[Analyses run: ${ran.join("; ")}]`,
        ]
          .filter(Boolean)
          .join("\n"),
      };
    });
}

export function count(number, noun) {
  return `${number.toLocaleString("en-US")} ${noun}${number === 1 ? "" : "s"}`;
}

function joinWords(words) {
  if (words.length < 2) return words.join("");
  return `${words.slice(0, -1).join(", ")} and ${words.at(-1)}`;
}
