import { describeChart, describePeak } from "./chartDataService";

/*
 * Builds the messages shown in the conversation. A message is plain JSON so it
 * can be saved with the dataset:
 *
 *   { id, role: "user" | "assistant", text, steps, chartIds, kind, suggestions }
 *
 * `kind` says what the message opens in the workspace: "data", "chart" or
 * "ideas". The steps list what the app really did, so it is written here from
 * the result and not by the AI.
 */
export const MAX_MESSAGES = 80;

const TYPE_NAMES = { number: "number", date: "date", string: "text" };

export const CHART_NAMES = {
  bar: "Bar chart",
  line: "Line chart",
  range: "Range chart",
  pie: "Pie chart",
  scatter: "Scatter chart",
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
// charts, into one assistant message.
export function replyMessage(reply, charts, results) {
  const isSingle = charts.length === 1;
  const columns = [...new Set(charts.flatMap((chart) => [chart.x, chart.low, chart.y, chart.groupBy]).filter(Boolean))];

  return assistantMessage({
    kind: charts.length === 0 ? "message" : isSingle ? "chart" : "ideas",
    text: reply.message,
    fact: isSingle ? describePeak(charts[0], results[0]) : "",
    steps:
      charts.length === 0
        ? []
        : [
            `Used ${columns.length > 4 ? `${columns.slice(0, 3).join(", ")} and more` : joinWords(columns)}`,
            isSingle ? `Read ${count(results[0].rowCount, "row")}` : `Checked ${charts.length} charts against your data`,
          ],
    chartIds: charts.map((chart) => chart.id),
    suggestions: reply.suggestions,
  });
}

// What the server gets for context: only the words, plus what each chart showed.
export function toHistory(messages, charts) {
  return messages
    .filter((message) => message.text)
    .slice(-8)
    .map((message) => {
      const shown = (message.chartIds || [])
        .map((id) => charts.find((chart) => chart.id === id))
        .filter(Boolean)
        .map((chart) => `${chart.title}: ${describeChart(chart)}`);
      return {
        role: message.role,
        text: shown.length > 0 ? `${message.text}\n[Charts shown: ${shown.join("; ")}]` : message.text,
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
